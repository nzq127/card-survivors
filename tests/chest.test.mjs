import test from "node:test";
import assert from "node:assert/strict";
import { CHEST_CONFIG } from "../src/config.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { EQUIPMENT, equipmentById } from "../src/data/equipment.js";
import { rollChestEquipment } from "../src/dungeon/chest.js";
import { Input } from "../src/core/input.js";
import { equipBarRects, confirmRects } from "../src/ui/equipment-ui.js";
import { t } from "../src/data/zh-CN.js";

function cyclingRng(step = 0.137) {
  let v = step;
  return () => {
    v = (v + step) % 1;
    return v;
  };
}

function makeScene(combatRng = cyclingRng()) {
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = {
    player,
    kills: 0,
    skills,
    shake: 0,
    shakeMag: 0,
    hitGlow: 0,
    hitStop: 0,
    fxHitStopCd: 0,
    elapsed: 0,
    fxUltCd: {},
  };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  const scene = new DungeonScene(game, { campaign, combatRng });
  return { scene, game, campaign, player };
}

function clearFloor(scene) {
  const fr = scene.campaign.floorRun;
  let guard = 0;
  while (fr && fr.state === "fighting" && guard++ < 500) {
    const alive = fr.enemies.find((e) => e.alive);
    if (!alive) break;
    scene.damageEnemyRecord(alive, 999999, false);
  }
  return fr && fr.state === "cleared";
}

function clickAt(rect) {
  Input.pointer.x = rect.x + rect.w / 2;
  Input.pointer.y = rect.y + rect.h / 2;
  Input.pointer.clicked = true;
}

function openChestAtPlayer(scene, player) {
  player.x = scene.chest.x;
  player.y = scene.chest.y;
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
}

function hasQuality(ids, qualities) {
  return ids.some((id) => qualities.includes(equipmentById(id).quality));
}

test("chest: spawns at room center after the floor is cleared", () => {
  const { scene, campaign, player } = makeScene();
  assert.ok(clearFloor(scene));
  scene.update(1 / 60);
  assert.ok(scene.chest);
  const room = campaign.floorRun.room;
  assert.equal(scene.chest.x, room.floor.x + room.floor.w / 2);
  assert.equal(scene.chest.y, room.floor.y + room.floor.h / 2);
  assert.notEqual(t("chest.name"), "chest.name");
  assert.notEqual(t("chest.prompt"), "chest.prompt");
});

test("chest: opening creates 3 distinct options without touching floor drops", () => {
  const { scene, campaign, player } = makeScene();
  clearFloor(scene);
  scene.update(1 / 60);
  assert.ok(scene.chest);
  const before = campaign.floorRun.drops.count();
  openChestAtPlayer(scene, player);
  assert.ok(scene.chestOptions);
  assert.equal(scene.chest, null);
  const ids = scene.chestOptions.drops.map((d) => d.equipmentId);
  assert.equal(ids.length, CHEST_CONFIG.optionCount);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(campaign.floorRun.drops.count(), before);
  assert.equal(scene.chestField.count(), CHEST_CONFIG.optionCount);
});

test("chest: selecting one destroys the other two and equips the choice", () => {
  const { scene, campaign, player } = makeScene();
  clearFloor(scene);
  scene.update(1 / 60);
  openChestAtPlayer(scene, player);
  const chosen = scene.chestOptions.drops[0].equipmentId;
  Input.handleKeyDown("Digit1");
  scene.update(1 / 60);
  assert.equal(scene.chestOptions, null);
  assert.equal(scene.chestField.count(), 0);
  assert.ok(scene.manager.slots.items.includes(chosen));
  assert.ok(
    scene.floaters.some((f) => f.text === t("equipment.got", { name: t(`equipment.${chosen}.name`) }))
  );
});

test("chest: floor transition clears chest state", () => {
  const { scene, campaign, player } = makeScene();
  clearFloor(scene);
  scene.update(1 / 60);
  assert.ok(scene.chest);
  openChestAtPlayer(scene, player);
  assert.ok(scene.chestOptions);
  campaign.selectBranch(campaign.floorRun.branches[0].id);
  campaign.confirmNextFloor();
  scene.update(1 / 60);
  assert.equal(scene.chest, null);
  assert.equal(scene.chestOptions, null);
  assert.equal(scene.chestField.count(), 0);
});

test("discard: right-click discard leaves no ground drop", () => {
  const { scene, campaign } = makeScene();
  campaign.equipment.add("ironSword");
  scene.manager.syncFromSlots();
  const field = campaign.floorRun.drops;
  const before = field.count();
  const rects = equipBarRects(scene.manager.capBonus());
  Input.pointer.x = rects[0].x + 10;
  Input.pointer.y = rects[0].y + 10;
  Input.pointer.rightClicked = true;
  scene.update(1 / 60);
  assert.equal(scene.confirmTarget, "ironSword");
  Input.handleKeyDown("Enter");
  scene.update(1 / 60);
  assert.equal(scene.confirmTarget, null);
  assert.ok(!scene.manager.slots.items.includes("ironSword"));
  assert.equal(field.count(), before);
  assert.ok(
    scene.floaters.some((f) => f.text === t("equipment.unequipped", { name: t("equipment.ironSword.name") }))
  );
});

test("ground abandon: pickup/abandon panel destroys the drop", () => {
  const { scene, campaign, player } = makeScene();
  const field = campaign.floorRun.drops;
  const drop = field.add({ kind: "equipment", equipmentId: "ironSword", x: player.x + 10, y: player.y + 10 });
  scene.update(1 / 60);
  assert.ok(scene.pickupConfirm);
  assert.equal(scene.pickupConfirm.dropId, drop.id);
  clickAt(confirmRects.no);
  scene.update(1 / 60);
  assert.equal(scene.pickupConfirm, null);
  assert.equal(field.find(drop.id), null);
  assert.equal(field.count(), 0);
  assert.ok(scene.floaters.some((f) => f.text === t("equipment.abandoned")));
  assert.equal(scene.manager.slots.items.length, 0);
});

test("chest: boss-floor rolls guarantee at least one epic+", () => {
  const rng = cyclingRng(0.137);
  for (let i = 0; i < 200; i++) {
    const ids = rollChestEquipment(
      rng,
      CHEST_CONFIG.bossFloor,
      CHEST_CONFIG.optionCount,
      CHEST_CONFIG.bossMinRank
    );
    assert.equal(ids.length, CHEST_CONFIG.optionCount);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(hasQuality(ids, ["epic", "legendary"]));
  }
});

test("chest: normal-floor rolls guarantee at least one rare+", () => {
  const rng = cyclingRng(0.271);
  for (const f of [1, 2, 3, 4]) {
    for (let i = 0; i < 100; i++) {
      const ids = rollChestEquipment(rng, f, CHEST_CONFIG.optionCount, CHEST_CONFIG.minRank);
      assert.equal(ids.length, CHEST_CONFIG.optionCount);
      assert.equal(new Set(ids).size, ids.length);
      assert.ok(hasQuality(ids, ["rare", "epic", "legendary"]), `floor ${f}`);
    }
  }
});

test("chest: floor-5 chest options include epic+", () => {
  const { scene, campaign, player } = makeScene();
  campaign.floorRun.floor = CHEST_CONFIG.bossFloor;
  assert.ok(clearFloor(scene));
  scene.update(1 / 60);
  assert.ok(scene.chest);
  openChestAtPlayer(scene, player);
  assert.ok(scene.chestOptions);
  const ids = scene.chestOptions.drops.map((d) => d.equipmentId);
  assert.ok(hasQuality(ids, ["epic", "legendary"]));
});