import test from "node:test";
import assert from "node:assert/strict";
import {
  THEME_MONSTERS,
  monsterDef,
  BOSS_MINION_COUNT,
  PLAYER_ART,
  FLOOR_ENEMY_CONFIG,
} from "../src/config.js";
import { FloorRun } from "../src/dungeon/floors.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";

function cyclingRng(step = 0.137) {
  let v = step;
  return () => {
    v = (v + step) % 1;
    return v;
  };
}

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

function makeScene() {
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
  const scene = new DungeonScene(game, { campaign });
  return { scene, game, campaign, player };
}

test("theme rosters: every theme owns melee/close and ranged monsters with art", () => {
  const themes = Object.keys(THEME_MONSTERS);
  assert.ok(themes.length >= 4);
  const seen = new Set();
  for (const theme of themes) {
    const pool = THEME_MONSTERS[theme];
    const kinds = Object.keys(pool);
    assert.ok(kinds.length >= 2, `${theme} needs at least two monsters`);
    let hasClose = false;
    let hasRanged = false;
    for (const kind of kinds) {
      const def = pool[kind];
      assert.ok(def.nameKey && def.art && def.art.body);
      assert.ok(["melee", "charge", "ranged"].includes(def.behavior));
      assert.equal(monsterDef(kind), def);
      assert.equal(seen.has(kind), false, `kind ${kind} must be unique across themes`);
      seen.add(kind);
      if (def.behavior === "ranged") {
        hasRanged = true;
        assert.ok(def.ranged && def.ranged.cooldown > 0 && def.ranged.projectileSpeed > 0);
        assert.ok(def.ranged.shape);
      } else {
        hasClose = true;
      }
    }
    assert.ok(hasClose, `${theme} needs a close-range monster`);
    assert.ok(hasRanged, `${theme} needs a ranged monster`);
  }
});

test("unlockBehavior gates ranged monsters by floor", () => {
  const run = new FloorRun({ rng: cyclingRng() });
  run.start();
  run.floor = 2;
  for (let i = 0; i < 60; i++) {
    const kind = run.rollEnemyKind({
      composition: { close: 0.5, ranged: 0.5 },
      eliteAffixes: [],
      affixChance: 0,
      dropBias: { equipment: 0 },
      statMul: { hp: 1, speed: 1 },
    });
    assert.notEqual(monsterDef(kind).behavior, "ranged");
  }
  run.floor = FLOOR_ENEMY_CONFIG.unlockBehavior.ranged;
  let sawRanged = false;
  for (let i = 0; i < 200; i++) {
    const kind = run.rollEnemyKind({
      composition: { close: 0, ranged: 1 },
      eliteAffixes: [],
      affixChance: 0,
      dropBias: { equipment: 0 },
      statMul: { hp: 1, speed: 1 },
    });
    if (monsterDef(kind).behavior === "ranged") sawRanged = true;
  }
  assert.ok(sawRanged);
});

test("alchemist poison shot spawns a damaging pool", () => {
  const { scene, campaign, player } = makeScene();
  const fr = campaign.floorRun;
  fr.room.obstacles = [];
  fr.room.theme = "alchemyChamber";
  fr.floor = 3;
  fr.branchEffects = {
    composition: { close: 0, ranged: 1 },
    eliteAffixes: [],
    affixChance: 0,
    dropBias: { equipment: 0 },
    statMul: { hp: 1, speed: 1 },
  };
  fr.spawnWaveEnemies();
  const alchemist = fr.enemies.find((e) => e.kind === "alchemist");
  assert.ok(alchemist);
  for (const e of fr.enemies) if (e !== alchemist) e.alive = false;
  player.weapons.length = 0;
  scene.fireEnemyShot(alchemist);
  const shot = scene.enemyShots[0];
  assert.ok(shot.poison);
  assert.ok(shot.poison.radius > 0 && shot.poison.dps > 0);
  player.x = shot.x;
  player.y = shot.y;
  scene.spawnPoisonPool(shot.x, shot.y, shot.poison, shot.color);
  assert.equal(scene.enemyPools.length, 1);
  const hp0 = player.hp;
  for (let i = 0; i < 30; i++) scene.updatePools(1 / 60);
  assert.ok(player.hp < hp0);
  for (let i = 0; i < 600; i++) scene.updatePools(1 / 60);
  assert.equal(scene.enemyPools.length, 0);
});

test("curse mage homing shot curves toward the player", () => {
  const { scene, campaign, player } = makeScene();
  const fr = campaign.floorRun;
  fr.room.obstacles = [];
  fr.room.theme = "treasureVault";
  fr.floor = 3;
  fr.branchEffects = {
    composition: { close: 0, ranged: 1 },
    eliteAffixes: [],
    affixChance: 0,
    dropBias: { equipment: 0 },
    statMul: { hp: 1, speed: 1 },
  };
  fr.spawnWaveEnemies();
  const mage = fr.enemies.find((e) => e.kind === "curseMage");
  assert.ok(mage);
  for (const e of fr.enemies) if (e !== mage) e.alive = false;
  player.weapons.length = 0;
  player.x = mage.x + 200;
  player.y = mage.y;
  scene.fireEnemyShot(mage);
  const shot = scene.enemyShots[0];
  assert.ok(shot.homing > 0);
  player.y = mage.y - 160;
  const before = Math.atan2(shot.vy, shot.vx);
  for (let i = 0; i < 10; i++) scene.updateEnemyShots(1 / 60);
  const after = Math.atan2(shot.vy, shot.vx);
  let diff = after - before;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  assert.ok(diff < -0.05, "velocity should steer upward toward the player");
});

test("boss enter spawns themed minions around the boss", () => {
  const { scene, campaign } = makeScene();
  campaign.round = 1;
  scene.lastTheme = "skeletonCorridor";
  scene.onBossEnter({ hp: 500, round: 1 });
  assert.ok(scene.bossEntity);
  assert.equal(scene.bossMinions.length, BOSS_MINION_COUNT);
  const pool = THEME_MONSTERS.skeletonCorridor;
  for (const m of scene.bossMinions) {
    assert.ok(pool[m.kind], `minion kind ${m.kind} must come from the theme pool`);
    assert.equal(m.affix, null);
    assert.ok(m.alive);
    const d = Math.hypot(m.x - scene.bossEntity.x, m.y - scene.bossEntity.y);
    assert.ok(d > 100 && d < 200);
  }
  const m0 = scene.bossMinions[0];
  scene.damageEnemyRecord(m0, 999999, false);
  assert.equal(m0.alive, false);
  assert.equal(scene.bossMinions.length, BOSS_MINION_COUNT - 1);
});

test("player draws idle, moving, attacking and facing states without throwing", () => {
  const player = new Player();
  const cam = { sx: (v) => v, sy: (v) => v };
  const ctx = stubCtx();
  player.draw(ctx, cam);
  player.moving = true;
  player.walkPhase = 1.3;
  player.draw(ctx, cam);
  player.attackAnim = PLAYER_ART.attackTime;
  player.facing = 0;
  player.draw(ctx, cam);
  player.facing = Math.PI;
  player.draw(ctx, cam);
  player.invuln = 0.3;
  player.attackAnim = 0;
  player.draw(ctx, cam);
});