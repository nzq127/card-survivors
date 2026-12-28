import { STORAGE_KEY, STORAGE_CHARACTER_KEY, CHARACTERS, GROUND_FILTER_OPTIONS, GROUND_FILTER_DEFAULT } from "../config.js";
import { equipmentById } from "../data/equipment.js";

const memory = new Map();
let degraded = false;

function rawGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    degraded = true;
    return memory.has(key) ? memory.get(key) : null;
  }
}

function rawSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    degraded = true;
    memory.set(key, value);
  }
}

export function storageDegraded() {
  return degraded;
}

export function loadBest() {
  const v = Number(rawGet(STORAGE_KEY));
  return Number.isFinite(v) ? v : 0;
}

export function saveBest(elapsed) {
  rawSet(STORAGE_KEY, String(elapsed));
}

export function loadCharacter() {
  try {
    const v = localStorage.getItem(STORAGE_CHARACTER_KEY);
    return CHARACTERS[v] ? v : null;
  } catch {
    return null;
  }
}

export function saveCharacter(id) {
  rawSet(STORAGE_CHARACTER_KEY, id);
}

const LEGACY_SKILL_KEYS = ["cs.skillSlots", "cs.skills"];

export function cleanLegacySkillData() {
  let cleaned = false;
  try {
    for (const k of LEGACY_SKILL_KEYS) {
      if (localStorage.getItem(k) !== null) {
        localStorage.removeItem(k);
        cleaned = true;
      }
    }
  } catch {
    return false;
  }
  return cleaned;
}

const GROUND_FILTER_KEY = "cs.groundFilter";

export function loadGroundFilter() {
  const v = rawGet(GROUND_FILTER_KEY);
  return GROUND_FILTER_OPTIONS.includes(v) ? v : GROUND_FILTER_DEFAULT;
}

export function saveGroundFilter(value) {
  if (!GROUND_FILTER_OPTIONS.includes(value)) return;
  rawSet(GROUND_FILTER_KEY, value);
}

const SKILL_MIRROR_KEY = "cs.skillMirror";

export function saveSkillMirror(state) {
  try {
    localStorage.setItem(SKILL_MIRROR_KEY, JSON.stringify(state));
  } catch {
    /* mirror best-effort */
  }
}

export function loadSkillMirror() {
  try {
    const v = localStorage.getItem(SKILL_MIRROR_KEY);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

const LEGACY_SUMMON_KEYS = ["cs.summonSkills", "cs.summons"];

export function cleanLegacySummonData() {
  let cleaned = false;
  try {
    for (const k of LEGACY_SUMMON_KEYS) {
      if (localStorage.getItem(k) !== null) {
        localStorage.removeItem(k);
        cleaned = true;
      }
    }
  } catch {
    return false;
  }
  return cleaned;
}

const LEGACY_EQUIPMENT_KEYS = ["cs.equipment", "cs.equipmentItems"];

export function cleanLegacyEquipmentData(characterId) {
  if (!characterId) return 0;
  let cleaned = 0;
  try {
    for (const k of LEGACY_EQUIPMENT_KEYS) {
      const v = localStorage.getItem(k);
      if (v === null) continue;
      let items = null;
      try {
        items = JSON.parse(v);
      } catch {
        localStorage.removeItem(k);
        continue;
      }
      if (!Array.isArray(items)) {
        localStorage.removeItem(k);
        continue;
      }
      const kept = items.filter((id) => {
        const eq = equipmentById(id);
        return !eq || !eq.roleOnly || eq.roleOnly === characterId;
      });
      cleaned += items.length - kept.length;
      if (kept.length !== items.length) {
        if (kept.length > 0) localStorage.setItem(k, JSON.stringify(kept));
        else localStorage.removeItem(k);
      }
    }
  } catch {
    return cleaned;
  }
  return cleaned;
}