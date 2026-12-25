import test from "node:test";
import assert from "node:assert/strict";
import { OBSTACLE_CONFIG } from "../src/config.js";
import { generateRoom, isWalkable } from "../src/dungeon/room.js";
import {
  generateObstacles,
  checkConnectivity,
  obstacleRect,
  circleRectHit,
  slowFactorAt,
  pushOutCircleRect,
} from "../src/dungeon/obstacles.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { t } from "../src/data/zh-CN.js";

function makeObstacle(type, x, y) {
  const def = OBSTACLE_CONFIG.types[type];
  return {
    id: 1,
    type,
    def,
    kind: def.kind,
    x,
    y,
    w: def.w,
    h: def.h,
    hp: def.hp || 0,
    maxHp: def.hp || 0,
    alive: true,
  };
}

function makeScene(combatRng = Math.random) {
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

function keyPoints(room) {
  const f = room.floor;
  return [
    { x: f.x + f.w / 2, y: f.y + f.h / 2 },
    { x: f.x + f.w - 20, y: room.door.y + room.door.h / 2 },
    { x: f.x + 100, y: f.y + 100 },
    { x: f.x + f.w - 100, y: f.y + 100 },
    { x: f.x + 100, y: f.y + f.h - 100 },
    { x: f.x + f.w - 100, y: f.y + f.h - 100 },
  ];
}

test("obstacles: key positions stay clear for every theme", () => {
  for (const theme of Object.keys(OBSTACLE_CONFIG.themes)) {
    const room = generateRoom({ width: 1600, height: 1200 });
    room.theme = theme;
    const avoid = keyPoints(room);
    const obstacles = generateObstacles(room, theme, avoid, 12345);
    assert.ok(obstacles.length > 0, theme);
    const doorRect = {
      x: room.door.x - 80,
      y: room.door.y - 28,
      w: room.door.w + 80,
      h: room.door.h + 56,
    };
    const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    for (const o of obstacles) {
      const rect = obstacleRect(o);
      assert.ok(!overlaps(rect, doorRect), `${theme}: door`);
      for (const kp of avoid) {
        assert.ok(!circleRectHit(kp.x, kp.y, OBSTACLE_CONFIG.avoidRadius, rect), `${theme}: key point`);
      }
    }
  }
});

test("obstacles: connectivity check passes and key points stay walkable", () => {
  for (const theme of Object.keys(OBSTACLE_CONFIG.themes)) {
    const room = generateRoom({ width: 1600, height: 1200 });
    room.theme = theme;
    const avoid = keyPoints(room);
    const obstacles = generateObstacles(room, theme, avoid, 777);
    const conn = checkConnectivity(room, obstacles, avoid);
    assert.ok(conn.ok, theme);
    assert.ok(conn.isolated <= OBSTACLE_CONFIG.maxIsolatedCells, theme);
    room.obstacles = obstacles;
    for (const kp of avoid) {
      assert.ok(isWalkable(room, kp.x, kp.y, 16, true), `${theme}: walkable ${kp.x},${kp.y}`);
    }
  }
});

test("obstacles: blocking type stops projectiles and walking", () => {
  const { scene, campaign, player } = makeScene();
  const fr = campaign.floorRun;
  fr.room.obstacles = [];
  player.x = 400;
  player.y = 400;
  const rock = makeObstacle("rock", 520, 400);
  fr.room.obstacles.push(rock);
  const enemy = {
    id: 9001,
    alive: true,
    hp: 100,
    maxHp: 100,
    x: 650,
    y: 400,
    speed: 0,
    dmg: 5,
    kind: "crawler",
    affix: null,
  };
  fr.enemies.length = 0;
  fr.enemies.push(enemy);
  for (let i = 0; i < 120; i++) scene.update(1 / 60);
  assert.equal(enemy.hp, 100);
  assert.ok(rock.alive);
  assert.equal(isWalkable(fr.room, 520, 400, 10, true), false);
  assert.equal(isWalkable(fr.room, 460, 400, 10, true), true);
});

test("obstacles: destructible breaks at zero hp and rolls a drop", () => {
  const { scene, campaign, player } = makeScene(() => 0.1);
  const fr = campaign.floorRun;
  fr.room.obstacles = [];
  player.x = 400;
  player.y = 400;
  const crate = makeObstacle("crate", 520, 400);
  fr.room.obstacles.push(crate);
  const enemy = {
    id: 9002,
    alive: true,
    hp: 100,
    maxHp: 100,
    x: 700,
    y: 400,
    speed: 0,
    dmg: 5,
    kind: "crawler",
    affix: null,
  };
  fr.enemies.length = 0;
  fr.enemies.push(enemy);
  for (let i = 0; i < 400; i++) {
    scene.update(1 / 60);
    if (!crate.alive) break;
  }
  assert.equal(crate.alive, false);
  assert.ok(
    scene.floaters.some((f) => f.text === t("obstacle.broken", { name: t("obstacle.crate.name") }))
  );
  const field = fr.drops;
  assert.ok(field.count() > 0);
  assert.ok(field.gems().length + field.equipment().length > 0);
});

test("obstacles: semi slows movement; blocking pushes out and blocks", () => {
  const room = generateRoom({ width: 1600, height: 1200 });
  const shrub = makeObstacle("shrub", 400, 400);
  const rock = makeObstacle("rock", 800, 400);
  room.obstacles = [shrub, rock];
  assert.ok(slowFactorAt(room, 400, 400, 16) < 1);
  assert.equal(slowFactorAt(room, 400, 470, 16), 1);
  assert.equal(slowFactorAt(room, 800, 400, 16), 1);
  assert.equal(isWalkable(room, 400, 400, 16, true), true);
  assert.equal(isWalkable(room, 800, 400, 16, true), false);
  const push = pushOutCircleRect(800, 400, 16, obstacleRect(rock));
  assert.ok(push && (push.x !== 0 || push.y !== 0));
});

test("obstacles: theme tables reference valid types with Chinese names", () => {
  for (const [, cfg] of Object.entries(OBSTACLE_CONFIG.themes)) {
    assert.ok(cfg.count[0] > 0 && cfg.count[1] >= cfg.count[0]);
    for (const type of Object.keys(cfg.weights)) {
      const def = OBSTACLE_CONFIG.types[type];
      assert.ok(def, type);
      assert.ok(["blocking", "semi", "destructible"].includes(def.kind));
      if (def.kind === "destructible") assert.ok(def.hp > 0);
      assert.notEqual(t(`obstacle.${type}.name`), `obstacle.${type}.name`);
    }
  }
  assert.notEqual(t("obstacle.broken", { name: "x" }), "obstacle.broken");
});

test("obstacles: floors and boss arena generate themed obstacles", () => {
  const { scene, campaign } = makeScene();
  const fr = campaign.floorRun;
  assert.equal(fr.room.theme, "grassland");
  assert.ok(fr.room.obstacles.length >= OBSTACLE_CONFIG.themes.grassland.count[0]);
  assert.equal(scene.bossArena.theme, "boss");
  assert.ok(scene.bossArena.obstacles.length <= OBSTACLE_CONFIG.themes.boss.count[1]);
  for (const pt of fr.waves.spawnPoints) {
    assert.ok(isWalkable(fr.room, pt.x, pt.y, 16, true));
  }
});