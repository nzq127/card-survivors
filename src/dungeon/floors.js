import {
  FLOOR_CONFIG,
  ELITE_AFFIXES,
  MONSTER_AFFIX_POOL,
  SKILL_DROP_CONFIG,
  THEME_MONSTERS,
  monsterDef,
  FLOOR_ENEMY_CONFIG,
  ROOM_CONFIG,
  wavesForFloor,
  GIANT_CONFIG,
  giantSegmentForFloor,
  ENEMY_RADIUS,
} from "../config.js";
import { t } from "../data/zh-CN.js";
import { rollFunAffix } from "./events.js";
import { generateRoom } from "./room.js";
import { WaveController } from "./waves.js";
import { DoorController } from "./door.js";
import { DropField, rollEnemyDrop, pickSkillId, resolveDropPoint, rarityWeightsForFloor, collectGem as grantGemXp } from "./drops.js";
import { EquipmentSlots, collectEquipment } from "./equipment-slots.js";
import { generateBranches, BranchSelector, rollComposition, applyDropBias } from "./branches.js";
import { generateObstacles } from "./obstacles.js";

function gemValueForFloor(floor, e) {
  const type = monsterDef(e.kind);
  const fm = FLOOR_ENEMY_CONFIG.floors[floor] || FLOOR_ENEMY_CONFIG.floors[1];
  return Math.max(1, Math.round(FLOOR_CONFIG.gemValue * (type.xp || 1) * fm.xpMul));
}

export const LEVEL_EVENTS = {
  RUN_START: "run:start",
  FLOOR_ENTER: "floor:enter",
  FLOOR_CLEARED: "floor:cleared",
  FLOOR_EXIT: "floor:exit",
  RUN_FINISHED: "run:finished",
  BRANCH_READY: "branch:ready",
  BRANCH_SELECTED: "branch:selected",
};

export class FloorRun {
  constructor(opts = {}) {
    this.totalFloors = opts.totalFloors ?? FLOOR_CONFIG.totalFloors;
    this.seed = opts.seed ?? 20261224;
    this.roomOpts = opts.roomOpts ?? {};
    this.rng = opts.rng ?? Math.random;
    this.skillRng = opts.skillRng ?? Math.random;
    this.dropChanceBonus = 0;
    this.dropRerollChance = 0;
    this.characterId = opts.characterId ?? null;
    this.templateIds = opts.templateIds ?? null;
    this.difficultyMul = opts.difficultyMul ?? { hpMul: 1, dmgMul: 1, speedMul: 1, countMul: 1 };
    this.equipment = opts.equipment ?? new EquipmentSlots();
    this.listeners = new Map();
    this.floor = 0;
    this.state = "idle";
    this.enemies = [];
    this.nextEnemyId = 1;
    this.room = null;
    this.waves = null;
    this.drops = null;
    this.door = null;
    this.bossDoor = null;
    this.branches = null;
    this.selector = null;
    this.selectedBranch = null;
    this.branchEffects = null;
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(fn);
    return this;
  }

  emit(event, payload) {
    const fns = this.listeners.get(event);
    if (!fns) return;
    for (const fn of fns) fn(payload);
  }

  start() {
    if (this.state !== "idle") return { ok: false, reason: "already-started" };
    this.emit(LEVEL_EVENTS.RUN_START, { totalFloors: this.totalFloors });
    this.enterFloor(1);
    return { ok: true };
  }

  enterFloor(n, effects = null) {
    this.floor = n;
    this.state = "fighting";
    this.enemies = [];
    this.bossDoor = null;
    this.branches = null;
    this.selector = null;
    this.selectedBranch = null;
    this.branchEffects = effects;
    this.room = generateRoom({
      width: ROOM_CONFIG.normal.w * ROOM_CONFIG.cell,
      height: ROOM_CONFIG.normal.h * ROOM_CONFIG.cell,
      ...this.roomOpts,
    });
    this.room.theme = effects && effects.templateId ? effects.templateId : "grassland";
    this.waves = new WaveController(this.room, {
      waveCount: wavesForFloor(n),
      enemiesPerWave: Math.round(FLOOR_CONFIG.enemyCountPerWave(n) * this.difficultyMul.countMul),
      seed: this.seed + n * 97,
    });
    this.drops = new DropField();
    this.door = new DoorController();
    this.waves.start();
    const fl = this.room.floor;
    const center = { x: fl.x + fl.w / 2, y: fl.y + fl.h / 2 };
    const doorKey = { x: fl.x + fl.w - 20, y: this.room.door.y + this.room.door.h / 2 };
    this.room.obstacles = generateObstacles(
      this.room,
      this.room.theme,
      [center, doorKey, ...this.waves.spawnPoints],
      this.seed + n * 31 + 7
    );
    this.spawnWaveEnemies();
    this.emit(LEVEL_EVENTS.FLOOR_ENTER, {
      floor: n,
      label: this.floorLabel(),
      room: this.room,
      difficulty: this.difficulty(),
    });
  }

  rollEnemyKind(eff) {
    const theme = (this.room && this.room.theme) || "grassland";
    const pool = THEME_MONSTERS[theme] || THEME_MONSTERS.grassland;
    const unlocked = Object.entries(pool).filter(
      ([, def]) => (FLOOR_ENEMY_CONFIG.unlockBehavior[def.behavior] ?? 1) <= this.floor
    );
    if (unlocked.length === 0) return "bug";
    if (eff && eff.composition) {
      const allowed = {};
      let total = 0;
      for (const [id, def] of unlocked) {
        const cls = def.behavior === "ranged" ? "ranged" : "close";
        const w = eff.composition[cls] ?? 0;
        if (w > 0) {
          allowed[id] = w;
          total += w;
        }
      }
      if (total > 0) return rollComposition(allowed, this.rng);
    }
    return unlocked[Math.floor(this.rng() * unlocked.length)][0];
  }

  rollFunAffixStat() {
    if (this.floor < MONSTER_AFFIX_POOL.unlockFloor) return { funAffix: null, speedMul: 1 };
    if (this.rng() >= MONSTER_AFFIX_POOL.chance) return { funAffix: null, speedMul: 1 };
    const id = rollFunAffix(this.rng);
    const def = MONSTER_AFFIX_POOL.pool[id];
    return { funAffix: id, speedMul: def && def.speedMul ? def.speedMul : 1 };
  }

  spawnWaveEnemies() {
    const eff = this.branchEffects;
    const floorMul = FLOOR_ENEMY_CONFIG.floors[this.floor] || FLOOR_ENEMY_CONFIG.floors[1];
    for (const pt of this.waves.spawnPoints) {
      const kind = this.rollEnemyKind(eff);
      const type = monsterDef(kind) || monsterDef("bug");
      let hp = type.hp * floorMul.hpMul * this.difficultyMul.hpMul;
      let speed = type.speed * floorMul.speedMul * this.difficultyMul.speedMul;
      let dmg = type.dmg * floorMul.dmgMul * (this.difficultyMul.dmgMul || 1);
      let affix = null;
      if (eff) {
        hp *= eff.statMul.hp;
        speed *= eff.statMul.speed;
        if (
          eff.eliteAffixes.length > 0 &&
          this.floor >= FLOOR_ENEMY_CONFIG.eliteUnlockFloor &&
          this.rng() < eff.affixChance
        ) {
          affix = eff.eliteAffixes[Math.floor(this.rng() * eff.eliteAffixes.length)];
          const a = ELITE_AFFIXES[affix];
          if (a) {
            if (a.hpMul) hp *= a.hpMul;
            if (a.speedMul) speed *= a.speedMul;
            if (a.dmgMul) dmg *= a.dmgMul;
          }
        }
      }
      const fun = this.rollFunAffixStat();
      speed *= fun.speedMul;
      this.enemies.push({
        id: this.nextEnemyId++,
        x: pt.x,
        y: pt.y,
        hp,
        maxHp: hp,
        speed,
        dmg,
        kind,
        affix,
        funAffix: fun.funAffix,
        alive: true,
      });
    }
    if (this.waves.wave >= this.waves.totalWaves) this.spawnGiants(eff, floorMul);
  }

  spawnGiants(eff, floorMul) {
    const seg = giantSegmentForFloor(this.floor);
    const pts = this.waves.planPoints(GIANT_CONFIG.count);
    for (const pt of pts) {
      const kind = this.rollEnemyKind(eff);
      const type = monsterDef(kind) || monsterDef("bug");
      const sizeMul = GIANT_CONFIG.sizeMin + this.rng() * (GIANT_CONFIG.sizeMax - GIANT_CONFIG.sizeMin);
      let hp = type.hp * floorMul.hpMul * this.difficultyMul.hpMul * seg.hpMul;
      let speed = type.speed * floorMul.speedMul * this.difficultyMul.speedMul * seg.speedMul;
      let dmg = type.dmg * floorMul.dmgMul * (this.difficultyMul.dmgMul || 1) * seg.dmgMul;
      let affix = null;
      if (
        eff &&
        eff.eliteAffixes.length > 0 &&
        this.floor >= FLOOR_ENEMY_CONFIG.eliteUnlockFloor &&
        this.rng() < eff.affixChance
      ) {
        affix = eff.eliteAffixes[Math.floor(this.rng() * eff.eliteAffixes.length)];
        const a = ELITE_AFFIXES[affix];
        if (a) {
          if (a.hpMul) hp *= a.hpMul;
          if (a.speedMul) speed *= a.speedMul;
          if (a.dmgMul) dmg *= a.dmgMul;
        }
      }
      let funAffix = null;
      let funAffix2 = null;
      if ((seg.affixCount ?? 1) >= 2) {
        const picked = [];
        let attempts = 0;
        while (picked.length < 2 && attempts++ < 20) {
          const id = rollFunAffix(this.rng);
          if (!picked.includes(id)) picked.push(id);
        }
        while (picked.length < 2) {
          const fallback = Object.keys(MONSTER_AFFIX_POOL.pool).find((id) => !picked.includes(id));
          if (!fallback) break;
          picked.push(fallback);
        }
        funAffix = picked[0] ?? null;
        funAffix2 = picked[1] ?? null;
        for (const id of picked) {
          const def = MONSTER_AFFIX_POOL.pool[id];
          if (def && def.speedMul) speed *= def.speedMul;
        }
      } else {
        const fun = this.rollFunAffixStat();
        speed *= fun.speedMul;
        funAffix = fun.funAffix;
      }
      this.enemies.push({
        id: this.nextEnemyId++,
        x: pt.x,
        y: pt.y,
        hp,
        maxHp: hp,
        speed,
        dmg,
        kind,
        affix,
        funAffix,
        funAffix2,
        giant: true,
        giantSkill: GIANT_CONFIG.skillByKind[kind] || "chargeSmash",
        skillCdMul: seg.cooldownMul ?? 1,
        sizeMul,
        radius: ENEMY_RADIUS * sizeMul,
        alive: true,
      });
    }
    this.waves.addExtra(GIANT_CONFIG.count);
  }

  killEnemy(id) {
    if (this.state !== "fighting") return null;
    const e = this.enemies.find((x) => x.id === id && x.alive);
    if (!e) return null;
    e.alive = false;
    const waveBefore = this.waves.wave;
    this.waves.onEnemyKilled();
    if (this.waves.wave !== waveBefore) this.spawnWaveEnemies();
    const affixDef = e.affix ? ELITE_AFFIXES[e.affix] : null;
    if (affixDef && affixDef.splitCount > 0) {
      for (let i = 0; i < affixDef.splitCount; i++) {
        const chp = (e.maxHp || e.hp) * (affixDef.splitHpMul || 0.4);
        this.enemies.push({
          id: this.nextEnemyId++,
          x: e.x + (this.rng() * 2 - 1) * 24,
          y: e.y + (this.rng() * 2 - 1) * 24,
          hp: chp,
          maxHp: chp,
          speed: e.speed * (affixDef.splitSpeedMul || 1),
          dmg: e.dmg,
          kind: affixDef.splitType || "crawler",
          affix: null,
          alive: true,
        });
        this.waves.addExtra(1);
      }
    }
    const funDef = e.funAffix ? MONSTER_AFFIX_POOL.pool[e.funAffix] : null;
    if (funDef && funDef.splitCount > 0) {
      for (let i = 0; i < funDef.splitCount; i++) {
        const chp = (e.maxHp || e.hp) * (funDef.splitHpMul || 0.3);
        this.enemies.push({
          id: this.nextEnemyId++,
          x: e.x + (this.rng() * 2 - 1) * 24,
          y: e.y + (this.rng() * 2 - 1) * 24,
          hp: chp,
          maxHp: chp,
          speed: e.speed * (funDef.splitSpeedMul || 1),
          dmg: e.dmg,
          kind: funDef.splitType || "bug",
          affix: null,
          funAffix: null,
          alive: true,
        });
        this.waves.addExtra(1);
      }
    }
    let weights = rarityWeightsForFloor(this.floor);
    if (e.giant) {
      weights = { ...weights };
      for (const q of ["epic", "legendary"]) {
        if (weights[q]) weights[q] *= GIANT_CONFIG.equipmentWeightMul;
      }
    }
    const giantBonus = e.giant ? GIANT_CONFIG.dropBonus : 0;
    const giantEqMul = e.giant ? GIANT_CONFIG.equipmentWeightMul : 1;
    let spec = applyDropBias(rollEnemyDrop(this.rng, this.dropChanceBonus + giantBonus, weights, giantEqMul, this.characterId), this.branchEffects, this.rng);
    if (this.dropRerollChance > 0 && this.rng() < this.dropRerollChance) {
      spec = applyDropBias(rollEnemyDrop(this.rng, this.dropChanceBonus + giantBonus, weights, giantEqMul, this.characterId), this.branchEffects, this.rng);
    }
    if (spec && spec.kind === "gem") {
      const pt = resolveDropPoint(this.room, e.x, e.y, this.rng);
      this.drops.add({ kind: "gem", value: gemValueForFloor(this.floor, e), x: pt.x, y: pt.y });
    } else if (spec && spec.kind === "equipment") {
      const pt = resolveDropPoint(this.room, e.x, e.y, this.rng);
      this.drops.add({ kind: "equipment", equipmentId: spec.equipmentId, x: pt.x, y: pt.y });
    }
    if (this.skillRng() < SKILL_DROP_CONFIG.chance) {
      const skillId = pickSkillId(this.skillRng);
      const pt = resolveDropPoint(this.room, e.x, e.y, this.rng);
      this.drops.add({ kind: "skillCard", skillId, x: pt.x, y: pt.y });
    }
    if (this.waves.isCleared()) {
      this.state = "cleared";
      this.door.sync(this.waves);
      const isFinal = this.floor >= this.totalFloors;
      if (isFinal) {
        this.createBossDoor();
      } else {
        this.branches = generateBranches(this.floor, {
          rng: this.rng,
          room: this.room,
          templateIds: this.templateIds,
        });
        this.selector = new BranchSelector(this.branches);
      }
      this.emit(LEVEL_EVENTS.FLOOR_CLEARED, { floor: this.floor, isFinalFloor: isFinal });
      if (!isFinal) {
        this.emit(LEVEL_EVENTS.BRANCH_READY, {
          floor: this.floor,
          branches: this.branches.map((b) => ({
            id: b.id,
            templateId: b.templateId,
            info: b.info,
            rect: b.rect,
          })),
        });
      }
    }
    return e;
  }

  createBossDoor() {
    if (!this.room || !this.room.door) {
      throw new Error("boss-door-create-failed");
    }
    const door = {
      kind: "bossDoor",
      rect: { x: this.room.door.x, y: this.room.door.y, w: this.room.door.w, h: this.room.door.h },
      label: t("campaign.bossFloor"),
      open: this.door ? this.door.isOpen() : true,
      mounted: false,
    };
    this.bossDoor = door;
    this.room.bossDoor = door;
    door.mounted = this.bossDoor === door && this.room.bossDoor === door;
    if (!door.mounted) {
      throw new Error("boss-door-create-failed:not-mounted");
    }
    return door;
  }

  takeGem(id, player) {
    if (!this.drops) return null;
    return grantGemXp(this.drops, player, id);
  }

  takeEquipment(id) {
    if (!this.drops) return { status: "missing" };
    return collectEquipment(this.drops, this.equipment, id);
  }

  selectBranch(id) {
    if (this.state !== "cleared" || !this.selector) {
      return { ok: false, reason: "not-available" };
    }
    const res = this.selector.select(id);
    if (!res.ok) return res;
    this.selectedBranch = res.branch;
    this.emit(LEVEL_EVENTS.BRANCH_SELECTED, {
      floor: this.floor,
      branchId: res.branch.id,
      templateId: res.branch.templateId,
    });
    return res;
  }

  isWorldPaused() {
    return this.state === "cleared" && this.branches !== null;
  }

  cleanupFloor() {
    if (!this.waves) return null;
    const enemiesDestroyed = this.enemies.length;
    for (const e of this.enemies) e.alive = false;
    const dropsDestroyed = this.drops ? this.drops.count() : 0;
    const floor = this.floor;
    if (this.drops) this.drops.drops.length = 0;
    this.enemies = [];
    this.drops = null;
    this.waves = null;
    this.room = null;
    this.door = null;
    this.bossDoor = null;
    this.branches = null;
    this.selector = null;
    this.selectedBranch = null;
    this.emit(LEVEL_EVENTS.FLOOR_EXIT, { floor, enemiesDestroyed, dropsDestroyed });
    return { floor, enemiesDestroyed, dropsDestroyed };
  }

  confirmNextFloor() {
    if (this.state !== "cleared") return { ok: false, reason: "not-cleared" };
    if (this.floor >= this.totalFloors) {
      const chosen = this.selectedBranch ? this.selectedBranch.templateId : null;
      this.cleanupFloor();
      this.state = "finished";
      this.emit(LEVEL_EVENTS.RUN_FINISHED, {
        floorsCleared: this.totalFloors,
        equipment: this.equipment.items.slice(),
        selectedBranch: chosen,
      });
      return { ok: true, finished: true };
    }
    const effects = this.selectedBranch ? this.selectedBranch.effects : null;
    this.cleanupFloor();
    this.enterFloor(this.floor + 1, effects);
    return { ok: true, finished: false };
  }

  floorLabel() {
    return t("dungeon.floor", { n: this.floor });
  }

  difficulty() {
    const f = this.floor;
    return {
      enemyCountPerWave: FLOOR_CONFIG.enemyCountPerWave(f),
      hpMul: FLOOR_CONFIG.hpMul(f),
      speedMul: FLOOR_CONFIG.speedMul(f),
    };
  }
}
