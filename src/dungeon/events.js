import { ROOM_EVENT_CONFIG, MONSTER_AFFIX_POOL } from "../config.js";

export const EVENT_META = {
  merchant: { nameKey: "event.merchant.name", descKey: "event.merchant.desc", color: "#ffd54f" },
  altar: { nameKey: "event.altar.name", descKey: "event.altar.desc", color: "#ef5350" },
  chestMonster: { nameKey: "event.chestMonster.name", descKey: "event.chestMonster.desc", color: "#aed581" },
};

export function rollRoomEvent(rng = Math.random) {
  const types = Object.entries(ROOM_EVENT_CONFIG.types);
  let total = 0;
  for (const [, def] of types) total += def.weight;
  let r = rng() * total;
  for (const [id, def] of types) {
    r -= def.weight;
    if (r < 0) return id;
  }
  return types[types.length - 1][0];
}

export function rollFunAffix(rng = Math.random) {
  const entries = Object.entries(MONSTER_AFFIX_POOL.pool);
  let total = 0;
  for (const [, def] of entries) total += def.weight;
  let r = rng() * total;
  for (const [id, def] of entries) {
    r -= def.weight;
    if (r < 0) return id;
  }
  return entries[entries.length - 1][0];
}