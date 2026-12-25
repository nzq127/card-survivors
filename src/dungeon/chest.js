import { EQUIPMENT, equipmentById } from "../data/equipment.js";
import { pickEquipmentId, rarityWeightsForFloor } from "./drops.js";

const RANK = { common: 0, rare: 1, epic: 2, legendary: 3 };

function rankOf(id) {
  const eq = equipmentById(id);
  return eq ? RANK[eq.quality] ?? 0 : 0;
}

export function rollChestEquipment(rng, floor, optionCount, minRank) {
  const weights = rarityWeightsForFloor(floor);
  const ids = [];
  const used = new Set();
  let guard = 0;
  while (ids.length < optionCount && guard++ < 300) {
    const id = pickEquipmentId(rng, weights);
    if (!used.has(id)) {
      used.add(id);
      ids.push(id);
    }
  }
  for (const e of EQUIPMENT) {
    if (ids.length >= optionCount) break;
    if (!used.has(e.id)) {
      used.add(e.id);
      ids.push(e.id);
    }
  }
  if (!ids.some((id) => rankOf(id) >= minRank)) {
    const pool = EQUIPMENT.filter((e) => (RANK[e.quality] ?? 0) >= minRank && !used.has(e.id));
    const source = pool.length > 0 ? pool : EQUIPMENT.filter((e) => (RANK[e.quality] ?? 0) >= minRank);
    if (source.length > 0) {
      let lowest = 0;
      for (let i = 1; i < ids.length; i++) {
        if (rankOf(ids[i]) < rankOf(ids[lowest])) lowest = i;
      }
      const rep = source[Math.floor(rng() * source.length)];
      used.delete(ids[lowest]);
      ids[lowest] = rep.id;
      used.add(rep.id);
    }
  }
  return ids;
}