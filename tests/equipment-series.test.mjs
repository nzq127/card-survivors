import test from "node:test";
import assert from "node:assert/strict";
import { SERIES, SERIES_TIER_RULES, CHARACTERS, DROP_RARITY_BOSS, CHEST_CONFIG } from "../src/config.js";
import { EQUIPMENT, equipmentById, equipmentAllowedFor } from "../src/data/equipment.js";
import { computeBondState, collectBondEffects, validateSeriesConfig } from "../src/dungeon/bonds.js";
import { EquipmentManager } from "../src/dungeon/equipment-manager.js";
import { EquipmentSlots } from "../src/dungeon/equipment-slots.js";
import { DropField, pickEquipmentId } from "../src/dungeon/drops.js";
import { rollChestEquipment } from "../src/dungeon/chest.js";
import { FloorRun } from "../src/dungeon/floors.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { computeAttack } from "../src/dungeon/equipment-effects.js";
import { cleanLegacyEquipmentData } from "../src/core/storage.js";
import { drawEquipmentBar, buildTooltipData } from "../src/ui/equipment-ui.js";
import { Input } from "../src/core/input.js";
import { t } from "../src/data/zh-CN.js";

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

function cyclingRng(step = 0.137) {
  let v = step;
  return () => {
    v = (v + step) % 1;
    return v;
  };
}

function stubCtx() {
  const calls = [];
  const ctx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "fillText") return (...args) => { calls.push(args); };
        if (prop === "measureText") return () => ({ width: 10 });
        return () => {};
      },
      set() {
        return true;
      },
    }
  );
  return { ctx, calls };
}

function drawnTexts(calls) {
  return calls.map((c) => c[0]);
}

function makeScene() {
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills, shake: 0, shakeMag: 0, hitGlow: 0, hitStop: 0, fxHitStopCd: 0, elapsed: 0, fxUltCd: {} };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  return new DungeonScene(game, { campaign, combatRng: cyclingRng() });
}

function pickup(scene, equipmentId) {
  const field = scene.campaign.floorRun.drops;
  const d = field.add({ kind: "equipment", equipmentId, x: scene.player.x + 10, y: scene.player.y + 10 });
  return scene.manager.pickupFromField(field, d.id);
}

const NEW_SERIES = ["dragonkin", "starmoon", "warsoul", "forestsong", "abyss", "holylight"];

test("series config: six new series validate with 3-4 members and tier-matched quality", () => {
  assert.deepEqual(validateSeriesConfig(), []);
  for (const id of NEW_SERIES) {
    const def = SERIES[id];
    assert.ok(def, id);
    assert.ok(def.members.length >= 3 && def.members.length <= 4, id);
    assert.equal(def.thresholds[0].count, SERIES_TIER_RULES[def.tier].baseCount, id);
    for (const mid of def.members) {
      const item = equipmentById(mid);
      assert.ok(item, mid);
      assert.equal(item.quality, def.tier, mid);
    }
    assert.notEqual(t(def.nameKey), def.nameKey);
    for (let i = 1; i <= def.thresholds.length; i++) {
      assert.notEqual(t(`series.${id}.resonance${i}`), `series.${id}.resonance${i}`);
    }
  }
  assert.equal(SERIES.dragonkin.members.length, 4);
  assert.equal(SERIES.dragonkin.topFx, "dragon");
});

test("req16: dragonHeart x3 counts as one bond piece while stats triple", () => {
  const st = computeBondState(["dragonHeart", "dragonHeart", "dragonHeart"]);
  assert.equal(st.dragonkin.count, 1);
  assert.equal(st.dragonkin.duplicates, 2);
  assert.deepEqual(st.dragonkin.activeThresholds, []);
  assert.equal(st.dragonkin.nextThreshold.count, 2);
  assert.equal(st.dragonkin.nextNeed, 1);

  const player = new Player();
  const manager = new EquipmentManager(player);
  const field = new DropField();
  for (let i = 0; i < 3; i++) {
    const d = field.add({ kind: "equipment", equipmentId: "dragonHeart", x: 0, y: 0 });
    assert.equal(manager.pickupFromField(field, d.id).status, "ok");
  }
  assert.equal(player.equipState.flatDamage, 12);
  assert.equal(manager.activeBondLines("dragonkin").length, 0);
  assert.equal(manager.activeBondLines("astral").length, 0);
});

test("req16: dragonHeart + dragonScaleArmor counts two pieces and activates tier 2", () => {
  const st = computeBondState(["dragonHeart", "dragonScaleArmor"]);
  assert.equal(st.dragonkin.count, 2);
  assert.equal(st.dragonkin.activeThresholds.length, 1);
  assert.equal(st.dragonkin.activeThresholds[0].count, 2);
  assert.deepEqual(st.dragonkin.missing, ["dragonToothBlade", "dragonWingCloak"]);
  const effs = collectBondEffects(st).filter((e) => e.source === "bond:dragonkin:2");
  assert.ok(effs.some((e) => e.type === "fireRes" && e.value === 0.15));
  assert.ok(effs.some((e) => e.type === "burnReflect" && e.value === 8));
});

test("req16: four distinct dragonkin pieces trigger the top tier with announce and dragon fx", () => {
  const scene = makeScene();
  const events = [];
  scene.manager.on((e) => events.push(e));
  for (const id of ["dragonHeart", "dragonScaleArmor", "dragonToothBlade", "dragonWingCloak"]) {
    assert.equal(pickup(scene, id).status, "ok");
  }
  assert.deepEqual(scene.manager.activeBondCounts.dragonkin, [2, 3, 4]);
  const activations = events.filter((e) => e.type === "bondActivate" && e.seriesId === "dragonkin");
  assert.deepEqual(activations.map((e) => e.threshold), [2, 3, 4]);
  assert.ok(scene.bondAnnounce);
  assert.equal(
    scene.bondAnnounce.text,
    t("bond.announce", { set: t("series.dragonkin.name"), res: t("series.dragonkin.resonance3") })
  );
  assert.ok(scene.floaters.some((f) => f.text === scene.bondAnnounce.text));
  assert.ok(scene.effects.some((e) => e.kind === "bondDragon"));
  assert.equal(scene.player.equipState.fireRes, 0.25);
  assert.equal(scene.player.equipState.burnReflect, 8);
  assert.equal(scene.player.equipState.killFlame, 18);
  assert.equal(scene.player.equipState.bossDamagePercent, 0.2);
  assert.equal(scene.player.equipState.bossDamageReduction, 0.15);
});

test("req16: different series never interfere with each other", () => {
  const st = computeBondState(["dragonScaleArmor", "dragonToothBlade", "swiftBoots", "luckyCharm"]);
  assert.equal(st.dragonkin.count, 2);
  assert.equal(st.dragonkin.activeThresholds.length, 1);
  assert.equal(st.astral.count, 2);
  assert.equal(st.astral.activeThresholds.length, 1);
  assert.ok(!st.dragonkin.missing.includes("swiftBoots"));
  assert.ok(!st.astral.missing.includes("dragonScaleArmor"));
  const sources = new Set(collectBondEffects(st).map((e) => e.source));
  assert.ok(sources.has("bond:dragonkin:2"));
  assert.ok(sources.has("bond:astral:2"));
});

test("req16: tooltip shows series, owned/missing lists, same-name note", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  slots.add("dragonHeart");
  const manager = new EquipmentManager(player, { slots });
  manager.syncFromSlots();
  const tip = buildTooltipData(manager, "dragonHeart");
  assert.equal(tip.bondBlocks.length, 2);
  const block = tip.bondBlocks.find((b) => b.header.includes(t("series.dragonkin.name")));
  assert.ok(block);
  assert.equal(block.sameNameNote, t("equipment.sameNameNote"));
  assert.ok(block.held.includes(t("equipment.dragonHeart.name")));
  assert.ok(block.missing.includes(t("equipment.dragonToothBlade.name")));
  assert.ok(block.missing.includes(t("equipment.dragonWingCloak.name")));
  const exTip = buildTooltipData(manager, "arcaneSource");
  assert.equal(exTip.roleNote, t("equipment.roleOnly", { role: t("roleLabel.mage") }));
});

test("req16: equipment bar persistently shows active series name and count", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  slots.add("dragonHeart");
  slots.add("dragonScaleArmor");
  const manager = new EquipmentManager(player, { slots });
  manager.syncFromSlots();
  const { ctx, calls } = stubCtx();
  drawEquipmentBar(ctx, manager, { hoverIndex: -1, selectedIndex: -1 });
  assert.ok(
    drawnTexts(calls).includes(t("equipment.seriesLine", { set: t("series.dragonkin.name"), n: 2 }))
  );
});

test("req17: mage rolls never yield warrior or elf exclusives (picks, floor run, chest, boss)", () => {
  const rng = mulberry32(20261226);
  for (let i = 0; i < 200; i++) {
    const eq = equipmentById(pickEquipmentId(rng, null, "mage"));
    assert.ok(!eq.roleOnly || eq.roleOnly === "mage", eq.id);
  }
  const run = new FloorRun({ rng: mulberry32(5), characterId: "mage" });
  run.start();
  let guard = 0;
  while (run.state === "fighting" && guard++ < 500) {
    const alive = run.enemies.find((e) => e.alive);
    if (!alive) break;
    run.killEnemy(alive.id);
  }
  let sawEquipment = false;
  for (const d of run.drops.drops) {
    if (d.kind !== "equipment") continue;
    sawEquipment = true;
    const eq = equipmentById(d.equipmentId);
    assert.ok(!eq.roleOnly || eq.roleOnly === "mage", d.equipmentId);
  }
  assert.ok(sawEquipment);
  const rngC = mulberry32(3);
  for (let i = 0; i < 100; i++) {
    const ids = rollChestEquipment(rngC, 3, CHEST_CONFIG.optionCount, CHEST_CONFIG.minRank, "mage");
    assert.equal(ids.length, CHEST_CONFIG.optionCount);
    for (const id of ids) {
      const eq = equipmentById(id);
      assert.ok(!eq.roleOnly || eq.roleOnly === "mage", id);
    }
  }
  const rngB = mulberry32(13);
  for (let i = 0; i < 200; i++) {
    const eq = equipmentById(pickEquipmentId(rngB, DROP_RARITY_BOSS, "mage"));
    assert.ok(eq.quality === "epic" || eq.quality === "legendary");
    assert.ok(!eq.roleOnly || eq.roleOnly === "mage", eq.id);
  }
});

test("req17: the selected character's own exclusives are reachable in the epic pool", () => {
  const rng = mulberry32(11);
  const seen = new Set();
  for (let i = 0; i < 300; i++) seen.add(pickEquipmentId(rng, { epic: 100 }, "mage"));
  assert.ok(seen.has("arcaneSource"));
  assert.ok(seen.has("arcaneSigil"));
  for (const id of seen) {
    const eq = equipmentById(id);
    assert.ok(!eq.roleOnly || eq.roleOnly === "mage", id);
  }
});

test("req17: warrior exclusive is rejected for the mage with a Chinese prompt", () => {
  const player = new Player();
  player.characterId = "mage";
  const manager = new EquipmentManager(player);
  const events = [];
  manager.on((e) => events.push(e));
  const field = new DropField();
  const drop = field.add({ kind: "equipment", equipmentId: "steelBreakerBlade", x: 0, y: 0 });
  const res = manager.pickupFromField(field, drop.id);
  assert.equal(res.status, "roleMismatch");
  assert.equal(res.text, t("equipment.roleOnly", { role: t("roleLabel.warrior") }));
  assert.equal(field.count(), 1);
  assert.equal(manager.slots.items.length, 0);
  assert.ok(events.some((e) => e.type === "roleRejected" && e.equipmentId === "steelBreakerBlade"));
  assert.equal(manager.equip("windWhisperBow").status, "roleMismatch");
  const slots = new EquipmentSlots();
  slots.add("ironSword");
  const m2 = new EquipmentManager(player, { slots });
  const sw = m2.swapEquipment(0, "dewCharm");
  assert.equal(sw.status, "roleMismatch");
  assert.equal(slots.items[0], "ironSword");
  const field2 = new DropField();
  const d2 = field2.add({ kind: "equipment", equipmentId: "arcaneSource", x: 0, y: 0 });
  assert.equal(manager.pickupFromField(field2, d2.id).status, "ok");
  assert.ok(manager.slots.items.includes("arcaneSource"));
});

test("req17: exclusive effects apply per character and inert for mismatched characters", () => {
  const mage = new Player();
  mage.characterId = "mage";
  const mageSlots = new EquipmentSlots();
  mageSlots.add("arcaneSource");
  const mMage = new EquipmentManager(mage, { slots: mageSlots });
  mMage.syncFromSlots();
  assert.ok(mage.equipState.orbDamagePercent > 0);
  assert.ok(mage.equipState.critRate > 0);
  assert.ok(computeAttack(mage, mMage.activeEffects, 10, () => 0.99).dmg > 10);

  const warrior = new Player();
  warrior.characterId = "warrior";
  const wSlots = new EquipmentSlots();
  wSlots.add("steelBreakerBlade");
  const mW = new EquipmentManager(warrior, { slots: wSlots });
  mW.syncFromSlots();
  assert.ok(warrior.equipState.slashDamagePercent > 0);
  assert.equal(warrior.equipState.flatDamage, 4);

  const elf = new Player();
  elf.characterId = "elf";
  const eSlots = new EquipmentSlots();
  eSlots.add("windWhisperBow");
  const mE = new EquipmentManager(elf, { slots: eSlots });
  mE.syncFromSlots();
  assert.ok(elf.equipState.bowDamagePercent > 0);
  assert.equal(elf.equipState.flatDamage, 3);

  const mismatched = new Player();
  mismatched.characterId = "mage";
  const msSlots = new EquipmentSlots();
  msSlots.add("steelBreakerBlade");
  const mM = new EquipmentManager(mismatched, { slots: msSlots });
  mM.syncFromSlots();
  assert.ok(!mismatched.equipState.slashDamagePercent);
  assert.ok(!mismatched.equipState.flatDamage);
  assert.ok(msSlots.items.includes("steelBreakerBlade"));
});

test("req17: boss loot guard rejects mismatched exclusives and discards them", () => {
  const campaign = new CampaignRun({ rng: () => 0.1, characterId: "mage" });
  campaign.bossDrops = new DropField();
  const d = campaign.bossDrops.add({ kind: "equipment", equipmentId: "windWhisperBow", x: 0, y: 0 });
  const res = campaign.takeBossEquipment(d.id);
  assert.equal(res.status, "roleMismatch");
  assert.equal(campaign.bossDrops.count(), 0);
  const d2 = campaign.bossDrops.add({ kind: "equipment", equipmentId: "oathBlade", x: 0, y: 0 });
  assert.equal(campaign.takeBossEquipment(d2.id).status, "ok");
});

test("req17: scene chest options exclude other-character exclusives", () => {
  const player = new Player();
  player.characterId = "elf";
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills, shake: 0, shakeMag: 0, hitGlow: 0, hitStop: 0, fxHitStopCd: 0, elapsed: 0, fxUltCd: {} };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000, characterId: "elf" });
  const scene = new DungeonScene(game, { campaign, combatRng: cyclingRng() });
  const fr = scene.campaign.floorRun;
  let guard = 0;
  while (fr && fr.state === "fighting" && guard++ < 500) {
    const alive = fr.enemies.find((e) => e.alive);
    if (!alive) break;
    scene.damageEnemyRecord(alive, 999999, false);
  }
  scene.update(1 / 60);
  assert.ok(scene.chest);
  player.x = scene.chest.x;
  player.y = scene.chest.y;
  Input.flushFrame();
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
  assert.ok(scene.chestOptions);
  for (const d of scene.chestOptions.drops) {
    const eq = equipmentById(d.equipmentId);
    assert.ok(!eq.roleOnly || eq.roleOnly === "elf", d.equipmentId);
  }
});

test("req18: legacy roleOnly remnants are cleaned for the selected character only", () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  try {
    store.set("cs.equipment", JSON.stringify(["ironSword", "windWhisperBow", "steelBreakerBlade", "arcaneSource", "ghostItem"]));
    assert.equal(cleanLegacyEquipmentData("mage"), 2);
    assert.deepEqual(JSON.parse(store.get("cs.equipment")), ["ironSword", "arcaneSource", "ghostItem"]);

    store.delete("cs.equipment");
    store.set("cs.equipmentItems", JSON.stringify(["windWhisperBow", "steelBreakerBlade", "warBracers"]));
    assert.equal(cleanLegacyEquipmentData("warrior"), 1);
    assert.deepEqual(JSON.parse(store.get("cs.equipmentItems")), ["steelBreakerBlade", "warBracers"]);

    store.set("cs.equipment", JSON.stringify(["windWhisperBow"]));
    assert.equal(cleanLegacyEquipmentData(null), 0);
    assert.equal(store.get("cs.equipment"), JSON.stringify(["windWhisperBow"]));

    store.set("cs.equipment", JSON.stringify(["windWhisperBow"]));
    cleanLegacyEquipmentData("mage");
    assert.equal(store.has("cs.equipment"), false);

    store.set("cs.equipment", "{broken");
    assert.equal(cleanLegacyEquipmentData("mage"), 0);
    assert.equal(store.has("cs.equipment"), false);

    assert.equal(cleanLegacyEquipmentData("elf"), 0);
  } finally {
    delete globalThis.localStorage;
  }
});