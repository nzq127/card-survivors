import { SKILLS, skillById } from "../data/skills.js";
import { SKILL_CONFIG, BASIC_WEAPON, CHARACTERS, ROLE_POOLS, ROLE_POOL_OF_CHARACTER, POOL_SYNERGY } from "../config.js";

const STAT_KEYS = new Set([
  "speedPct",
  "maxHpFlat",
  "maxHpPct",
  "dmgPct",
  "magnetFlat",
  "critRate",
  "xpPct",
  "summonDmgPct",
  "summonSpeedPct",
]);

export class SkillSystem {
  constructor(player) {
    this.player = player;
    this.unlocked = [];
    this.levels = {};
    this.slots = new Array(SKILL_CONFIG.slotCount).fill(null);
    this.talentId = null;
    this.activeId = null;
    this.options = [];
    this.activeEffects = {};
    this.listeners = [];
    this.dedupedCount = 0;
    this.charId = null;
    this.migrationNotice = false;
    this.player.weapons = [{ def: BASIC_WEAPON, timer: 0 }];
    this.migrateLegacy();
    this.migrateDuplicates();
    this.dedupeSlots();
  }

  migrateDuplicates() {
    const map = (id) => (id === "aura" ? "guardAura" : id);
    let merged = false;
    for (let i = 0; i < this.slots.length; i++) {
      const id = this.slots[i];
      if (!id) continue;
      const m = map(id);
      if (m === id) continue;
      merged = true;
      const other = this.slots.indexOf(m);
      const lvlA = this.levels[id] ?? 1;
      const lvlB = this.levels[m] ?? 1;
      this.levels[m] = Math.max(lvlA, lvlB);
      delete this.levels[id];
      if (other === -1) {
        this.slots[i] = m;
      } else if (lvlA > lvlB) {
        this.slots[other] = null;
        this.slots[i] = m;
      } else {
        this.slots[i] = null;
      }
    }
    for (const id of Object.keys(this.levels)) {
      const m = map(id);
      if (m !== id) {
        this.levels[m] = Math.max(this.levels[m] ?? 1, this.levels[id] ?? 1);
        delete this.levels[id];
        merged = true;
      }
    }
    const seen = new Set();
    this.unlocked = this.unlocked.map(map).filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (merged) {
      this.migrationNotice = true;
      this.applyAll();
    }
    return merged;
  }

  migrateLegacy() {
    const first = this.slots[0];
    if (!first) return false;
    const sk = skillById(first);
    const isTalentLike = first === "basic" || (sk && sk.exclusive) || first === this.talentId;
    if (!isTalentLike) return false;
    this.talentId = first;
    this.levels[first] = this.levels[first] ?? 1;
    this.slots[0] = null;
    return true;
  }

  setCharacter(charId) {
    const ch = CHARACTERS[charId];
    if (!ch) return { status: "unknown", charId };
    const migrated = this.migrateLegacy();
    this.charId = charId;
    this.talentId = ch.exclusiveSkill;
    this.activeId = ch.activeSkill;
    if (migrated && this.talentId === ch.exclusiveSkill) {
      this.levels[ch.exclusiveSkill] = this.levels[ch.exclusiveSkill] ?? 1;
    }
    this.levels[this.talentId] = Math.max(this.levels[this.talentId] ?? 0, 1);
    this.slots = new Array(SKILL_CONFIG.slotCount).fill(null);
    this.unlocked = this.unlocked.filter((id) => id !== this.talentId);
    this.player.characterId = charId;
    this.applyAll();
    return { status: "ok", charId };
  }

  talentIdOf() {
    return this.talentId;
  }

  exclusiveId() {
    return this.talentId;
  }

  exclusiveLevel() {
    return this.talentId ? this.levels[this.talentId] ?? 1 : 0;
  }

  levelUpExclusive(ups = 1) {
    const id = this.talentId;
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

  summonMirror(bonds = []) {
    const tsk = this.talentId ? skillById(this.talentId) : null;
    const talent = tsk ? { skillId: tsk.id, level: 1, params: tsk.levels[0], icon: tsk.icon } : null;
    const slots = [];
    const triggers = {};
    for (const id of this.slots) {
      if (!id) continue;
      const sk = skillById(id);
      slots.push({ skillId: id, level: 1, params: sk.levels[0], icon: sk.icon });
      if (sk.type === "trigger") triggers[sk.id] = sk.levels[0];
    }
    if (talent && tsk.type === "trigger") triggers[tsk.id] = talent.params;
    return { talent, slots, triggers, bonds: bonds.map((b) => ({ type: b.type, value: b.value })) };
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

  drawOptions(rng = Math.random, opt = {}) {
    const role = this.charId ? ROLE_POOL_OF_CHARACTER[this.charId] : null;
    const poolIds = opt.bossPool
      ? ROLE_POOLS.boss
      : [...(role ? ROLE_POOLS[role] : []), ...ROLE_POOLS.general];
    const eligible = (s) => !s.exclusive && poolIds.includes(s.id);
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
    if (sk.exclusive || skillId === this.talentId) return { status: "locked", skillId };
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

  debugUpgrade(slotIndex) {
    const id = this.slots[slotIndex];
    if (!id) return null;
    const cur = this.levels[id] ?? 1;
    if (cur >= SKILL_CONFIG.maxLevel) return null;
    this.levels[id] = cur + 1;
    this.applyAll();
    return { skillId: id, level: this.levels[id] };
  }

  unequip(slotIndex) {
    const id = this.slots[slotIndex];
    if (!id) return { status: "missing", slotIndex };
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
    const weapons = this.charId ? [] : [{ def: BASIC_WEAPON, timer: timers.get("basic") ?? 0 }];
    if (this.talentId) {
      const tsk = skillById(this.talentId);
      const level = this.levels[this.talentId] ?? 1;
      const ch = this.charId ? CHARACTERS[this.charId] : null;
      const attackType = ch ? ch.attackType : tsk.behavior;
      const behavior = attackType === "melee" ? "arc" : attackType === "summon" ? "summonBow" : "projectile";
      if (tsk && behavior !== "summonBow") {
        const pal = ch ? ch.model.palette : null;
        weapons.push({
          def: {
            id: tsk.id,
            behavior,
            params: tsk.levels[level - 1],
            level,
            color: pal ? pal.accent : null,
            trail: attackType === "projectile",
          },
          timer: timers.get(tsk.id) ?? 0,
        });
      }
    }
    const stats = {};
    const fx = {};
    for (const skillId of this.slots) {
      if (!skillId) continue;
      const sk = skillById(skillId);
      const level = this.levels[skillId] ?? 1;
      const lv = sk.levels[level - 1];
      fx[skillId] = lv;
      if (sk.type === "weapon" && sk.behavior !== "summonBow") {
        weapons.push({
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
    this.poolCounts = {};
    for (const id of this.slots) {
      if (!id) continue;
      const sk = skillById(id);
      const rp = sk ? sk.rolePool : null;
      if (rp && rp !== "boss") this.poolCounts[rp] = (this.poolCounts[rp] || 0) + 1;
    }
    this.synergyActive = {};
    for (const [pool, def] of Object.entries(POOL_SYNERGY)) {
      const n = this.poolCounts[pool] || 0;
      let tierIdx = -1;
      def.tiers.forEach((tier, i) => {
        if (n >= tier.count) tierIdx = i;
      });
      this.synergyActive[pool] = tierIdx;
      if (tierIdx >= 0) {
        for (const eff of def.tiers[tierIdx].effects) {
          if (STAT_KEYS.has(eff.type)) stats[eff.type] = (stats[eff.type] || 0) + eff.value;
          else fx[eff.type] = (fx[eff.type] || 0) + eff.value;
        }
      }
    }
    this.player.weapons = weapons;
    this.player.skillStats = stats;
    this.player.equipSlotBonus = fx.equipSlotBonus || 0;
    this.activeEffects = fx;
    this.player.recompute();
    this.emit({ type: "changed", effects: fx });
  }
}