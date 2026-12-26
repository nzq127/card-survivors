import { STORAGE_KEY, STORAGE_CHARACTER_KEY, CHARACTERS } from "../config.js";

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