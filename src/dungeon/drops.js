import { DROP_CONFIG, EQUIP_QUALITY, PLAYER, DROP_RARITY_BY_FLOOR } from "../config.js";
import { EQUIPMENT, equipmentAllowedFor } from "../data/equipment.js";
import { SKILLS } from "../data/skills.js";
import { addXp } from "../systems/xp.js";
import { isWalkable } from "./room.js";

export function baseRarityWeights() {
  const w = {};
  for (const [q, def] of Object.entries(EQUIP_QUALITY)) w[q] = def.weight;
  return w;
}

export function rarityWeightsForFloor(floor) {
  return DROP_RARITY_BY_FLOOR[floor] ?? baseRarityWeights();
}

export function pickSkillId(rng = Math.random) {
  return SKILLS[Math.floor(rng() * SKILLS.length)].id;
}

export function resolveDropPoint(room, x, y, rng = Math.random, tries = 12) {
  const r = PLAYER.radius;
  if (!room) return { x, y };
  if (isWalkable(room, x, y, r, false)) return { x, y };
  const f = room.floor;
  for (let i = 0; i < tries; i++) {
    const nx = f.x + r + rng() * Math.max(0, f.w - 2 * r);
    const ny = f.y + r + rng() * Math.max(0, f.h - 2 * r);
    if (isWalkable(room, nx, ny, r, false)) return { x: nx, y: ny };
  }
  return { x: f.x + f.w / 2, y: f.y + f.h / 2 };
}

export function rollDropType(rng = Math.random, dropChanceBonus = 0, equipmentWeightMul = 1) {
  const chance = Math.min(0.95, DROP_CONFIG.dropChance + dropChanceBonus);
  if (rng() >= chance) return "none";
  const { gem, equipment } = DROP_CONFIG.typeWeights;
  const eq = equipment * equipmentWeightMul;
  const r = rng() * (gem + eq);
  return r < gem ? "gem" : "equipment";
}

export function pickEquipmentId(rng = Math.random, rarityWeights = null, characterId = null) {
  const allowed = EQUIPMENT.filter((e) => equipmentAllowedFor(e, characterId));
  const weights = rarityWeights ?? baseRarityWeights();
  const qualities = Object.keys(weights);
  let total = 0;
  for (const q of qualities) total += weights[q];
  let r = rng() * total;
  let quality = qualities[qualities.length - 1];
  for (const q of qualities) {
    r -= weights[q];
    if (r < 0) {
      quality = q;
      break;
    }
  }
  const pool = allowed.filter((e) => e.quality === quality);
  const list = pool.length > 0 ? pool : allowed;
  return list[Math.floor(rng() * list.length)].id;
}

export function rollEnemyDrop(rng = Math.random, dropChanceBonus = 0, rarityWeights = null, equipmentWeightMul = 1, characterId = null) {
  const type = rollDropType(rng, dropChanceBonus, equipmentWeightMul);
  if (type === "gem") return { kind: "gem" };
  if (type === "equipment") return { kind: "equipment", equipmentId: pickEquipmentId(rng, rarityWeights, characterId) };
  return null;
}

export class DropField {
  constructor(opts = {}) {
    this.maxDrops = opts.maxDrops ?? DROP_CONFIG.maxDropsOnMap;
    this.drops = [];
    this.nextId = 1;
  }

  add(drop) {
    if (this.drops.length >= this.maxDrops) {
      const idx = this.drops.findIndex((d) => d.kind === "gem");
      if (idx === -1) return null;
      this.drops.splice(idx, 1);
    }
    const entry = { ...drop, id: this.nextId++ };
    this.drops.push(entry);
    return entry;
  }

  find(id) {
    return this.drops.find((d) => d.id === id) ?? null;
  }

  collect(id) {
    const idx = this.drops.findIndex((d) => d.id === id);
    if (idx === -1) return null;
    const [drop] = this.drops.splice(idx, 1);
    return drop;
  }

  count() {
    return this.drops.length;
  }

  gems() {
    return this.drops.filter((d) => d.kind === "gem");
  }

  equipment() {
    return this.drops.filter((d) => d.kind === "equipment");
  }
}

export function collectGem(field, player, id) {
  const drop = field.find(id);
  if (!drop || drop.kind !== "gem") return null;
  field.collect(id);
  const levelUps = addXp(player, drop.value);
  return { xp: drop.value, levelUps };
}