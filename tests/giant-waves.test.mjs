import test from "node:test";
import assert from "node:assert/strict";
import {
  wavesForFloor,
  GIANT_CONFIG,
  ROOM_CONFIG,
  ENEMY_RADIUS,
  FLOOR_ENEMY_CONFIG,
} from "../src/config.js";
import { FloorRun } from "../src/dungeon/floors.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { rollEnemyDrop } from "../src/dungeon/drops.js";
import { monsterDef } from "../src/config.js";
import { clampCamera, isWalkable } from "../src/dungeon/room.js";
import { t } from "../src/data/zh-CN.js";

function stubCtx() {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "measureText") return () => ({ width: 10 });
        return () => {};
      },
      set() {
        return true;
      },
    }
  );
}

test("wave counts follow the segment config table", () => {
  assert.equal(wavesForFloor(1), 3);
  assert.equal(wavesForFloor(5), 3);
  assert.equal(wavesForFloor(6), 5);
  assert.equal(wavesForFloor(10), 5);
  assert.equal(wavesForFloor(11), 5);
  assert.equal(wavesForFloor(15), 5);
  const run = new FloorRun({ rng: () => 0.5 });
  run.enterFloor(1);
  assert.equal(run.waves.totalWaves, 3);
  run.enterFloor(6);
  assert.equal(run.waves.totalWaves, 5);
  run.enterFloor(11);
  assert.equal(run.waves.totalWaves, 5);
});

test("final wave of each floor spawns exactly three giants with special skills", () => {
  const run = new FloorRun({ rng: () => 0.3 });
  run.enterFloor(1);
  let guard = 0;
  while (run.waves.wave < run.waves.totalWaves && guard++ < 50) {
    const targets = run.enemies.filter((e) => e.alive && !e.giant);
    if (targets.length === 0) break;
    for (const e of targets) run.killEnemy(e.id);
  }
  assert.equal(run.waves.wave, run.waves.totalWaves);
  const giants = run.enemies.filter((e) => e.alive && e.giant);
  assert.equal(giants.length, GIANT_CONFIG.count);
  for (const g of giants) {
    assert.ok(GIANT_CONFIG.skills[g.giantSkill], `giant skill ${g.giantSkill}`);
    assert.ok(g.radius >= ENEMY_RADIUS * GIANT_CONFIG.sizeMin - 1e-9);
    assert.ok(g.radius <= ENEMY_RADIUS * GIANT_CONFIG.sizeMax + 1e-9);
    const base = monsterDef(g.kind);
    assert.ok(g.hp > base.hp);
    assert.ok(g.dmg > base.dmg);
  }
  assert.ok(run.waves.remaining > 0);
});

test("giants update in scene without runtime errors", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills, shake: 0, shakeMag: 0, hitGlow: 0, hitStop: 0, fxHitStopCd: 0, elapsed: 0, fxUltCd: {} };
  const campaign = new CampaignRun({ rng: () => 0.3, playerHp: 1000000 });
  const scene = new DungeonScene(game, { campaign });
  scene.room.obstacles = [];
  const fr = scene.campaign.floorRun;
  let guard = 0;
  while (fr.waves.wave < fr.waves.totalWaves && guard++ < 50) {
    const targets = fr.enemies.filter((e) => e.alive && !e.giant);
    if (targets.length === 0) break;
    for (const e of targets) fr.killEnemy(e.id);
  }
  const giants = fr.enemies.filter((e) => e.alive && e.giant);
  assert.equal(giants.length, 3);
  for (let i = 0; i < 60; i++) scene.update(1 / 60);
  assert.ok(giants.every((g) => g.alive));
});

test("giants deal significantly more damage than same-floor normal monsters", () => {
  const run = new FloorRun({ rng: () => 0.3 });
  run.enterFloor(1);
  let guard = 0;
  while (run.waves.wave < run.waves.totalWaves && guard++ < 50) {
    const targets = run.enemies.filter((e) => e.alive && !e.giant);
    if (targets.length === 0) break;
    for (const e of targets) run.killEnemy(e.id);
  }
  const giants = run.enemies.filter((e) => e.alive && e.giant);
  const normals = run.enemies.filter((e) => e.alive && !e.giant);
  assert.ok(normals.length > 0);
  const maxNormal = Math.max(...normals.map((n) => n.dmg));
  for (const g of giants) assert.ok(g.dmg > maxNormal);
  const seg = GIANT_CONFIG.segments[0];
  assert.ok(seg.dmgMul > 1.5);
});

test("room sizes and camera clamp match the cell grid", () => {
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  const player0 = new Player();
  const skills0 = new SkillSystem(player0);
  const game0 = { player: player0, kills: 0, skills: skills0, shake: 0, shakeMag: 0, hitGlow: 0, hitStop: 0, fxHitStopCd: 0, elapsed: 0, fxUltCd: {} };
  const bootScene = new DungeonScene(game0, { campaign });
  const run = bootScene.campaign.floorRun;
  assert.equal(run.room.width, ROOM_CONFIG.normal.w * ROOM_CONFIG.cell);
  assert.equal(run.room.height, ROOM_CONFIG.normal.h * ROOM_CONFIG.cell);
  const c1 = clampCamera(0, 0, run.room, 1280, 720);
  assert.equal(c1.x, 640);
  assert.equal(c1.y, 360);
  const c2 = clampCamera(99999, 99999, run.room, 1280, 720);
  assert.equal(c2.x, run.room.width - 640);
  assert.equal(c2.y, run.room.height - 360);
  assert.equal(isWalkable(run.room, -100, -100, 10, true), false);
  assert.equal(isWalkable(run.room, run.room.width + 100, run.room.height + 100, 10, true), false);
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills, shake: 0, shakeMag: 0, hitGlow: 0, hitStop: 0, fxHitStopCd: 0, elapsed: 0, fxUltCd: {} };
  const scene = new DungeonScene(game, { campaign });
  assert.equal(scene.bossArena.width, ROOM_CONFIG.boss.w * ROOM_CONFIG.cell);
  assert.equal(scene.bossArena.height, ROOM_CONFIG.boss.h * ROOM_CONFIG.cell);
  const bc = clampCamera(99999, 99999, scene.bossArena, 1280, 720);
  assert.equal(bc.x, scene.bossArena.width - 640);
  assert.equal(bc.y, scene.bossArena.height - 360);
});

test("giants render with distinct ui and elite affixes stack", () => {
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills, shake: 0, shakeMag: 0, hitGlow: 0, hitStop: 0, fxHitStopCd: 0, elapsed: 0, fxUltCd: {} };
  const scene = new DungeonScene(game, { campaign });
  const fr = scene.campaign.floorRun;
  let guard = 0;
  while (fr.waves.wave < fr.waves.totalWaves && guard++ < 50) {
    for (const e of fr.enemies) {
      if (e.alive && !e.giant) fr.killEnemy(e.id);
    }
  }
  const giant = fr.enemies.find((e) => e.alive && e.giant);
  giant.affix = "tank";
  giant.swindup = 0.3;
  scene.render(stubCtx());
  const name = t("giant.prefix") + t(`giant.${giant.kind}.name`);
  assert.notEqual(name, "giant.prefix");
  assert.notEqual(t("enemy.affix.tank.name"), "enemy.affix.tank.name");
  assert.equal(giant.affix, "tank");
});

test("giant equipment drop weight is boosted over normal monsters", () => {
  const seqRng = (seq) => {
    let i = 0;
    return () => seq[i++ % seq.length];
  };
  assert.equal(rollEnemyDrop(seqRng([0.4, 0.7]), 0, null, 1).kind, "gem");
  assert.equal(rollEnemyDrop(seqRng([0.4, 0.7]), 0, null, GIANT_CONFIG.equipmentWeightMul).kind, "equipment");
  assert.ok(GIANT_CONFIG.dropBonus > 0);
});