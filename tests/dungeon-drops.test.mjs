import test from "node:test";
import assert from "node:assert/strict";
import { DROP_CONFIG, xpNeed } from "../src/config.js";
import { rollDropType, pickEquipmentId, rollEnemyDrop, DropField, collectGem } from "../src/dungeon/drops.js";
import { describeEquipment, EquipmentSlots, collectEquipment } from "../src/dungeon/equipment-slots.js";
import { EQUIPMENT, equipmentById } from "../src/data/equipment.js";
import { SKILLS } from "../src/data/skills.js";
import { t } from "../src/data/zh-CN.js";
import { Player } from "../src/entities/player.js";

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

test("config: drop balance values centralized in DROP_CONFIG", () => {
  assert.equal(DROP_CONFIG.dropChance, 0.53);
  assert.deepEqual(DROP_CONFIG.typeWeights, { gem: 45, equipment: 8 });
  assert.equal(DROP_CONFIG.maxDropsOnMap, 120);
  assert.equal(DROP_CONFIG.equipmentSlotCap, 6);
  const w = DROP_CONFIG.typeWeights.gem + DROP_CONFIG.typeWeights.equipment;
  assert.ok(Math.abs(DROP_CONFIG.dropChance * (DROP_CONFIG.typeWeights.gem / w) - 0.45) < 1e-9);
  assert.ok(Math.abs(DROP_CONFIG.dropChance * (DROP_CONFIG.typeWeights.equipment / w) - 0.08) < 1e-9);
});

test("rollDropType: two-stage roll, deterministic branches", () => {
  assert.equal(rollDropType(() => 0.9), "none");
  let calls = 0;
  const seq = [0.1, 0.1];
  assert.equal(rollDropType(() => seq[calls++]), "gem");
  calls = 0;
  const seq2 = [0.1, 0.99];
  assert.equal(rollDropType(() => seq2[calls++]), "equipment");
});

test("rollDropType: distribution ~45% gem / 8% equipment / 47% none", () => {
  const rng = mulberry32(20261224);
  const counts = { gem: 0, equipment: 0, none: 0 };
  const N = 200000;
  for (let i = 0; i < N; i++) counts[rollDropType(rng)]++;
  assert.ok(Math.abs(counts.gem / N - 0.45) < 0.01);
  assert.ok(Math.abs(counts.equipment / N - 0.08) < 0.01);
  assert.ok(Math.abs(counts.none / N - 0.47) < 0.01);
});

test("rollEnemyDrop: gem / equipment / null specs", () => {
  let calls = 0;
  const seq = [0.1, 0.1];
  const gem = rollEnemyDrop(() => seq[calls++]);
  assert.deepEqual(gem, { kind: "gem" });
  calls = 0;
  const seq2 = [0.1, 0.99, 0.0, 0.0];
  const eq = rollEnemyDrop(() => seq2[calls++]);
  assert.equal(eq.kind, "equipment");
  assert.ok(EQUIPMENT.some((e) => e.id === eq.equipmentId));
  assert.equal(rollEnemyDrop(() => 0.9), null);
  assert.ok(EQUIPMENT.some((e) => e.id === pickEquipmentId(mulberry32(1))));
});

test("DropField: cap 120, evict oldest gem first, never evict equipment", () => {
  const field = new DropField();
  assert.equal(field.maxDrops, 120);

  const g1 = field.add({ kind: "gem", value: 1, x: 0, y: 0 });
  const g2 = field.add({ kind: "gem", value: 1, x: 1, y: 0 });
  const eqIds = [];
  for (let i = 0; i < 118; i++) {
    eqIds.push(field.add({ kind: "equipment", equipmentId: "ironSword", x: 2, y: 0 }).id);
  }
  assert.equal(field.count(), 120);

  const extra = field.add({ kind: "gem", value: 1, x: 3, y: 0 });
  assert.ok(extra);
  assert.equal(field.count(), 120);
  assert.equal(field.find(g1.id), null);
  assert.ok(field.find(g2.id));
  for (const id of eqIds) assert.ok(field.find(id));
  assert.equal(field.equipment().length, 118);
  assert.equal(field.gems().length, 2);
});

test("DropField: when full of equipment, new drops are rejected and equipment stays", () => {
  const field = new DropField();
  const eqIds = [];
  for (let i = 0; i < 120; i++) {
    eqIds.push(field.add({ kind: "equipment", equipmentId: "woodenShield", x: 0, y: 0 }).id);
  }
  const rejected = field.add({ kind: "gem", value: 1, x: 0, y: 0 });
  assert.equal(rejected, null);
  assert.equal(field.count(), 120);
  assert.equal(field.gems().length, 0);
  for (const id of eqIds) assert.ok(field.find(id));
});

test("DropField: no eviction below cap; collect removes by id", () => {
  const field = new DropField();
  const d1 = field.add({ kind: "gem", value: 2, x: 0, y: 0 });
  field.add({ kind: "equipment", equipmentId: "swiftBoots", x: 0, y: 0 });
  assert.equal(field.count(), 2);
  assert.ok(field.find(d1.id));
  const got = field.collect(d1.id);
  assert.equal(got.value, 2);
  assert.equal(field.find(d1.id), null);
  assert.equal(field.collect(99999), null);
  assert.equal(field.count(), 1);
});

test("collectGem: adds xp via existing addXp and reports level-ups", () => {
  const field = new DropField();
  const player = new Player();
  const g = field.add({ kind: "gem", value: xpNeed(1) + xpNeed(2), x: 0, y: 0 });
  const res = collectGem(field, player, g.id);
  assert.equal(res.xp, xpNeed(1) + xpNeed(2));
  assert.equal(res.levelUps, 2);
  assert.equal(player.level, 3);
  assert.equal(field.count(), 0);

  const g2 = field.add({ kind: "gem", value: 1, x: 0, y: 0 });
  assert.equal(collectGem(field, player, 99999), null);
  const eqDrop = field.add({ kind: "equipment", equipmentId: "ironSword", x: 0, y: 0 });
  assert.equal(collectGem(field, player, eqDrop.id), null);
  assert.ok(field.find(eqDrop.id));
  assert.equal(collectGem(field, player, g2.id).levelUps, 0);
});

test("EquipmentSlots: independent cap, full text from zh-CN table", () => {
  const slots = new EquipmentSlots();
  assert.equal(slots.cap, 6);
  for (let i = 0; i < 6; i++) {
    const r = slots.add("ironSword");
    assert.equal(r.status, "ok");
  }
  assert.ok(slots.isFull());
  const full = slots.add("dragonHeart");
  assert.equal(full.status, "full");
  assert.equal(full.text, t("equipment.full"));
  assert.equal(slots.items.length, 6);
  assert.ok(!slots.items.includes("dragonHeart"));
});

test("collectEquipment: full slots keep the drop on the ground", () => {
  const field = new DropField();
  const slots = new EquipmentSlots();
  for (let i = 0; i < 6; i++) slots.add("woodenShield");
  const drop = field.add({ kind: "equipment", equipmentId: "luckyCharm", x: 5, y: 5 });
  const res = collectEquipment(field, slots, drop.id);
  assert.equal(res.status, "full");
  assert.equal(res.text, t("equipment.full"));
  assert.ok(field.find(drop.id));
  assert.equal(field.count(), 1);

  const ok = collectEquipment(field, new EquipmentSlots(), drop.id);
  assert.equal(ok.status, "ok");
  assert.equal(ok.equipmentId, "luckyCharm");
  assert.equal(ok.text, describeEquipment("luckyCharm"));
  assert.equal(field.count(), 0);

  assert.deepEqual(collectEquipment(field, new EquipmentSlots(), 99999), { status: "missing" });
});

test("describeEquipment: quality/name/desc all from zh-CN table", () => {
  for (const eq of EQUIPMENT) {
    const text = describeEquipment(eq.id);
    assert.ok(text.includes(t(`equipment.quality.${eq.quality}`)));
    assert.ok(text.includes(t(`equipment.${eq.id}.name`)));
    assert.ok(text.includes(t(`equipment.${eq.id}.desc`)));
    assert.notEqual(text, `equipment.${eq.id}.name`);
  }
  assert.equal(describeEquipment("notARealId"), null);
  assert.equal(equipmentById("notARealId"), null);
});

test("equipment and skills are two separate data structures", () => {
  const skillIds = new Set(SKILLS.map((s) => s.id));
  for (const eq of EQUIPMENT) {
    assert.ok(!skillIds.has(eq.id));
    assert.ok(["common", "rare", "epic", "legendary"].includes(eq.quality));
    assert.ok(Array.isArray(eq.effects));
  }
  assert.ok(EQUIPMENT.length > 0);
  assert.ok(SKILLS.length >= 12);
});

test("zh-CN: every equipment and quality key resolves", () => {
  for (const eq of EQUIPMENT) {
    const nameKey = `equipment.${eq.id}.name`;
    const descKey = `equipment.${eq.id}.desc`;
    assert.notEqual(t(nameKey), nameKey);
    assert.notEqual(t(descKey), descKey);
  }
  for (const q of ["common", "rare", "epic", "legendary"]) {
    const key = `equipment.quality.${q}`;
    assert.notEqual(t(key), key);
  }
  assert.notEqual(t("equipment.full"), "equipment.full");
  assert.notEqual(t("equipment.pickupFormat"), "equipment.pickupFormat");
});