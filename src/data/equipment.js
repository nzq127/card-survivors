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
  { id: "dragonScaleArmor", quality: "rare", slot: "armor", effects: [{ type: "fireRes", value: 0.1 }] },
  { id: "dragonToothBlade", quality: "rare", slot: "weapon", effects: [{ type: "flatDamage", value: 5 }] },
  { id: "dragonWingCloak", quality: "rare", slot: "armor", effects: [{ type: "damageReduction", value: 2 }] },
  { id: "starmoonCrown", quality: "rare", slot: "armor", effects: [{ type: "spellPower", value: 0.08 }] },
  { id: "starmoonRobe", quality: "rare", slot: "armor", effects: [{ type: "manaRegen", value: 1.5 }] },
  { id: "moonShadowRing", quality: "rare", slot: "accessory", effects: [{ type: "critRate", value: 0.05 }] },
  { id: "warsoulHelm", quality: "common", slot: "armor", effects: [{ type: "armor", value: 2 }] },
  { id: "riftHeavyArmor", quality: "common", slot: "armor", effects: [{ type: "armor", value: 3 }, { type: "damageReduction", value: 1 }] },
  { id: "boneCrushGauntlets", quality: "common", slot: "accessory", effects: [{ type: "flatDamage", value: 2 }, { type: "lifesteal", value: 0.03 }] },
  { id: "forestsongCloak", quality: "rare", slot: "armor", effects: [{ type: "summonDamagePercent", value: 0.08 }] },
  { id: "vineBracers", quality: "rare", slot: "accessory", effects: [{ type: "summonAttackSpeed", value: 0.06 }] },
  { id: "beastBoneNecklace", quality: "rare", slot: "accessory", effects: [{ type: "summonDamagePercent", value: 0.07 }] },
  { id: "abyssMask", quality: "rare", slot: "armor", effects: [{ type: "critRate", value: 0.04 }] },
  { id: "eclipseRobe", quality: "rare", slot: "armor", effects: [{ type: "critDamage", value: 0.2 }] },
  { id: "voidRing", quality: "rare", slot: "accessory", effects: [{ type: "shadowForm", value: 0.1 }] },
  { id: "holylightCrown", quality: "common", slot: "armor", effects: [{ type: "hpRegen", value: 1 }] },
  { id: "sacredCloak", quality: "common", slot: "armor", effects: [{ type: "healReceived", value: 0.08 }] },
  { id: "redemptionRing", quality: "common", slot: "accessory", effects: [{ type: "lethalImmunity", value: 1 }] },
  { id: "arcaneSource", quality: "epic", slot: "weapon", roleOnly: "mage", effects: [{ type: "orbDamagePercent", value: 0.2 }, { type: "critRate", value: 0.05 }] },
  { id: "arcaneSigil", quality: "epic", slot: "accessory", roleOnly: "mage", effects: [{ type: "chainLightningPercent", value: 0.15 }, { type: "spellPower", value: 0.1 }] },
  { id: "steelBreakerBlade", quality: "epic", slot: "weapon", roleOnly: "warrior", effects: [{ type: "slashDamagePercent", value: 0.2 }, { type: "flatDamage", value: 4 }] },
  { id: "warBracers", quality: "epic", slot: "accessory", roleOnly: "warrior", effects: [{ type: "lifesteal", value: 0.08 }, { type: "armor", value: 2 }] },
  { id: "windWhisperBow", quality: "epic", slot: "weapon", roleOnly: "elf", effects: [{ type: "bowDamagePercent", value: 0.2 }, { type: "flatDamage", value: 3 }] },
  { id: "dewCharm", quality: "epic", slot: "accessory", roleOnly: "elf", effects: [{ type: "summonDamagePercent", value: 0.12 }, { type: "summonAttackSpeed", value: 0.08 }] },
];

export function equipmentById(id) {
  return EQUIPMENT.find((e) => e.id === id) ?? null;
}

export function equipmentAllowedFor(eq, characterId) {
  if (!eq || !eq.roleOnly) return true;
  if (characterId == null) return true;
  return eq.roleOnly === characterId;
}

export function equipmentPoolFor(characterId) {
  return EQUIPMENT.filter((e) => equipmentAllowedFor(e, characterId));
}