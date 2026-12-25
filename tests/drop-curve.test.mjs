import test from "node:test";
import assert from "node:assert/strict";
import {
  DROP_CONFIG,
  EQUIP_QUALITY,
  DROP_RARITY_BY_FLOOR,
  DROP_RARITY_BOSS,
} from "../src/config.js";
import { EQUIPMENT, equipmentById } from "../src/data/equipment.js";
import { rollEnemyDrop, pickEquipmentId, rarityWeightsForFloor } from "../src/dungeon/drops.js";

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

function weightsFor(floor) {
  return floor === "boss" ? DROP_RARITY_BOSS : rarityWeightsForFloor(floor);
}

function simulate(floor, n, rng) {
  const weights = weightsFor(floor);
  let gems = 0;
  let equipment = 0;
  const rarity = { common: 0, rare: 0, epic: 0, legendary: 0 };
  for (let i = 0; i < n; i++) {
    const spec = rollEnemyDrop(rng, 0, weights);
    if (!spec) continue;
    if (spec.kind === "gem") gems++;
    else {
      equipment++;
      rarity[equipmentById(spec.equipmentId).quality]++;
    }
  }
  return { gems, equipment, rarity };
}

test("config: every floor and boss rarity table sums to 100", () => {
  for (const floor of [1, 2, 3, 4, 5]) {
    const w = DROP_RARITY_BY_FLOOR[floor];
    assert.equal(w.common + w.rare + w.epic + w.legendary, 100, `floor ${floor}`);
  }
  const b = DROP_RARITY_BOSS;
  assert.equal(b.common + b.rare + b.epic + b.legendary, 100);
  const base = Object.values(EQUIP_QUALITY).reduce((s, q) => s + q.weight, 0);
  assert.equal(base, 100);
});

test("config: epic and legendary weights increase monotonically with floor", () => {
  const seq = [1, 2, 3, 4, 5, "boss"];
  let prevEpic = -1;
  let prevLeg = -1;
  for (const f of seq) {
    const w = weightsFor(f);
    assert.ok(w.epic > prevEpic, `epic at ${f}`);
    assert.ok(w.legendary > prevLeg, `legendary at ${f}`);
    prevEpic = w.epic;
    prevLeg = w.legendary;
  }
});

test("config: floors 1-2 are common-dominated, boss rarity floor is epic+", () => {
  const f1 = DROP_RARITY_BY_FLOOR[1];
  const f2 = DROP_RARITY_BY_FLOOR[2];
  assert.ok(f1.common > f1.rare && f1.common > f1.epic && f1.common > f1.legendary);
  assert.ok(f2.common > f2.rare && f2.common > f2.epic && f2.common > f2.legendary);
  assert.equal(DROP_RARITY_BOSS.common, 0);
  assert.equal(DROP_RARITY_BOSS.rare, 0);
});

test("config: base weights raise epic tier vs original (50/28/18/4)", () => {
  assert.equal(EQUIP_QUALITY.common.weight, 50);
  assert.equal(EQUIP_QUALITY.rare.weight, 28);
  assert.equal(EQUIP_QUALITY.epic.weight, 18);
  assert.equal(EQUIP_QUALITY.legendary.weight, 4);
});

test("floors 1/3/5/boss ×10000: gem ≈45%±2%, equipment ≈8%±1%", () => {
  const N = 10000;
  for (const floor of [1, 3, 5, "boss"]) {
    const rng = mulberry32(floor === "boss" ? 777 : floor * 101);
    const { gems, equipment } = simulate(floor, N, rng);
    assert.ok(Math.abs(gems / N - 0.45) < 0.02, `gem floor ${floor}: ${gems / N}`);
    assert.ok(Math.abs(equipment / N - 0.08) < 0.01, `equip floor ${floor}: ${equipment / N}`);
  }
});

test("gem rate stays 45% on every floor (independent of rarity shift)", () => {
  const N = 10000;
  for (const floor of [1, 2, 3, 4, 5, "boss"]) {
    const rng = mulberry32(floor === "boss" ? 999 : floor * 31 + 7);
    const { gems, equipment } = simulate(floor, N, rng);
    assert.ok(Math.abs(gems / N - 0.45) < 0.02, `gem floor ${floor}`);
    assert.ok(Math.abs(equipment / N - 0.08) < 0.01, `equip floor ${floor}`);
  }
});

test("equipment rarity distribution shifts upward with floor (simulated)", () => {
  const N = 10000;
  const highShare = {};
  for (const floor of [1, 3, 5, "boss"]) {
    const rng = mulberry32(floor === "boss" ? 555 : floor * 131 + 3);
    const { rarity, equipment } = simulate(floor, N, rng);
    highShare[floor] = (rarity.epic + rarity.legendary) / equipment;
  }
  assert.ok(highShare[1] < highShare[3], `1<3: ${highShare[1]} ${highShare[3]}`);
  assert.ok(highShare[3] < highShare[5], `3<5: ${highShare[3]} ${highShare[5]}`);
  assert.ok(highShare[5] < highShare["boss"], `5<boss: ${highShare[5]} ${highShare["boss"]}`);
  const b = simulate("boss", N, mulberry32(4242));
  assert.equal(b.rarity.common, 0);
  assert.equal(b.rarity.rare, 0);
  assert.ok(b.rarity.epic > 0 && b.rarity.legendary > 0);
});

test("rarityWeightsForFloor is a config table lookup (no hardcoded floor logic)", () => {
  assert.deepEqual(rarityWeightsForFloor(1), DROP_RARITY_BY_FLOOR[1]);
  assert.deepEqual(rarityWeightsForFloor(3), DROP_RARITY_BY_FLOOR[3]);
  assert.deepEqual(rarityWeightsForFloor(5), DROP_RARITY_BY_FLOOR[5]);
  const fallback = rarityWeightsForFloor(99);
  assert.equal(fallback.common, EQUIP_QUALITY.common.weight);
  assert.equal(fallback.epic, EQUIP_QUALITY.epic.weight);
});

test("boss pickEquipmentId never yields common/rare over many draws", () => {
  const rng = mulberry32(8888);
  for (let i = 0; i < 5000; i++) {
    const id = pickEquipmentId(rng, DROP_RARITY_BOSS);
    const q = equipmentById(id).quality;
    assert.ok(q === "epic" || q === "legendary", `${id}: ${q}`);
  }
});

test("drop gate and type weights are unchanged by rarity config", () => {
  assert.equal(DROP_CONFIG.dropChance, 0.53);
  assert.equal(DROP_CONFIG.typeWeights.gem, 45);
  assert.equal(DROP_CONFIG.typeWeights.equipment, 8);
  assert.ok(EQUIPMENT.length > 0);
});