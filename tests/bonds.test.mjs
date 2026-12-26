import test from "node:test";
import assert from "node:assert/strict";
import { SERIES, SERIES_TIER_RULES, EQUIP_QUALITY } from "../src/config.js";
import { EQUIPMENT, equipmentById } from "../src/data/equipment.js";
import {
  bondSeriesFor,
  countSeriesMembers,
  computeBondState,
  collectBondEffects,
  effectScore,
  itemsWithoutSeries,
  validateSeriesConfig,
} from "../src/dungeon/bonds.js";
import { computeAttack, formatEffectValue, EFFECT_HANDLERS } from "../src/dungeon/equipment-effects.js";
import { EquipmentManager } from "../src/dungeon/equipment-manager.js";
import { EquipmentSlots } from "../src/dungeon/equipment-slots.js";
import { DropField } from "../src/dungeon/drops.js";
import { Player } from "../src/entities/player.js";
import { t } from "../src/data/zh-CN.js";

const TIER_ORDER = ["common", "rare", "epic", "legendary"];

test("series config: tier rules match rarity anchors and are monotonic", () => {
  assert.equal(SERIES_TIER_RULES.common.baseCount, 2);
  assert.equal(SERIES_TIER_RULES.epic.baseCount, 3);
  assert.equal(SERIES_TIER_RULES.legendary.baseCount, 4);
  let prev = -1;
  for (const tier of TIER_ORDER) {
    assert.ok(SERIES_TIER_RULES[tier].baseCount >= prev, tier);
    prev = SERIES_TIER_RULES[tier].baseCount;
  }
  assert.deepEqual(validateSeriesConfig(), []);
});

test("series config: every series first threshold equals its tier baseCount", () => {
  for (const [id, def] of Object.entries(SERIES)) {
    assert.ok(EQUIP_QUALITY[def.tier], id);
    assert.equal(def.thresholds[0].count, SERIES_TIER_RULES[def.tier].baseCount, id);
    assert.ok(def.members.length >= def.thresholds[def.thresholds.length - 1].count, id);
    assert.ok(def.nameKey.startsWith("series."), id);
    assert.notEqual(t(def.nameKey), def.nameKey);
  }
});

test("series config: member quality matches series tier", () => {
  for (const def of Object.values(SERIES)) {
    for (const mid of def.members) {
      const item = equipmentById(mid);
      assert.ok(item, mid);
      assert.equal(item.quality, def.tier, mid);
    }
  }
});

test("series coverage: every non-exclusive equipment belongs to at least one series", () => {
  const shared = EQUIPMENT.filter((e) => !e.roleOnly);
  assert.deepEqual(itemsWithoutSeries(shared), []);
  for (const eq of shared) {
    assert.ok(bondSeriesFor(eq.id).length >= 1, eq.id);
    if (eq.slot === "weapon") assert.ok(bondSeriesFor(eq.id).length >= 1, eq.id);
  }
  for (const eq of EQUIPMENT.filter((e) => e.roleOnly)) {
    assert.deepEqual(bondSeriesFor(eq.id), [], eq.id);
  }
});

test("series config: members exist and effects use known handlers", () => {
  for (const def of Object.values(SERIES)) {
    for (const mid of def.members) assert.ok(equipmentById(mid), mid);
    for (const th of def.thresholds) {
      for (const eff of th.effects) {
        assert.ok(EFFECT_HANDLERS[eff.type], eff.type);
        assert.equal(typeof eff.value, "number");
      }
    }
  }
});

test("bond strength increases with rarity tier", () => {
  const maxScore = (id) => {
    const def = SERIES[id];
    return effectScore(def.thresholds[def.thresholds.length - 1].effects);
  };
  assert.ok(maxScore("alchemy") < maxScore("astral"));
  assert.ok(maxScore("astral") < maxScore("dragon"));
  assert.ok(maxScore("dragon") < maxScore("shadow"));
});

test("bond state: below threshold does not activate", () => {
  const st = computeBondState(["dragonShortSword", "dragonChestguard"]);
  assert.equal(st.dragon.count, 2);
  assert.deepEqual(st.dragon.activeThresholds, []);
  assert.equal(st.dragon.nextThreshold.count, 3);
  assert.equal(st.dragon.nextNeed, 1);
  assert.deepEqual(
    collectBondEffects(st).filter((e) => e.source.startsWith("bond:dragon")),
    []
  );
});

test("bond state: exact threshold activates", () => {
  const st = computeBondState(["dragonShortSword", "dragonChestguard", "dragonEyeRing"]);
  assert.equal(st.dragon.count, 3);
  assert.equal(st.dragon.activeThresholds.length, 1);
  assert.equal(st.dragon.activeThresholds[0].count, 3);
  assert.equal(st.dragon.nextThreshold, null);
  assert.equal(st.dragon.nextNeed, 0);
  const effects = collectBondEffects(st);
  assert.equal(effects.length, 2);
  assert.ok(effects.every((e) => e.source === "bond:dragon:3"));
});

test("bond state: removing one piece deactivates", () => {
  const full = ["dragonShortSword", "dragonChestguard", "dragonEyeRing"];
  assert.equal(computeBondState(full).dragon.activeThresholds.length, 1);
  const reduced = full.filter((id) => id !== "dragonEyeRing");
  const st = computeBondState(reduced);
  assert.equal(st.dragon.count, 2);
  assert.deepEqual(st.dragon.activeThresholds, []);
  assert.equal(st.dragon.nextNeed, 1);
});

test("bond state: multiple series active simultaneously", () => {
  const st = computeBondState([
    "dragonShortSword",
    "dragonChestguard",
    "dragonEyeRing",
    "swiftBoots",
    "luckyCharm",
  ]);
  assert.equal(st.dragon.activeThresholds.length, 1);
  assert.equal(st.astral.activeThresholds.length, 1);
  assert.equal(st.astral.activeThresholds[0].count, 2);
  assert.equal(st.astral.nextThreshold.count, 3);
  assert.equal(st.astral.nextNeed, 1);
  const sources = new Set(collectBondEffects(st).map((e) => e.source));
  assert.ok(sources.has("bond:dragon:3"));
  assert.ok(sources.has("bond:astral:2"));
});

test("bond state: held list and astral multi-threshold progression", () => {
  const st = computeBondState(["swiftBoots", "luckyCharm", "dragonHeart"]);
  assert.equal(st.astral.count, 3);
  assert.equal(st.astral.activeThresholds.length, 2);
  assert.deepEqual(st.astral.held, ["swiftBoots", "luckyCharm", "dragonHeart"]);
  assert.equal(countSeriesMembers(["swiftBoots", "woodenShield"], "astral"), 1);
  assert.equal(countSeriesMembers(["swiftBoots"], "nope"), 0);
});

test("bondSeriesFor: an item can belong to multiple series", () => {
  const fake = {
    x: { tier: "common", nameKey: "series.alchemy.name", members: ["a", "b"], thresholds: [{ count: 2, effects: [] }] },
    y: { tier: "common", nameKey: "series.astral.name", members: ["b", "c"], thresholds: [{ count: 2, effects: [] }] },
  };
  assert.deepEqual(bondSeriesFor("b", fake), ["x", "y"]);
  assert.deepEqual(bondSeriesFor("a", fake), ["x"]);
  assert.deepEqual(bondSeriesFor("zz", fake), []);
});

test("formatEffectValue: percent types render as percent numbers", () => {
  assert.equal(formatEffectValue("damagePercent", 0.15), "15");
  assert.equal(formatEffectValue("critDamage", 0.5), "50");
  assert.equal(formatEffectValue("critRate", 0.04), "4");
  assert.equal(formatEffectValue("flatDamage", 6), "6");
});

test("computeAttack: damagePercent multiplies and critDamage boosts crit multiplier", () => {
  const player = { stats: { dmgMul: 1 }, stacks: {} };
  const never = () => 0.99;
  const always = () => 0;
  assert.deepEqual(
    computeAttack(player, [{ type: "damagePercent", value: 0.2 }], 10, never),
    { dmg: 12, crit: false }
  );
  assert.deepEqual(
    computeAttack(player, [{ type: "critRate", value: 0.5 }, { type: "critDamage", value: 0.5 }], 10, always),
    { dmg: 25, crit: true }
  );
  assert.deepEqual(
    computeAttack(player, [{ type: "flatDamage", value: 5 }, { type: "damagePercent", value: 0.2 }], 10, never),
    { dmg: 18, crit: false }
  );
  assert.deepEqual(
    computeAttack(player, [{ type: "damagePercent", value: 0.2 }, { type: "critRate", value: 0.5 }], 10, always),
    { dmg: 24, crit: true }
  );
});

test("manager: pickup emits bondActivate at exact threshold, drop emits bondDeactivate", () => {
  const player = new Player();
  const manager = new EquipmentManager(player);
  const events = [];
  manager.on((e) => events.push(e));
  const field = new DropField();
  for (const id of ["dragonShortSword", "dragonChestguard", "dragonEyeRing"]) {
    const d = field.add({ kind: "equipment", equipmentId: id, x: 0, y: 0 });
    assert.equal(manager.pickupFromField(field, d.id).status, "ok");
  }
  const activated = events.filter((e) => e.type === "bondActivate");
  assert.equal(activated.length, 1);
  assert.deepEqual(activated[0], { type: "bondActivate", seriesId: "dragon", threshold: 3, held: 3 });
  assert.equal(player.equipState.damagePercent, 0.15);
  assert.equal(player.equipState.flatDamage, 11);
  assert.equal(manager.activeBondLines("dragon").length, 1);

  assert.equal(manager.drop("dragonEyeRing").status, "ok");
  const deactivated = events.filter((e) => e.type === "bondDeactivate");
  assert.deepEqual(deactivated[0], { type: "bondDeactivate", seriesId: "dragon", threshold: 3, held: 2 });
  assert.equal(player.equipState.damagePercent, 0);
  assert.equal(player.equipState.flatDamage, 5);
  assert.equal(manager.activeBondLines("dragon").length, 0);
});

test("manager: two series effects coexist and reverse on sync", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  for (const id of ["dragonShortSword", "dragonChestguard", "dragonEyeRing", "swiftBoots", "luckyCharm"]) {
    slots.add(id);
  }
  manager.syncFromSlots();
  assert.equal(player.equipState.damagePercent, 0.15);
  assert.equal(player.equipState.flatDamage, 11);
  assert.ok(Math.abs(player.equipState.critRate - 0.16) < 1e-9);
  assert.equal(player.equipState.damageReduction, 5);
  assert.equal(manager.activeBondLines("astral").length, 1);
  slots.items.length = 0;
  slots.items.push("woodenShield");
  manager.syncFromSlots();
  assert.equal(player.equipState.damagePercent, 0);
  assert.equal(player.equipState.flatDamage, 0);
  assert.ok(Math.abs(player.equipState.critRate) < 1e-9);
  assert.equal(manager.activeBondLines("dragon").length, 0);
});

test("manager: shadow bond needs four legendary pieces", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  for (const id of ["shadowFang", "shadowCloak", "voidEdge"]) slots.add(id);
  manager.syncFromSlots();
  assert.equal(player.equipState.critDamage, 0);
  assert.equal(player.equipState.damagePercent, 0);
  slots.add("oathBlade");
  manager.syncFromSlots();
  assert.ok(Math.abs(player.equipState.critDamage - 0.5) < 1e-9);
  assert.equal(player.equipState.damagePercent, 0.25);
  assert.equal(player.equipState.flatDamage, 42);
  assert.equal(manager.activeBondLines("shadow").length, 1);
});

test("zh-CN: series and bond keys resolve", () => {
  for (const key of [
    "series.alchemy.name",
    "series.astral.name",
    "series.dragon.name",
    "series.shadow.name",
    "bond.title",
    "bond.none",
    "bond.inactive",
    "bond.held",
    "bond.nextNeed",
    "bond.nextSep",
    "bond.line",
    "equipment.effect.damagePercent",
    "equipment.effect.critDamage",
    "equipment.oathBlade.name",
    "equipment.oathBlade.desc",
  ]) {
    assert.notEqual(t(key), key);
  }
  assert.notEqual(t("bond.activated", { set: "x", n: 3, need: 3 }), "bond.activated");
  assert.notEqual(t("bond.deactivated", { set: "x" }), "bond.deactivated");
});