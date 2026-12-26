import test from "node:test";
import assert from "node:assert/strict";
import { DROP_CONFIG, EQUIP_QUALITY, PLAYER } from "../src/config.js";
import { EQUIPMENT } from "../src/data/equipment.js";
import { pickEquipmentId, DropField, resolveDropPoint } from "../src/dungeon/drops.js";
import { computeBondState } from "../src/dungeon/bonds.js";
import { EquipmentSlots } from "../src/dungeon/equipment-slots.js";
import { EquipmentManager } from "../src/dungeon/equipment-manager.js";
import { FloorRun } from "../src/dungeon/floors.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { SkillSystem } from "../src/systems/skills.js";
import { isWalkable, generateRoom } from "../src/dungeon/room.js";
import { Input } from "../src/core/input.js";
import { buildTooltipData } from "../src/ui/equipment-ui.js";
import { Player } from "../src/entities/player.js";
import { t } from "../src/data/zh-CN.js";

function seqRng(values) {
  let i = 0;
  return () => values[i++];
}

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

const TIER_ROLL = { common: 0.1, rare: 0.6, epic: 0.9, legendary: 0.99 };

function clearFloor(run) {
  let guard = 0;
  while (run.state === "fighting" && guard++ < 500) {
    const alive = run.enemies.find((e) => e.alive);
    if (!alive) break;
    run.killEnemy(alive.id);
  }
  return run.state === "cleared";
}

function makeSceneGame(player) {
  const skills = new SkillSystem(player);
  skills.unlock("knife");
  skills.equip("knife");
  return { player, kills: 0, skills };
}

test("rarity filter: every equipment of every tier is reachable by pickEquipmentId", () => {
  for (const quality of Object.keys(EQUIP_QUALITY)) {
    const pool = EQUIPMENT.filter((e) => e.quality === quality);
    assert.ok(pool.length > 0, quality);
    for (let idx = 0; idx < pool.length; idx++) {
      const itemRoll = (idx + 0.5) / pool.length;
      const id = pickEquipmentId(seqRng([TIER_ROLL[quality], itemRoll]));
      assert.equal(id, pool[idx].id);
    }
  }
});

test("every equipment drop is pickupable, applies effects, and refreshes tooltip data", () => {
  for (const member of EQUIPMENT) {
    const player = new Player();
    const slots = new EquipmentSlots();
    const manager = new EquipmentManager(player, { slots });
    const field = new DropField();
    const drop = field.add({ kind: "equipment", equipmentId: member.id, x: 100, y: 100 });
    const res = manager.pickupFromField(field, drop.id);
    assert.equal(res.status, "ok", member.id);
    assert.ok(slots.items.includes(member.id));
    assert.equal(field.count(), 0);
    const tip = buildTooltipData(manager, member.id);
    assert.ok(tip);
    assert.equal(tip.name, t(`equipment.${member.id}.name`));
    const total = Object.values(player.equipState).reduce((s, v) => s + (typeof v === "number" ? v : 0), 0);
    assert.ok(total > 0, member.id);
  }
});

test("full slots reject every pickup with an explicit reason and keep the drop", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  for (let i = 0; i < slots.cap; i++) slots.add("woodenShield");
  const field = new DropField();
  for (const member of EQUIPMENT) {
    const drop = field.add({ kind: "equipment", equipmentId: member.id, x: 100, y: 100 });
    const res = manager.pickupFromField(field, drop.id);
    assert.equal(res.status, "full", member.id);
    assert.equal(res.text, t("equipment.full"));
    assert.equal(field.find(drop.id), drop);
  }
});

test("same-name equipment stacks: stats add up but the bond counts one piece", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  const field = new DropField();
  const d1 = field.add({ kind: "equipment", equipmentId: "ironSword", x: 50, y: 50 });
  const d2 = field.add({ kind: "equipment", equipmentId: "ironSword", x: 60, y: 60 });
  assert.equal(manager.pickupFromField(field, d1.id).status, "ok");
  assert.equal(manager.pickupFromField(field, d2.id).status, "ok");
  assert.equal(slots.items.filter((i) => i === "ironSword").length, 2);
  assert.equal(player.equipState.flatDamage, 4);
  assert.equal(computeBondState(slots.items).alchemy.count, 1);
  assert.equal(manager.activeBondLines("alchemy").length, 0);
});

test("pickup recalculates bonds immediately and tooltip shows the active bond", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  const field = new DropField();
  for (const id of ["dragonShortSword", "dragonChestguard", "dragonEyeRing"]) {
    const d = field.add({ kind: "equipment", equipmentId: id, x: 100, y: 100 });
    assert.equal(manager.pickupFromField(field, d.id).status, "ok");
  }
  assert.equal(player.equipState.damagePercent, 0.15);
  assert.equal(player.equipState.flatDamage, 11);
  const tip = buildTooltipData(manager, "dragonShortSword");
  assert.equal(tip.bondBlocks.length, 1);
  assert.equal(tip.bondBlocks[0].activeLines.length, 1);
});

test("resolveDropPoint: invalid positions reroll into the walkable area", () => {
  const room = generateRoom();
  const fixed = resolveDropPoint(room, 200, 200, () => 0.5);
  assert.deepEqual(fixed, { x: 200, y: 200 });
  const wall = resolveDropPoint(room, 0, 0, () => 0.5);
  assert.ok(isWalkable(room, wall.x, wall.y, PLAYER.radius, false));
  const outside = resolveDropPoint(room, room.width + 500, room.height + 500, () => 0.5);
  assert.ok(isWalkable(room, outside.x, outside.y, PLAYER.radius, false));
  const doorCenter = resolveDropPoint(
    room,
    room.door.x + room.door.w / 2,
    room.door.y + room.door.h / 2,
    () => 0.5
  );
  assert.ok(isWalkable(room, doorCenter.x, doorCenter.y, PLAYER.radius, false));
  const rng = mulberry32(5);
  for (let i = 0; i < 200; i++) {
    const p = resolveDropPoint(room, rng() * room.width, rng() * room.height, rng);
    assert.ok(isWalkable(room, p.x, p.y, PLAYER.radius, false));
  }
});

test("floor drops are generated inside the walkable area", () => {
  const seq = [0.1, 0.99, 0.0, 0.0];
  let i = 0;
  const run = new FloorRun({ rng: () => seq[i++ % seq.length], skillRng: () => 0.99 });
  run.start();
  clearFloor(run);
  const drops = run.drops.drops;
  assert.ok(drops.length > 0);
  assert.ok(drops.every((d) => d.kind === "equipment" || d.kind === "gem"));
  for (const d of drops) {
    assert.ok(isWalkable(run.room, d.x, d.y, PLAYER.radius, false));
  }
});

test("scene: adjacent equipment drops open the pickup/abandon panel one by one", () => {
  const player = new Player();
  player.x = 400;
  player.y = 400;
  const game = makeSceneGame(player);
  const scene = new DungeonScene(game, { campaign: new CampaignRun({ rng: () => 0.9 }) });
  const fr = scene.campaign.floorRun;
  const ids = ["woodenShield", "ironSword", "swiftBoots"];
  for (const id of ids) {
    fr.drops.add({ kind: "equipment", equipmentId: id, x: player.x + 10, y: player.y + 10 });
  }
  for (const id of ids) {
    scene.update(1 / 60);
    assert.ok(scene.pickupConfirm);
    Input.handleKeyDown("Enter");
    scene.update(1 / 60);
    assert.ok(scene.manager.slots.items.includes(id));
  }
  assert.deepEqual(scene.manager.slots.items, ids);
  assert.equal(fr.drops.count(), 0);
  assert.ok(scene.floaters.some((f) => f.text === t("equipment.got", { name: t("equipment.woodenShield.name") })));
});

test("scene: full slots give explicit feedback and the drop stays on the ground", () => {
  const player = new Player();
  player.x = 400;
  player.y = 400;
  const game = makeSceneGame(player);
  const campaign = new CampaignRun({ rng: () => 0.9 });
  for (let k = 0; k < campaign.equipment.cap; k++) campaign.equipment.add("woodenShield");
  const scene = new DungeonScene(game, { campaign });
  const fr = scene.campaign.floorRun;
  fr.drops.add({ kind: "equipment", equipmentId: "ironSword", x: player.x + 10, y: player.y + 10 });
  scene.update(1 / 60);
  assert.equal(fr.drops.count(), 1);
  assert.ok(scene.replacePanel);
  assert.equal(scene.replacePanel.equipmentId, "ironSword");
  assert.ok(scene.floaters.some((f) => f.text === t("equipment.fullReplaceHint")));
});

test("pickup radius comes from the drop config table", () => {
  assert.equal(DROP_CONFIG.pickupRadius, 40);
  assert.ok(DROP_CONFIG.pickupRadius > 24);
});

test("zh-CN: pickup feedback keys resolve", () => {
  assert.notEqual(t("equipment.got", { name: "x" }), "equipment.got");
  assert.notEqual(t("equipment.missing"), "equipment.missing");
  assert.notEqual(t("equipment.full"), "equipment.full");
});