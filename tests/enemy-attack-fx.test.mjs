import test from "node:test";
import assert from "node:assert/strict";
import { FX_CONFIG, ENEMY_FX, monsterDef } from "../src/config.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Enemy } from "../src/entities/enemy.js";
import { updateEnemies } from "../src/systems/combat.js";
import { fxParticleCount } from "../src/systems/fx.js";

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

function spawnSpitter(scene, affix) {
  const fr = scene.campaign.floorRun;
  fr.room.obstacles = [];
  fr.floor = 3;
  fr.branchEffects = {
    composition: { ranged: 1, close: 0 },
    eliteAffixes: [],
    affixChance: 0,
    dropBias: { equipment: 0 },
    statMul: { hp: 1, speed: 1 },
  };
  fr.spawnWaveEnemies();
  const spitter = fr.enemies.find((x) => x.kind === "butterfly");
  assert.ok(spitter);
  for (const x of fr.enemies) if (x !== spitter) x.alive = false;
  if (affix) spitter.affix = affix;
  spitter.x = scene.player.x + 150;
  spitter.y = scene.player.y;
  spitter.fireCd = 0;
  scene.player.weapons.length = 0;
  return spitter;
}

test("melee attack: wind-up telegraph, then strike with sparks and shake", () => {
  const { scene, game, player } = makeScene();
  const fr = scene.campaign.floorRun;
  fr.room.obstacles = [];
  const e = {
    id: 9101,
    alive: true,
    hp: 100,
    maxHp: 100,
    x: player.x + 30,
    y: player.y,
    speed: 0,
    dmg: 8,
    kind: "skeleton",
    affix: null,
  };
  fr.enemies.push(e);
  player.weapons.length = 0;
  scene.update(1 / 60);
  assert.ok(e.windup > 0);
  assert.equal(e.windupKind, "melee");
  assert.equal(player.hp, 100);
  for (let i = 0; i < 30; i++) scene.update(1 / 60);
  assert.equal(player.hp, 92);
  assert.ok(game.shake > 0);
  assert.ok(scene.particles.length > 0);
});

test("ranged attack: charge wind-up, muzzle flash, trailed projectile that hits", () => {
  const { scene, game, player } = makeScene();
  const spitter = spawnSpitter(scene, null);
  scene.update(1 / 60);
  assert.ok(spitter.windup > 0);
  assert.equal(spitter.windupKind, "ranged");
  const rc = monsterDef(spitter.kind).ranged;
  let shot = null;
  let sawMuzzle = false;
  for (let i = 0; i < 150; i++) {
    scene.update(1 / 60);
    if (!shot && scene.enemyShots.length > 0) shot = { ...scene.enemyShots[0] };
    if (!sawMuzzle && scene.effects.some((x) => x.kind === "muzzle")) sawMuzzle = true;
    if (player.hp < 100) break;
  }
  assert.ok(shot);
  assert.ok(Math.abs(Math.hypot(shot.vx, shot.vy) - rc.projectileSpeed) < 1e-6);
  assert.equal(shot.dmg, rc.damage);
  assert.ok(shot.fxLevel >= 2);
  assert.ok(sawMuzzle);
  assert.ok(player.hp < 100);
  assert.ok(game.shake > 0);
  assert.ok(scene.particles.length > 0);
});

test("elite ranged: ring projectile, brighter, larger, stacked trail, elite burst on hit", () => {
  const { scene, game, player } = makeScene();
  const spitter = spawnSpitter(scene, "swift");
  const rc = monsterDef(spitter.kind).ranged;
  let shot = null;
  for (let i = 0; i < 150; i++) {
    scene.update(1 / 60);
    if (!shot && scene.enemyShots.length > 0) shot = { ...scene.enemyShots[0] };
    if (player.hp < 100) break;
  }
  assert.ok(shot);
  assert.equal(shot.shape, "ring");
  assert.equal(shot.fxLevel, 3);
  assert.ok(Math.abs(shot.r - rc.radius * ENEMY_FX.elite.projectileMul) < 1e-9);
  assert.equal(shot.color, ENEMY_FX.elite.projectileColor);
  assert.ok(player.hp < 100);
  assert.ok(game.shake > 0);
  assert.ok(scene.particles.length > 0);
});

test("boss attack: bigger telegraph, strike, extra burst particles", () => {
  const { scene, game, player, campaign } = makeScene();
  campaign.state = "boss";
  campaign.floorRun.room.obstacles = [];
  player.weapons.length = 0;
  const b = {
    x: player.x + 50,
    y: player.y,
    alive: true,
    hp: 500,
    maxHp: 500,
    radius: 42,
    speed: 0,
    dmg: 12,
    hitCd: 0,
    isBoss: true,
  };
  scene.bossEntity = b;
  scene.update(1 / 60);
  assert.ok(b.windup > 0);
  assert.equal(b.windupKind, "boss");
  assert.equal(player.hp, 100);
  for (let i = 0; i < 45; i++) scene.update(1 / 60);
  assert.equal(player.hp, 88);
  assert.ok(game.shake > 0);
  assert.ok(scene.particles.length > 0);
});

test("survivor melee: wind-up telegraph then strike with sparks and shake", () => {
  const player = new Player();
  const e = new Enemy("crawler", player.x + 30, player.y, 1);
  const game = {
    player,
    enemies: [e],
    floaters: [],
    particles: [],
    shake: 0,
    shakeMag: 0,
    hitGlow: 0,
    gameOver() {},
  };
  updateEnemies(game, 1 / 60);
  assert.ok(e.windup > 0);
  assert.equal(e.windupKind, "melee");
  assert.equal(player.hp, 100);
  for (let i = 0; i < 25; i++) updateEnemies(game, 1 / 60);
  assert.equal(player.hp, 92);
  assert.ok(game.shake > 0);
  assert.ok(game.particles.length > 0);
});

test("fx disabled: damage flow unchanged, no visual fx", () => {
  FX_CONFIG.enabled = false;
  try {
    const { scene, game, player } = makeScene();
    const fr = scene.campaign.floorRun;
    fr.room.obstacles = [];
    const e = {
      id: 9102,
      alive: true,
      hp: 100,
      maxHp: 100,
      x: player.x + 30,
      y: player.y,
      speed: 0,
      dmg: 8,
      kind: "skeleton",
      affix: null,
    };
    fr.enemies.push(e);
    player.weapons.length = 0;
    scene.update(1 / 60);
    assert.ok(e.windup > 0);
    assert.equal(player.hp, 100);
    assert.equal(scene.particles.length, 0);
    for (let i = 0; i < 30; i++) scene.update(1 / 60);
    assert.equal(player.hp, 92);
    assert.equal(game.shake, 0);
    assert.equal(scene.particles.length, 0);
  } finally {
    FX_CONFIG.enabled = true;
  }
});

test("enemy fx parameters are config-driven and degradable", () => {
  assert.ok(ENEMY_FX.windup.melee > 0);
  assert.ok(ENEMY_FX.windup.boss > ENEMY_FX.windup.melee);
  assert.ok(ENEMY_FX.elite.telegraphMul > 1);
  assert.ok(ENEMY_FX.boss.telegraphMul > ENEMY_FX.elite.telegraphMul);
  assert.ok(ENEMY_FX.hit.bossBurst > ENEMY_FX.hit.sparks);
  assert.notEqual(ENEMY_FX.telegraph.meleeColor, ENEMY_FX.telegraph.bossColor);
  FX_CONFIG.quality = "low";
  assert.ok(fxParticleCount(ENEMY_FX.hit.sparks) < ENEMY_FX.hit.sparks);
  FX_CONFIG.quality = "high";
});