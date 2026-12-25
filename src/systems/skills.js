import { SKILLS, skillById } from "../data/skills.js";
import { SKILL_CONFIG, BASIC_WEAPON, CHARACTERS } from "../config.js";

const STAT_KEYS = new Set(["speedPct", "maxHpFlat", "maxHpPct", "dmgPct", "magnetFlat"]);

export class SkillSystem {
  constructor(player) {
    this.player = player;
    this.unlocked = [];
    this.levels = {};
    this.slots = new Array(SKILL_CONFIG.slotCount).fill(null);
    this.options = [];
    this.activeEffects = {};
    this.listeners = [];
    this.dedupedCount = 0;
    this.charId = null;
    this.player.weapons = [{ def: BASIC_WEAPON, timer: 0 }];
    this.dedupeSlots();
  }

  setCharacter(charId) {
    const ch = CHARACTERS[charId];
    if (!ch) return { status: "unknown", charId };
    this.charId = charId;
    this.slots = new Array(SKILL_CONFIG.slotCount).fill(null);
    this.slots[0] = ch.exclusiveSkill;
    this.unlocked = [ch.exclusiveSkill];
    this.levels = { [ch.exclusiveSkill]: 1 };
    this.player.characterId = charId;
    this.applyAll();
    return { status: "ok", charId };
  }

  exclusiveId() {
    return this.charId ? CHARACTERS[this.charId].exclusiveSkill : null;
  }

  exclusiveLevel() {
    const id = this.exclusiveId();
    return id ? this.levels[id] ?? 1 : 0;
  }

  levelUpExclusive(ups = 1) {
    const id = this.exclusiveId();
    if (!id) return null;
    const cur = this.levels[id] ?? 1;
    if (cur >= SKILL_CONFIG.maxLevel) return null;
    this.levels[id] = Math.min(SKILL_CONFIG.maxLevel, cur + ups);
    this.applyAll();
    return { skillId: id, level: this.levels[id] };
  }

  on(fn) {
    this.listeners.push(fn);
    return this;
  }

  emit(evt) {
    for (const fn of this.listeners) fn(evt);
  }

  slotIndexOf(skillId) {
    return this.slots.indexOf(skillId);
  }

  isUnlocked(skillId) {
    return this.unlocked.includes(skillId);
  }

  isEquipped(skillId) {
    return this.slots.includes(skillId);
  }

  levelOf(skillId) {
    return this.levels[skillId] ?? 0;
  }

  equippedCount() {
    let n = 0;
    for (const id of this.slots) if (id) n++;
    return n;
  }

  resolveSlot(preferSlotIndex) {
    if (
      preferSlotIndex >= 0 &&
      preferSlotIndex < this.slots.length &&
      this.slots[preferSlotIndex] === null
    ) {
      return preferSlotIndex;
    }
    return this.slots.indexOf(null);
  }

  drawOptions(rng = Math.random) {
    const eligible = (s) => !s.exclusive;
    const locked = SKILLS.filter(eligible).map((s) => s.id).filter((id) => !this.isUnlocked(id));
    const opts = [];
    const pool = locked.length >= 3 ? locked.slice() : locked.concat(SKILLS.filter(eligible).map((s) => s.id));
    while (opts.length < 3 && pool.length) {
      const i = Math.floor(rng() * pool.length);
      opts.push(pool.splice(i, 1)[0]);
    }
    this.options = opts;
    return opts;
  }

  unlock(skillId) {
    if (!skillById(skillId)) return { status: "unknown", skillId };
    if (this.isUnlocked(skillId)) return { status: "duplicate", skillId };
    this.unlocked.push(skillId);
    this.levels[skillId] = 1;
    const heal = skillById(skillId).levels[0].healOnAcquire;
    if (heal) this.player.heal(heal);
    this.emit({ type: "unlocked", skillId });
    return { status: "unlocked", skillId };
  }

  gainSkill(skillId, preferSlotIndex = -1) {
    const sk = skillById(skillId);
    if (!sk) return { status: "unknown", skillId };
    if (sk.exclusive) return { status: "locked", skillId };
    if (this.levelOf(skillId) >= SKILL_CONFIG.maxLevel) {
      return { status: "maxed", skillId, level: this.levelOf(skillId) };
    }
    if (!this.isUnlocked(skillId)) {
      this.unlock(skillId);
      const slot = this.resolveSlot(preferSlotIndex);
      if (slot === -1) return { status: "stored", skillId, level: 1 };
      this.slots[slot] = skillId;
      this.applyAll();
      return { status: "acquired", skillId, level: 1, slotIndex: slot };
    }
    const equippedAt = this.slots.indexOf(skillId);
    if (equippedAt !== -1) {
      this.levels[skillId] += 1;
      this.applyAll();
      return { status: "upgraded", skillId, level: this.levels[skillId], slotIndex: equippedAt };
    }
    const slot = this.resolveSlot(preferSlotIndex);
    if (slot === -1) return { status: "needSlot", skillId, level: this.levels[skillId] };
    this.slots[slot] = skillId;
    this.applyAll();
    return { status: "equipped", skillId, level: this.levels[skillId], slotIndex: slot };
  }

  equip(skillId, slotIndex = -1) {
    if (!this.isUnlocked(skillId)) return { status: "locked", skillId };
    return this.gainSkill(skillId, slotIndex);
  }

  unequip(slotIndex) {
    const id = this.slots[slotIndex];
    if (!id) return { status: "missing", slotIndex };
    if (slotIndex === 0 && this.charId) return { status: "locked", slotIndex };
    this.slots[slotIndex] = null;
    this.applyAll();
    return { status: "unequipped", skillId: id, slotIndex };
  }

  pickupFromField(field, id) {
    const drop = field.find(id);
    if (!drop || drop.kind !== "skillCard") return { status: "missing" };
    field.collect(id);
    return this.gainSkill(drop.skillId);
  }

  dedupeSlots() {
    const seen = new Set();
    const removed = [];
    for (let i = 0; i < this.slots.length; i++) {
      const id = this.slots[i];
      if (!id) continue;
      if (seen.has(id)) {
        this.slots[i] = null;
        removed.push(id);
      } else {
        seen.add(id);
      }
    }
    this.dedupedCount = removed.length;
    if (removed.length > 0) {
      this.applyAll();
      this.emit({ type: "deduped", removed });
    }
    return removed;
  }

  applyAll() {
    const timers = new Map();
    for (const w of this.player.weapons) timers.set(w.def.id, w.timer);
    this.player.weapons = this.charId
      ? []
      : [{ def: BASIC_WEAPON, timer: timers.get("basic") ?? 0 }];
    const stats = {};
    const fx = {};
    for (const skillId of this.slots) {
      if (!skillId) continue;
      const sk = skillById(skillId);
      const level = this.levels[skillId] ?? 1;
      const lv = sk.levels[level - 1];
      if (sk.type === "weapon" && sk.behavior !== "summonBow") {
        this.player.weapons.push({
          def: { id: sk.id, behavior: sk.behavior, params: lv, level },
          timer: timers.get(sk.id) ?? 0,
        });
      }
      for (const [k, v] of Object.entries(lv)) {
        if (k === "healOnAcquire") continue;
        if (STAT_KEYS.has(k)) stats[k] = (stats[k] || 0) + v;
        else fx[k] = (fx[k] || 0) + v;
      }
    }
    this.player.skillStats = stats;
    this.player.equipSlotBonus = fx.equipSlotBonus || 0;
    this.activeEffects = fx;
    this.player.recompute();
    this.emit({ type: "changed", effects: fx });
  }
}