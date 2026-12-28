import { SKILLS, skillById } from "../data/skills.js";
import { SKILL_CONFIG, BASIC_WEAPON, CHARACTERS, ROLE_POOLS, ROLE_POOL_OF_CHARACTER, POOL_SYNERGY, talentTierFor, BOSS_SKILL_DROPS } from "../config.js";
import { saveSkillMirror, loadSkillMirror } from "../core/storage.js";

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
  "attackSpeedPct",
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
    this.restoreReport = { recovered: 0, lost: false };
    this.bossSkills = {};
    this.bossSkillLostReport = false;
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
    if (!this.talentId) return 0;
    return talentTierFor(this.player.level ?? 1);
  }

  syncTalentLevel() {
    if (!this.talentId) return null;
    const tier = talentTierFor(this.player.level ?? 1);
    const prev = this.levels[this.talentId] ?? 1;
    if (tier === prev) return null;
    this.levels[this.talentId] = tier;
    this.applyAll();
    return { skillId: this.talentId, level: tier, up: tier > prev };
  }

  levelUpExclusive(ups = 1) {
    return this.syncTalentLevel();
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
    const cur = this.levelOf(skillId);
    if (cur >= SKILL_CONFIG.maxLevel) {
      return { status: "maxed", skillId, level: cur };
    }
    if (!this.isUnlocked(skillId)) {
      this.unlock(skillId);
      const slot = this.resolveSlot(preferSlotIndex);
      if (slot === -1) {
        this.persist();
        return { status: "stored", skillId, level: 1 };
      }
      this.slots[slot] = skillId;
      this.applyAll();
      this.persist();
      return { status: "acquired", skillId, level: 1, slotIndex: slot };
    }
    const equippedAt = this.slots.indexOf(skillId);
    this.levels[skillId] = cur + 1;
    this.applyAll();
    this.persist();
    if (equippedAt !== -1) {
      return { status: "upgraded", skillId, level: this.levels[skillId], slotIndex: equippedAt };
    }
    const emptySlot = this.resolveSlot(preferSlotIndex);
    return {
      status: "upgradedUnequipped",
      skillId,
      level: this.levels[skillId],
      slotIndex: -1,
      emptySlot: emptySlot === -1 ? -1 : emptySlot,
    };
  }

  equip(skillId, slotIndex = -1) {
    if (!this.isUnlocked(skillId)) return { status: "locked", skillId };
    if (this.slots.includes(skillId)) {
      const idx = this.slots.indexOf(skillId);
      const cur = this.levelOf(skillId);
      if (cur >= SKILL_CONFIG.maxLevel) return { status: "maxed", skillId, level: cur };
      this.levels[skillId] = cur + 1;
      this.applyAll();
      this.persist();
      return { status: "upgraded", skillId, level: this.levels[skillId], slotIndex: idx };
    }
    const slot = this.resolveSlot(slotIndex);
    if (slot === -1) return { status: "needSlot", skillId, level: this.levelOf(skillId) };
    this.slots[slot] = skillId;
    this.levels[skillId] = this.levels[skillId] ?? 1;
    this.applyAll();
    this.persist();
    return { status: "equipped", skillId, level: this.levels[skillId], slotIndex: slot };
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

  persist() {
    saveSkillMirror({
      charId: this.charId,
      slots: this.slots.slice(),
      levels: { ...this.levels },
      unlocked: this.unlocked.slice(),
      bossSkills: { ...this.bossSkills },
    });
  }

  grantBossSkill(skillId) {
    const sk = skillById(skillId);
    if (!sk) return { status: "unknown", skillId };
    this.bossSkills[skillId] = true;
    if (!this.isUnlocked(skillId)) {
      this.unlock(skillId);
      this.persist();
      return { status: "unlocked", skillId, level: 1 };
    }
    const res = this.gainSkill(skillId);
    this.persist();
    return res;
  }

  restoreSlots(mirror) {
    if (!mirror || !Array.isArray(mirror.slots) || mirror.slots.length !== SKILL_CONFIG.slotCount) return false;
    const role = this.charId ? ROLE_POOL_OF_CHARACTER[this.charId] : null;
    const slots = [];
    for (const id of mirror.slots) {
      const sk = id ? skillById(id) : null;
      if (!sk || sk.exclusive) {
        slots.push(null);
        continue;
      }
      if (role && sk.rolePool && sk.rolePool !== "general" && sk.rolePool !== role) {
        slots.push(null);
        continue;
      }
      slots.push(id);
    }
    const valid = (id) => {
      if (!id) return false;
      const sk = skillById(id);
      return !!sk && !sk.exclusive && id !== this.talentId;
    };
    const levels = { ...this.levels };
    for (const id of slots) {
      if (!id) continue;
      const lv = mirror.levels && mirror.levels[id];
      levels[id] = Math.max(1, Math.min(SKILL_CONFIG.maxLevel, lv ?? 1));
    }
    const lib = new Set();
    if (Array.isArray(mirror.unlocked)) {
      for (const id of mirror.unlocked) if (valid(id)) lib.add(id);
    }
    let recovered = 0;
    const mirrorLevels = mirror.levels && typeof mirror.levels === "object" ? mirror.levels : null;
    if (mirrorLevels) {
      for (const [id, lv] of Object.entries(mirrorLevels)) {
        if (!valid(id) || lib.has(id) || slots.includes(id)) continue;
        if (typeof lv === "number" && lv >= 1) {
          lib.add(id);
          recovered++;
          levels[id] = Math.max(1, Math.min(SKILL_CONFIG.maxLevel, lv));
        }
      }
    }
    for (const id of lib) levels[id] = Math.max(1, levels[id] ?? 1);
    const lost = !Array.isArray(mirror.unlocked) && !mirrorLevels;
    const bs = mirror.bossSkills && typeof mirror.bossSkills === "object" ? mirror.bossSkills : null;
    let bossSkillLost = false;
    if (!bs) {
      bossSkillLost = true;
    } else {
      for (const sid of Object.values(BOSS_SKILL_DROPS)) {
        if (bs[sid] === true && !lib.has(sid)) {
          bossSkillLost = true;
          break;
        }
      }
    }
    this.bossSkillLostReport = bossSkillLost;
    if (bs && typeof bs === "object") this.bossSkills = { ...bs };
    this.unlocked = [...lib];
    this.slots = slots;
    this.levels = levels;
    this.applyAll();
    this.persist();
    this.restoreReport = { recovered, lost };
    return true;
  }

  cleanupSkillEffects(id) {
    if (id === "arcaneOverload") this.player.stacks.arcane = 0;
    if (id === "windwalker") this.player.windStacks = 0;
    this.player.lastHitId = null;
  }

  tryEquip(skillId, preferSlotIndex = -1) {
    const sk = skillById(skillId);
    if (!sk) return { status: "reject", reason: "unknown" };
    if (sk.exclusive) return { status: "reject", reason: "exclusive" };
    const role = this.charId ? ROLE_POOL_OF_CHARACTER[this.charId] : null;
    if (role && sk.rolePool && sk.rolePool !== "general" && sk.rolePool !== role) {
      return { status: "reject", reason: "pool" };
    }
    if (this.slots.includes(skillId)) return { status: "reject", reason: "duplicate" };
    let idx = -1;
    if (preferSlotIndex >= 0 && preferSlotIndex < this.slots.length && this.slots[preferSlotIndex] === null) {
      idx = preferSlotIndex;
    } else {
      for (let i = 0; i < this.slots.length; i++) {
        if (this.slots[i] === null) {
          idx = i;
          break;
        }
      }
    }
    if (idx === -1) return { status: "reject", reason: "full" };
    this.slots[idx] = skillId;
    this.levels[skillId] = this.levels[skillId] ?? 1;
    this.applyAll();
    this.persist();
    return { status: "ok", slotIndex: idx, level: this.levels[skillId] };
  }

  unequip(slotIndex) {
    const id = this.slots[slotIndex];
    if (!id) return { status: "missing", slotIndex };
    const snapshotSlots = this.slots.slice();
    const snapshotLevels = { ...this.levels };
    try {
      this.slots[slotIndex] = null;
      this.cleanupSkillEffects(id);
      this.applyAll();
      this.persist();
      return { status: "unequipped", skillId: id, slotIndex };
    } catch {
      this.slots = snapshotSlots;
      this.levels = snapshotLevels;
      this.applyAll();
      return { status: "failed", skillId: id, slotIndex };
    }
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
    if (this.talentId) {
      this.levels[this.talentId] = talentTierFor(this.player.level ?? 1);
    }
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
