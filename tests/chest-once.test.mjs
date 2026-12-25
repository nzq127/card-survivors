import test from "node:test";
import assert from "node:assert/strict";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Input } from "../src/core/input.js";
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

test("chest: repeated interaction opens the three-choice only once and destroys the entity", () => {
  const { scene, campaign, player } = makeScene();
  assert.ok(clearFloor(scene));
  scene.update(1 / 60);
  assert.ok(scene.chest);
  player.x = scene.chest.x;
  player.y = scene.chest.y;
  let opens = 0;
  for (let i = 0; i < 10; i++) {
    Input.handleKeyDown("KeyE");
    scene.update(1 / 60);
    if (scene.chestOptions && opens === 0) opens = 1;
  }
  assert.equal(scene.chest, null);
  assert.ok(scene.chestOptions);
  assert.equal(scene.chestOptions.drops.length, 3);
  assert.equal(scene.chestField.count(), 3);
  assert.equal(scene.chestOpenedFloor, campaign.floorRun.floor);
  for (let i = 0; i < 10; i++) {
    Input.handleKeyDown("KeyE");
    scene.update(1 / 60);
  }
  assert.equal(scene.chest, null);
  assert.equal(scene.chestOptions.drops.length, 3);
  assert.equal(scene.chestField.count(), 3);
});

test("chest: leaving the area or cancelling closes the panel without ground drops", () => {
  const { scene, player } = makeScene();
  clearFloor(scene);
  scene.update(1 / 60);
  const before = scene.campaign.floorRun.drops.count();
  player.x = scene.chest.x;
  player.y = scene.chest.y;
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
  assert.ok(scene.chestOptions);
  player.x += 600;
  scene.update(1 / 60);
  assert.equal(scene.chestOptions, null);
  assert.equal(scene.chestField.count(), 0);
  assert.equal(scene.campaign.floorRun.drops.count(), before);
  scene.update(1 / 60);
  scene.update(1 / 60);
  assert.equal(scene.chest, null);
  assert.equal(scene.chestOptions, null);
});

test("chest: cancel closes the one-shot panel without ground drops", () => {
  const { scene, player } = makeScene();
  clearFloor(scene);
  scene.update(1 / 60);
  assert.ok(scene.chest);
  const before = scene.campaign.floorRun.drops.count();
  player.x = scene.chest.x;
  player.y = scene.chest.y;
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
  assert.ok(scene.chestOptions);
  Input.handleKeyDown("Escape");
  scene.update(1 / 60);
  assert.equal(scene.chestOptions, null);
  assert.equal(scene.chestField.count(), 0);
  assert.equal(scene.campaign.floorRun.drops.count(), before);
});

test("chest: floor transition leaves no residual options", () => {
  const { scene, campaign, player } = makeScene();
  clearFloor(scene);
  scene.update(1 / 60);
  player.x = scene.chest.x;
  player.y = scene.chest.y;
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
  assert.ok(scene.chestOptions);
  campaign.selectBranch(campaign.floorRun.branches[0].id);
  campaign.confirmNextFloor();
  scene.update(1 / 60);
  assert.equal(scene.chest, null);
  assert.equal(scene.chestOptions, null);
  assert.equal(scene.chestField.count(), 0);
  assert.equal(campaign.floorRun.drops.count(), 0);
});

test("chest: legacy opened-but-not-destroyed chest is cleaned on migration", () => {
  const { scene } = makeScene();
  scene.chest = { x: 120, y: 200, opened: true };
  scene.chestOptions = { drops: [{ id: 1, equipmentId: "ironSword" }], hoverIndex: -1 };
  scene.chestField.add({ kind: "equipment", equipmentId: "ironSword", x: 120, y: 200 });
  assert.equal(scene.migrateChestState(), true);
  assert.equal(scene.chest, null);
  assert.equal(scene.chestOptions, null);
  assert.equal(scene.chestField.count(), 0);
  assert.ok(scene.floaters.some((f) => f.text === t("chest.cleaned")));
  assert.equal(scene.campaign.floorRun.drops.count(), 0);
});

test("chest: stale opened entity in world is destroyed with a hint, never reopened", () => {
  const { scene, player } = makeScene();
  clearFloor(scene);
  scene.update(1 / 60);
  scene.chest = { x: scene.chestCenter.x, y: scene.chestCenter.y, opened: true };
  player.x = scene.chest.x;
  player.y = scene.chest.y;
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
  assert.equal(scene.chest, null);
  assert.equal(scene.chestOptions, null);
  assert.ok(scene.floaters.some((f) => f.text === t("chest.alreadyOpened")));
  scene.update(1 / 60);
  scene.update(1 / 60);
  assert.equal(scene.chest, null);
});