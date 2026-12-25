export const EQUIPMENT = [
  { id: "woodenShield", quality: "common", slot: "armor", effects: [{ type: "damageReduction", value: 1 }] },
  { id: "ironSword", quality: "common", slot: "weapon", effects: [{ type: "flatDamage", value: 2 }] },
  { id: "dragonChestguard", quality: "epic", slot: "armor", effects: [{ type: "damageReduction", value: 3 }] },
  { id: "dragonEyeRing", quality: "epic", slot: "accessory", effects: [{ type: "critRate", value: 0.08 }] },
  { id: "dragonShortSword", quality: "epic", slot: "weapon", effects: [{ type: "flatDamage", value: 5 }] },
  { id: "swiftBoots", quality: "rare", slot: "accessory", effects: [{ type: "critRate", value: 0.04 }] },
  { id: "luckyCharm", quality: "rare", slot: "accessory", effects: [{ type: "damageReduction", value: 2 }, { type: "slotBonus", value: 1 }] },
  { id: "dragonHeart", quality: "rare", slot: "weapon", effects: [{ type: "flatDamage", value: 4 }] },
  { id: "shadowFang", quality: "legendary", slot: "weapon", effects: [{ type: "flatDamage", value: 12 }] },
  { id: "shadowCloak", quality: "legendary", slot: "armor", effects: [{ type: "damageReduction", value: 6 }] },
  { id: "voidEdge", quality: "legendary", slot: "weapon", effects: [{ type: "flatDamage", value: 10 }, { type: "critRate", value: 0.06 }] },
  { id: "oathBlade", quality: "legendary", slot: "weapon", effects: [{ type: "flatDamage", value: 8 }, { type: "critRate", value: 0.05 }] },
];

export function equipmentById(id) {
  return EQUIPMENT.find((e) => e.id === id) ?? null;
}