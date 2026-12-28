import { FLOOR_CONFIG, BOSS_CONFIG, roundDifficulty, DROP_RARITY_BOSS, DRAGON_ORDER, dragonForRound, BOSS_STATE, phase2RoundConfig } from "../config.js";
import { t } from "../data/zh-CN.js";
import { equipmentById, equipmentAllowedFor } from "../data/equipment.js";
import { FloorRun, LEVEL_EVENTS } from "./floors.js";
import { DropField, pickEquipmentId } from "./drops.js";
import { EquipmentSlots, collectEquipment, describeEquipment, roleOnlyText } from "./equipment-slots.js";

export const CAMPAIGN_EVENTS = {
  RUN_START: "campaign:start",
  ROUND_START: "campaign:roundStart",
  BOSS_DOOR_OPEN: "campaign:bossDoorOpen",
  BOSS_ENTER: "campaign:bossEnter",
  BOSS_HIT: "campaign:bossHit",
  BOSS_DEFEATED: "campaign:bossDefeated",
  BOSS_STUN: "campaign:bossStun",
  BOSS_WAKE: "campaign:bossWake",
  VICTORY: "campaign:victory",
  FAILED: "campaign:failed",
};

export class CampaignRun {
  constructor(opts = {}) {
    this.roundsToWin = opts.roundsToWin ?? 3;
    this.totalFloors = opts.totalFloors ?? FLOOR_CONFIG.totalFloors;
    this.rng = opts.rng ?? Math.random;
    this.characterId = opts.characterId ?? null;
    this.playerMaxHp = opts.playerHp ?? 100;
    this.playerHp = this.playerMaxHp;
    this.equipment = opts.equipment ?? new EquipmentSlots();
    this.listeners = new Map();
    this.state = "idle";
    this.round = 0;
    this.bossKills = 0;
    this.bossStateLog = [];
    this.kills = 0;
    this.elapsed = 0;
    this.deck = [];
    this.floorRun = null;
    this.boss = null;
    this.bossDrops = null;
    this.settlement = null;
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
    this.emit(CAMPAIGN_EVENTS.RUN_START, { roundsToWin: this.roundsToWin });
    this._startRound(1);
    return { ok: true };
  }

  _startRound(r) {
    this.round = r;
    const diff = roundDifficulty(r);
    this.floorRun = new FloorRun({
      totalFloors: this.totalFloors,
      rng: this.rng,
      equipment: this.equipment,
      difficultyMul: diff,
      characterId: this.characterId,
    });
    this.floorRun.on(LEVEL_EVENTS.FLOOR_CLEARED, (p) => {
      if (p.floor >= this.totalFloors) this._onFinalFloorCleared();
    });
    this.floorRun.start();
    this.state = "floors";
    this.emit(CAMPAIGN_EVENTS.ROUND_START, {
      round: r,
      label: t("campaign.roundLabel", { n: r }),
      difficulty: diff,
    });
  }

  _onFinalFloorCleared() {
    const fr = this.floorRun;
    const door = fr ? fr.bossDoor : null;
    if (!door || !door.mounted || !door.rect) {
      throw new Error("boss-door-missing-at-announcement");
    }
    this.state = "bossDoor";
    this.emit(CAMPAIGN_EVENTS.BOSS_DOOR_OPEN, { round: this.round, door });
  }

  enterBossFloor() {
    if (this.state !== "bossDoor") return { ok: false, reason: "not-at-boss-door" };
    if (this.floorRun) {
      this.floorRun.cleanupFloor();
      this.floorRun = null;
    }
    const hp = BOSS_CONFIG.baseHp * (1 + BOSS_CONFIG.hpMulPerRound * (this.round - 1));
    const dragonId = DRAGON_ORDER[(this.round - 1) % DRAGON_ORDER.length];
    const dragon = dragonForRound(this.round);
    this.boss = {
      hp,
      maxHp: hp,
      alive: true,
      phase: 1,
      state: "active",
      stunTime: 0,
      stunElapsed: 0,
      dragonId,
      dmgMul: 1,
      attackCdMul: 1,
      cdMul: 1,
      telegraphMul: 1,
      phase2Hp: hp * dragon.phase2.hpMul,
    };
    this.bossDrops = new DropField();
    this.state = "boss";
    this._bossTransition(null, "active");
    this.emit(CAMPAIGN_EVENTS.BOSS_ENTER, { round: this.round, hp, dragonId });
    return { ok: true };
  }

  _bossTransition(from, to) {
    const allowed = {
      "null>active": true,
      "active>stunned": true,
      "stunned>active": true,
      "stunned>dead": true,
      "active>dead": true,
    };
    const key = `${from}>${to}`;
    if (!allowed[key]) {
      console.warn(`[boss] invalid state transition ${key} round ${this.round}`);
    }
    this.bossStateLog.push({
      from,
      to,
      phase: this.boss ? this.boss.phase : 0,
      round: this.round,
      elapsed: this.elapsed,
      valid: !!allowed[key],
    });
  }

  _wakeBoss(forced) {
    const b = this.boss;
    const dragon = dragonForRound(this.round);
    const p2 = phase2RoundConfig(this.round);
    this._bossTransition("stunned", "active");
    b.state = "active";
    b.hp = b.phase2Hp;
    b.maxHp = b.phase2Hp;
    b.dmgMul = p2.dmgMul;
    b.attackCdMul = p2.attackCdMul;
    b.cdMul = p2.cdMul;
    b.telegraphMul = dragon.phase2.telegraphMul;
    if (forced) {
      console.warn(`[boss] force wake after ${b.stunElapsed.toFixed(1)}s downed round ${this.round}`);
    }
    this.emit(CAMPAIGN_EVENTS.BOSS_WAKE, { nameKey: dragon.nameKey, dragonId: b.dragonId, forced });
  }

  hitBoss(damage) {
    if (this.state !== "boss" || !this.boss || !this.boss.alive) return null;
    if (this.boss.state === "stunned") return null;
    this.boss.hp = Math.max(0, this.boss.hp - damage);
    this.emit(CAMPAIGN_EVENTS.BOSS_HIT, { hp: this.boss.hp, maxHp: this.boss.maxHp });
    if (this.boss.hp <= 0) {
      if (this.boss.phase === 1) {
        const dragon = dragonForRound(this.round);
        this.boss.phase = 2;
        this.boss.state = "stunned";
        this.boss.stunTime = BOSS_STATE.stunDuration;
        this.boss.stunElapsed = 0;
        this._bossTransition("active", "stunned");
        this.emit(CAMPAIGN_EVENTS.BOSS_STUN, { nameKey: dragon.nameKey, dragonId: this.boss.dragonId });
      } else {
        this.boss.alive = false;
        this._bossTransition("active", "dead");
        this._onBossDefeated();
      }
    }
    return this.boss;
  }

  tickStun(dt) {
    const b = this.boss;
    if (!b || b.state !== "stunned") return false;
    b.stunTime -= dt;
    b.stunElapsed += dt;
    const overdue = b.stunElapsed > BOSS_STATE.stunDuration * BOSS_STATE.forceWakeMul;
    if (b.stunTime > 0 && !overdue) return false;
    this._wakeBoss(overdue && b.stunTime > 0);
    return true;
  }

  _onBossDefeated() {
    this.bossKills += 1;
    this.kills += 1;
    const drops = [];
    for (let i = 0; i < BOSS_CONFIG.dropCount; i++) {
      const equipmentId = pickEquipmentId(this.rng, DROP_RARITY_BOSS, this.characterId);
      const drop = this.bossDrops.add({ kind: "equipment", equipmentId, x: 0, y: 0 });
      const pickup = this.takeBossEquipment(drop.id);
      drops.push({
        equipmentId,
        display: describeEquipment(equipmentId),
        pickedUp: pickup.status === "ok",
      });
    }
    this.emit(CAMPAIGN_EVENTS.BOSS_DEFEATED, {
      bossKillNumber: this.bossKills,
      fightLabel: t("campaign.bossFight", { n: this.bossKills }),
      round: this.round,
      dragonId: this.boss ? this.boss.dragonId : null,
      drops,
    });
    if (this.bossKills >= this.roundsToWin) this._victory();
    else this.state = "roundEnd";
  }

  nextRound() {
    if (this.state !== "roundEnd") return { ok: false, reason: "not-at-round-end" };
    this.boss = null;
    this.bossDrops = null;
    this._startRound(this.round + 1);
    return { ok: true };
  }

  setPlayerHp(hp) {
    if (this.state === "victory" || this.state === "failed") {
      return { ok: false, reason: "run-over" };
    }
    this.playerHp = Math.max(0, Math.min(this.playerMaxHp, hp));
    if (this.playerHp <= 0) this._failed();
    return { ok: true, hp: this.playerHp };
  }

  damagePlayer(amount) {
    return this.setPlayerHp(this.playerHp - amount);
  }

  addElapsed(dt) {
    this.elapsed += dt;
  }

  recordCard(cardId) {
    this.deck.push(cardId);
  }

  killEnemy(id) {
    if (this.state !== "floors" || !this.floorRun) return null;
    const e = this.floorRun.killEnemy(id);
    if (e) this.kills += 1;
    return e;
  }

  selectBranch(id) {
    if (this.state !== "floors" || !this.floorRun) {
      return { ok: false, reason: "not-in-floors" };
    }
    return this.floorRun.selectBranch(id);
  }

  confirmNextFloor() {
    if (this.state !== "floors" || !this.floorRun) {
      return { ok: false, reason: "not-in-floors" };
    }
    return this.floorRun.confirmNextFloor();
  }

  takeGem(id, player) {
    if (!this.floorRun) return null;
    return this.floorRun.takeGem(id, player);
  }

  takeEquipment(id) {
    if (!this.floorRun) return { status: "missing" };
    return this.floorRun.takeEquipment(id);
  }

  takeBossEquipment(id) {
    if (!this.bossDrops) return { status: "missing" };
    const drop = this.bossDrops.find(id);
    if (drop && drop.kind === "equipment") {
      const item = equipmentById(drop.equipmentId);
      if (item && !equipmentAllowedFor(item, this.characterId)) {
        this.bossDrops.collect(id);
        return { status: "roleMismatch", text: roleOnlyText(item) };
      }
    }
    return collectEquipment(this.bossDrops, this.equipment, id);
  }

  get branches() {
    return this.floorRun ? this.floorRun.branches : null;
  }

  roundLabel() {
    return t("campaign.roundLabel", { n: this.round });
  }

  _buildSettlement(success) {
    return {
      success,
      text: t(success ? "campaign.victoryText" : "campaign.failedText"),
      rounds: this.round,
      bossKills: this.bossKills,
      elapsed: this.elapsed,
      kills: this.kills,
      equipment: this.equipment.items.map((id) => ({ id, display: describeEquipment(id) })),
      deck: this.deck.slice(),
    };
  }

  _victory() {
    this.state = "victory";
    this.settlement = this._buildSettlement(true);
    this._discardRun();
    this.emit(CAMPAIGN_EVENTS.VICTORY, this.settlement);
  }

  _failed() {
    this.state = "failed";
    this.settlement = this._buildSettlement(false);
    this._discardRun();
    this.emit(CAMPAIGN_EVENTS.FAILED, this.settlement);
  }

  _discardRun() {
    if (this.floorRun) {
      this.floorRun.cleanupFloor();
      this.floorRun = null;
    }
    this.boss = null;
    this.bossDrops = null;
  }

  restart() {
    this.state = "idle";
    this.round = 0;
    this.bossKills = 0;
    this.bossStateLog = [];
    this.kills = 0;
    this.elapsed = 0;
    this.deck = [];
    this.playerHp = this.playerMaxHp;
    this.floorRun = null;
    this.boss = null;
    this.bossDrops = null;
    this.settlement = null;
    this.equipment = new EquipmentSlots();
    return this.start();
  }
}