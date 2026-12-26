import test from "node:test";
import assert from "node:assert/strict";
import { GIANT_CONFIG, ENEMY_FX } from "../src/config.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { obstacleAt } from "../src/dungeon/obstacles.js";

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

function makeScene() {
  stubStore();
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
  const scene = new DungeonScene(game, { campaign, combatRng: () => 0.1 });
  return { scene, game, player, skills };
}

test("idle player coordinates are untouched by monster spawn and entrance", () => {
  const { scene, player } = makeScene();
  const fr = scene.campaign.floorRun;
  const x0 = player.x;
  const y0 = player.y;
  const r0 = player.radius;
  fr.waves.wave = fr.waves.totalWaves;
  fr.spawnWaveEnemies();
  for (let i = 0; i < 30; i++) scene.update(1 / 60);
  assert.equal(player.x, x0);
  assert.equal(player.y, y0);
  assert.equal(player.radius, r0);
  assert.ok(fr.enemies.some((e) => e.giant));
});

test("high-speed diagonal movement never tunnels and never jumps beyond the step", () => {
  const { scene, player } = makeScene();
  const obsRoom = scene.obstacleRoom();
  const fl = scene.room.floor;
  for (let i = 0; i < 30; i++) {
    const px = player.x;
    const py = player.y;
    scene.movePlayer(300, 300, 1 / 60, "move");
    const moved = Math.hypot(player.x - px, player.y - py);
    assert.ok(moved <= Math.hypot(300, 300) + 1e-6);
    assert.ok(!obstacleAt(obsRoom, player.x, player.y, player.radius));
    assert.ok(player.x >= fl.x + player.radius - 1e-6);
    assert.ok(player.x <= fl.x + fl.w - player.radius + 1e-6);
    assert.ok(player.y >= fl.y + player.radius - 1e-6);
    assert.ok(player.y <= fl.y + fl.h - player.radius + 1e-6);
    if (i % 2 === 0) scene.movePlayer(-300, -300, 1 / 60, "move");
  }
});

test("giant knockback only applies after hit and stays within the configured cap", () => {
  const { scene, player } = makeScene();
  const sk = GIANT_CONFIG.skills.chargeSmash;
  const giant = { x: player.x + 600, y: player.y, radius: 30, giantSkill: "chargeSmash" };
  const x0 = player.x;
  const y0 = player.y;
  scene.applyGiantSkill(giant, sk);
  assert.equal(player.x, x0);
  assert.equal(player.y, y0);
  const hitRange = 30 + player.radius + ENEMY_FX.windup.strikeGrace;
  player.x = giant.x + hitRange - 4;
  player.y = giant.y;
  scene.applyGiantSkill(giant, sk);
  const disp = Math.hypot(player.x - (giant.x + hitRange - 4), player.y - giant.y);
  assert.ok(disp > 0);
  assert.ok(disp <= sk.knockbackCap + 1e-6);
});

test("room transition resets position to spawn with roomReset source and no residue", () => {
  const { scene, player } = makeScene();
  const fr = scene.campaign.floorRun;
  assert.equal(scene.moveInfo.source, "roomReset");
  const fl = fr.room.floor;
  assert.equal(player.x, fl.x + fl.w / 2);
  assert.equal(player.y, fl.y + fl.h / 2);
  scene.movePlayer(200, 0, 1 / 60, "move");
  assert.equal(scene.moveInfo.source, "move");
  assert.ok(!obstacleAt(scene.obstacleRoom(), player.x, player.y, player.radius));
  scene.lastFloor = 1;
  fr.floor = 2;
  scene.update(1 / 60);
  const nfl = fr.room.floor;
  assert.equal(player.x, nfl.x + nfl.w / 2);
  assert.equal(player.y, nfl.y + nfl.h / 2);
  assert.equal(scene.moveInfo.source, "roomReset");
  assert.equal(scene.moveInfo.rollback, false);
});