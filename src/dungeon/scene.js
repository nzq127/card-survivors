import { VIEW_W, VIEW_H, PLAYER, ENEMY_TYPES, RARITY_COLORS, EQUIP_QUALITY, FONT, DROP_CONFIG, HIT_FEEDBACK, HIT_COLORS, BOND_FX, SERIES, monsterDef, THEME_MONSTERS, BOSS_MINION_COUNT, PLAYER_ART, ELITE_AFFIXES, roundDifficulty, ENEMY_FX, CHEST_CONFIG, FLOOR_CONFIG, FLOOR_ENEMY_CONFIG, OBSTACLE_CONFIG, ENEMY_RADIUS, GIANT_CONFIG, ROOM_CONFIG, CHARACTER_SKILL_CONFIG, DRAGON_CONFIG, DRAGON_ORDER, dragonForRound, BOSS_INTRO_CONFIG, FX_CONFIG, COMBAT_CONFIG, ROOM_EVENT_CONFIG, MONSTER_AFFIX_POOL, COMBO_CONFIG, ACHIEVEMENT_CONFIG, GOLD_CONFIG, CHEST_REROLL_CONFIG, LIGHT_CONFIG, DRAGON_TAUNT_CONFIG, MERCHANT_SHOP_CONFIG, bossSkillDropForRound, dragonRoundConfig, TELEGRAPH_FLOOR, PHASE_SKILL_THRESHOLDS, DRAGON_PHASE_SKILL, bossAssistConfig, groundFilterRank, GROUND_FILTER_RANK } from "../config.js";
import { LightFx } from "../systems/lightfx.js";
import { rollRoomEvent, EVENT_META, rollFunAffix } from "./events.js";
import { addXp } from "../systems/xp.js";
import { t } from "../data/zh-CN.js";
import { Input, InputChannels } from "../core/input.js";
import { Camera } from "../core/camera.js";
import { compact } from "../core/pool.js";
import { equipmentById, equipmentAllowedFor } from "../data/equipment.js";
import { sfx } from "../systems/audio.js";
import { computeAttack, computeIncoming } from "./equipment-effects.js";
import { EquipmentManager } from "./equipment-manager.js";
import { roleOnlyText } from "./equipment-slots.js";
import {
  equipBarRects,
  drawEquipmentBar,
  hitEquipSlot,
  buildTooltipData,
  drawTooltip,
  tooltipSize,
  clampTooltipPos,
  drawDropConfirm,
  routeDropConfirm,
  drawEquipIcon,
  drawReplacePanel,
  routeReplacePanel,
  routeReplaceConfirm,
  drawPickupConfirm,
  routePickupConfirm,
  chestOptionLayout,
  shopPanelLayout,
  drawShopPanel,
} from "../ui/equipment-ui.js";
import { updateProjectile, drawProjectiles } from "../entities/projectile.js";
import { updateGem } from "../entities/gem.js";
import { makeFloater, updateFloaters, drawFloaters } from "../entities/floater.js";
import { drawSummon, Summon } from "../entities/summon.js";
import { applyLifesteal, updateCharacterTimers, summonContext, makeSummon, exclusiveDamage, updateChainQueue } from "../systems/character.js";
import { updateSkillEffects, onEnemyHit, onKill, onPlayerDamaged, tryUnbreakable, drawZones } from "../systems/skill-effects.js";

import { spawnParticles, spawnBurst, updateParticles, drawParticles } from "../entities/particles.js";
import {
  fxTier,
  fxLevelOf,
  fxEnabled,
  fxShakeEnabled,
  fxParticleCount,
  spawnHitSparks,
  spawnMuzzleFx,
  spawnCritFlash,
  spawnBurstFx,
  applyShake,
  applyHitStop,
  floaterSize,
  playUltimateFloater,
  drawChainArc,
  drawChainSeg,
  fxQuality,
  pushEffectBounded,
} from "../systems/fx.js";
import { isWalkable, clampCamera, generateRoom } from "./room.js";
import { isNearBranch } from "./branches.js";
import { resolveDropPoint, DropField, rollEnemyDrop, rarityWeightsForFloor } from "./drops.js";
import { rollChestEquipment } from "./chest.js";
import {
  generateObstacles,
  obstacleRect,
  circleRectHit,
  segmentRectHit,
  pushOutCircleRect,
  slowFactorAt,
  obstacleAt,
  drawObstacleShape,
} from "./obstacles.js";
import { skillGainFloaterSpec, drawSkillEquipPrompt, routeSkillEquipPrompt } from "../ui/skill-ui.js";
import { drawDragon } from "../entities/dragon.js";
import { shakeOffset } from "../ui/hud.js";
import { CampaignRun, CAMPAIGN_EVENTS } from "./campaign.js";

const BOSS_RADIUS = 42;
const PICKUP_RADIUS = DROP_CONFIG.pickupRadius;
const BRANCH_REACH = 46;
const DOOR_REACH = 60;

function safeLife(v, fallback) {
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
function enemyColor(e) {
  const type = monsterDef(e.kind);
  return (type && type.art && type.art.body) || "#8bc34a";
}

function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function pointInRect(r, p) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

function rectReach(r, x, y, reach) {
  const nx = Math.max(r.x, Math.min(x, r.x + r.w));
  const ny = Math.max(r.y, Math.min(y, r.y + r.h));
  const dx = x - nx;
  const dy = y - ny;
  return dx * dx + dy * dy <= reach * reach;
}

export class DungeonScene {
  constructor(game, opts = {}) {
    this.game = game;
    this.player = game.player;
    this.campaign = opts.campaign ?? new CampaignRun({ rng: opts.rng, characterId: this.player.characterId });
    this.camera = new Camera();
    this.floaters = [];
    this.particles = [];
    this.projectiles = [];
    this.effects = [];
    this.bondAnnounce = null;
    this.combatLastHit = -1e9;
    this.combatLastAttack = -1e9;
    this.combatActive = false;
    this.combatPickupHintCd = 0;
    this.bondFx = { flash: 0, flashAlpha: 0, edge: 0, edgeMax: 1, edgeAlpha: 0, edgeColor: "#ffd54f", full: 0, burst: null };
    this.enemyShots = [];
    this.enemyPools = [];
    this.bossMinions = [];
    this.summons = [];
    this.zones = [];
    this.lastTheme = "grassland";
    this.burn = { time: 0, dps: 0 };
    this.pendingLevels = 0;
    this.result = null;
    this.bossEntity = null;
    this.bossDragon = null;
    this.bossAttacks = [];
    this.bossIntro = null;
    this.moveInfo = null;
    this.bossArena = generateRoom({
      width: ROOM_CONFIG.boss.w * ROOM_CONFIG.cell,
      height: ROOM_CONFIG.boss.h * ROOM_CONFIG.cell,
    });
    this.bossArena.theme = "boss";
    {
      const bf = this.bossArena.floor;
      const bc = { x: bf.x + bf.w / 2, y: bf.y + bf.h / 2 };
      this.bossArena.obstacles = generateObstacles(this.bossArena, "boss", [bc, { x: bc.x + 260, y: bc.y }], 777);
    }
    this.lastFightLabel = "";
    this.roomInstance = 0;
    this.bossInstance = 0;
    this.phaseSkillFired = { 50: false, 25: false };
    this.phase1MaxHp = 0;
    this.manager = new EquipmentManager(this.player, { slots: this.campaign.equipment });
    this.manager.on((evt) => this.onEquipmentEvent(evt));
    this.skills = opts.skills ?? game.skills;
    this.skills.on((evt) => this.onSkillEvent(evt));
    this.time = 0;
    this.combatRng = opts.combatRng ?? Math.random;
    this.gold = 0;
    this.light = new LightFx({ rng: this.combatRng });
    this.comboCount = 0;
    this.comboLastKill = -1e9;
    this.comboRewards = {};
    this.comboSpeed = { mul: 1, until: 0 };
    this.bulletTime = { mul: 1, until: 0 };
    this.altarBuff = { mul: 1, until: 0 };
    this.playerSlow = { factor: 1, until: 0 };
    this.ach = { firstGiant: false, noDamageFloor: false, bondFour: false, talentFifteen: false, firstDragon: false };
    this.floorDamageTaken = 0;
    this.clearCheckedFloor = -1;
    this.roomEvent = null;
    this.chestMonster = null;
    this.chestRerollUsed = false;
    this.pendingTaunt = null;
    this.lastTauntIndex = {};
    this.chatAmbientCd = LIGHT_CONFIG.chat.ambientInterval;
    this.hoverIndex = -1;
    this.selectedIndex = -1;
    this.dragIndex = -1;
    this.confirmTarget = null;
    this.replacePanel = null;
    this.replaceConfirm = null;
    this.pickupConfirm = null;
    this.skillEquipPrompt = null;
    this.shop = null;
    this.chest = null;
    this.chestOptions = null;
    this.chestField = new DropField();
    this.chestFloor = -1;
    this.chestCenter = null;
    this.chestOpenedFloor = -1;
    this.migrateChestState();
    this.campaign.on(CAMPAIGN_EVENTS.ROUND_START, (p) => this.onRoundStart(p));
    this.campaign.on(CAMPAIGN_EVENTS.BOSS_DOOR_OPEN, () => this.onBossDoorOpen());
    this.campaign.on(CAMPAIGN_EVENTS.BOSS_ENTER, (p) => this.onBossEnter(p));
    this.campaign.on(CAMPAIGN_EVENTS.BOSS_HIT, (p) => this.onBossHit(p));
    this.campaign.on(CAMPAIGN_EVENTS.BOSS_DEFEATED, (p) => this.onBossDefeated(p));
    this.campaign.on(CAMPAIGN_EVENTS.BOSS_STUN, (p) => this.onBossStun(p));
    this.campaign.on(CAMPAIGN_EVENTS.BOSS_WAKE, (p) => this.onBossWake(p));
    this.campaign.on(CAMPAIGN_EVENTS.VICTORY, () => {
      this.result = "victory";
      this.clearTransientFx();
    });
    this.campaign.on(CAMPAIGN_EVENTS.FAILED, () => {
      this.result = "failed";
      this.clearTransientFx();
    });
    this.campaign.start();
  }

  clearTransientFx() {
    this.effects = [];
    this.particles = [];
    this.floaters = [];
    this.zones = [];
    this.enemyPools = [];
    this.enemyShots = [];
    this.bossAttacks = [];
    this.bondAnnounce = null;
    this.bondFx = { flash: 0, flashAlpha: 0, edge: 0, edgeMax: 1, edgeAlpha: 0, edgeColor: "#ffd54f", full: 0, burst: null };
    this.burn = { time: 0, dps: 0 };
  }

  validateFxRooms() {
    const room = this.roomInstance;
    const sweep = (list, timeKey) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const e = list[i];
        if (e.room === undefined) e.room = room;
        else if (e.room !== room) {
          list.splice(i, 1);
          continue;
        }
        const life = e.life !== undefined ? e.life : e[timeKey];
        if (life !== undefined && !Number.isFinite(life)) list.splice(i, 1);
      }
    };
    sweep(this.effects, "life");
    sweep(this.zones, "life");
    sweep(this.enemyPools, "life");
    sweep(this.bossAttacks, "t");
    sweep(this.particles, "life");
    sweep(this.floaters, "life");
  }

  get room() {
    return this.campaign.floorRun ? this.campaign.floorRun.room : this.bossArena;
  }

  consumePendingLevels() {
    const v = this.pendingLevels;
    this.pendingLevels = 0;
    return v;
  }

  resetPlayerPos(x, y) {
    this.player.x = x;
    this.player.y = y;
    this.moveInfo = { x, y, vx: 0, vy: 0, rollback: false, radius: this.player.radius, source: "roomReset" };
  }

  onRoundStart(p) {
    const room = this.campaign.floorRun.room;
    this.roomInstance += 1;
    this.clearTransientFx();
    this.resetPlayerPos(room.floor.x + room.floor.w / 2, room.floor.y + room.floor.h / 2);
    this.lastFloor = this.campaign.floorRun.floor;
    this.player.summonUsesLeft = 2;
    this.player.invuln = 0;
    this.projectiles = [];
    this.enemyShots = [];
    this.chestOpenedFloor = -1;
    this.clearChestFlow();
    this.migrateChestState();
    this.enemyPools = [];
    this.bossMinions = [];
    this.summons = [];
    this.comboCount = 0;
    this.comboRewards = {};
    this.comboSpeed = { mul: 1, until: 0 };
    this.bulletTime = { mul: 1, until: 0 };
    this.altarBuff = { mul: 1, until: 0 };
    this.playerSlow = { factor: 1, until: 0 };
    this.floorDamageTaken = 0;
    this.clearCheckedFloor = -1;
    this.roomEvent = null;
    this.shop = null;
    this.chestMonster = null;
    this.chestRerollUsed = false;
    this.pendingTaunt = null;
    if (this.player.characterId === "elf") {
      this.summons.push(makeSummon(this.player, this.skills, this.manager.activeEffects));
      makeFloater(this.floaters, this.player.x, this.player.y - 40, t("summon.ready"), {
        color: "#a5d6a7",
        size: 16,
        life: 1.6,
      });
    }
    this.bossEntity = null;
    makeFloater(this.floaters, this.player.x, this.player.y - 70, p.label, { color: "#90caf9", size: 24, life: 1.8 });
    this.syncSkillEffects();
  }

  onSkillEvent(evt) {
    if (evt.type === "changed") {
      this.syncSkillEffects();
      this.manager.syncSlotBonus();
    }
  }

  syncSkillEffects() {
    const fr = this.campaign.floorRun;
    if (!fr) return;
    const fx = this.skills.activeEffects;
    fr.dropChanceBonus = fx.dropChance || 0;
    fr.dropRerollChance = fx.rerollChance || 0;
  }

  applySlowField() {
    const fx = this.skills.activeEffects;
    if (!fx.slowRadius) return;
    const fr = this.campaign.floorRun;
    if (!fr) return;
    for (const e of fr.enemies) {
      if (!e.alive) continue;
      if (dist2(e, this.player) <= fx.slowRadius * fx.slowRadius) {
        e.slowUntil = this.time + fx.slowDuration;
        e.slowFactor = fx.slowFactor;
      }
    }
  }

  maybeChain(source) {
    const fx = this.skills.activeEffects;
    if (!fx.chainChance || this.combatRng() >= fx.chainChance) return;
    const fr = this.campaign.floorRun;
    if (!fr) return;
    let best = null;
    let bd = fx.chainRadius * fx.chainRadius;
    for (const o of fr.enemies) {
      if (!o.alive || o === source) continue;
      const d2 = dist2(o, source);
      if (d2 < bd) {
        bd = d2;
        best = o;
      }
    }
    if (!best) return;
    const chainLvl = Math.max(1, this.skills.levelOf("chain"));
    const tier = fxTier(chainLvl, best.isBoss || !!best.affix);
    spawnHitSparks(this.particles, source.x, source.y, tier, "#fff176");
    spawnHitSparks(this.particles, best.x, best.y, tier, enemyColor(best));
    if (tier.burst) spawnBurstFx(this.particles, best.x, best.y, tier);
    applyShake(this.game, tier);
    applyHitStop(this.game, tier);
    best.hp -= fx.chainDamage;
    makeFloater(
      this.floaters,
      best.x,
      best.y - (best.radius ?? ENEMY_RADIUS),
      t("floater.damage", { v: fx.chainDamage }),
      { color: "#fff176", size: floaterSize(14, tier, false) }
    );
    if (chainLvl >= 3) {
      playUltimateFloater(this.floaters, "chain", best.x, best.y - (best.radius ?? ENEMY_RADIUS) - 22, this.game);
    }
    if (best.hp <= 0) this.killRecord(best);
  }

  onBossDoorOpen() {
    makeFloater(this.floaters, this.player.x, this.player.y - 70, t("campaign.bossDoorOpen"), {
      color: "#ff5252",
      size: 26,
      life: 2.2,
      vy: -10,
    });
  }

  onBossEnter(p) {
    const room = this.bossArena;
    const fl = room.floor;
    this.roomInstance += 1;
    this.bossInstance += 1;
    this.clearTransientFx();
    this.phaseSkillFired = { 50: false, 25: false };
    this.phase1MaxHp = p.hp;
    this.resetPlayerPos(fl.x + 240, fl.y + fl.h / 2);
    const introDragonId = p.dragonId || DRAGON_ORDER[(p.round - 1) % DRAGON_ORDER.length];
    this.bossIntro = {
      dragon: DRAGON_CONFIG[introDragonId] || DRAGON_CONFIG.ember,
      lines: t(`dragon.${introDragonId}.introLines`),
      index: 0,
      t: 0,
      sweep: -300,
      done: false,
    };
    this.selectBossTaunt(introDragonId);
    this.projectiles = [];
    this.enemyShots = [];
    this.enemyPools = [];
    this.clearChestFlow();
    this.bossDragon = DRAGON_CONFIG[p.dragonId] || dragonForRound(p.round);
    this.bossAttacks = [];
    this.bossMinions = [];
    this.effects = [];
    this.particles = [];
    this.fxPoolCap = (FX_CONFIG.effectsCap && FX_CONFIG.effectsCap[fxQuality()]) || 600;
    this.bossEntity = {
      x: fl.x + fl.w - 260,
      y: fl.y + fl.h / 2,
      hp: p.hp,
      maxHp: p.hp,
      alive: true,
      radius: BOSS_RADIUS,
      speed: ENEMY_TYPES.boss.speed,
      dmg: ENEMY_TYPES.boss.dmg * (roundDifficulty(p.round).dmgMul || 1),
      hitCd: 0,
      isBoss: true,
      dragonId: p.dragonId,
      phase: 1,
      skillCd: 2.5,
      altSkill: 0,
      dmgMul: 1,
      attackCdMul: 1,
      cdMul: 1,
      telegraphMul: 1,
    };
    this.spawnBossMinions();
  }

  onBossStun(p) {
    makeFloater(this.floaters, this.player.x, this.player.y - 80, t("boss.down", { name: t(p.nameKey) }), {
      color: "#ffb300",
      size: 26,
      life: 2.4,
      vy: -8,
    });
    if (this.bossEntity && fxEnabled()) {
      spawnBurst(this.particles, this.bossEntity.x, this.bossEntity.y, "#90a4ae", 24, { speedMax: 160, life: 0.8, rMax: 4 });
    }
  }

  onBossWake(p) {
    const b = this.bossEntity;
    if (b) {
      b.phase = 2;
      const cb = this.campaign.boss;
      if (cb) {
        b.hp = cb.hp;
        b.maxHp = cb.maxHp;
      }
      b.skillCd = 1.0;
      b.altSkill = 0;
      b.wakeT = 0.8;
      this.bossAttacks = [];
    }
    const text = p.forced
      ? t("boss.forceWake", { name: t(p.nameKey) })
      : t("boss.wake", { name: t(p.nameKey) });
    makeFloater(this.floaters, this.player.x, this.player.y - 80, text, {
      color: p.forced ? "#ff7043" : "#ffd54f",
      size: 26,
      life: 2.4,
      vy: -8,
    });
    if (fxEnabled()) {
      spawnBurst(this.particles, this.player.x, this.player.y - 40, "#ffd54f", 18, { speedMax: 180, life: 0.6, rMax: 3 });
      if (this.bossEntity) {
        spawnBurst(this.particles, this.bossEntity.x, this.bossEntity.y, "#ffd54f", 26, { speedMax: 220, life: 0.8, rMax: 4 });
      }
    }
  }

  bossDowned() {
    return !!(this.campaign.boss && this.campaign.boss.state === "stunned");
  }

  bossDebugInfo() {
    const cb = this.campaign.boss;
    if (!cb || !this.bossEntity) return null;
    const rc = dragonRoundConfig(this.campaign.round);
    return {
      round: this.campaign.round,
      dragonId: cb.dragonId,
      dmgMul: this.bossEntity.dmgMul || 1,
      rateMul: rc.rateMul || 1,
      densityMul: rc.densityMul || 1,
      phase50: this.phaseSkillFired[50] ? "Y" : "N",
      phase25: this.phaseSkillFired[25] ? "Y" : "N",
      telegraphFloor: TELEGRAPH_FLOOR,
    };
  }

  spawnBossMinions() {
    const cfg = bossAssistConfig(this.campaign.round);
    const pool = THEME_MONSTERS[this.lastTheme] || THEME_MONSTERS.grassland;
    const kinds = Object.keys(pool);
    const floorMul = FLOOR_ENEMY_CONFIG.floors[5];
    const diff = roundDifficulty(this.campaign.round);
    const bx = this.bossEntity.x;
    const by = this.bossEntity.y;
    const total = cfg.minions + cfg.giants;
    for (let i = 0; i < total; i++) {
      const isGiant = i >= cfg.minions;
      const kind = kinds[Math.floor(this.combatRng() * kinds.length)];
      const def = pool[kind];
      const ang = (i / Math.max(1, total)) * Math.PI * 2;
      const ring = isGiant ? 230 : 150;
      const sizeMul = isGiant ? GIANT_CONFIG.sizeMin + this.combatRng() * (GIANT_CONFIG.sizeMax - GIANT_CONFIG.sizeMin) : 1;
      const gm = (isGiant && cfg.giantStatMul) || { hp: 1, dmg: 1, speed: 1 };
      const hp = def.hp * floorMul.hpMul * diff.hpMul * (isGiant ? gm.hp : 1);
      let funAffix = null;
      let funAffix2 = null;
      if (isGiant) {
        funAffix = rollFunAffix(this.combatRng);
        let second = rollFunAffix(this.combatRng);
        if (second === funAffix) second = rollFunAffix(this.combatRng);
        funAffix2 = second === funAffix ? null : second;
      }
      const affixDef = funAffix ? MONSTER_AFFIX_POOL.pool[funAffix] : null;
      const affixDef2 = funAffix2 ? MONSTER_AFFIX_POOL.pool[funAffix2] : null;
      const speedMul = (affixDef && affixDef.speedMul ? affixDef.speedMul : 1) * (affixDef2 && affixDef2.speedMul ? affixDef2.speedMul : 1);
      this.bossMinions.push({
        id: 900000 + i,
        x: bx + Math.cos(ang) * ring,
        y: by + Math.sin(ang) * ring,
        hp,
        maxHp: hp,
        speed: def.speed * floorMul.speedMul * diff.speedMul * (isGiant ? gm.speed : 1) * speedMul,
        dmg: def.dmg * floorMul.dmgMul * diff.dmgMul * (isGiant ? gm.dmg : 1),
        kind,
        affix: null,
        funAffix,
        funAffix2,
        giant: isGiant,
        giantSkill: isGiant ? GIANT_CONFIG.skillByKind[kind] || "chargeSmash" : null,
        skillCdMul: 1,
        sizeMul,
        radius: isGiant ? ENEMY_RADIUS * sizeMul : undefined,
        alive: true,
      });
    }
  }

  onBossHit(p) {
    if (this.bossEntity) {
      this.bossEntity.hp = p.hp;
      this.bossEntity.maxHp = p.maxHp;
    }
  }

  onBossDefeated(p) {
    const bx = this.bossEntity ? this.bossEntity.x : this.player.x;
    const by = this.bossEntity ? this.bossEntity.y : this.player.y;
    if (this.bossEntity) this.bossEntity.alive = false;
    this.manager.syncFromSlots();
    this.lastFightLabel = p.fightLabel;
    if (!this.ach.firstDragon) this.unlockAchievement("firstDragon");
    spawnParticles(this.particles, bx, by, "#ab47bc", 24);
    makeFloater(this.floaters, this.player.x, this.player.y - 60, p.fightLabel, { color: "#ffd54f", size: 28, life: 2.2 });
    for (const d of p.drops) {
      if (d.pickedUp) {
        makeFloater(this.floaters, this.player.x, this.player.y - 40, d.display, { color: "#c5e1a5", size: 16, life: 2.2 });
      }
    }
    if (this.campaign.bossDrops) {
      for (const d of this.campaign.bossDrops.drops) {
        const ox = (this.combatRng() - 0.5) * 80;
        const oy = (this.combatRng() - 0.5) * 80;
        const pt = resolveDropPoint(this.bossArena, bx + ox, by + oy, this.combatRng);
        d.x = pt.x;
        d.y = pt.y;
      }
    }
    this.manager.syncFromSlots();
    const skillId = bossSkillDropForRound(p.round);
    if (skillId) this.grantBossSkillDrop(skillId);
  }

  grantBossSkillDrop(skillId) {
    const res = this.skills.grantBossSkill(skillId);
    const name = t(`skill.${skillId}.name`);
    if (res.status === "unlocked") {
      makeFloater(this.floaters, this.player.x, this.player.y - 64, t("skill.bossUnlock", { name }), {
        color: "#ffd54f",
        size: 22,
        life: 2.2,
      });
      if (fxEnabled()) {
        spawnBurst(this.particles, this.player.x, this.player.y - 20, "#ffd54f", fxParticleCount(16), {
          speedMax: 180,
          life: 0.7,
          rMax: 3.5,
        });
      }
      sfx("levelup");
      return;
    }
    const spec = skillGainFloaterSpec(res);
    if (spec) {
      makeFloater(this.floaters, this.player.x, this.player.y - 64, spec.text, {
        color: spec.color,
        size: 18,
        life: 1.8,
      });
    }
  }

  onEquipmentEvent(evt) {
    if (evt.type === "bondActivate") this.playBondActivate(evt);
    else if (evt.type === "bondDeactivate") this.playBondBreak(evt);
  }

  thresholdResonance(seriesId, threshold) {
    const def = SERIES[seriesId];
    if (!def) return null;
    const i = def.thresholds.findIndex((th) => th.count === threshold);
    const key = `series.${seriesId}.resonance${i === -1 ? 1 : i + 1}`;
    const res = t(key);
    return res === key ? null : res;
  }

  bondTierFor(seriesId) {
    const def = SERIES[seriesId];
    return def && BOND_FX.tiers[def.tier] ? BOND_FX.tiers[def.tier] : BOND_FX.tiers.common;
  }

  playBondActivate(evt) {
    const tier = this.bondTierFor(evt.seriesId);
    if (evt.held >= ACHIEVEMENT_CONFIG.bondFourCount && !this.ach.bondFour) this.unlockAchievement("bondFour");
    const setName = t(`series.${evt.seriesId}.name`);
    const res = this.thresholdResonance(evt.seriesId, evt.threshold);
    const text = res
      ? t("bond.announce", { set: setName, res })
      : t("bond.announcePlain", { set: setName, held: evt.held, need: evt.threshold });
    this.bondAnnounce = {
      text,
      life: BOND_FX.announceLife,
      maxLife: BOND_FX.announceLife,
      size: tier.announceSize + 10,
      color: tier.color,
    };
    makeFloater(this.floaters, this.player.x, this.player.y - 78, text, {
      color: "#ffd54f",
      size: tier.announceSize,
      life: BOND_FX.announceLife,
      vy: -16,
    });
    if (!fxEnabled()) return;
    spawnBurst(this.particles, this.player.x, this.player.y, tier.color, fxParticleCount(tier.particles), {
      speedMax: 60 + tier.auraRadius * 2.2,
      life: tier.ringLife * 0.7,
      rMax: 3.5,
    });
    this.effects.push({ kind: "bondRing", x: this.player.x, y: this.player.y, radius: tier.auraRadius, life: tier.ringLife, maxLife: tier.ringLife, color: tier.color });
    const def = SERIES[evt.seriesId];
    const isTop = def && def.thresholds.length > 0 && evt.threshold === def.thresholds[def.thresholds.length - 1].count;
    if (isTop && def.topFx) {
      this.effects.push({ kind: "bondDragon", life: 1.8, maxLife: 1.8, color: tier.color });
    }
    this.bondFx.burst = { tierKey: SERIES[evt.seriesId] ? SERIES[evt.seriesId].tier : "common", color: tier.color, radius: tier.auraRadius, timer: tier.ringLife, maxTimer: tier.ringLife };
    applyShake(this.game, tier);
    this.bondFx.flash = BOND_FX.flashTime;
    this.bondFx.flashAlpha = tier.flash;
    this.bondFx.edge = tier.edgeTime;
    this.bondFx.edgeMax = tier.edgeTime;
    this.bondFx.edgeAlpha = tier.edge;
    this.bondFx.edgeColor = tier.color;
    if (tier.fullScreen) this.bondFx.full = BOND_FX.fullTime;
    sfx(tier.sfx);
  }

  playBondBreak(evt) {
    const tier = this.bondTierFor(evt.seriesId);
    makeFloater(this.floaters, this.player.x, this.player.y - 64, t("bond.deactivated", { set: t(`series.${evt.seriesId}.name`) }), { color: "#ef9a9a", size: 18, life: 1.8 });
    if (!fxEnabled()) return;
    spawnBurst(this.particles, this.player.x, this.player.y, BOND_FX.break.color, fxParticleCount(BOND_FX.break.particles), { speedMax: 70, life: BOND_FX.break.ringLife * 0.8, rMax: 2.5 });
    this.effects.push({ kind: "bondBreakRing", x: this.player.x, y: this.player.y, radius: tier.auraRadius, life: BOND_FX.break.ringLife, maxLife: BOND_FX.break.ringLife, color: BOND_FX.break.color });
    sfx(BOND_FX.break.sfx);
  }

  updateBondFx(dt) {
    const b = this.bondFx;
    b.flash = Math.max(0, b.flash - dt);
    b.edge = Math.max(0, b.edge - dt);
    b.full = Math.max(0, b.full - dt);
    if (this.bondAnnounce) {
      this.bondAnnounce.life -= dt;
      if (this.bondAnnounce.life <= 0) this.bondAnnounce = null;
    }
    if (b.burst) {
      b.burst.timer -= dt;
      if (b.burst.timer <= 0) b.burst = null;
    }
  }

  drawBondAura(ctx) {
    if (!fxEnabled()) return;
    const st = this.manager.bondState();
    for (const [, s] of Object.entries(st)) {
      if (!s.activeThresholds.length) continue;
      const tier = BOND_FX.tiers[s.tier] || BOND_FX.tiers.common;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * BOND_FX.auraPulse);
      const px = this.camera.sx(this.player.x);
      const py = this.camera.sy(this.player.y);
      ctx.globalAlpha = 0.22 + 0.18 * pulse;
      ctx.strokeStyle = tier.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(px, py + this.player.radius + 6, tier.auraRadius, tier.auraRadius * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      const n = fxParticleCount(tier.orbit);
      ctx.fillStyle = tier.color;
      for (let i = 0; i < n; i++) {
        const ang = this.time * 1.6 + (i * Math.PI * 2) / n;
        const r = tier.auraRadius + 8 + Math.sin(this.time * 2.4 + i) * 4;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.arc(px + Math.cos(ang) * r, py + Math.sin(ang) * r * 0.5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 0.45 + 0.3 * pulse;
      const wx = this.player.x + Math.cos(this.player.facing) * (this.player.radius + 10);
      const wy = this.player.y + Math.sin(this.player.facing) * (this.player.radius + 10);
      ctx.beginPath();
      ctx.arc(this.camera.sx(wx), this.camera.sy(wy), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  drawBondAnnounce(ctx) {
    const a = this.bondAnnounce;
    if (!a) return;
    const k = a.life / a.maxLife;
    const alpha = k > 0.85 ? (1 - k) / 0.15 : k < 0.3 ? k / 0.3 : 1;
    ctx.globalAlpha = 0.9 * alpha;
    ctx.fillStyle = "rgba(8,10,16,0.6)";
    ctx.fillRect(0, 196, VIEW_W, 96);
    ctx.fillStyle = a.color;
    ctx.font = `bold ${a.size}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(a.text, VIEW_W / 2, 244);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.globalAlpha = 1;
  }

  drawBondScreenFx(ctx) {
    if (!fxEnabled()) return;
    const b = this.bondFx;
    if (b.edge > 0 && b.edgeMax > 0) {
      const k = b.edge / b.edgeMax;
      ctx.globalAlpha = b.edgeAlpha * k * 0.8;
      ctx.strokeStyle = b.edgeColor;
      ctx.lineWidth = 30;
      ctx.strokeRect(15, 15, VIEW_W - 30, VIEW_H - 30);
      ctx.globalAlpha = 1;
    }
    if (b.flash > 0) {
      const k = b.flash / BOND_FX.flashTime;
      ctx.globalAlpha = (b.flashAlpha || 0.2) * k;
      ctx.fillStyle = "#ffd54f";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.globalAlpha = 1;
    }
    if (b.full > 0) {
      const k = b.full / BOND_FX.fullTime;
      ctx.globalAlpha = 0.22 * k;
      ctx.fillStyle = b.edgeColor || "#ffb300";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.globalAlpha = 1;
    }
  }

  get introActive() {
    return !!this.bossIntro && !this.bossIntro.done;
  }

  updateIntro(dt) {
    const intro = this.bossIntro;
    if (!intro || intro.done) return;
    const per = BOSS_INTRO_CONFIG.perLine;
    if (Input.pointer.clicked) {
      Input.pointer.clicked = false;
      intro.t = per;
    } else if (Input.consumeConfirm() || Input.consumeCancel() || Input.consumeDigit() >= 1) {
      intro.t = per;
    }
    intro.t += dt;
    intro.sweep += BOSS_INTRO_CONFIG.sweepSpeed * dt;
    if (intro.t >= per) {
      intro.t = 0;
      intro.index += 1;
      if (intro.index >= intro.lines.length) {
        intro.done = true;
        this.bossIntro = null;
        this.fireBossTaunt();
      }
    }
  }

  drawBossIntro(ctx) {
    const intro = this.bossIntro;
    if (!intro || intro.done) return;
    const cfg = BOSS_INTRO_CONFIG;
    ctx.fillStyle = `rgba(0,0,0,${cfg.dimAlpha})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = intro.dragon.colors.body;
    ctx.beginPath();
    ctx.ellipse(intro.sweep, VIEW_H * 0.4, 180, 60, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.ellipse(intro.sweep - 130, VIEW_H * 0.46, 120, 42, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    const line = intro.lines[intro.index];
    if (line) {
      const fade = Math.min(1, intro.t / 0.25, (cfg.perLine - intro.t) / 0.25);
      ctx.globalAlpha = Math.max(0, Math.min(1, fade));
      ctx.fillStyle = intro.dragon.colors.accent;
      ctx.font = `bold ${cfg.fontSize}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(line, VIEW_W / 2, cfg.y);
      ctx.globalAlpha = 1;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
    }
    ctx.fillStyle = "#90a4ae";
    ctx.font = `13px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(t("boss.introHint"), VIEW_W / 2, VIEW_H - 60);
    ctx.textAlign = "left";
  }

  update(dt) {
    if (this.result) return;
    const cbBoss = this.campaign.boss;
    if (cbBoss && cbBoss.state === "stunned") {
      this.campaign.tickStun(dt);
    }
    if (this.introActive) {
      this.updateIntro(dt);
      this.player.updateHitFeedback(dt);
      return;
    }
    if (this.game.skillUnequip != null) {
      this.player.updateHitFeedback(dt);
      updateFloaters(this.floaters, dt);
      updateParticles(this.particles, dt);
      this.updateEffects(dt);
      return;
    }
    if (this.game.hitStop > 0) {
      this.player.updateHitFeedback(dt);
      updateFloaters(this.floaters, dt);
      updateParticles(this.particles, dt);
      this.updateEffects(dt);
      const st = this.campaign.state;
      if (st === "floors") this.updateBranchConfirm();
      else if (st === "bossDoor") this.updateBossDoorConfirm();
      else if (st === "roundEnd") this.updateRoundEndConfirm();
      this.updateUi();
      return;
    }
    if (this.replacePanel) {
      this.updateReplacePanel();
      this.player.updateHitFeedback(dt);
      updateFloaters(this.floaters, dt);
      updateParticles(this.particles, dt);
      this.updateEffects(dt);
      return;
    }
    if (this.confirmTarget) {
      this.updateUi();
      this.player.updateHitFeedback(dt);
      updateFloaters(this.floaters, dt);
      updateParticles(this.particles, dt);
      this.updateEffects(dt);
      return;
    }
    if (this.pickupConfirm) {
      this.updatePickupConfirm();
      this.player.updateHitFeedback(dt);
      updateFloaters(this.floaters, dt);
      updateParticles(this.particles, dt);
      this.updateEffects(dt);
      return;
    }
    if (this.skillEquipPrompt) {
      this.updateSkillEquipPrompt();
      this.player.updateHitFeedback(dt);
      updateFloaters(this.floaters, dt);
      updateParticles(this.particles, dt);
      this.updateEffects(dt);
      return;
    }
    this.updateShop();
    this.time += dt;
    this.updateCombatState(dt);
    if (Input.pointer.clicked && this.light.chatToggleHit(Input.pointer.x, Input.pointer.y)) {
      this.light.toggleChat();
      Input.pointer.clicked = false;
    }
    this.updateComboState(dt);
    this.light.update(dt);
    this.updateChatAmbient(dt);
    this.campaign.addElapsed(dt);
    const st = this.campaign.state;
    this.updatePlayer(dt);
    this.updateBurn(dt);
    if (st === "floors") {
      this.updateEnemies(dt);
      this.updateEnemyShots(dt);
      this.updatePools(dt);
      this.updateCharacterSystems(dt);
      updateSkillEffects(this.skillHost(), dt);
      updateChainQueue(this.skillHost(), dt);
      this.updateWeapons(dt);
      this.updateProjectiles(dt);
      this.updateDrops(dt);
      this.updateChest();
      this.updateRoomEventFlow(dt);
      this.checkFloorCleared();
      this.updateBranchConfirm();
      if (this.campaign.floorRun && this.lastFloor !== this.campaign.floorRun.floor) {
        this.lastFloor = this.campaign.floorRun.floor;
        this.roomInstance += 1;
        this.clearTransientFx();
        this.player.summonUsesLeft = 2;
        this.floorDamageTaken = 0;
        this.clearCheckedFloor = -1;
        this.roomEvent = null;
        this.shop = null;
        this.chestMonster = null;
        this.chestRerollUsed = false;
        this.comboCount = 0;
        this.comboRewards = {};
        const fl = this.campaign.floorRun.room.floor;
        this.resetPlayerPos(fl.x + fl.w / 2, fl.y + fl.h / 2);
      }
    } else if (st === "bossDoor") {
      this.updatePools(dt);
      this.updateDrops(dt);
      this.updateChest();
      this.checkFloorCleared();
      this.updateBossDoorConfirm();
    } else if (st === "boss") {
      this.updateEnemies(dt);
      this.updateEnemyShots(dt);
      this.updatePools(dt);
      this.updateCharacterSystems(dt);
      updateSkillEffects(this.skillHost(), dt);
      updateChainQueue(this.skillHost(), dt);
      this.updateBoss(dt);
      this.updateWeapons(dt);
      this.updateProjectiles(dt);
      this.updateDrops(dt);
    } else if (st === "roundEnd") {
      this.updateDrops(dt);
      this.updateRoundEndConfirm();
    }
    this.updateUi();
    updateFloaters(this.floaters, dt);
    updateParticles(this.particles, dt);
    this.updateEffects(dt);
    this.updateBondFx(dt);
    this.validateFxRooms();
  }

  screenToWorld(px, py) {
    return { x: px + this.camera.x - VIEW_W / 2, y: py + this.camera.y - VIEW_H / 2 };
  }

  movePlayer(dx, dy, dt, source) {
    const p = this.player;
    const room = this.room;
    const fr = this.campaign.floorRun;
    const doorOpen = fr ? fr.door.isOpen() : false;
    const obsRoom = this.obstacleRoom();
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / Math.max(6, p.radius * 0.7)));
    let x = p.x;
    let y = p.y;
    let rollback = false;
    for (let i = 0; i < steps; i++) {
      const tx = x + dx / steps;
      const ty = y + dy / steps;
      if (isWalkable(room, tx, y, p.radius, doorOpen) && !obstacleAt(obsRoom, tx, y, p.radius)) x = tx;
      else rollback = true;
      if (isWalkable(room, x, ty, p.radius, doorOpen) && !obstacleAt(obsRoom, x, ty, p.radius)) y = ty;
      else rollback = true;
    }
    p.x = x;
    p.y = y;
    this.moveInfo = { x, y, vx: dt > 0 ? dx / dt : 0, vy: dt > 0 ? dy / dt : 0, rollback, source };
  }

  updatePlayer(dt) {
    const move = InputChannels.move();
    const room = this.room;
    const fr = this.campaign.floorRun;
    const doorOpen = fr ? fr.door.isOpen() : false;
    const obsRoom = this.obstacleRoom();
    const frostMul = this.time < this.playerSlow.until ? this.playerSlow.factor : 1;
    const speed =
      this.player.stats.speed *
      slowFactorAt(obsRoom, this.player.x, this.player.y, this.player.radius) *
      this.comboSpeedMul() *
      frostMul;
    if (move.x || move.y) {
      this.movePlayer(move.x * speed * dt, move.y * speed * dt, dt, "input");
    } else {
      this.moveInfo = {
        x: this.player.x,
        y: this.player.y,
        vx: 0,
        vy: 0,
        rollback: false,
        radius: this.player.radius,
        source: this.moveInfo ? this.moveInfo.source : "idle",
      };
    }
    if (move.x || move.y) {
      this.player.facing = Math.atan2(move.y, move.x);
      this.player.moving = true;
      this.player.walkPhase += dt * PLAYER_ART.walkSpeed;
    } else {
      this.player.moving = false;
    }
    this.player.attackAnim = Math.max(0, this.player.attackAnim - dt);
    this.player.animTime += dt;
    this.player.invuln = Math.max(0, this.player.invuln - dt);
    this.player.updateHitFeedback(dt);
    const c = clampCamera(this.player.x, this.player.y, room, VIEW_W, VIEW_H);
    this.camera.x = c.x;
    this.camera.y = c.y;
  }

  updateEnemies(dt) {
    const fr = this.campaign.floorRun;
    const list = fr ? fr.enemies : this.bossMinions;
    if (!list || list.length === 0) return;
    for (const e of list) {
      if (!e.alive) continue;
      if (e.chestMonster) {
        const mdx = this.player.x - e.x;
        const mdy = this.player.y - e.y;
        const md = Math.hypot(mdx, mdy) || 1;
        e.x += (mdx / md) * e.speed * dt;
        e.y += (mdy / md) * e.speed * dt;
        continue;
      }
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.burnUntil !== undefined && this.time < e.burnUntil) {
        e.hp -= e.burnDps * dt;
        if (e.hp <= 0) {
          this.killRecord(e);
          continue;
        }
      }
      if (e.stunUntil !== undefined && this.time < e.stunUntil) continue;
      if (e.radius === undefined) e.radius = ENEMY_RADIUS;
      if (e.hitCd === undefined) e.hitCd = 0;
      if (e.giant && e.giantSkill) {
        const sk = GIANT_CONFIG.skills[e.giantSkill];
        e.skillCd = Math.max(0, (e.skillCd ?? 1.2) - dt);
        if (e.shield > 0) e.shield -= dt;
        if (e.swindup === undefined) {
          e.swindup = 0;
          e.skillPending = false;
        }
        if (e.swindup > 0) {
          e.swindup -= dt;
          if (e.swindup <= 0) {
            e.swindup = 0;
            if (e.skillPending) {
              e.skillPending = false;
              this.applyGiantSkill(e, sk);
            }
          }
        } else if (e.skillCd <= 0 && Math.hypot(this.player.x - e.x, this.player.y - e.y) < 480) {
          e.swindup = sk.windup;
          e.skillPending = true;
          e.skillCd = safeLife(sk.cooldown * (e.skillCdMul || 1), sk.cooldown);
          makeFloater(this.floaters, e.x, e.y - e.radius - 20, t(`giant.skill.${e.giantSkill}.name`), {
            color: sk.color,
            size: 16,
            life: 1.2,
          });
        }
      }
      const dx = this.player.x - e.x;
      const dy = this.player.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const slowed = e.slowUntil !== undefined && this.time < e.slowUntil;
      let sp = (slowed ? e.speed * e.slowFactor : e.speed) * slowFactorAt(this.obstacleRoom(), e.x, e.y, e.radius) * this.bulletTimeMul();
      const type = monsterDef(e.kind);
      const behavior = type ? type.behavior : "melee";
      const swayAmp =
        type && type.sway
          ? Math.sin(this.time * ((type.art && type.art.anim) || 8) + (e.id || 0)) * 0.45
          : 0;

      if (e.windup > 0) {
        e.windup = Math.max(0, e.windup - dt);
        if (e.windup <= 0) this.finishEnemyWindup(e, behavior);
        e.hitCd = Math.max(0, e.hitCd - dt);
        continue;
      }

      if (behavior === "melee") {
        if (
          e.hitCd <= 0 &&
          this.player.invuln <= 0 &&
          d < e.radius + this.player.radius + ENEMY_FX.windup.reachBonus
        ) {
          e.windup = ENEMY_FX.windup.melee;
          e.windupMax = e.windup;
          e.windupKind = "melee";
        } else {
          e.x += ((dx / d) - (dy / d) * swayAmp) * sp * dt;
          e.y += ((dy / d) + (dx / d) * swayAmp) * sp * dt;
        }
      } else if (behavior === "charge") {
        const cc = type.charge;
        e.chargeCd = Math.max(0, (e.chargeCd === undefined ? cc.cooldown * 0.5 : e.chargeCd) - dt);
        e.charging = Math.max(0, (e.charging || 0) - dt);
        if (e.charging <= 0 && e.chargeCd <= 0 && d < cc.triggerRange) {
          e.windup = ENEMY_FX.windup.charge;
          e.windupMax = e.windup;
          e.windupKind = "charge";
          e.chargeCd = cc.cooldown;
        } else if (e.charging > 0) {
          e.x += (dx / d) * sp * (cc.speedMul || 1) * dt;
          e.y += (dy / d) * sp * (cc.speedMul || 1) * dt;
        } else {
          e.x += ((dx / d) - (dy / d) * swayAmp) * sp * dt;
          e.y += ((dy / d) + (dx / d) * swayAmp) * sp * dt;
        }
      } else if (behavior === "ranged") {
        const rc = type.ranged;
        let mx = dx / d;
        let my = dy / d;
        if (d < rc.keepDistance * 0.55) {
          mx = -mx;
          my = -my;
        } else if (d <= rc.keepDistance) {
          mx = 0;
          my = 0;
        }
        if (!type.hover) {
          e.x += mx * sp * dt;
          e.y += my * sp * dt;
        }
        e.fireCd = Math.max(0, (e.fireCd === undefined ? rc.cooldown * 0.6 : e.fireCd) - dt);
        if (e.fireCd <= 0 && d < rc.range) {
          e.fireCd = rc.cooldown;
          e.windup = ENEMY_FX.windup.ranged;
          e.windupMax = e.windup;
          e.windupKind = "ranged";
        }
      } else {
        e.x += (dx / d) * sp * dt;
        e.y += (dy / d) * sp * dt;
      }

      const obstacles = this.obstacleRoom().obstacles || [];
      for (const o of obstacles) {
        if (!o.alive || o.kind === "semi") continue;
        const push = pushOutCircleRect(e.x, e.y, e.radius, obstacleRect(o));
        if (push) {
          e.x += push.x;
          e.y += push.y;
        }
      }

      if (behavior !== "melee") {
        e.hitCd = Math.max(0, e.hitCd - dt);
        if (e.hitCd <= 0 && this.player.invuln <= 0 && d < e.radius + this.player.radius) {
          e.hitCd = 0.8;
          this.damagePlayer(e.dmg, e);
          if (e.affix === "burn") this.applyBurn();
        }
      }
    }
  }

  finishEnemyWindup(e, behavior) {
    e.windupKind = null;
    if (behavior === "ranged") {
      this.fireEnemyShot(e);
      return;
    }
    if (behavior === "charge") {
      const type = monsterDef(e.kind);
      const cc = type && type.charge ? type.charge : null;
      if (cc) e.charging = cc.duration;
      return;
    }
    const d2 = Math.hypot(this.player.x - e.x, this.player.y - e.y) || 1;
    if (d2 < e.radius + this.player.radius + ENEMY_FX.windup.strikeGrace && this.player.invuln <= 0) {
      e.hitCd = 0.8;
      this.damagePlayer(e.dmg, e);
      if (e.affix === "burn") this.applyBurn();
    } else {
      e.hitCd = ENEMY_FX.windup.whiffCd;
    }
  }

  fireEnemyShot(e) {
    const type = monsterDef(e.kind);
    const rc = type && type.ranged ? type.ranged : null;
    if (!rc) return;
    const dx = this.player.x - e.x;
    const dy = this.player.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const elite = !!e.affix;
    this.enemyShots.push({
      x: e.x,
      y: e.y,
      vx: (dx / d) * rc.projectileSpeed,
      vy: (dy / d) * rc.projectileSpeed,
      speed: rc.projectileSpeed,
      dmg: rc.damage,
      r: rc.radius * (elite ? ENEMY_FX.elite.projectileMul : 1),
      color: elite ? ENEMY_FX.elite.projectileColor : rc.color,
      shape: elite ? "ring" : rc.shape || null,
      homing: rc.homing ? rc.homing.turn : 0,
      poison: rc.poison || null,
      life: rc.range / rc.projectileSpeed + 0.5,
      fxLevel: elite ? 3 : 2,
      source: e,
      alive: true,
    });
    if (fxEnabled()) {
      const mColor = elite ? ENEMY_FX.elite.projectileColor : ENEMY_FX.ranged.muzzleColor;
      this.effects.push({
        kind: "muzzle",
        x: e.x,
        y: e.y,
        life: ENEMY_FX.ranged.muzzleTime,
        maxLife: ENEMY_FX.ranged.muzzleTime,
        color: mColor,
        radius: rc.radius * 2.4,
      });
      spawnBurst(this.particles, e.x, e.y, mColor, fxParticleCount(ENEMY_FX.ranged.muzzleSparks), {
        speedMax: 90,
        life: 0.22,
        rMax: 2,
      });
    }
    sfx("shoot");
  }

  updateEnemyShots(dt) {
    const obstacles = this.obstacleRoom().obstacles || [];
    for (const s of this.enemyShots) {
      if (!s.alive) continue;
      if (s.homing) {
        const dx = this.player.x - s.x;
        const dy = this.player.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        const turn = Math.min(1, s.homing * dt);
        s.vx += ((dx / d) * s.speed - s.vx) * turn;
        s.vy += ((dy / d) * s.speed - s.vy) * turn;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) {
        s.alive = false;
        if (s.poison) this.spawnPoisonPool(s.x, s.y, s.poison, s.color);
        continue;
      }
      let blocked = false;
      for (const o of obstacles) {
        if (!o.alive || o.kind === "semi") continue;
        if (circleRectHit(s.x, s.y, s.r, obstacleRect(o))) {
          s.alive = false;
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      const rr = s.r + this.player.radius;
      if (dist2(s, this.player) < rr * rr) {
        s.alive = false;
        if (s.poison) this.spawnPoisonPool(s.x, s.y, s.poison, s.color);
        if (this.player.invuln <= 0) this.damagePlayer(s.dmg, s.source);
      }
    }
    compact(this.enemyShots);
  }

  isFilteredDrop(d) {
    const threshold = (this.game && this.game.groundFilter) || "all";
    const rank = groundFilterRank(threshold);
    if (rank <= 0) return false;
    const eq = equipmentById(d.equipmentId);
    if (!eq) return false;
    if ((GROUND_FILTER_RANK[eq.quality] ?? 0) >= rank) return false;
    if ((d.cd ?? 0) > 0) return false;
    if (this.pickupConfirm && this.pickupConfirm.dropId === d.id) return false;
    return true;
  }

  spawnPoisonPool(x, y, poison, color) {
    const life = safeLife(poison.life, 4);
    this.enemyPools.push({
      x,
      y,
      radius: poison.radius || 40,
      dps: poison.dps || 3,
      life,
      maxLife: life,
      color: color || "#9ccc65",
    });
  }

  updatePools(dt) {
    for (let i = this.enemyPools.length - 1; i >= 0; i--) {
      const pool = this.enemyPools[i];
      pool.life -= dt;
      if (pool.life <= 0) {
        this.enemyPools.splice(i, 1);
        continue;
      }
      const dx = this.player.x - pool.x;
      const dy = this.player.y - pool.y;
      if (dx * dx + dy * dy <= pool.radius * pool.radius && this.player.hp > 0) {
        this.player.hp = Math.max(0, this.player.hp - pool.dps * dt);
        this.floorDamageTaken += pool.dps * dt;
        this.campaign.setPlayerHp(this.player.hp);
        if (fxEnabled() && Math.random() < dt * 4) {
          spawnParticles(this.particles, this.player.x, this.player.y - 8, pool.color, 1);
        }
      }
    }
  }

  updateCharacterSystems(dt) {
    const lockEnded = updateCharacterTimers(this.player, dt);
    if (lockEnded) {
      const w = CHARACTER_SKILL_CONFIG.twinSummon.weakness;
      for (const s of this.summons) s.weak = { time: w.duration, dmgMul: w.dmgMul, speedMul: w.speedMul };
    }
    this.updateSummons(dt);
  }

  updateSummons(dt) {
    if (!this.summons.length) return;
    const fr = this.campaign.floorRun;
    const enemies = fr ? fr.enemies : this.bossMinions;
    const lock = this.player.summonLock;
    const mirror = this.skills.summonMirror(this.manager.activeEffects);
    for (const s of this.summons) s.mirror = mirror;
    const sctx = {
      player: this.player,
      enemies,
      projectiles: this.projectiles,
      particles: this.particles,
      floaters: this.floaters,
      summons: this.summons,
      obstacles: this.obstacleRoom().obstacles || [],
      rng: this.combatRng,
      damageEnemy: (e, dmg, crit, lvl, id) => this.damageEnemyRecord(e, dmg, crit, lvl, id),
      slowEnemy: (e, factor, dur) => {
        e.slowUntil = this.time + dur;
        e.slowFactor = factor;
      },
      lockActive: !!lock,
      lockDmgMul: lock ? lock.dmgMul : 1,
      beastChance: (this.skills.activeEffects.beastLeader || {}).extraChance || 0,
      moonBuff: this.skills.activeEffects.moonBlessing
        ? { time: this.skills.activeEffects.moonBlessing.buffTime, dmgPct: this.skills.activeEffects.moonBlessing.buffDmgPct }
        : null,
      regenMul: this.skills.activeEffects.moonBlessing ? 1 + this.skills.activeEffects.moonBlessing.regenPct / 100 : 1,
      ...summonContext(this.player, this.skills),
    };
    for (const s of this.summons) s.update(dt, sctx);
    this.summons = this.summons.filter((s) => !s.expired);
  }

  skillHost() {
    return {
      player: this.player,
      skills: this.skills,
      enemies: this.combatTargets(),
      projectiles: this.projectiles,
      particles: this.particles,
      floaters: this.floaters,
      effects: this.effects,
      zones: this.zones,
      summons: this.summons,
      rng: this.combatRng,
      time: this.time,
      damageEnemy: (e, dmg, crit, lvl, id) => this.damageEnemyRecord(e, dmg, crit, lvl, id),
      spawnMirror: (life) => this.spawnMirror(life),
      jumpPlayer: (dx, dy) => this.movePlayer(dx, dy, 0.1, "skill"),
      mouseWorld: () => this.screenToWorld(Input.pointer.x, Input.pointer.y),
      isInCombat: () => this.combatActive,
    };
  }

  spawnMirror(life) {
    this.summons.push(
      new Summon({
        x: this.player.x - 40,
        y: this.player.y + 10,
        maxHp: 1,
        speed: 0,
        cooldown: 0.9,
        range: 430,
        projectileSpeed: 480,
        radius: 12,
        color: "#b39ddb",
        downRegen: 0,
        follow: 130,
        hitCd: 0.6,
        life,
        kind: "mirror",
        projectileShape: "circle",
        dmgBase: exclusiveDamage(this.player, this.skills),
      })
    );
  }

  combatTargets() {
    const fr = this.campaign.floorRun;
    const list = fr ? fr.enemies : this.bossMinions;
    const out = list.filter((e) => e.alive);
    if (this.bossEntity && this.bossEntity.alive && !this.bossDowned()) out.push(this.bossEntity);
    return out;
  }

  renderSummons(ctx) {
    for (const s of this.summons) drawSummon(ctx, s, this.camera, this.time);
  }

  applyBurn() {
    const b = ELITE_AFFIXES.burn;
    if (!b) return;
    this.burn.time = b.burnTime;
    this.burn.dps = b.burnDps;
  }

  updateBurn(dt) {
    if (this.burn.time <= 0) return;
    this.burn.time = Math.max(0, this.burn.time - dt);
    if (this.player.hp <= 0) return;
    this.player.hp = Math.max(0, this.player.hp - this.burn.dps * dt);
    this.floorDamageTaken += this.burn.dps * dt;
    this.campaign.setPlayerHp(this.player.hp);
    if (fxEnabled() && Math.random() < dt * 5) spawnParticles(this.particles, this.player.x, this.player.y - 10, "#ff7043", 1);
  }

  applyGiantSkill(e, sk) {
    const p = this.player;
    if (e.giantSkill === "chargeSmash") {
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const hitRange = e.radius + p.radius + ENEMY_FX.windup.strikeGrace;
      if (d <= hitRange) {
        const cap = sk.knockbackCap || sk.knockback;
        this.movePlayer((dx / d) * Math.min(sk.knockback, cap), (dy / d) * Math.min(sk.knockback, cap), 0.1, "knockback");
      }
      applyShake(this.game, fxTier(2, false));
    } else if (e.giantSkill === "slamJump") {
      this.effects.push({ kind: "shockwave", x: e.x, y: e.y, radius: sk.radius, life: 0.5, maxLife: 0.5, color: sk.color });
      const d = Math.hypot(p.x - e.x, p.y - e.y);
      if (d < sk.radius && p.invuln <= 0) this.damagePlayer(e.dmg * 1.2, e);
      applyShake(this.game, fxTier(2, false));
    } else if (e.giantSkill === "summonMinions") {
      const fr = this.campaign.floorRun;
      if (fr) {
        const floorMul = FLOOR_ENEMY_CONFIG.floors[fr.floor] || FLOOR_ENEMY_CONFIG.floors[1];
        for (let i = 0; i < sk.count; i++) {
          const kind = fr.rollEnemyKind(fr.branchEffects);
          const type = monsterDef(kind) || monsterDef("bug");
          const hp = type.hp * floorMul.hpMul * fr.difficultyMul.hpMul * 0.5;
          fr.enemies.push({
            id: fr.nextEnemyId++,
            x: e.x + (i === 0 ? -46 : 46),
            y: e.y,
            hp,
            maxHp: hp,
            speed: type.speed * floorMul.speedMul,
            dmg: type.dmg * floorMul.dmgMul * 0.5,
            kind,
            affix: null,
            alive: true,
          });
        }
        fr.waves.addExtra(sk.count);
      }
    } else if (e.giantSkill === "shieldBody") {
      e.shield = sk.duration;
    } else if (e.giantSkill === "poisonGround") {
      this.spawnPoisonPool(e.x, e.y, { radius: sk.radius, dps: sk.dps, life: sk.duration }, sk.color);
    }
  }

  markCombatAttack() {
    this.combatLastAttack = this.time;
  }

  markCombatHit() {
    this.combatLastHit = this.time;
  }

  combatRemaining() {
    const w = COMBAT_CONFIG.combatWindow;
    return Math.max(0, Math.max(this.combatLastHit, this.combatLastAttack) + w - this.time);
  }

  combatInfo() {
    return { active: this.combatActive, remaining: this.combatRemaining() };
  }

  updateCombatState(dt) {
    const w = COMBAT_CONFIG.combatWindow;
    const active = this.time - this.combatLastHit <= w || this.time - this.combatLastAttack <= w;
    this.combatPickupHintCd = Math.max(0, this.combatPickupHintCd - dt);
    if (active !== this.combatActive) {
      this.combatActive = active;
      if (!active) {
        makeFloater(this.floaters, this.player.x, this.player.y - 60, t("combat.outOfCombat"), {
          color: "#a5d6a7",
          size: 16,
          life: 1.6,
        });
      }
    }
  }

  drawCombatAura(ctx) {
    if (!this.combatActive) return;
    const x = this.camera.sx(this.player.x);
    const y = this.camera.sy(this.player.y);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 5);
    ctx.strokeStyle = "#ff7043";
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.3 + 0.3 * pulse;
    ctx.beginPath();
    ctx.ellipse(
      x,
      y + this.player.radius * 0.75,
      this.player.radius + 9 + pulse * 4,
      (this.player.radius + 9) * 0.42,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  damagePlayer(dmg, attacker) {
    if (this.player.invuln > 0) return;
    this.markCombatHit();
    this.player.invuln = PLAYER.invulnTime;
    let final = computeIncoming(this.manager.activeEffects, dmg);
    if (attacker && attacker.weakenUntil !== undefined && this.time < attacker.weakenUntil) {
      final *= 1 - (attacker.weakenFactor || 0);
    }
    const reduce = this.skills.activeEffects.reduce;
    if (reduce) final *= 1 - reduce;
    onPlayerDamaged(this.skillHost(), final, attacker);
    const applied = this.player.applyDamage(final);
    this.floorDamageTaken += applied;
    if (this.player.hp <= 0 && tryUnbreakable(this.skillHost())) {
      this.campaign.setPlayerHp(this.player.hp);
      return;
    }
    this.campaign.setPlayerHp(this.player.hp);
    if (fxShakeEnabled()) {
      this.game.shake = ENEMY_FX.hit.shake.time;
      this.game.shakeMag = ENEMY_FX.hit.shake.mag;
    }
    this.game.hitGlow = HIT_FEEDBACK.glowTime;
    if (fxEnabled()) {
      spawnBurst(this.particles, this.player.x, this.player.y, ENEMY_FX.hit.color, fxParticleCount(ENEMY_FX.hit.sparks), { speedMax: 170, life: 0.4, rMax: 3 });
      if (attacker && attacker.isBoss) {
        spawnBurst(this.particles, this.player.x, this.player.y, ENEMY_FX.hit.bossColor, fxParticleCount(ENEMY_FX.hit.bossBurst), { speedMax: 240, life: 0.55, rMax: 4 });
      } else if (attacker && attacker.affix) {
        spawnBurst(this.particles, this.player.x, this.player.y, ENEMY_FX.hit.eliteColor, fxParticleCount(ENEMY_FX.hit.eliteBurst), { speedMax: 210, life: 0.5, rMax: 3.5 });
      }
    }
    makeFloater(this.floaters, this.player.x, this.player.y - 30, t("floater.hurt", { v: final }), { color: HIT_COLORS.hurt, size: 18 });
    sfx("hurt");
    if (attacker && attacker.alive && (attacker.funAffix === "frost" || attacker.funAffix2 === "frost")) {
      const fa = MONSTER_AFFIX_POOL.pool.frost;
      if (fa) {
        this.playerSlow = { factor: fa.slowFactor, until: this.time + fa.slowDuration };
        makeFloater(this.floaters, this.player.x, this.player.y - 44, t("enemy.frostSlow"), {
          color: "#81d4fa",
          size: 14,
          life: 1.2,
        });
      }
    }
    this.applySlowField();
    const thorn = this.player.stacks.thorn || 0;
    if (thorn > 0 && attacker && attacker.alive) {
      if (attacker.isBoss) this.campaign.hitBoss(12 * thorn);
      else this.damageEnemyRecord(attacker, 12 * thorn, false);
    }
  }

  damageEnemyRecord(e, dmg, crit, fxLevel = 1, skillId = null) {
    if (!e.alive) return;
    this.markCombatAttack();
    if ((e.funAffix === "shield" || e.funAffix2 === "shield") && !e.shieldUsed) {
      e.shieldUsed = true;
      makeFloater(this.floaters, e.x, e.y - (e.radius ?? ENEMY_RADIUS), t("enemy.shieldBreak"), {
        color: "#4fc3f7",
        size: 15,
        life: 1.2,
      });
      if (fxEnabled()) {
        spawnBurst(this.particles, e.x, e.y, "#4fc3f7", fxParticleCount(10), { speedMax: 150, life: 0.4, rMax: 3 });
      }
      return;
    }
    const reduce = e.affix && ELITE_AFFIXES[e.affix] ? ELITE_AFFIXES[e.affix].damageReduce || 0 : 0;
    let final = reduce > 0 ? Math.max(1, dmg * (1 - reduce)) : dmg;
    if (e.shield > 0) final = Math.max(1, final * 0.2);
    e.hp -= final;
    applyLifesteal(this.player, this.floaters, final);
    if (e.radius === undefined) e.radius = ENEMY_RADIUS;
    const enhanced = e.isBoss || !!e.affix;
    const tier = fxTier(fxLevel, enhanced);
    spawnHitSparks(this.particles, e.x, e.y, tier, enemyColor(e));
    if (crit) spawnCritFlash(this.particles, e.x, e.y);
    if (tier.burst) spawnBurstFx(this.particles, e.x, e.y, tier);
    applyShake(this.game, tier);
    applyHitStop(this.game, tier);
    makeFloater(
      this.floaters,
      e.x,
      e.y - e.radius,
      t(crit ? "floater.crit" : "floater.damage", { v: final }),
      { color: crit ? "#ffb300" : "#ffffff", size: floaterSize(crit ? 20 : 15, tier, crit) }
    );
    if (skillId && fxLevel >= 3) {
      playUltimateFloater(this.floaters, skillId, e.x, e.y - e.radius - 22, this.game);
    }
    if (e.hp <= 0) this.killRecord(e);
    this.maybeChain(e);
  }

  killRecord(e) {
    if (e.chestMonster) {
      this.killChestMonster(e);
      return;
    }
    onKill(this.skillHost(), e);
    const enhanced = e.isBoss || !!e.affix || !!e.funAffix || !!e.funAffix2;
    const n = fxEnabled() ? fxParticleCount(enhanced ? 24 : 8) : 6;
    spawnBurst(this.particles, e.x, e.y, enemyColor(e), n, { speedMax: 210, life: 0.5, rMax: 3.5 });
    sfx("kill");
    const rec = this.campaign.killEnemy(e.id);
    if (!rec) {
      e.alive = false;
      const i = this.bossMinions.indexOf(e);
      if (i >= 0) this.bossMinions.splice(i, 1);
    }
    const blast = this.player.stacks.blast || 0;
    if (blast > 0) {
      spawnParticles(this.particles, e.x, e.y, "#ff7043", 10);
      const fr = this.campaign.floorRun;
      if (fr) {
        for (const other of fr.enemies) {
          if (other.alive && other !== e && dist2(other, e) < 70 * 70) {
            this.damageEnemyRecord(other, 15 * blast, false);
          }
        }
      }
    }
    this.grantKillReward(e);
  }

  grantKillReward(e) {
    let goldGain = GOLD_CONFIG.base;
    if (e.affix || e.funAffix || e.funAffix2) goldGain += GOLD_CONFIG.eliteBonus;
    if (e.giant) goldGain += GOLD_CONFIG.giantBonus;
    this.gold += goldGain;
    if (e.giant && !this.ach.firstGiant) this.unlockAchievement("firstGiant");
    if (e.funAffix === "burn" || e.funAffix2 === "burn") {
      const fz = MONSTER_AFFIX_POOL.pool.burn.fireZone;
      if (fz) this.spawnPoisonPool(e.x, e.y, { radius: fz.radius, dps: fz.dps, life: fz.life }, "#ff7043");
    }
    this.onKillCombo();
  }

  onKillCombo() {
    if (this.comboCount > 0 && this.time - this.comboLastKill > COMBO_CONFIG.window) {
      this.comboCount = 0;
      this.comboRewards = {};
    }
    this.comboCount += 1;
    this.comboLastKill = this.time;
    for (const th of COMBO_CONFIG.thresholds) {
      if (this.comboCount >= th.count && !this.comboRewards[th.reward]) {
        this.comboRewards[th.reward] = true;
        this.applyComboReward(th);
      }
    }
  }

  applyComboReward(th) {
    if (th.reward === "speed") {
      this.comboSpeed = { mul: th.speedMul, until: this.time + th.duration };
      this.light.notify(t("combo.speed"), { color: "#ffd54f" });
    } else if (th.reward === "gold") {
      this.gold += th.amount;
      this.light.notify(t("combo.gold", { v: th.amount }), { color: "#ffd54f" });
      if (fxEnabled()) {
        spawnBurst(this.particles, this.player.x, this.player.y - 50, "#ffd54f", fxParticleCount(18), { speedMax: 130, life: 0.8, rMax: 3 });
      }
    } else if (th.reward === "bulletTime") {
      this.bulletTime = { mul: th.enemySpeedMul, until: this.time + th.duration };
      this.light.notify(t("combo.bulletTime"), { color: "#81d4fa" });
    }
  }

  updateComboState(dt) {
    if (this.comboCount > 0 && this.time - this.comboLastKill > COMBO_CONFIG.window) {
      this.comboCount = 0;
      this.comboRewards = {};
    }
  }

  comboInfo() {
    const remaining = this.comboCount > 0 ? Math.max(0, COMBO_CONFIG.window - (this.time - this.comboLastKill)) : 0;
    return { count: this.comboCount, remaining };
  }

  comboSpeedMul() {
    return this.time < this.comboSpeed.until ? this.comboSpeed.mul : 1;
  }

  bulletTimeMul() {
    return this.time < this.bulletTime.until ? this.bulletTime.mul : 1;
  }

  atkSpeedBuffMul() {
    return this.time < this.altarBuff.until ? this.altarBuff.mul : 1;
  }

  killChestMonster(e) {
    e.alive = false;
    const fr = this.campaign.floorRun;
    if (fr) {
      const i = fr.enemies.indexOf(e);
      if (i >= 0) fr.enemies.splice(i, 1);
    }
    if (this.chestMonster === e) this.chestMonster = null;
    const cfg = ROOM_EVENT_CONFIG.types.chestMonster;
    const ups = addXp(this.player, cfg.xpBonus);
    if (ups > 0) {
      this.pendingLevels += ups;
      const adv = this.skills.syncTalentLevel();
      if (adv && adv.up) {
        makeFloater(this.floaters, this.player.x, this.player.y - 70, t("skill.talentAdvance", { name: t(`skill.${adv.skillId}.name`), level: adv.level }), {
          color: "#81d4fa",
          size: 18,
          life: 1.8,
        });
        if (this.game.announceTalentAdvance) this.game.announceTalentAdvance(adv);
      }
      this.checkTalentAchievement();
    }
    if (fxEnabled()) {
      spawnBurst(this.particles, e.x, e.y, "#aed581", fxParticleCount(16), { speedMax: 180, life: 0.6, rMax: 3.5 });
    }
    sfx("kill");
    this.light.notify(t("event.chestMonsterXp", { v: cfg.xpBonus }), { color: "#aed581" });
    makeFloater(this.floaters, e.x, e.y - 30, t("event.chestMonsterXp", { v: cfg.xpBonus }), {
      color: "#aed581",
      size: 16,
      life: 1.6,
    });
  }

  unlockAchievement(id) {
    if (this.ach[id]) return;
    this.ach[id] = true;
    const text = t(`ach.${id}`);
    this.light.notify(text, { color: "#ffd54f", life: 3.2 });
    makeFloater(this.floaters, this.player.x, this.player.y - 92, text, {
      color: "#ffd54f",
      size: 20,
      life: 2.4,
      vy: -12,
    });
    this.light.say(text);
    sfx("levelup");
  }

  checkTalentAchievement() {
    if (this.player.level >= ACHIEVEMENT_CONFIG.talentLevel && !this.ach.talentFifteen) {
      this.unlockAchievement("talentFifteen");
    }
  }

  nearestTarget(list, p, maxDist) {
    let best = null;
    let bd = maxDist * maxDist;
    for (const e of list) {
      if (!e.alive) continue;
      const d = dist2(e, p);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  applyHit(target, hit, fxLevel = 1, skillId = null) {
    if (target.isBoss) {
      if (this.bossDowned()) return;
      const tier = fxTier(fxLevel, true);
      const b = this.bossEntity;
      if (b) {
        spawnHitSparks(this.particles, b.x, b.y, tier, "#ab47bc");
        if (hit.crit) spawnCritFlash(this.particles, b.x, b.y);
        if (tier.burst) spawnBurstFx(this.particles, b.x, b.y, tier);
        applyShake(this.game, tier);
        applyHitStop(this.game, tier);
        makeFloater(
          this.floaters,
          b.x,
          b.y - b.radius,
          t(hit.crit ? "floater.crit" : "floater.damage", { v: hit.dmg }),
          { color: hit.crit ? "#ffb300" : "#ffffff", size: floaterSize(hit.crit ? 20 : 15, tier, hit.crit) }
        );
        if (skillId && fxLevel >= 3) {
          playUltimateFloater(this.floaters, skillId, b.x, b.y - b.radius - 22, this.game);
        }
      }
      applyLifesteal(this.player, this.floaters, hit.dmg);
      this.campaign.hitBoss(hit.dmg);
    } else {
      this.damageEnemyRecord(target, hit.dmg, hit.crit, fxLevel, skillId);
    }
  }

  updateWeapons(dt) {
    const st = this.campaign.state;
    const p = this.player;
    let targets;
    if (st === "boss") {
      targets = [];
      if (this.bossEntity && this.bossEntity.alive && !this.bossDowned()) targets.push(this.bossEntity);
      for (const m of this.bossMinions) if (m.alive) targets.push(m);
    } else {
      const fr = this.campaign.floorRun;
      targets = fr ? fr.enemies.filter((e) => e.alive) : [];
    }
    if (targets.length === 0) return;
    for (const w of p.weapons) {
      w.timer -= dt;
      if (w.timer > 0) continue;
      const def = w.def;
      const par = def.params;
      if (def.behavior === "aura") {
        w.timer = (par.tick * p.stats.cdMul) / ((p.stats.atkSpeedMul || 1) * this.atkSpeedBuffMul());
        const lvl = fxLevelOf(def);
        const tier = fxTier(lvl, false);
        const obstacles = this.obstacleRoom().obstacles || [];
        let hitAny = false;
        for (const e of targets) {
          const rr = par.radius + (e.radius ?? ENEMY_RADIUS);
          if (dist2(e, p) <= rr * rr) {
            if (this.segmentBlocked(p, e, obstacles)) continue;
            this.applyHit(e, computeAttack(p, this.manager.activeEffects, par.damage, this.combatRng), lvl, def.id);
            hitAny = true;
          }
        }
        for (const o of obstacles) {
          if (!o.alive || o.kind !== "destructible") continue;
          const dx = o.x - p.x;
          const dy = o.y - p.y;
          if (dx * dx + dy * dy <= (par.radius + o.w / 2) * (par.radius + o.w / 2)) this.damageObstacle(o);
        }
        if (hitAny) {
          sfx("hit");
          if (fxEnabled() && tier.pulseLife > 0) {
            this.effects.push({ kind: "pulse", x: p.x, y: p.y, radius: par.radius, life: tier.pulseLife, maxLife: tier.pulseLife, color: tier.glow });
          }
        }
        continue;
      }
      const target = this.nearestTarget(targets, p, def.behavior === "arc" ? par.radius * 1.4 : 900);
      if (!target) continue;
      const windFx = this.skills.activeEffects.windwalker;
      const windMul = 1 / (1 + (windFx ? Math.min(p.windStacks || 0, windFx.maxStacks) * windFx.speedPerStack : 0) / 100);
      w.timer = ((par.cooldown || par.tick) * p.stats.cdMul) / (p.bloodRageSpeedMul || 1) * windMul / ((p.stats.atkSpeedMul || 1) * this.atkSpeedBuffMul());
      p.attackAnim = PLAYER_ART.attackTime;
      const magFx = this.skills.activeEffects.spareMagazine;
      if (magFx && this.combatRng() < magFx.chance) {
        w.timer = 0;
        if (fxEnabled()) {
          makeFloater(this.floaters, p.x, p.y - 30, t("skill.trigger.magazine"), { color: "#a1887f", size: 13, life: 0.8 });
        }
      }
      if (def.behavior === "projectile") {
        const ang0 = Math.atan2(target.y - p.y, target.x - p.x);
        const lvl = fxLevelOf(def);
        spawnMuzzleFx(this.particles, p.x, p.y, fxTier(lvl, false));
        for (let i = 0; i < par.count; i++) {
          const ang = ang0 + (i - (par.count - 1) / 2) * 0.16;
          const hit = computeAttack(p, this.manager.activeEffects, par.damage, this.combatRng);
          this.projectiles.push({
            x: p.x,
            y: p.y,
            vx: Math.cos(ang) * par.speed,
            vy: Math.sin(ang) * par.speed,
            speed: par.speed,
            dmg: hit.dmg,
            crit: hit.crit,
            pierce: par.pierce + (p.nextPierce ? 1 : 0),
            life: 1.6,
            r: 6,
            color: def.color || "#ffd166",
            trail: !!def.trail,
            boomer: false,
            t: 0,
            outTime: 0,
            hit: new Set(),
            alive: true,
            fxLevel: lvl,
            skillId: def.id,
          });
        }
        p.nextPierce = false;
        sfx("shoot");
      } else if (def.behavior === "boomerang") {
        const ang = Math.atan2(target.y - p.y, target.x - p.x);
        const lvl = fxLevelOf(def);
        spawnMuzzleFx(this.particles, p.x, p.y, fxTier(lvl, false));
        const hit = computeAttack(p, this.manager.activeEffects, par.damage, this.combatRng);
        this.projectiles.push({
          x: p.x,
          y: p.y,
          vx: Math.cos(ang) * par.speed,
          vy: Math.sin(ang) * par.speed,
          speed: par.speed,
          dmg: hit.dmg,
          crit: hit.crit,
          pierce: par.pierce,
          life: 4,
          r: 9,
          color: "#4dd0e1",
          boomer: true,
          t: 0,
          outTime: par.range / par.speed,
          hit: new Set(),
          alive: true,
          fxLevel: lvl,
          skillId: def.id,
        });
        sfx("shoot");
      } else if (def.behavior === "arc") {
        const ang = Math.atan2(target.y - p.y, target.x - p.x);
        const lvl = fxLevelOf(def);
        const tier = fxTier(lvl, false);
        const life = fxEnabled() ? tier.slashLife : 0.18;
        this.effects.push({ kind: "slash", x: p.x, y: p.y, ang, radius: par.radius, arc: par.arc, life, maxLife: life, fxLevel: fxEnabled() ? lvl : 1 });
        const obstacles = this.obstacleRoom().obstacles || [];
        for (const e of targets) {
          const rr = par.radius + (e.radius ?? ENEMY_RADIUS);
          if (dist2(e, p) > rr * rr) continue;
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          let diff = a - ang;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) > par.arc / 2) continue;
          if (this.segmentBlocked(p, e, obstacles)) continue;
          this.applyHit(e, computeAttack(p, this.manager.activeEffects, par.damage, this.combatRng), lvl, def.id);
        }
        for (const o of obstacles) {
          if (!o.alive || o.kind !== "destructible") continue;
          const dx = o.x - p.x;
          const dy = o.y - p.y;
          if (dx * dx + dy * dy > (par.radius + o.w / 2) * (par.radius + o.w / 2)) continue;
          const a = Math.atan2(dy, dx);
          let diff = a - ang;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) <= par.arc / 2) this.damageObstacle(o);
        }
        sfx("hit");
      }
    }
  }

  obstacleRoom() {
    return this.campaign.state === "boss" ? this.bossArena : this.room;
  }

  segmentBlocked(a, b, obstacles) {
    for (const o of obstacles) {
      if (!o.alive || o.kind === "semi") continue;
      if (segmentRectHit(a.x, a.y, b.x, b.y, obstacleRect(o))) return true;
    }
    return false;
  }

  damageObstacle(o) {
    if (!o.alive) return;
    this.markCombatAttack();
    o.hp -= 1;
    if (fxEnabled()) {
      spawnBurst(this.particles, o.x, o.y, o.def.color, fxParticleCount(4), { speedMax: 90, life: 0.3, rMax: 2.5 });
    }
    if (o.hp > 0) return;
    o.alive = false;
    makeFloater(this.floaters, o.x, o.y - 24, t("obstacle.broken", { name: t(`obstacle.${o.type}.name`) }), {
      color: "#ffcc80",
      size: 15,
      life: 1.4,
    });
    if (fxEnabled()) {
      spawnBurst(this.particles, o.x, o.y, o.def.hi, fxParticleCount(10), { speedMax: 150, life: 0.5, rMax: 3 });
    }
    sfx("kill");
    const fr = this.campaign.floorRun;
    const field = fr ? fr.drops : this.campaign.bossDrops;
    if (!field) return;
    const floor = fr ? fr.floor : 1;
    const spec = rollEnemyDrop(this.combatRng, fr ? fr.dropChanceBonus : 0, rarityWeightsForFloor(floor), 1, this.player.characterId);
    if (!spec) return;
    const pt = resolveDropPoint(this.room, o.x, o.y, this.combatRng);
    if (spec.kind === "gem") {
      const xpMul = (FLOOR_ENEMY_CONFIG.floors[floor] || {}).xpMul || 1;
      field.add({ kind: "gem", value: Math.max(1, Math.round(FLOOR_CONFIG.gemValue * xpMul)), x: pt.x, y: pt.y });
    } else if (spec.kind === "equipment") {
      field.add({ kind: "equipment", equipmentId: spec.equipmentId, x: pt.x, y: pt.y });
    }
  }

  updateProjectiles(dt) {
    const fr = this.campaign.floorRun;
    const enemies = fr ? fr.enemies : this.bossMinions;
    const obstacles = this.obstacleRoom().obstacles || [];
    for (const pr of this.projectiles) {
      if (!pr.alive) continue;
      updateProjectile(pr, dt, this.player);
      if (!pr.alive) continue;
      let blocked = false;
      for (const o of obstacles) {
        if (!o.alive || o.kind === "semi") continue;
        if (circleRectHit(pr.x, pr.y, pr.r, obstacleRect(o))) {
          if (o.kind === "destructible") this.damageObstacle(o);
          pr.alive = false;
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      for (const e of enemies) {
        if (!e.alive || pr.hit.has(e.id)) continue;
        if (e.radius === undefined) e.radius = ENEMY_RADIUS;
        const rr = pr.r + e.radius;
        if (dist2(pr, e) < rr * rr) {
          pr.hit.add(e.id);
          if (pr.shape === "arrow") {
            this.effects.push({ kind: "stuckArrow", x: e.x, y: e.y, ang: Math.atan2(pr.vy, pr.vx), life: 0.7, maxLife: 0.7 });
          }
          const dealt = onEnemyHit(this.skillHost(), e, pr.dmg);
          this.damageEnemyRecord(e, dealt, pr.crit, pr.fxLevel || 1, pr.skillId || null);
          pr.pierce--;
          if (pr.pierce <= 0) {
            pr.alive = false;
            break;
          }
        }
      }
      if (!pr.alive) continue;
      const b = this.bossEntity;
      if (b && b.alive && !this.bossDowned() && !pr.hit.has("boss")) {
        if (this.dragonHit(b, pr.x, pr.y, pr.r)) {
          pr.hit.add("boss");
          this.applyHit(b, { dmg: pr.dmg, crit: pr.crit }, pr.fxLevel || 1, pr.skillId || null);
          pr.pierce--;
          if (pr.pierce <= 0) pr.alive = false;
        }
      }
    }
    compact(this.projectiles);
  }

  updateBoss(dt) {
    const b = this.bossEntity;
    if (!b || !b.alive) return;
    const cb = this.campaign.boss;
    if (cb && cb.state === "stunned") {
      return;
    }
    if (cb) {
      b.dmgMul = cb.dmgMul || 1;
      b.attackCdMul = cb.attackCdMul || 1;
      b.cdMul = cb.cdMul || 1;
      b.telegraphMul = cb.telegraphMul || 1;
      b.hp = cb.hp;
      b.maxHp = cb.maxHp;
    }
    this.checkPhaseSkill(b);
    this.updateBossAttacks(dt);
    for (const m of this.bossMinions) {
      if (m.phantom && m.alive) {
        m.ttl -= dt;
        if (m.ttl <= 0) {
          m.alive = false;
          if (fxEnabled()) {
            spawnBurst(this.particles, m.x, m.y, "#ba68c8", 10, { speedMax: 120, life: 0.4, rMax: 3 });
          }
        }
      }
    }
    b.skillCd = Math.max(0, (b.skillCd ?? 2.5) - dt);
    if (b.skillCd <= 0) this.startDragonAttack(b);
    const dx = this.player.x - b.x;
    const dy = this.player.y - b.y;
    const d = Math.hypot(dx, dy) || 1;
    b.hitCd = Math.max(0, (b.hitCd || 0) - dt);
    if (b.windup > 0) {
      b.windup = Math.max(0, b.windup - dt);
      if (b.windup <= 0) {
        b.windupKind = null;
        const d2 = Math.hypot(this.player.x - b.x, this.player.y - b.y) || 1;
        if (d2 < b.radius + this.player.radius + ENEMY_FX.windup.strikeGrace && this.player.invuln <= 0) {
          b.hitCd = 0.8 * (b.attackCdMul || 1);
          this.damagePlayer(b.dmg * (b.dmgMul || 1), b);
        } else {
          b.hitCd = ENEMY_FX.windup.whiffCd * (b.attackCdMul || 1);
        }
      }
      return;
    }
    b.x += (dx / d) * b.speed * dt;
    b.y += (dy / d) * b.speed * dt;
    if (b.hitCd <= 0 && this.player.invuln <= 0 && d < b.radius + this.player.radius + ENEMY_FX.windup.reachBonus) {
      b.windup = ENEMY_FX.windup.boss;
      b.windupMax = b.windup;
      b.windupKind = "boss";
    }
    if (b.wakeT > 0) b.wakeT = Math.max(0, b.wakeT - dt);
    const fl = this.bossArena.floor;
    const dv = (DRAGON_CONFIG[b.dragonId] || this.bossDragon || {}).visual || { wingSpan: 170, scale: 1.5 };
    const margin = (dv.wingSpan * dv.scale) / 2 + 24;
    b.x = Math.min(Math.max(b.x, fl.x + margin), fl.x + fl.w - margin);
    b.y = Math.min(Math.max(b.y, fl.y + margin), fl.y + fl.h - margin);
  }

  checkPhaseSkill(b) {
    const cb = this.campaign.boss;
    if (!cb || cb.state !== "active" || b.phase !== 1) return;
    const maxHp = this.phase1MaxHp || b.maxHp;
    if (maxHp <= 0) return;
    for (const th of PHASE_SKILL_THRESHOLDS) {
      const key = Math.round(th * 100);
      if (this.phaseSkillFired[key]) continue;
      if (b.hp <= maxHp * th) {
        this.phaseSkillFired[key] = true;
        this.spawnPhaseSkill(b);
      }
    }
  }

  spawnPhaseSkill(b) {
    const cfg = DRAGON_PHASE_SKILL[b.dragonId] || DRAGON_PHASE_SKILL.ember;
    const telegraph = safeLife(Math.max(cfg.telegraph, TELEGRAPH_FLOOR), TELEGRAPH_FLOOR);
    this.bossAttacks.push({
      kind: "phaseSkill",
      dragonId: b.dragonId,
      t: telegraph,
      maxT: telegraph,
      data: cfg,
      done: false,
      alive: true,
      room: this.roomInstance,
      boss: this.bossInstance,
    });
    const dragonName = t(`dragon.${b.dragonId}.name`);
    makeFloater(this.floaters, this.player.x, this.player.y - 96, t("boss.phaseSkill", { name: dragonName, skill: t(cfg.nameKey) }), {
      color: "#ff7043",
      size: 24,
      life: 2.0,
    });
    sfx("boss");
  }

  startDragonAttack(b) {
    const dragon = DRAGON_CONFIG[b.dragonId] || this.bossDragon;
    if (!dragon) return;
    const rc = dragonRoundConfig(this.campaign.round);
    const mul = (b.cdMul || 1) / (rc.rateMul || 1);
    const tMul = (b.telegraphMul || 1) * (rc.telegraphMul || 1);
    const density = rc.densityMul || 1;
    const tele = (s) => safeLife(Math.max(s.telegraph * tMul, TELEGRAPH_FLOOR), TELEGRAPH_FLOOR);
    if (b.dragonId === "ember") {
      const s = dragon.skills.fireRain;
      b.skillCd = safeLife(s.cooldown * mul, s.cooldown);
      const marks = [];
      const afl = this.bossArena.floor;
      const markCount = Math.max(1, Math.round(s.marks * density));
      for (let i = 0; i < markCount; i++) {
        marks.push({
          x: afl.x + 80 + this.combatRng() * (afl.w - 160),
          y: afl.y + 80 + this.combatRng() * (afl.h - 160),
          r: s.markRadius,
        });
      }
      this.bossAttacks.push({ kind: "fireRain", t: tele(s), maxT: tele(s), marks, data: s, done: false, alive: true, room: this.roomInstance, boss: this.bossInstance });
    } else if (b.dragonId === "frost") {
      if (b.altSkill === 0) {
        const s = dragon.skills.iceRing;
        b.skillCd = safeLife(s.cooldown * mul, s.cooldown);
        b.altSkill = 1;
        const fl = this.bossArena.floor;
        this.bossAttacks.push({
          kind: "iceRing",
          t: tele(s),
          maxT: tele(s),
          center: { x: fl.x + fl.w / 2, y: fl.y + fl.h / 2 },
          startRadius: Math.hypot(fl.w, fl.h) / 2 + 60,
          data: s,
          done: false,
          alive: true,
          room: this.roomInstance,
          boss: this.bossInstance,
        });
      } else {
        const s = dragon.skills.lightning;
        b.skillCd = safeLife(s.cooldown * mul, s.cooldown);
        b.altSkill = 0;
        this.bossAttacks.push({ kind: "lightning", t: tele(s), maxT: tele(s), x: this.player.x, y: this.player.y, data: s, done: false, alive: true, room: this.roomInstance, boss: this.bossInstance });
      }
    } else {
      if (b.altSkill === 0) {
        const s = dragon.skills.shadowBurst;
        b.skillCd = safeLife(s.cooldown * mul, s.cooldown);
        b.altSkill = 1;
        this.bossAttacks.push({ kind: "shadowBurst", t: tele(s), maxT: tele(s), x: this.player.x, y: this.player.y, data: s, done: false, alive: true, room: this.roomInstance, boss: this.bossInstance });
      } else {
        const s = dragon.skills.phantoms;
        b.skillCd = safeLife(s.cooldown * mul, s.cooldown);
        b.altSkill = 0;
        this.spawnPhantoms(b, s, Math.max(1, Math.round(s.count * density)));
      }
    }
  }

  spawnPhantoms(b, s, count) {
    const n = count ?? s.count;
    for (let i = 0; i < n; i++) {
      this.bossMinions.push({
        id: 910000 + i + Math.floor(this.time * 1000),
        x: b.x + (i % 2 === 0 ? -70 : 70),
        y: b.y + 40,
        hp: b.maxHp * s.hpMul,
        maxHp: b.maxHp * s.hpMul,
        speed: ENEMY_TYPES.boss.speed * 1.1,
        dmg: b.dmg * s.dmgMul,
        kind: "bug",
        affix: null,
        alive: true,
        phantom: true,
        ttl: safeLife(s.life, 6),
        room: this.roomInstance,
      });
    }
  }

  pushEffect(e) {
    if (e.life !== undefined) e.life = safeLife(e.life, 0.5);
    pushEffectBounded(this.effects, e, this.fxPoolCap || 600);
  }

  bossZones(b) {
    const dragon = DRAGON_CONFIG[b.dragonId] || this.bossDragon;
    const v = (dragon && dragon.visual) || { bodyLen: 74, wingSpan: 170, scale: 1.5 };
    const s = v.scale;
    const BL = v.bodyLen * s;
    const ang = Math.atan2(this.player.y - b.y, this.player.x - b.x);
    const perp = ang + Math.PI / 2;
    return [
      { x: b.x + Math.cos(ang) * BL * 0.85, y: b.y + Math.sin(ang) * BL * 0.85, r: BL * 0.28 },
      { x: b.x, y: b.y, r: BL * 0.45 },
      { x: b.x + Math.cos(perp) * v.wingSpan * 0.35 * s, y: b.y + Math.sin(perp) * v.wingSpan * 0.35 * s, r: v.wingSpan * 0.3 * s },
      { x: b.x - Math.cos(perp) * v.wingSpan * 0.35 * s, y: b.y - Math.sin(perp) * v.wingSpan * 0.35 * s, r: v.wingSpan * 0.3 * s },
      { x: b.x - Math.cos(ang) * BL * 0.9, y: b.y - Math.sin(ang) * BL * 0.9, r: BL * 0.3 },
    ];
  }

  dragonHit(b, px, py, r) {
    for (const z of this.bossZones(b)) {
      const dx = z.x - px;
      const dy = z.y - py;
      if (dx * dx + dy * dy <= (z.r + r) * (z.r + r)) return true;
    }
    return false;
  }

  updateBossAttacks(dt) {
    if (!this.bossAttacks.length) return;
    const b = this.bossEntity;
    for (const a of this.bossAttacks) {
      a.t -= dt;
      if (a.kind === "lightning") {
        const k = Math.min(1, a.data.track * dt);
        a.x += (this.player.x - a.x) * k;
        a.y += (this.player.y - a.y) * k;
      }
      if (a.t <= 0 && !a.done) {
        a.done = true;
        a.alive = false;
        this.resolveDragonAttack(a, b);
      }
    }
    compact(this.bossAttacks);
  }

  resolveDragonAttack(a, b) {
    const dragon = DRAGON_CONFIG[b.dragonId] || this.bossDragon;
    const colors = dragon ? dragon.colors : { telegraph: "#ffffff" };
    if (a.kind === "fireRain") {
      for (const m of a.marks) {
        if (fxEnabled()) {
          spawnBurst(this.particles, m.x, m.y, colors.telegraph, fxParticleCount(10), { speedMax: 160, life: 0.5, rMax: 3.5 });
          this.pushEffect({ kind: "shockwave", x: m.x, y: m.y, radius: m.r, life: 0.35, maxLife: 0.35, color: colors.telegraph });
        }
        if (Math.hypot(this.player.x - m.x, this.player.y - m.y) < m.r) {
          this.damagePlayer(b.dmg * a.data.damageMul * (b.dmgMul || 1), b);
        }
        this.spawnPoisonPool(m.x, m.y, { radius: a.data.burn.radius, dps: a.data.burn.dps, life: a.data.burn.life }, colors.telegraph);
      }
    } else if (a.kind === "iceRing") {
      if (fxEnabled()) {
        spawnBurst(this.particles, a.center.x, a.center.y, colors.telegraph, fxParticleCount(14), { speedMax: 180, life: 0.6, rMax: 3.5 });
        this.pushEffect({ kind: "shockwave", x: a.center.x, y: a.center.y, radius: a.data.safeRadius, life: 0.45, maxLife: 0.45, color: colors.telegraph });
      }
      const d = Math.hypot(this.player.x - a.center.x, this.player.y - a.center.y);
      if (d > a.data.safeRadius) this.damagePlayer(a.data.damage * (b.dmgMul || 1), b);
    } else if (a.kind === "lightning") {
      if (fxEnabled()) {
        spawnBurst(this.particles, a.x, a.y, colors.telegraph, fxParticleCount(12), { speedMax: 200, life: 0.45, rMax: 3 });
      }
      if (Math.hypot(this.player.x - a.x, this.player.y - a.y) < a.data.radius) {
        this.damagePlayer(b.dmg * a.data.damageMul * (b.dmgMul || 1), b);
      }
    } else if (a.kind === "shadowBurst") {
      if (fxEnabled()) {
        spawnBurst(this.particles, a.x, a.y, colors.accent, fxParticleCount(18), { speedMax: 220, life: 0.6, rMax: 4 });
      }
      if (Math.hypot(this.player.x - a.x, this.player.y - a.y) < a.data.radius) {
        this.damagePlayer(b.dmg * a.data.damageMul * (b.dmgMul || 1), b);
      }
    } else if (a.kind === "phaseSkill") {
      const dragon = DRAGON_CONFIG[a.dragonId] || this.bossDragon;
      const pc = dragon ? dragon.colors : { telegraph: "#ffffff", accent: "#ffffff" };
      if (fxEnabled()) {
        spawnBurst(this.particles, this.player.x, this.player.y, pc.telegraph, fxParticleCount(26), { speedMax: 280, life: 0.8, rMax: 4 });
        spawnBurst(this.particles, b.x, b.y, pc.accent, fxParticleCount(20), { speedMax: 240, life: 0.7, rMax: 4 });
        this.pushEffect({ kind: "shockwave", x: b.x, y: b.y, radius: 520, life: 0.55, maxLife: 0.55, color: pc.telegraph });
      }
      this.damagePlayer(b.dmg * a.data.damageMul * (b.dmgMul || 1), b);
      if (a.data.slowFactor) {
        this.playerSlow = { factor: a.data.slowFactor, until: this.time + safeLife(a.data.slowTime, 1.5) };
      }
    }
  }

  updateDrops(dt) {
    const fr = this.campaign.floorRun;
    const field = fr ? fr.drops : this.campaign.bossDrops;
    if (!field) return;
    for (const d of field.drops.slice()) {
      if (d.kind === "gem") {
        if (updateGem(d, dt, this.player)) {
          const res = this.campaign.takeGem(d.id, this.player);
          if (res && res.levelUps > 0) {
            this.pendingLevels += res.levelUps;
            const adv = this.skills.syncTalentLevel();
            if (adv && adv.up) {
              makeFloater(this.floaters, this.player.x, this.player.y - 70, t("skill.talentAdvance", { name: t(`skill.${adv.skillId}.name`), level: adv.level }), {
                color: "#81d4fa",
                size: 18,
                life: 1.8,
              });
              if (this.game.announceTalentAdvance) this.game.announceTalentAdvance(adv);
            }
            this.checkTalentAchievement();
          }
        }
      } else if (d.kind === "skillCard") {
        const dx = this.player.x - d.x;
        const dy = this.player.y - d.y;
        if (dx * dx + dy * dy <= PICKUP_RADIUS * PICKUP_RADIUS) {
          const r = this.skills.pickupFromField(field, d.id);
          const spec = skillGainFloaterSpec(r);
          if (spec) {
            makeFloater(this.floaters, this.player.x, this.player.y - 46, spec.text, {
              color: spec.color,
              size: 16,
              life: 1.5,
            });
          }
          if (r.status === "upgradedUnequipped" && r.emptySlot >= 0 && !this.skillEquipPrompt) {
            this.skillEquipPrompt = { skillId: r.skillId, level: r.level, slotIndex: r.emptySlot };
          }
        }
      } else {
        d.cd = (d.cd ?? 0) - dt;
        const dx = this.player.x - d.x;
        const dy = this.player.y - d.y;
        if (dx * dx + dy * dy <= PICKUP_RADIUS * PICKUP_RADIUS) {
          if (this.isFilteredDrop(d)) {
            field.collect(d.id);
            const eq = equipmentById(d.equipmentId);
            const name = eq ? t(`equipment.${eq.id}.name`) : "?";
            this.light.notify(t("equipment.filtered", { name }));
            continue;
          }
          if (this.combatActive) {
            if (this.combatPickupHintCd <= 0) {
              makeFloater(this.floaters, this.player.x, this.player.y - 46, t("combat.pickupBlocked"), {
                color: "#ffb300",
                size: 16,
                life: 1.4,
              });
              this.combatPickupHintCd = COMBAT_CONFIG.hintCd;
            }
            continue;
          }
          if (this.replacePanel || this.pickupConfirm) continue;
          if (d.cd > 0) continue;
          const bonus = this.manager.capBonus();
          if (this.manager.slots.isFull(bonus)) {
            this.tryFullPickup(field, d);
          } else {
            this.pickupConfirm = { dropId: d.id, equipmentId: d.equipmentId, field };
            d.cd = 5;
          }
        }
      }
    }
  }

  tryFullPickup(field, d) {
    const fx = this.skills.activeEffects;
    const salvageChance = fx.salvageChance || 0;
    if (salvageChance > 0 && this.combatRng() < salvageChance) {
      field.collect(d.id);
      const heal = fx.salvageHeal || 0;
      this.player.heal(heal);
      makeFloater(
        this.floaters,
        this.player.x,
        this.player.y - 46,
        t("skill.salvaged", { name: t(`equipment.${d.equipmentId}.name`), heal }),
        { color: "#fdd835", size: 16, life: 1.6 }
      );
    } else if (!this.replacePanel && (d.cd ?? 0) <= 0) {
      this.replacePanel = { dropId: d.id, equipmentId: d.equipmentId, field };
      this.replaceConfirm = null;
      makeFloater(
        this.floaters,
        this.player.x,
        this.player.y - 46,
        t("equipment.fullReplaceHint"),
        { color: "#ffb300", size: 16, life: 1.6 }
      );
      d.cd = 5;
    }
  }

  updatePickupConfirm() {
    const action = routePickupConfirm(Input);
    if (!action) return;
    const pc = this.pickupConfirm;
    this.pickupConfirm = null;
    if (!pc) return;
    if (action === "abandon") {
      pc.field.collect(pc.dropId);
      makeFloater(this.floaters, this.player.x, this.player.y - 50, t("equipment.abandoned"), {
        color: "#b0bec5",
        size: 16,
        life: 1.4,
      });
      return;
    }
    if (action === "pickup") {
      const drop = pc.field.find(pc.dropId);
      const r = this.manager.pickupFromField(pc.field, pc.dropId);
      if (r.status === "ok") {
        makeFloater(
          this.floaters,
          this.player.x,
          this.player.y - 46,
          t("equipment.got", { name: t(`equipment.${r.equipmentId}.name`) }),
          { color: "#c5e1a5", size: 16, life: 1.6 }
        );
      } else if (r.status === "roleMismatch") {
        makeFloater(this.floaters, this.player.x, this.player.y - 46, r.text, {
          color: "#ef9a9a",
          size: 16,
          life: 1.6,
        });
        if (drop) drop.cd = 2;
      } else if (r.status === "full" && drop) {
        this.tryFullPickup(pc.field, drop);
      } else if (drop) {
        makeFloater(this.floaters, this.player.x, this.player.y - 46, t("equipment.missing"), {
          color: "#ef9a9a",
          size: 16,
          life: 1.6,
        });
        drop.cd = 2;
      }
    }
  }

  updateSkillEquipPrompt() {
    const action = routeSkillEquipPrompt(Input);
    if (!action) return;
    const p = this.skillEquipPrompt;
    this.skillEquipPrompt = null;
    if (!p) return;
    const name = t(`skill.${p.skillId}.name`);
    if (action === "confirm") {
      const r = this.skills.tryEquip(p.skillId, p.slotIndex);
      if (r.status === "ok") {
        makeFloater(this.floaters, this.player.x, this.player.y - 46, t("skill.equipPromptEquipped", { name }), {
          color: "#c5e1a5",
          size: 16,
          life: 1.6,
        });
      } else {
        const key =
          r.reason === "pool" ? "skill.poolMismatch"
          : r.reason === "duplicate" ? "skill.alreadyEquipped"
          : r.reason === "full" ? "skill.slotFull"
          : "skill.needSlot";
        makeFloater(this.floaters, this.player.x, this.player.y - 46, t(key), {
          color: "#ffb300",
          size: 16,
          life: 1.6,
        });
      }
    } else {
      makeFloater(this.floaters, this.player.x, this.player.y - 46, t("skill.equipPromptKept", { name }), {
        color: "#b0bec5",
        size: 16,
        life: 1.6,
      });
    }
  }

  updateBranchConfirm() {
    const fr = this.campaign.floorRun;
    if (!fr || fr.state !== "cleared" || !fr.branches) return;
    const confirm = InputChannels.confirm();
    const clicked = Input.pointer.clicked;
    if (!confirm && !clicked) return;
    const wp = this.screenToWorld(Input.pointer.x, Input.pointer.y);
    for (const b of fr.branches) {
      if (b.locked) continue;
      const near = isNearBranch(b, this.player.x, this.player.y, BRANCH_REACH);
      const hit = clicked && pointInRect(b.rect, wp);
      if (near || hit) {
        const sel = this.campaign.selectBranch(b.id);
        if (sel.ok) {
          this.campaign.confirmNextFloor();
          Input.pointer.clicked = false;
        }
        return;
      }
    }
  }

  updateBossDoorConfirm() {
    const fr = this.campaign.floorRun;
    if (!fr) return;
    const door = fr.bossDoor && fr.bossDoor.mounted ? fr.bossDoor.rect : fr.room.door;
    const confirm = InputChannels.confirm();
    const clicked = Input.pointer.clicked;
    if (!confirm && !clicked) return;
    const near = rectReach(door, this.player.x, this.player.y, DOOR_REACH);
    const wp = this.screenToWorld(Input.pointer.x, Input.pointer.y);
    const hit = clicked && rectReach(door, wp.x, wp.y, 20);
    if ((confirm && near) || hit) {
      this.campaign.enterBossFloor();
      Input.pointer.clicked = false;
    }
  }

  updateRoundEndConfirm() {
    if (InputChannels.confirm()) this.campaign.nextRound();
  }

  updateUi() {
    if (this.replacePanel || this.pickupConfirm) return;
    if (this.shop) {
      this.hoverIndex = -1;
      return;
    }
    const rects = equipBarRects(this.manager.capBonus());
    const items = this.manager.slots.items;
    const slot = hitEquipSlot(rects, Input.pointer);
    this.hoverIndex = slot;
    if (this.confirmTarget) {
      const reason = routeDropConfirm(Input);
      if (reason) this.closeEquipConfirm(reason);
      return;
    }
    const sel = Input.consumeEquipSelect();
    if (sel !== 0) {
      this.selectedIndex = items.length > 0 ? (this.selectedIndex + sel + items.length) % items.length : -1;
    }
    if (Input.consumeRightClick() && slot !== -1 && items[slot]) {
      this.confirmTarget = items[slot];
      return;
    }
    if (Input.pointer.down && slot !== -1 && this.dragIndex === -1) {
      this.dragIndex = slot;
    }
    if (this.dragIndex !== -1 && !Input.pointer.down) {
      if (slot === -1 && this.dragIndex < items.length && items[this.dragIndex]) {
        this.confirmTarget = items[this.dragIndex];
      }
      this.dragIndex = -1;
    }
  }

  closeEquipConfirm(reason) {
    const id = this.confirmTarget;
    this.confirmTarget = null;
    if (reason === "confirm") {
      const name = t(`equipment.${id}.name`);
      this.manager.drop(id);
      makeFloater(this.floaters, this.player.x, this.player.y - 50, t("equipment.unequipped", { name }), {
        color: "#ef9a9a",
        size: 16,
        life: 1.4,
      });
    } else {
      makeFloater(this.floaters, this.player.x, this.player.y - 50, t("equipment.cancelled"), {
        color: "#b0bec5",
        size: 16,
        life: 1.2,
      });
    }
  }

  updateReplacePanel() {
    if (this.replaceConfirm) {
      const action = routeReplaceConfirm(Input);
      if (action === "confirm") {
        this.executeReplace(this.replaceConfirm.slotIndex);
      } else if (action === "abandon") {
        this.abandonReplace();
      } else if (action === "cancel") {
        this.replaceConfirm = null;
      }
      return;
    }
    const action = routeReplacePanel(Input, this.manager);
    if (!action) return;
    if (action.type === "replace") {
      const oldId = this.manager.slots.items[action.slotIndex];
      if (!oldId) return;
      const blocked = this.roleBlockFor(oldId) || this.roleBlockFor(this.replacePanel.equipmentId);
      if (blocked) {
        makeFloater(this.floaters, this.player.x, this.player.y - 50, blocked, {
          color: "#ef9a9a",
          size: 16,
          life: 1.6,
        });
        return;
      }
      this.replaceConfirm = { slotIndex: action.slotIndex, oldId, newId: this.replacePanel.equipmentId };
    } else if (action.type === "abandon") {
      this.abandonReplace();
    } else if (action.type === "cancel") {
      this.replacePanel = null;
    }
  }

  executeReplace(slotIndex) {
    const panel = this.replacePanel;
    if (!panel) return;
    const field = panel.field;
    const drop = field ? field.find(panel.dropId) : null;
    const oldId = this.manager.slots.items[slotIndex];
    const newId = panel.equipmentId;
    if (field) field.collect(panel.dropId);
    if (panel.shop) this.gold -= panel.price || 0;
    this.manager.swapEquipment(slotIndex, newId);
    const ox = drop ? drop.x : this.player.x;
    const oy = drop ? drop.y : this.player.y;
    const ground = this.campaign.floorRun && this.campaign.floorRun.drops ? this.campaign.floorRun.drops : field;
    if (ground) ground.add({ kind: "equipment", equipmentId: oldId, x: ox, y: oy, cd: 5 });
    this.replacePanel = null;
    this.replaceConfirm = null;
    makeFloater(
      this.floaters,
      this.player.x,
      this.player.y - 50,
      panel.shop
        ? t("event.merchantBought", { name: t(`equipment.${newId}.name`) })
        : t("equipment.replaced", { name: t(`equipment.${newId}.name`) }),
      { color: "#c5e1a5", size: 16, life: 1.6 }
    );
  }

  abandonReplace() {
    const panel = this.replacePanel;
    if (panel && panel.field) panel.field.collect(panel.dropId);
    this.replacePanel = null;
    this.replaceConfirm = null;
    makeFloater(
      this.floaters,
      this.player.x,
      this.player.y - 50,
      panel && panel.shop ? t("event.shopAbandoned") : t("equipment.abandoned"),
      {
        color: "#b0bec5",
        size: 16,
        life: 1.4,
      }
    );
  }

  roleBlockFor(equipmentId) {
    const item = equipmentById(equipmentId);
    if (item && !equipmentAllowedFor(item, this.player.characterId)) return roleOnlyText(item);
    return null;
  }

  syncChest() {
    const fr = this.campaign.floorRun;
    if (!fr) return;
    if (this.chestFloor < 0) {
      this.chestFloor = fr.floor;
      this.lastTheme = fr.room.theme || "grassland";
      return;
    }
    if (this.chestFloor !== fr.floor) {
      this.chest = null;
      this.chestOptions = null;
      this.chestCenter = null;
      this.pickupConfirm = null;
      this.chestField = new DropField();
      this.chestFloor = fr.floor;
      this.chestRerollUsed = false;
      this.enemyShots = [];
      this.enemyPools = [];
      this.lastTheme = fr.room.theme || "grassland";
    }
  }

  isChestInteractive(lx, ly) {
    if (!this.campaign.floorRun) return false;
    const wp = this.screenToWorld(lx, ly);
    if (this.chestOptions && this.chestCenter) {
      const rects = chestOptionLayout(this.chestCenter, this.chestOptions.drops.length);
      for (const r of rects) {
        if (pointInRect(r, wp)) return true;
      }
      return pointInRect(this.chestRerollRect(), wp);
    }
    if (this.chest && !this.chest.opened) {
      const rect = { x: this.chest.x - 26, y: this.chest.y - 20, w: 52, h: 40 };
      return rectReach(rect, wp.x, wp.y, 10);
    }
    return false;
  }

  updateChest() {
    const fr = this.campaign.floorRun;
    if (!fr) return;
    this.syncChest();
    if (this.chestOptions) {
      this.updateChestOptions();
      return;
    }
    if (this.chest) {
      if (this.chest.opened) {
        makeFloater(this.floaters, this.chest.x, this.chest.y - 30, t("chest.alreadyOpened"), {
          color: "#ffb300",
          size: 15,
          life: 1.6,
        });
        this.chestOpenedFloor = fr.floor;
        this.chest = null;
        return;
      }
      if (this.pickupConfirm || this.replacePanel) return;
      const rect = { x: this.chest.x - 26, y: this.chest.y - 20, w: 52, h: 40 };
      const near = rectReach(rect, this.player.x, this.player.y, CHEST_CONFIG.reach);
      const wp = this.screenToWorld(Input.pointer.x, Input.pointer.y);
      const hit = rectReach(rect, wp.x, wp.y, 10);
      const confirm = near ? InputChannels.confirm() : false;
      if (confirm || (Input.pointer.clicked && hit)) {
        this.openChest(fr);
        Input.pointer.clicked = false;
      }
      return;
    }
    if (fr.state === "cleared" && this.chestOpenedFloor !== fr.floor) this.spawnChest(fr);
  }

  spawnChest(fr) {
    const room = fr.room;
    const cx = room.floor.x + room.floor.w / 2;
    const cy = room.floor.y + room.floor.h / 2;
    this.chest = { x: cx, y: cy, opened: false };
    this.chestCenter = { x: cx, y: cy };
  }

  openChest(fr) {
    if (!this.chest || this.chest.opened) return;
    this.chest.opened = true;
    this.chestOpenedFloor = fr.floor;
    const floor = fr.floor;
    const minRank = floor === CHEST_CONFIG.bossFloor ? CHEST_CONFIG.bossMinRank : CHEST_CONFIG.minRank;
    const ids = rollChestEquipment(this.combatRng, floor, CHEST_CONFIG.optionCount, minRank, this.player.characterId);
    const cx = this.chestCenter.x;
    const cy = this.chestCenter.y;
    this.chest = null;
    const rects = chestOptionLayout({ x: cx, y: cy }, ids.length);
    const drops = [];
    for (let i = 0; i < ids.length; i++) {
      const r = rects[i];
      drops.push(this.chestField.add({ kind: "equipment", equipmentId: ids[i], x: r.x + r.w / 2, y: r.y + r.h / 2 }));
    }
    this.chestOptions = { drops, hoverIndex: -1 };
    if (fxEnabled()) {
      spawnBurst(this.particles, cx, cy, "#ffd54f", fxParticleCount(14), { speedMax: 180, life: 0.6, rMax: 3.5 });
    }
    sfx("click");
  }

  updateChestOptions() {
    const opts = this.chestOptions;
    if (Input.consumeCancel()) {
      this.closeChestOptions();
      return;
    }
    const rects = chestOptionLayout(this.chestCenter, opts.drops.length);
    const wp = this.screenToWorld(Input.pointer.x, Input.pointer.y);
    const rrRect = this.chestRerollRect();
    if (Input.pointer.clicked && pointInRect(rrRect, wp)) {
      Input.pointer.clicked = false;
      this.rerollChest();
      return;
    }
    let hover = -1;
    for (let i = 0; i < rects.length; i++) {
      if (pointInRect(rects[i], wp)) {
        hover = i;
        break;
      }
    }
    opts.hoverIndex = hover;
    if (Input.pointer.clicked && hover !== -1) {
      Input.pointer.clicked = false;
      this.selectChestOption(hover);
      return;
    }
    const digit = Input.consumeDigit();
    if (digit >= 1 && digit <= rects.length) this.selectChestOption(digit - 1);
    const dist = Math.hypot(this.player.x - this.chestCenter.x, this.player.y - this.chestCenter.y);
    if (dist > CHEST_CONFIG.reach + 80) this.closeChestOptions();
  }

  closeChestOptions() {
    const opts = this.chestOptions;
    if (!opts) return;
    for (const drop of opts.drops) this.chestField.collect(drop.id);
    this.chestOptions = null;
  }

  chestRerollRect() {
    const w = 150;
    const h = 30;
    const top = this.chestCenter.y + CHEST_CONFIG.optionY + CHEST_CONFIG.optionH / 2 + 12;
    return { x: this.chestCenter.x - w / 2, y: top, w, h };
  }

  canRerollChest() {
    const fr = this.campaign.floorRun;
    if (!fr || !this.chestOptions) return false;
    if (fr.floor === CHEST_CONFIG.bossFloor) return false;
    return !this.chestRerollUsed;
  }

  rerollChest() {
    const fr = this.campaign.floorRun;
    if (!fr) return;
    if (fr.floor === CHEST_CONFIG.bossFloor) {
      this.light.notify(t("chest.rerollBoss"), { color: "#ef9a9a" });
      return;
    }
    if (this.chestRerollUsed) {
      this.light.notify(t("chest.rerollUsed"), { color: "#ef9a9a" });
      return;
    }
    const opts = this.chestOptions;
    if (!opts) return;
    this.chestRerollUsed = true;
    for (const drop of opts.drops) this.chestField.collect(drop.id);
    const floor = fr.floor;
    const minRank = floor === CHEST_CONFIG.bossFloor ? CHEST_CONFIG.bossMinRank : CHEST_CONFIG.minRank;
    const ids = rollChestEquipment(this.combatRng, floor, CHEST_CONFIG.optionCount, minRank, this.player.characterId);
    const rects = chestOptionLayout(this.chestCenter, ids.length);
    opts.drops = [];
    for (let i = 0; i < ids.length; i++) {
      const r = rects[i];
      opts.drops.push(this.chestField.add({ kind: "equipment", equipmentId: ids[i], x: r.x + r.w / 2, y: r.y + r.h / 2 }));
    }
    opts.hoverIndex = -1;
    this.light.notify(t("chest.rerolled"), { color: "#ffd54f" });
    sfx("click");
  }

  selectBossTaunt(dragonId) {
    const lines = t(`dragon.${dragonId}.tauntLines`);
    if (!Array.isArray(lines) || lines.length === 0) {
      this.pendingTaunt = null;
      return;
    }
    let idx = Math.floor(this.combatRng() * lines.length);
    if (DRAGON_TAUNT_CONFIG.noRepeat) {
      const last = this.lastTauntIndex[dragonId];
      if (last === idx) idx = (idx + 1) % lines.length;
      this.lastTauntIndex[dragonId] = idx;
    }
    const dragon = DRAGON_CONFIG[dragonId] || DRAGON_CONFIG.ember;
    this.pendingTaunt = { text: lines[idx], dragonId, color: dragon.colors.accent };
  }

  fireBossTaunt() {
    const taunt = this.pendingTaunt;
    this.pendingTaunt = null;
    if (!taunt) return;
    this.light.notify(taunt.text, { color: taunt.color, life: 3.4 });
    const narration = this.light.pickFrom(t(`chat.dragon.${taunt.dragonId}`));
    if (narration) this.light.say(narration);
  }

  checkFloorCleared() {
    const fr = this.campaign.floorRun;
    if (!fr || fr.state !== "cleared") return;
    if (this.clearCheckedFloor === fr.floor) return;
    this.clearCheckedFloor = fr.floor;
    if (this.floorDamageTaken <= 0 && !this.ach.noDamageFloor) this.unlockAchievement("noDamageFloor");
    if (fr.floor < fr.totalFloors && !this.roomEvent && !this.chestMonster) {
      this.spawnRoomEvent(fr);
    }
  }

  spawnRoomEvent(fr) {
    const type = rollRoomEvent(this.combatRng);
    const room = fr.room;
    const f = room.floor;
    const center = { x: f.x + f.w / 2, y: f.y + f.h / 2 };
    let pt = null;
    for (let i = 0; i < 24; i++) {
      const cx = f.x + 70 + this.combatRng() * Math.max(1, f.w - 140);
      const cy = f.y + 70 + this.combatRng() * Math.max(1, f.h - 140);
      if (
        isWalkable(room, cx, cy, this.player.radius, false) &&
        dist2({ x: cx, y: cy }, this.player) > 130 * 130 &&
        dist2({ x: cx, y: cy }, center) > 150 * 150
      ) {
        pt = { x: cx, y: cy };
        break;
      }
    }
    if (!pt) pt = { x: f.x + f.w / 2, y: f.y + f.h / 2 - 180 };
    if (type === "chestMonster") {
      const cfg = ROOM_EVENT_CONFIG.types.chestMonster;
      const e = {
        id: fr.nextEnemyId++,
        x: pt.x,
        y: pt.y,
        hp: cfg.hp,
        maxHp: cfg.hp,
        speed: cfg.speed,
        dmg: 0,
        kind: "slime",
        affix: null,
        funAffix: null,
        chestMonster: true,
        alive: true,
        radius: cfg.radius,
      };
      fr.enemies.push(e);
      this.chestMonster = e;
    } else {
      this.roomEvent = { type, x: pt.x, y: pt.y, used: false };
    }
    this.light.notify(t("event.spawn"), { color: EVENT_META[type].color });
    const narration = this.light.pickFrom(t(`chat.event.${type}`));
    if (narration) this.light.say(narration);
  }

  updateRoomEventFlow(dt) {
    if (this.shop) return;
    const fr = this.campaign.floorRun;
    if (!fr || fr.state !== "cleared") return;
    const ev = this.roomEvent;
    if (!ev || ev.used) return;
    const rect = { x: ev.x - 28, y: ev.y - 26, w: 56, h: 52 };
    const near = rectReach(rect, this.player.x, this.player.y, CHEST_CONFIG.reach);
    const wp = this.screenToWorld(Input.pointer.x, Input.pointer.y);
    const hit = rectReach(rect, wp.x, wp.y, 12);
    const confirm = near ? InputChannels.confirm() : false;
    if (confirm || (Input.pointer.clicked && hit)) {
      Input.pointer.clicked = false;
      this.interactRoomEvent(ev, fr);
    }
  }

  interactRoomEvent(ev, fr) {
    const cfg = ROOM_EVENT_CONFIG.types[ev.type];
    if (ev.type === "merchant") {
      this.openShop(fr);
      return;
    }
    if (ev.type === "altar") {
      if (this.player.hp <= 0) {
        this.light.notify(t("event.altarNoHp"), { color: "#ef9a9a" });
        return;
      }
      const cost = this.player.hp * cfg.hpPercent;
      this.player.applyDamage(cost);
      this.floorDamageTaken += cost;
      this.campaign.setPlayerHp(this.player.hp);
      this.altarBuff = { mul: cfg.speedMul, until: this.time + cfg.duration };
      ev.used = true;
      this.light.notify(t("event.altarUsed"), { color: "#ef5350" });
      makeFloater(this.floaters, this.player.x, this.player.y - 50, t("floater.hurt", { v: Math.round(cost) }), {
        color: "#ef5350",
        size: 16,
        life: 1.6,
      });
      sfx("hurt");
    }
  }

  openShop(fr) {
    const cfg = MERCHANT_SHOP_CONFIG;
    const count = cfg.minItems + Math.floor(this.combatRng() * (cfg.maxItems - cfg.minItems + 1));
    const ids = rollChestEquipment(this.combatRng, fr.floor, count, cfg.minRank, this.player.characterId);
    this.shop = {
      items: ids.map((id) => {
        const eq = equipmentById(id);
        const quality = eq ? eq.quality : "common";
        return { id, price: cfg.priceByQuality[quality] ?? cfg.priceByQuality.common, sold: false };
      }),
      hoverIndex: -1,
    };
    sfx("click");
  }

  closeShop() {
    this.shop = null;
    const ev = this.roomEvent;
    if (ev && ev.type === "merchant") ev.used = true;
  }

  updateShop() {
    if (!this.shop) return;
    const layout = shopPanelLayout(this.shop.items.length);
    let hover = -1;
    for (let i = 0; i < layout.items.length; i++) {
      if (pointInRect(layout.items[i], Input.pointer)) {
        hover = i;
        break;
      }
    }
    this.shop.hoverIndex = hover;
    if (Input.consumeCancel()) {
      this.closeShop();
      return;
    }
    if (Input.pointer.clicked) {
      Input.pointer.clicked = false;
      if (hover >= 0) {
        const item = this.shop.items[hover];
        if (Input.touchActive && this.game && typeof this.game.openTouchCard === "function") {
          this.game.openTouchCard({ kind: "shop", index: hover, equipmentId: item.id, price: item.price });
        } else {
          this.buyShopItem(hover);
        }
      } else if (!pointInRect(layout.box, Input.pointer)) this.closeShop();
    }
  }

  buyShopItem(index) {
    const shop = this.shop;
    if (!shop) return;
    const item = shop.items[index];
    if (!item || item.sold) return;
    if (this.gold < item.price) {
      this.light.notify(t("event.merchantNoGold", { v: item.price }), { color: "#ef9a9a" });
      return;
    }
    const bonus = this.manager.capBonus();
    if (this.manager.slots.isFull(bonus)) {
      this.closeShop();
      this.replacePanel = { dropId: null, equipmentId: item.id, field: null, shop: true, price: item.price };
      this.replaceConfirm = null;
      makeFloater(this.floaters, this.player.x, this.player.y - 46, t("equipment.fullReplaceHint"), {
        color: "#ffb300",
        size: 16,
        life: 1.6,
      });
      return;
    }
    this.gold -= item.price;
    item.sold = true;
    shop.items.splice(index, 1);
    this.manager.slots.add(item.id, bonus);
    this.manager.equip(item.id);
    const name = t(`equipment.${item.id}.name`);
    this.light.notify(t("event.merchantBought", { name }), { color: "#c5e1a5" });
    makeFloater(this.floaters, this.player.x, this.player.y - 50, t("event.merchantBought", { name }), {
      color: "#c5e1a5",
      size: 16,
      life: 1.8,
    });
    sfx("click");
  }

  renderShop(ctx) {
    if (!this.shop) return;
    drawShopPanel(ctx, this.manager, this.shop, this.gold);
  }

  renderRoomEvents(ctx) {
    const ev = this.roomEvent;
    if (!ev || ev.used) return;
    const x = this.camera.sx(ev.x);
    const y = this.camera.sy(ev.y);
    const meta = EVENT_META[ev.type];
    if (ev.type === "merchant") {
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath();
      ctx.ellipse(x, y + 18, 26, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5d4037";
      ctx.fillRect(x - 22, y - 14, 44, 30);
      ctx.fillStyle = "#8d6e63";
      ctx.beginPath();
      ctx.moveTo(x - 26, y - 14);
      ctx.lineTo(x, y - 30);
      ctx.lineTo(x + 26, y - 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ffd54f";
      ctx.beginPath();
      ctx.arc(x, y + 2, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (ev.type === "altar") {
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath();
      ctx.ellipse(x, y + 16, 26, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#455a64";
      ctx.fillRect(x - 20, y - 8, 40, 24);
      ctx.fillStyle = "#37474f";
      ctx.fillRect(x - 26, y - 16, 52, 10);
      const pulse = 0.6 + 0.4 * Math.sin(this.time * 3);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = "#ef5350";
      ctx.beginPath();
      ctx.arc(x, y - 22, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = meta.color;
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(t(meta.nameKey), x, y - 34);
    const rect = { x: ev.x - 28, y: ev.y - 26, w: 56, h: 52 };
    const near = rectReach(rect, this.player.x, this.player.y, CHEST_CONFIG.reach);
    if (near) {
      ctx.fillStyle = "#ffffff";
      ctx.font = `12px ${FONT}`;
      ctx.fillText(t(`event.${ev.type}.prompt`), x, y + 34);
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  renderChestMonster(ctx, e, cx, cy, r) {
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.85, r * 0.95, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    const bob = Math.sin(this.time * 5 + (e.id || 0)) * 2;
    const y = cy + bob;
    ctx.fillStyle = "#6d4c41";
    ctx.fillRect(cx - r, y - r * 0.4, r * 2, r * 1.1);
    ctx.fillStyle = "#8d6e63";
    ctx.fillRect(cx - r, y - r * 0.8, r * 2, r * 0.45);
    ctx.fillStyle = "#ffd54f";
    ctx.fillRect(cx - 3, y - r * 0.3, 6, r * 0.5);
    ctx.strokeStyle = "#aed581";
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - r, y - r * 0.8, r * 2, r * 1.5);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx - r * 0.4, y - r * 0.15, 3, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.4, y - r * 0.15, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#263238";
    ctx.beginPath();
    ctx.arc(cx - r * 0.4, y - r * 0.15, 1.4, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.4, y - r * 0.15, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * (r * 0.35) - 3, y + r * 0.7);
      ctx.lineTo(cx + i * (r * 0.35), y + r * 0.95);
      ctx.lineTo(cx + i * (r * 0.35) + 3, y + r * 0.7);
      ctx.closePath();
      ctx.fill();
    }
    const bw = r * 2.2;
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(cx - bw / 2, y - r - 16, bw, 5);
    ctx.fillStyle = "#aed581";
    ctx.fillRect(cx - bw / 2, y - r - 16, bw * Math.max(0, e.hp / e.maxHp), 5);
    ctx.fillStyle = "#aed581";
    ctx.font = `bold 12px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(t("event.chestMonster.name"), cx, y - r - 20);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  updateChatAmbient(dt) {
    this.chatAmbientCd -= dt;
    if (this.chatAmbientCd > 0) return;
    this.chatAmbientCd = LIGHT_CONFIG.chat.ambientInterval;
    const sources = [];
    if (this.player.characterId) {
      const self = t(`chat.self.${this.player.characterId}`);
      if (Array.isArray(self)) sources.push(self);
    }
    if (this.player.characterId === "elf" && this.summons.length > 0) {
      const s = t("chat.summon");
      if (Array.isArray(s)) sources.push(s);
    }
    const mon = t("chat.monster");
    if (Array.isArray(mon)) sources.push(mon);
    const sys = t("chat.system");
    if (Array.isArray(sys)) sources.push(sys);
    if (this.campaign.state === "boss" && this.bossEntity) {
      const d = t(`chat.dragon.${this.bossEntity.dragonId}`);
      if (Array.isArray(d)) sources.push(d);
    }
    if (sources.length === 0) return;
    const pool = sources[Math.floor(this.light.rng() * sources.length)];
    const line = this.light.pickFrom(pool);
    if (line) this.light.say(line);
  }

  nearestAffixDebug() {
    const fr = this.campaign.floorRun;
    const list = fr ? fr.enemies : this.bossMinions;
    if (!list) return null;
    let best = null;
    let bd = 220 * 220;
    for (const e of list) {
      if (!e.alive || (!e.affix && !e.funAffix && !e.funAffix2)) continue;
      const d = dist2(e, this.player);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    if (!best) return null;
    const parts = [];
    if (best.affix) parts.push(t(`enemy.affix.${best.affix}.name`));
    if (best.funAffix) parts.push(t(`enemy.funAffix.${best.funAffix}.name`));
    if (best.funAffix2) parts.push(t(`enemy.funAffix.${best.funAffix2}.name`));
    if (best.chestMonster) parts.push(t("event.chestMonster.name"));
    return parts.length ? parts.join("+") : null;
  }

  clearChestFlow() {
    this.chest = null;
    this.chestOptions = null;
    this.chestField = new DropField();
    this.chestCenter = null;
  }

  migrateChestState() {
    if (this.chest && this.chest.opened) {
      const fr = this.campaign.floorRun;
      if (fr) this.chestOpenedFloor = fr.floor;
      this.clearChestFlow();
      makeFloater(this.floaters, this.player.x, this.player.y - 60, t("chest.cleaned"), {
        color: "#ffb300",
        size: 15,
        life: 2.0,
      });
      return true;
    }
    return false;
  }

  selectChestOption(index) {
    const opts = this.chestOptions;
    if (!opts) return;
    const drop = opts.drops[index];
    if (!drop) return;
    for (const other of opts.drops) {
      if (other.id !== drop.id) this.chestField.collect(other.id);
    }
    this.chestOptions = null;
    const bonus = this.manager.capBonus();
    if (this.manager.slots.isFull(bonus)) {
      this.replacePanel = { dropId: drop.id, equipmentId: drop.equipmentId, field: this.chestField };
      this.replaceConfirm = null;
      makeFloater(
        this.floaters,
        this.player.x,
        this.player.y - 46,
        t("equipment.fullReplaceHint"),
        { color: "#ffb300", size: 16, life: 1.6 }
      );
      return;
    }
    const r = this.manager.pickupFromField(this.chestField, drop.id);
    if (r.status === "ok") {
      makeFloater(
        this.floaters,
        this.player.x,
        this.player.y - 46,
        t("equipment.got", { name: t(`equipment.${r.equipmentId}.name`) }),
        { color: "#c5e1a5", size: 16, life: 1.6 }
      );
      if (fxEnabled()) {
        spawnBurst(this.particles, this.player.x, this.player.y, "#c5e1a5", fxParticleCount(10), { speedMax: 140, life: 0.5, rMax: 3 });
      }
    } else if (r.status === "roleMismatch") {
      makeFloater(this.floaters, this.player.x, this.player.y - 46, r.text, {
        color: "#ef9a9a",
        size: 16,
        life: 1.6,
      });
    } else if (r.status === "full") {
      this.replacePanel = { dropId: drop.id, equipmentId: drop.equipmentId, field: this.chestField };
      this.replaceConfirm = null;
    } else {
      makeFloater(this.floaters, this.player.x, this.player.y - 46, t("equipment.missing"), {
        color: "#ef9a9a",
        size: 16,
        life: 1.6,
      });
    }
  }

  renderEquipmentUi(ctx) {
    const rects = equipBarRects(this.manager.capBonus());
    drawEquipmentBar(ctx, this.manager, { hoverIndex: this.hoverIndex, selectedIndex: this.selectedIndex });
    const items = this.manager.slots.items;
    let tipId = null;
    let tipX = 0;
    let tipY = 0;
    if (this.hoverIndex >= 0 && this.hoverIndex < items.length) {
      tipId = items[this.hoverIndex];
      tipX = Input.pointer.x + 18;
      tipY = Input.pointer.y + 18;
    } else if (this.selectedIndex >= 0 && this.selectedIndex < items.length) {
      tipId = items[this.selectedIndex];
      const r = rects[this.selectedIndex];
      tipX = r.x + r.w + 12;
      tipY = r.y;
    }
    if (tipId && !this.confirmTarget && !this.replacePanel) {
      const data = buildTooltipData(this.manager, tipId);
      if (data) {
        const size = tooltipSize(data);
        const pos = clampTooltipPos(tipX, tipY, size.w, size.h);
        drawTooltip(ctx, data, pos.x, pos.y);
      }
    }
    if (this.dragIndex >= 0 && this.dragIndex < items.length) {
      drawEquipIcon(ctx, items[this.dragIndex], Input.pointer.x, Input.pointer.y);
    }
    if (this.confirmTarget) {
      drawDropConfirm(ctx, this.confirmTarget);
    }
    if (this.pickupConfirm) {
      drawPickupConfirm(ctx, this.pickupConfirm.equipmentId);
    }
    if (this.skillEquipPrompt) {
      drawSkillEquipPrompt(ctx, this.skillEquipPrompt.skillId, this.skillEquipPrompt.level);
    }
    if (this.replacePanel) {
      drawReplacePanel(ctx, this.manager, this.replacePanel, { confirm: this.replaceConfirm });
    }
  }

  renderChest(ctx) {
    if (this.chest) {
      const x = this.camera.sx(this.chest.x);
      const y = this.camera.sy(this.chest.y);
      ctx.fillStyle = "#6d4c41";
      ctx.fillRect(x - 24, y - 12, 48, 26);
      ctx.fillStyle = "#8d6e63";
      ctx.fillRect(x - 24, y - 18, 48, 10);
      ctx.fillStyle = "#ffd54f";
      ctx.fillRect(x - 4, y - 8, 8, 12);
      ctx.strokeStyle = "#ffd54f";
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 24, y - 18, 48, 32);
      ctx.fillStyle = "#ffd54f";
      ctx.font = `bold 13px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(t("chest.name"), x, y - 24);
      const near = rectReach(
        { x: this.chest.x - 26, y: this.chest.y - 20, w: 52, h: 40 },
        this.player.x,
        this.player.y,
        CHEST_CONFIG.reach
      );
      if (near) {
        ctx.fillStyle = "#ffffff";
        ctx.font = `12px ${FONT}`;
        ctx.fillText(t("chest.prompt"), x, y + 34);
      }
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
    }
    if (this.chestOptions) {
      const rects = chestOptionLayout(this.chestCenter, this.chestOptions.drops.length);
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        const id = this.chestOptions.drops[i].equipmentId;
        const eq = equipmentById(id);
        const color = eq ? EQUIP_QUALITY[eq.quality].color : "#90a4ae";
        const hovered = i === this.chestOptions.hoverIndex;
        const sx = this.camera.sx(r.x);
        const sy = this.camera.sy(r.y);
        ctx.fillStyle = hovered ? "rgba(28,35,48,0.95)" : "rgba(16,21,28,0.9)";
        ctx.fillRect(sx, sy, r.w, r.h);
        ctx.strokeStyle = hovered ? "#ffd54f" : color;
        ctx.lineWidth = hovered ? 3 : 2;
        ctx.strokeRect(sx, sy, r.w, r.h);
        drawEquipIcon(ctx, id, sx + r.w / 2, sy + 26);
        ctx.fillStyle = color;
        ctx.font = `bold 13px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(t(`equipment.${id}.name`), sx + r.w / 2, sy + 46);
        ctx.fillStyle = "#90a4ae";
        ctx.font = `11px ${FONT}`;
        ctx.fillText(t(`equipment.quality.${eq ? eq.quality : "common"}`), sx + r.w / 2, sy + 66);
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
      }
      {
        const rr = this.chestRerollRect();
        const sx = this.camera.sx(rr.x);
        const sy = this.camera.sy(rr.y);
        const can = this.canRerollChest();
        const hovered =
          can &&
          Input.pointer.x >= sx &&
          Input.pointer.x <= sx + rr.w &&
          Input.pointer.y >= sy &&
          Input.pointer.y <= sy + rr.h;
        ctx.fillStyle = can ? (hovered ? "rgba(40,52,70,0.95)" : "rgba(20,26,36,0.9)") : "rgba(20,26,36,0.5)";
        ctx.fillRect(sx, sy, rr.w, rr.h);
        ctx.strokeStyle = can ? (hovered ? "#ffd54f" : "#607d8b") : "#455a64";
        ctx.lineWidth = can ? 2 : 1;
        ctx.strokeRect(sx, sy, rr.w, rr.h);
        ctx.fillStyle = can ? "#ffd54f" : "#78909c";
        ctx.font = `13px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const fr = this.campaign.floorRun;
        const label =
          fr && fr.floor === CHEST_CONFIG.bossFloor
            ? t("chest.rerollBoss")
            : this.chestRerollUsed
              ? t("chest.rerollUsed")
              : t("chest.reroll", { n: CHEST_REROLL_CONFIG.perFloor });
        ctx.fillText(label, sx + rr.w / 2, sy + rr.h / 2, rr.w - 12);
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
      }
      if (this.chestOptions.hoverIndex !== -1) {
        const data = buildTooltipData(
          this.manager,
          this.chestOptions.drops[this.chestOptions.hoverIndex].equipmentId
        );
        if (data) {
          const size = tooltipSize();
          const pos = clampTooltipPos(Input.pointer.x + 18, Input.pointer.y + 18, size.w, size.h);
          drawTooltip(ctx, data, pos.x, pos.y);
        }
      }
    }
  }

  updateEffects(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.life -= dt;
      if (e.life <= 0) {
        this.effects[i] = this.effects[this.effects.length - 1];
        this.effects.pop();
      }
    }
  }

  render(ctx) {
    const sh = shakeOffset(this.game.shake || 0, this.game.shakeMag);
    this.camera.x += sh.x;
    this.camera.y += sh.y;
    this.renderRoom(ctx, this.room);
    this.renderPools(ctx);
    drawZones(ctx, this.zones, this.camera, this.time);
    this.renderDrops(ctx);
    this.renderObstacles(ctx, "low");
    this.renderBossAttacks(ctx);
    this.renderEnemies(ctx);
    this.renderSummons(ctx);
    this.renderBoss(ctx);
    this.renderProjectiles(ctx);
    this.renderEnemyShots(ctx);
    this.drawCombatAura(ctx);
    this.player.draw(ctx, this.camera);
    this.drawBondAura(ctx);
    this.renderObstacles(ctx, "tall");
    this.renderEffects(ctx);
    drawParticles(ctx, this.particles, this.camera);
    drawFloaters(ctx, this.floaters, this.camera);
    this.renderLabels(ctx);
    this.renderChest(ctx);
    this.renderRoomEvents(ctx);
    this.renderEquipmentUi(ctx);
    this.renderShop(ctx);
    this.drawBondAnnounce(ctx);
    this.drawBondScreenFx(ctx);
    this.light.draw(ctx);
    this.camera.x -= sh.x;
    this.camera.y -= sh.y;
  }

  renderRoom(ctx, room) {
    ctx.fillStyle = "#10151c";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const f = room.floor;
    ctx.fillStyle = "#171e28";
    ctx.fillRect(this.camera.sx(f.x), this.camera.sy(f.y), f.w, f.h);
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    const gs = 120;
    for (let x = Math.floor(f.x / gs) * gs; x <= f.x + f.w; x += gs) {
      ctx.moveTo(this.camera.sx(x), this.camera.sy(f.y));
      ctx.lineTo(this.camera.sx(x), this.camera.sy(f.y + f.h));
    }
    for (let y = Math.floor(f.y / gs) * gs; y <= f.y + f.h; y += gs) {
      ctx.moveTo(this.camera.sx(f.x), this.camera.sy(y));
      ctx.lineTo(this.camera.sx(f.x + f.w), this.camera.sy(y));
    }
    ctx.stroke();
    const dc = 72;
    for (let gx = Math.floor(f.x / dc) * dc; gx < f.x + f.w; gx += dc) {
      for (let gy = Math.floor(f.y / dc) * dc; gy < f.y + f.h; gy += dc) {
        const hsh = ((gx * 73856093) ^ (gy * 19349663)) >>> 0;
        if (hsh % 11 !== 0) continue;
        const dx2 = gx + (hsh % 53);
        const dy2 = gy + ((hsh >> 7) % 47);
        if (dx2 > f.x + f.w - 8 || dy2 > f.y + f.h - 8) continue;
        if (hsh % 3 === 0) {
          ctx.strokeStyle = "rgba(102,187,106,0.35)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(this.camera.sx(dx2), this.camera.sy(dy2));
          ctx.lineTo(this.camera.sx(dx2 - 3), this.camera.sy(dy2 - 7));
          ctx.moveTo(this.camera.sx(dx2), this.camera.sy(dy2));
          ctx.lineTo(this.camera.sx(dx2 + 4), this.camera.sy(dy2 - 6));
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(144,164,174,0.3)";
          ctx.beginPath();
          ctx.arc(this.camera.sx(dx2), this.camera.sy(dy2), 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.fillStyle = "#2c3540";
    for (const w of room.walls) {
      ctx.fillRect(this.camera.sx(w.x), this.camera.sy(w.y), w.w, w.h);
    }
    const fr = this.campaign.floorRun;
    if (fr && fr.bossDoor && fr.bossDoor.mounted) {
      const r = fr.bossDoor.rect;
      ctx.fillStyle = fr.bossDoor.open ? "#ab47bc" : "#c62828";
      ctx.fillRect(this.camera.sx(r.x), this.camera.sy(r.y), r.w, r.h);
      ctx.fillStyle = "#ffd54f";
      ctx.font = `bold 14px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(fr.bossDoor.label, this.camera.sx(r.x + r.w / 2), this.camera.sy(r.y) - 6);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
    } else if (fr && fr.door) {
      ctx.fillStyle = fr.door.color();
      ctx.fillRect(this.camera.sx(room.door.x), this.camera.sy(room.door.y), room.door.w, room.door.h);
    } else if (!fr && room.door) {
      ctx.fillStyle = this.campaign.state === "roundEnd" ? "#43a047" : "#37474f";
      ctx.fillRect(this.camera.sx(room.door.x), this.camera.sy(room.door.y), room.door.w, room.door.h);
    }
    if (fr && fr.branches && fr.state === "cleared") {
      for (const b of fr.branches) {
        ctx.fillStyle = b.selected ? "rgba(255,213,79,0.35)" : "rgba(79,142,247,0.22)";
        ctx.fillRect(this.camera.sx(b.rect.x), this.camera.sy(b.rect.y), b.rect.w, b.rect.h);
        ctx.strokeStyle = b.locked ? "#546e7a" : "#4f8ef7";
        ctx.lineWidth = 2;
        ctx.strokeRect(this.camera.sx(b.rect.x), this.camera.sy(b.rect.y), b.rect.w, b.rect.h);
        ctx.fillStyle = "#ffd54f";
        ctx.font = `13px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(b.info, this.camera.sx(b.rect.x + b.rect.w / 2), this.camera.sy(b.rect.y) - 4);
      }
    }
  }

  renderDrops(ctx) {
    const fr = this.campaign.floorRun;
    const field = fr ? fr.drops : this.campaign.bossDrops;
    if (!field) return;
    for (const d of field.drops) {
      const x = this.camera.sx(d.x);
      const y = this.camera.sy(d.y);
      if (d.kind === "gem") {
        ctx.fillStyle = "#66bb6a";
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(d.spin ?? 0);
        ctx.fillRect(-5, -5, 10, 10);
        ctx.restore();
      } else if (d.kind === "skillCard") {
        ctx.fillStyle = "#ffd54f";
        ctx.fillRect(x - 6, y - 8, 12, 16);
        ctx.strokeStyle = "#8d6e63";
        ctx.lineWidth = 1;
        ctx.strokeRect(x - 6, y - 8, 12, 16);
      } else {
        const eq = equipmentById(d.equipmentId);
        const qColor = eq && EQUIP_QUALITY[eq.quality] ? EQUIP_QUALITY[eq.quality].color : "#bdbdbd";
        if (this.isFilteredDrop(d)) {
          ctx.globalAlpha = 0.45;
          ctx.fillStyle = qColor;
          ctx.beginPath();
          ctx.arc(x, y, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.55)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, 13, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = qColor;
          ctx.beginPath();
          ctx.arc(x, y, 8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  renderObstacles(ctx, layer) {
    const obstacles = this.room.obstacles || [];
    for (const o of obstacles) {
      if (!o.alive) continue;
      const low = o.kind === "semi";
      if ((layer === "low") !== low) continue;
      this.drawObstacle(ctx, o);
    }
  }

  drawObstacle(ctx, o) {
    drawObstacleShape(ctx, o, this.camera.sx(o.x), this.camera.sy(o.y), this.time);
  }

  drawMonster(ctx, e, cx, cy, r) {
    const def = monsterDef(e.kind) || monsterDef("bug");
    const art = (def && def.art) || { body: "#8bc34a" };
    const body = art.body || "#8bc34a";
    const accent = art.accent || body;
    const anim = (art.anim || 8) * this.time + (e.id || 0);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.85, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    const bob = Math.sin(anim) * 1.5;
    const y = cy + bob;
    switch (e.kind) {
      case "bug": {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        for (let i = -1; i <= 1; i++) {
          const lx = Math.sin(anim * 2 + i) * 2;
          ctx.beginPath();
          ctx.moveTo(cx - r * 0.7, y + i * r * 0.4);
          ctx.lineTo(cx - r * 1.2 + lx, y + i * r * 0.55);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(cx + r * 0.7, y + i * r * 0.4);
          ctx.lineTo(cx + r * 1.2 - lx, y + i * r * 0.55);
          ctx.stroke();
        }
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(cx, y, r, r * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = art.belly || accent;
        ctx.beginPath();
        ctx.ellipse(cx, y + r * 0.25, r * 0.6, r * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.3, y - r * 0.6);
        ctx.lineTo(cx - r * 0.55, y - r * 1.1);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx + r * 0.3, y - r * 0.6);
        ctx.lineTo(cx + r * 0.55, y - r * 1.1);
        ctx.stroke();
        break;
      }
      case "butterfly": {
        const flap = Math.sin(anim * 2) * 0.5 + 0.8;
        ctx.fillStyle = art.wing || accent;
        ctx.beginPath();
        ctx.ellipse(cx - r * 0.8, y - r * 0.2, r * 0.75 * flap, r * 0.95, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(cx + r * 0.8, y - r * 0.2, r * 0.75 * flap, r * 0.95, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(cx, y, r * 0.35, r * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = art.accent || "#ffffff";
        for (let i = 0; i < 3; i++) {
          const a = anim + (i * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 0.8, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case "skeleton":
      case "archer": {
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.arc(cx, y - r * 0.45, r * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#263238";
        ctx.beginPath();
        ctx.arc(cx - r * 0.2, y - r * 0.5, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx + r * 0.2, y - r * 0.5, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.lineTo(cx, y + r * 0.7);
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          const ry = y + r * 0.15 + i * r * 0.2;
          ctx.beginPath();
          ctx.moveTo(cx - r * 0.45, ry);
          ctx.lineTo(cx + r * 0.45, ry);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.6, y + r * 0.1);
        ctx.lineTo(cx + r * 0.6, y + r * 0.1);
        ctx.stroke();
        if (e.kind === "archer") {
          ctx.strokeStyle = art.accent || "#8d6e63";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(cx + r * 0.8, y, r * 0.7, -Math.PI / 2.4, Math.PI / 2.4);
          ctx.stroke();
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx + r * 0.8 + Math.cos(-Math.PI / 2.4) * r * 0.7, y + Math.sin(-Math.PI / 2.4) * r * 0.7);
          ctx.lineTo(cx + r * 0.8 + Math.cos(Math.PI / 2.4) * r * 0.7, y + Math.sin(Math.PI / 2.4) * r * 0.7);
          ctx.stroke();
        }
        break;
      }
      case "slime": {
        const squish = 1 + Math.sin(anim) * 0.12;
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(cx, y + r * 0.2, r * squish, r * (1.6 - squish * 0.5), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = art.belly || accent;
        ctx.beginPath();
        ctx.ellipse(cx - r * 0.25, y - r * 0.15, r * 0.3, r * 0.22, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1b5e20";
        ctx.beginPath();
        ctx.arc(cx - r * 0.3, y + r * 0.05, r * 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx + r * 0.3, y + r * 0.05, r * 0.1, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case "alchemist": {
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.7, y + r);
        ctx.lineTo(cx, y - r * 0.9);
        ctx.lineTo(cx + r * 0.7, y + r);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffcc80";
        ctx.beginPath();
        ctx.arc(cx, y - r * 0.75, r * 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(cx + r * 0.65, y + r * 0.2 + Math.sin(anim * 1.5) * 2, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + r * 0.4, y);
        ctx.lineTo(cx + r * 0.65, y + r * 0.2);
        ctx.stroke();
        break;
      }
      case "gargoyle": {
        ctx.fillStyle = accent;
        const wingFlap = Math.sin(anim) * 0.25;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.5, y - r * 0.2);
        ctx.lineTo(cx - r * 1.4, y - r * (0.8 + wingFlap));
        ctx.lineTo(cx - r * 0.6, y + r * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx + r * 0.5, y - r * 0.2);
        ctx.lineTo(cx + r * 1.4, y - r * (0.8 + wingFlap));
        ctx.lineTo(cx + r * 0.6, y + r * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.moveTo(cx, y - r);
        ctx.lineTo(cx + r * 0.8, y + r * 0.4);
        ctx.lineTo(cx + r * 0.4, y + r);
        ctx.lineTo(cx - r * 0.4, y + r);
        ctx.lineTo(cx - r * 0.8, y + r * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.4, y - r * 0.7);
        ctx.lineTo(cx - r * 0.55, y - r * 1.2);
        ctx.lineTo(cx - r * 0.15, y - r * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx + r * 0.4, y - r * 0.7);
        ctx.lineTo(cx + r * 0.55, y - r * 1.2);
        ctx.lineTo(cx + r * 0.15, y - r * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ff7043";
        ctx.beginPath();
        ctx.arc(cx - r * 0.25, y - r * 0.35, r * 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx + r * 0.25, y - r * 0.35, r * 0.1, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case "curseMage": {
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.75, y + r);
        ctx.quadraticCurveTo(cx, y - r * 1.1, cx + r * 0.75, y + r);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(cx, y - r * 0.55, r * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#263238";
        ctx.beginPath();
        ctx.arc(cx, y - r * 0.55, r * 0.18, 0, Math.PI * 2);
        ctx.fill();
        const orbY = y - r * 0.9 + Math.sin(anim * 1.3) * 3;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + r * 0.7, y + r * 0.5);
        ctx.lineTo(cx + r * 0.85, orbY);
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(cx + r * 0.85, orbY - 4, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      default: {
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.arc(cx, y, r, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }
  }

  renderPools(ctx) {
    for (const pool of this.enemyPools) {
      const cx = this.camera.sx(pool.x);
      const cy = this.camera.sy(pool.y);
      const k = Math.max(0, pool.life / pool.maxLife);
      ctx.globalAlpha = 0.3 + 0.25 * k;
      ctx.fillStyle = pool.color;
      ctx.beginPath();
      ctx.ellipse(cx, cy, pool.radius, pool.radius * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.5 * k;
      ctx.strokeStyle = pool.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, pool.radius * (0.7 + 0.3 * Math.sin(this.time * 3)), pool.radius * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  renderEnemies(ctx) {
    const fr = this.campaign.floorRun;
    const list = fr ? fr.enemies : this.bossMinions;
    if (!list) return;
    for (const e of list) {
      if (!e.alive) continue;
      const winding = e.windup > 0;
      const prog = winding && e.windupMax > 0 ? 1 - e.windup / e.windupMax : 0;
      const r = (e.radius ?? ENEMY_RADIUS) * (winding ? 1 + 0.18 * prog : 1);
      const cx = this.camera.sx(e.x);
      const cy = this.camera.sy(e.y);
      if (e.chestMonster) {
        this.renderChestMonster(ctx, e, cx, cy, r);
        continue;
      }
      this.drawMonster(ctx, e, cx, cy, r);
      if (e.hitFlash > 0) {
        ctx.globalAlpha = Math.min(0.75, (e.hitFlash / 0.14) * 0.75);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.05, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (e.giant) {
        const bw = r * 2.2;
        const bx = cx - bw / 2;
        const by = cy - r - 18;
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(bx, by, bw, 6);
        ctx.fillStyle = "#ff7043";
        ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), 6);
        ctx.fillStyle = "#ffcc80";
        ctx.font = `bold 12px ${FONT}`;
        ctx.textAlign = "center";
        ctx.fillText(t("giant.prefix") + t(`giant.${e.kind}.name`), cx, by - 14);
        ctx.textAlign = "left";
        if (e.shield > 0) {
          ctx.strokeStyle = "#90caf9";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (e.swindup > 0) {
          const sk = GIANT_CONFIG.skills[e.giantSkill];
          ctx.strokeStyle = sk.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(cx, cy, r + 10 + (1 - e.swindup / sk.windup) * 8, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      if (e.affix) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = `11px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(t(`enemy.affix.${e.affix}.name`), cx, cy - r - 6);
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
      }
      let funLabelY = e.affix ? 18 : 6;
      for (const faId of [e.funAffix, e.funAffix2]) {
        if (!faId) continue;
        const fa = MONSTER_AFFIX_POOL.pool[faId];
        if (fa) {
          ctx.strokeStyle = fa.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = fa.color;
          ctx.font = `11px ${FONT}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillText(t(fa.nameKey), cx, cy - r - funLabelY);
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          funLabelY += 12;
        }
      }
      if (winding && fxEnabled()) {
        const elite = !!e.affix;
        const color = elite ? ENEMY_FX.telegraph.eliteColor : ENEMY_FX.telegraph.meleeColor;
        const mul = elite ? ENEMY_FX.elite.telegraphMul : 1;
        ctx.globalAlpha = 0.45 + 0.45 * prog;
        ctx.strokeStyle = color;
        if (e.windupKind === "ranged") {
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(cx, cy, r + (8 + 12 * prog) * mul, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const ang = Math.atan2(this.player.y - e.y, this.player.x - e.x);
          ctx.lineWidth = ENEMY_FX.telegraph.arcWidth;
          ctx.beginPath();
          ctx.arc(cx, cy, (r + 14) * mul * (0.55 + 0.45 * prog), ang - 0.6, ang + 0.6);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.35 * prog;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        if (elite) {
          ctx.fillStyle = color;
          ctx.font = `11px ${FONT}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillText(t("enemy.windup"), cx, cy - r - 18);
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
        }
      }
    }
  }

  renderBossAttacks(ctx) {
    for (const a of this.bossAttacks) {
      const prog = 1 - Math.max(0, a.t) / a.maxT;
      const dragon = DRAGON_CONFIG[this.bossEntity ? this.bossEntity.dragonId : ""] || this.bossDragon;
      const color = dragon ? dragon.colors.telegraph : "#ffffff";
      ctx.globalAlpha = 0.35 + 0.4 * prog;
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      if (a.kind === "fireRain") {
        for (const m of a.marks) {
          ctx.beginPath();
          ctx.arc(this.camera.sx(m.x), this.camera.sy(m.y), m.r * (0.6 + 0.4 * prog), 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 0.15 + 0.2 * prog;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(this.camera.sx(m.x), this.camera.sy(m.y), m.r * 0.7, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.35 + 0.4 * prog;
        }
      } else if (a.kind === "iceRing") {
        const startR = a.startRadius ?? a.data.startRadius;
        const r = startR + (a.data.safeRadius - startR) * prog;
        ctx.beginPath();
        ctx.arc(this.camera.sx(a.center.x), this.camera.sy(a.center.y), r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.2;
        ctx.beginPath();
        ctx.arc(this.camera.sx(a.center.x), this.camera.sy(a.center.y), a.data.safeRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.35 + 0.4 * prog;
      } else if (a.kind === "lightning") {
        ctx.beginPath();
        ctx.arc(this.camera.sx(a.x), this.camera.sy(a.y), a.data.radius * (0.7 + 0.3 * prog), 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(this.camera.sx(a.x), this.camera.sy(a.y) - a.data.radius);
        ctx.lineTo(this.camera.sx(a.x), this.camera.sy(a.y) + a.data.radius);
        ctx.stroke();
      } else if (a.kind === "shadowBurst") {
        ctx.beginPath();
        ctx.arc(this.camera.sx(a.x), this.camera.sy(a.y), a.data.radius * (0.5 + 0.5 * prog), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.15 + 0.25 * prog;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(this.camera.sx(a.x), this.camera.sy(a.y), a.data.radius * 0.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (a.kind === "phaseSkill") {
        const b = this.bossEntity;
        ctx.globalAlpha = 0.06 + 0.12 * prog;
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        ctx.globalAlpha = 0.4 + 0.5 * prog;
        ctx.strokeStyle = color;
        ctx.lineWidth = 4;
        if (b) {
          const r = 60 + 460 * prog;
          ctx.beginPath();
          ctx.arc(this.camera.sx(b.x), this.camera.sy(b.y), r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = color;
        ctx.font = `bold 18px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(t(a.data.nameKey), VIEW_W / 2, 40);
        ctx.textAlign = "left";
      }
      ctx.globalAlpha = 1;
    }
  }

  renderBoss(ctx) {
    const b = this.bossEntity;
    if (!b || !b.alive) return;
    const dragon = DRAGON_CONFIG[b.dragonId] || this.bossDragon;
    const colors = dragon ? dragon.colors : { body: "#ab47bc", accent: "#e1bee7", telegraph: "#ba68c8" };
    const x = this.camera.sx(b.x);
    const y = this.camera.sy(b.y);
    const facing = Math.atan2(this.player.y - b.y, this.player.x - b.x);
    if (this.bossDowned()) {
      drawDragon(ctx, {
        dragonId: b.dragonId,
        x,
        y,
        facing,
        time: this.time,
        pose: "downed",
        wakeK: 1,
      });
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
      ctx.strokeStyle = "#90a4ae";
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.4 + 0.4 * pulse;
      ctx.beginPath();
      ctx.arc(x, y, b.radius + 10 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#cfd8dc";
      ctx.font = `bold 13px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(t("boss.gathering"), x, y - b.radius - 12);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      return;
    }
    const dd = Math.hypot(this.player.x - b.x, this.player.y - b.y);
    const charging = dd < 240 && (b.windup || 0) <= 0;
    const wakeK = b.wakeT > 0 ? 1 - b.wakeT / 0.8 : 1;
    const pose = (b.windup || 0) > 0 ? "windup" : charging ? "charge" : b.wakeT > 0 ? "wake" : "hover";
    drawDragon(ctx, {
      dragonId: b.dragonId,
      x,
      y,
      facing,
      time: this.time,
      pose,
      wakeK,
    });
    if (b.phase >= 2) {
      ctx.strokeStyle = colors.telegraph;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(this.time * 8);
      ctx.beginPath();
      ctx.arc(x, y, b.radius + 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    const w = 110;
    ctx.fillStyle = "#222222";
    ctx.fillRect(x - w / 2, y - b.radius - 20, w, 10);
    ctx.fillStyle = b.phase >= 2 ? colors.telegraph : "#ef5350";
    ctx.fillRect(x - w / 2, y - b.radius - 20, w * Math.max(0, b.hp / b.maxHp), 10);
    if (dragon) {
      ctx.fillStyle = colors.accent;
      ctx.font = `bold 13px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(t(dragon.nameKey), x, y - b.radius - 24);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
    }
    if (b.windup > 0 && fxEnabled()) {
      const prog = b.windupMax > 0 ? 1 - b.windup / b.windupMax : 0;
      const ang = Math.atan2(this.player.y - b.y, this.player.x - b.x);
      ctx.globalAlpha = 0.45 + 0.45 * prog;
      ctx.strokeStyle = ENEMY_FX.telegraph.bossColor;
      ctx.lineWidth = ENEMY_FX.telegraph.arcWidth + 2;
      ctx.beginPath();
      ctx.arc(x, y, (b.radius + 16) * ENEMY_FX.boss.telegraphMul * (0.55 + 0.45 * prog), ang - 0.7, ang + 0.7);
      ctx.stroke();
      ctx.globalAlpha = 0.3 * prog;
      ctx.fillStyle = ENEMY_FX.telegraph.bossColor;
      ctx.beginPath();
      ctx.arc(x, y, b.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = ENEMY_FX.telegraph.bossColor;
      ctx.font = `bold 13px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(t("enemy.windup"), x, y - b.radius - 24);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
    }
  }

  renderProjectiles(ctx) {
    drawProjectiles(ctx, this.projectiles, this.camera);
  }

  renderEnemyShots(ctx) {
    drawProjectiles(ctx, this.enemyShots, this.camera);
  }

  renderEffects(ctx) {
    const room = this.room;
    for (const e of this.effects) {
      if (e.x !== undefined && e.y !== undefined) {
        const sx = this.camera.sx(e.x);
        const sy = this.camera.sy(e.y);
        const onScreen = sx > -240 && sx < VIEW_W + 240 && sy > -240 && sy < VIEW_H + 240;
        const inRoom =
          e.x > room.floor.x - 160 &&
          e.x < room.floor.x + room.floor.w + 160 &&
          e.y > room.floor.y - 160 &&
          e.y < room.floor.y + room.floor.h + 160;
        if (!onScreen && !inRoom) continue;
      }
      const a = Math.max(0, e.life / e.maxLife);
      if (e.kind === "chainArc") {
        drawChainArc(ctx, e, this.camera);
      } else if (e.kind === "chainSeg") {
        drawChainSeg(ctx, e, this.camera);
      } else if (e.kind === "stuckArrow") {
        ctx.globalAlpha = a;
        ctx.strokeStyle = "#eceff1";
        ctx.lineWidth = 2;
        const sx = this.camera.sx(e.x);
        const sy = this.camera.sy(e.y);
        ctx.beginPath();
        ctx.moveTo(sx - Math.cos(e.ang) * 10, sy - Math.sin(e.ang) * 10);
        ctx.lineTo(sx + Math.cos(e.ang) * 6, sy + Math.sin(e.ang) * 6);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.kind === "shockwave") {
        const prog = 1 - a;
        ctx.globalAlpha = a * 0.8;
        ctx.strokeStyle = e.color || "#ffb300";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(this.camera.sx(e.x), this.camera.sy(e.y), e.radius * (0.4 + prog * 0.7), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.kind === "slash") {
        const tier = fxTier(e.fxLevel || 1, false);
        ctx.globalAlpha = a;
        ctx.strokeStyle = tier.slashColor;
        ctx.lineWidth = tier.slashWidth;
        ctx.beginPath();
        ctx.arc(this.camera.sx(e.x), this.camera.sy(e.y), e.radius, e.ang - e.arc / 2, e.ang + e.arc / 2);
        ctx.stroke();
        if ((e.fxLevel || 1) >= 3) {
          ctx.globalAlpha = a * 0.5;
          ctx.lineWidth = tier.slashWidth * 1.8;
          ctx.beginPath();
          ctx.arc(this.camera.sx(e.x), this.camera.sy(e.y), e.radius * 1.06, e.ang - e.arc / 2, e.ang + e.arc / 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else if (e.kind === "pulse") {
        const prog = 1 - a;
        ctx.globalAlpha = a * 0.8;
        ctx.strokeStyle = e.color || "#ffd166";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(this.camera.sx(e.x), this.camera.sy(e.y), e.radius * (0.6 + prog * 0.55), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.kind === "bondRing") {
        const prog = 1 - e.life / e.maxLife;
        ctx.globalAlpha = (1 - prog) * 0.9;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(this.camera.sx(e.x), this.camera.sy(e.y), e.radius * (0.5 + prog * 0.9), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = (1 - prog) * 0.5;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(this.camera.sx(e.x), this.camera.sy(e.y), e.radius * (0.3 + prog * 0.55), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.kind === "muzzle") {
        const prog = 1 - e.life / e.maxLife;
        ctx.globalAlpha = (1 - prog) * 0.9;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(this.camera.sx(e.x), this.camera.sy(e.y), e.radius * (0.4 + prog * 0.8), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.kind === "bondBreakRing") {
        const prog = 1 - e.life / e.maxLife;
        ctx.globalAlpha = (1 - prog) * 0.7;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(this.camera.sx(e.x), this.camera.sy(e.y), e.radius * (1 - prog * 0.7), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (e.kind === "bondDragon") {
        const prog = 1 - e.life / e.maxLife;
        const alpha = prog < 0.12 ? prog / 0.12 : prog > 0.72 ? (1 - prog) / 0.28 : 1;
        const x = -160 + prog * (VIEW_W + 320);
        const y = 176 + Math.sin(prog * Math.PI * 2.1) * 44;
        ctx.globalAlpha = 0.8 * alpha;
        ctx.strokeStyle = e.color;
        ctx.lineCap = "round";
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(x - 96, y + 30);
        ctx.quadraticCurveTo(x - 34, y - 28, x + 28, y + 2);
        ctx.quadraticCurveTo(x + 72, y + 24, x + 116, y - 10);
        ctx.stroke();
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(x - 6, y - 12);
        ctx.quadraticCurveTo(x + 20, y - 54, x + 58, y - 42);
        ctx.moveTo(x - 6, y - 12);
        ctx.quadraticCurveTo(x, y - 58, x + 30, y - 64);
        ctx.stroke();
        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.arc(x + 120, y - 12, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  renderLabels(ctx) {
    const fr = this.campaign.floorRun;
    const floorPart = fr ? fr.floorLabel() : t("campaign.bossFloor");
    ctx.font = `bold 16px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#ffd54f";
    ctx.fillText(`${this.campaign.roundLabel()} · ${floorPart}`, 24, 116);
    const st = this.campaign.state;
    ctx.textAlign = "center";
    if (st === "floors" && fr && fr.state === "cleared") {
      ctx.fillStyle = "#b0bec5";
      ctx.font = `15px ${FONT}`;
      ctx.fillText(t("branch.selectHint"), VIEW_W / 2, 60);
    } else if (st === "bossDoor") {
      ctx.fillStyle = "#ff8a65";
      ctx.font = `bold 20px ${FONT}`;
      ctx.fillText(t("campaign.bossDoorOpen"), VIEW_W / 2, 60);
    } else if (st === "roundEnd") {
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(VIEW_W / 2 - 260, 250, 520, 130);
      ctx.fillStyle = "#ffd54f";
      ctx.font = `bold 26px ${FONT}`;
      ctx.fillText(this.lastFightLabel, VIEW_W / 2, 278);
      ctx.fillStyle = "#cfd8dc";
      ctx.font = `16px ${FONT}`;
      ctx.fillText(t("campaign.nextRoundHint"), VIEW_W / 2, 328);
    }
  }
}
