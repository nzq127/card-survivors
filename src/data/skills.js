export const SKILLS = [
  {
    id: "knife",
    type: "weapon",
    behavior: "projectile",
    icon: "#ffd166",
    levels: [
      { damage: 10, cooldown: 1.0, speed: 520, count: 1, pierce: 1 },
      { damage: 14, cooldown: 0.95, speed: 540, count: 1, pierce: 2 },
      { damage: 18, cooldown: 0.9, speed: 560, count: 2, pierce: 2 },
    ],
  },
  {
    id: "whip",
    type: "weapon",
    behavior: "arc",
    icon: "#ff8a65",
    levels: [
      { damage: 14, cooldown: 1.3, radius: 130, arc: 1.7 },
      { damage: 19, cooldown: 1.2, radius: 145, arc: 1.9 },
      { damage: 24, cooldown: 1.1, radius: 160, arc: 2.1 },
    ],
  },
  {
    id: "aura",
    type: "weapon",
    behavior: "aura",
    icon: "#4dd0e1",
    levels: [
      { damage: 6, radius: 110, tick: 0.5 },
      { damage: 9, radius: 125, tick: 0.45 },
      { damage: 12, radius: 140, tick: 0.4 },
    ],
  },
  { id: "boots", type: "passive", icon: "#9ccc65", levels: [{ speedPct: 10 }, { speedPct: 20 }, { speedPct: 30 }] },
  {
    id: "vigor",
    type: "passive",
    icon: "#ef5350",
    levels: [
      { maxHpFlat: 20, healOnAcquire: 20 },
      { maxHpFlat: 45 },
      { maxHpFlat: 75 },
    ],
  },
  { id: "edge", type: "passive", icon: "#ba68c8", levels: [{ dmgPct: 10 }, { dmgPct: 20 }, { dmgPct: 30 }] },
  { id: "magnet", type: "passive", icon: "#4fc3f7", levels: [{ magnetFlat: 50 }, { magnetFlat: 100 }, { magnetFlat: 150 }] },
  { id: "pack", type: "utility", icon: "#a1887f", levels: [{ equipSlotBonus: 1 }, { equipSlotBonus: 2 }, { equipSlotBonus: 3 }] },
  {
    id: "sacrifice",
    type: "passive",
    icon: "#d81b60",
    levels: [
      { maxHpPct: -10, dmgPct: 15 },
      { maxHpPct: -20, dmgPct: 30 },
      { maxHpPct: -30, dmgPct: 45 },
    ],
  },
  {
    id: "greedy",
    type: "utility",
    icon: "#fdd835",
    levels: [
      { dropChance: 0.08 },
      { dropChance: 0.08, magnetFlat: 60 },
      { dropChance: 0.08, magnetFlat: 60, salvageChance: 0.25, salvageHeal: 30 },
    ],
  },
  { id: "lucky", type: "utility", icon: "#26a69a", levels: [{ rerollChance: 0.15 }, { rerollChance: 0.3 }, { rerollChance: 0.45 }] },
  {
    id: "chain",
    type: "trigger",
    icon: "#fff176",
    levels: [
      { chainChance: 0.15, chainDamage: 8, chainRadius: 240 },
      { chainChance: 0.25, chainDamage: 14, chainRadius: 280 },
      { chainChance: 0.35, chainDamage: 20, chainRadius: 320 },
    ],
  },
  {
    id: "slow",
    type: "trigger",
    icon: "#90a4ae",
    levels: [
      { slowFactor: 0.6, slowDuration: 1.5, slowRadius: 200 },
      { slowFactor: 0.5, slowDuration: 2.0, slowRadius: 250 },
      { slowFactor: 0.4, slowDuration: 2.5, slowRadius: 300 },
    ],
  },
  {
    id: "mageOrb",
    type: "weapon",
    behavior: "projectile",
    exclusive: "mage",
    icon: "#42a5f5",
    levels: [
      { damage: 12, cooldown: 1.0, speed: 460, count: 1, pierce: 1 },
      { damage: 17, cooldown: 0.9, speed: 480, count: 1, pierce: 2 },
      { damage: 24, cooldown: 0.8, speed: 500, count: 2, pierce: 2 },
    ],
  },
  {
    id: "warriorSlash",
    type: "weapon",
    behavior: "arc",
    exclusive: "warrior",
    icon: "#ef5350",
    levels: [
      { damage: 14, cooldown: 1.0, radius: 110, arc: 1.8 },
      { damage: 19, cooldown: 0.9, radius: 125, arc: 2.0 },
      { damage: 26, cooldown: 0.8, radius: 140, arc: 2.2 },
    ],
  },
  {
    id: "guardAura",
    type: "weapon",
    behavior: "aura",
    inheritToSummon: true,
    icon: "#81c784",
    levels: [
      { damage: 4, radius: 120, tick: 0.6, reduce: 0.15 },
      { damage: 6, radius: 140, tick: 0.55, reduce: 0.2 },
      { damage: 8, radius: 160, tick: 0.5, reduce: 0.25 },
    ],
  },
  {
    id: "elfBow",
    type: "weapon",
    behavior: "summonBow",
    exclusive: "elf",
    icon: "#66bb6a",
    levels: [
      { damage: 10, cooldown: 0.95, speed: 500, range: 430 },
      { damage: 14, cooldown: 0.85, speed: 520, range: 460 },
      { damage: 19, cooldown: 0.75, speed: 540, range: 490 },
    ],
  },
];

export function skillById(id) {
  return SKILLS.find((s) => s.id === id) ?? null;
}