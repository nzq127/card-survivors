import test from "node:test";
import assert from "node:assert/strict";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Input } from "../src/core/input.js";
import { confirmRects } from "../src/ui/equipment-ui.js";

const DRAGON = ["dragonShortSword", "dragonChestguard", "dragonEyeRing"];

function makeScene() {
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  return new DungeonScene(game, { campaign });
}

function resetInput() {
  Input.flushFrame();
  Input.pointer.x = 0;
  Input.pointer.y = 0;
  Input.pointer.down = false;
  Input.pointer.clicked = false;
  Input.pointer.rightClicked = false;
}

function sceneWithDragons() {
  const scene = makeScene();
  for (const id of DRAGON) scene.campaign.equipment.add(id);
  scene.manager.syncFromSlots();
  return scene;
}

function clickButton(rect) {
  Input.pointer.x = rect.x + rect.w / 2;
  Input.pointer.y = rect.y + rect.h / 2;
  Input.pointer.clicked = true;
}

test("equip confirm: dialog persists across many frames without auto-close", () => {
  resetInput();
  const scene = sceneWithDragons();
  assert.equal(scene.manager.activeBondLines("dragon").length, 1);
  scene.confirmTarget = scene.campaign.equipment.items[0];
  for (let i = 0; i < 30; i++) scene.update(1 / 60);
  assert.equal(scene.confirmTarget, "dragonShortSword");
  assert.equal(scene.campaign.equipment.items.length, 3);
});

test("equip confirm: confirm click removes equipment and recalculates bonds", () => {
  resetInput();
  const scene = sceneWithDragons();
  assert.equal(scene.manager.activeBondLines("dragon").length, 1);
  scene.confirmTarget = scene.campaign.equipment.items[0];
  clickButton(confirmRects.yes);
  scene.update(1 / 60);
  assert.equal(scene.confirmTarget, null);
  assert.ok(!scene.campaign.equipment.items.includes("dragonShortSword"));
  assert.equal(scene.campaign.equipment.items.length, 2);
  assert.equal(scene.manager.activeBondLines("dragon").length, 0);
});

test("equip confirm: cancel click keeps equipment and bonds intact", () => {
  resetInput();
  const scene = sceneWithDragons();
  assert.equal(scene.manager.activeBondLines("dragon").length, 1);
  scene.confirmTarget = scene.campaign.equipment.items[0];
  clickButton(confirmRects.no);
  scene.update(1 / 60);
  assert.equal(scene.confirmTarget, null);
  assert.ok(scene.campaign.equipment.items.includes("dragonShortSword"));
  assert.equal(scene.campaign.equipment.items.length, 3);
  assert.equal(scene.manager.activeBondLines("dragon").length, 1);
});

test("equip confirm: Esc cancels and keeps equipment", () => {
  resetInput();
  const scene = sceneWithDragons();
  scene.confirmTarget = scene.campaign.equipment.items[0];
  Input.handleKeyDown("Escape");
  scene.update(1 / 60);
  assert.equal(scene.confirmTarget, null);
  assert.equal(scene.campaign.equipment.items.length, 3);
});

test("equip confirm: Enter confirms and removes equipment", () => {
  resetInput();
  const scene = sceneWithDragons();
  scene.confirmTarget = scene.campaign.equipment.items[0];
  Input.handleKeyDown("Enter");
  scene.update(1 / 60);
  assert.equal(scene.confirmTarget, null);
  assert.ok(!scene.campaign.equipment.items.includes("dragonShortSword"));
  assert.equal(scene.manager.activeBondLines("dragon").length, 0);
});

test("equip confirm: world is frozen while dialog open, resumes after close", () => {
  resetInput();
  const scene = sceneWithDragons();
  scene.confirmTarget = "dragonShortSword";
  const elapsedBefore = scene.campaign.elapsed;
  const hpBefore = scene.campaign.playerHp;
  for (let i = 0; i < 10; i++) scene.update(1 / 60);
  assert.equal(scene.campaign.elapsed, elapsedBefore);
  assert.equal(scene.campaign.playerHp, hpBefore);
  assert.equal(scene.confirmTarget, "dragonShortSword");
  clickButton(confirmRects.no);
  scene.update(1 / 60);
  assert.equal(scene.confirmTarget, null);
  scene.update(1 / 60);
  assert.ok(scene.campaign.elapsed > elapsedBefore);
});

test("equip confirm: right-click on an empty slot does not open the dialog", () => {
  resetInput();
  const scene = makeScene();
  scene.confirmTarget = null;
  const rects = scene.campaign.equipment.items.length;
  assert.equal(rects, 0);
  Input.pointer.rightClicked = true;
  Input.pointer.x = 16 + 26;
  Input.pointer.y = 140 + 26;
  scene.update(1 / 60);
  assert.equal(scene.confirmTarget, null);
});