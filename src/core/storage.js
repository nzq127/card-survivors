import { STORAGE_KEY } from "../config.js";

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