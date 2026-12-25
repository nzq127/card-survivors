import test from "node:test";
import assert from "node:assert/strict";
import {
  THEME_MONSTERS,
  monsterDef,
  FLOOR_ENEMY_CONFIG,
  BRANCH_CONFIG,
  ELITE_AFFIXES,
  roundDifficulty,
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

test("floor 1 pool: close-range only, ranged types never roll", () => {
  const run = new FloorRun({ rng: cyclingRng() });
  run.start();
  for (const e of run.enemies) {
    assert.equal(e.kind, "bug");
    assert.ok(monsterDef(e.kind).behavior !== "ranged");
  }
  const eff = {
    composition: { close: 0.7, ranged: 0.3 },
    eliteAffixes: ["tank"],
    affixChance: 1,
    dropBias: { equipment: 0 },
    statMul: { hp: 1, speed: 1 },
  };
  for (let i = 0; i < 50; i++) {
    assert.equal(run.rollEnemyKind(eff), "bug");
  }
  assert.equal(FLOOR_ENEMY_CONFIG.unlockBehavior.melee, 1);
  assert.equal(FLOOR_ENEMY_CONFIG.unlockBehavior.charge, 1);
  assert.equal(FLOOR_ENEMY_CONFIG.unlockBehavior.ranged, 3);
  assert.ok(FLOOR_ENEMY_CONFIG.eliteUnlockFloor > 1);
});

test("floor 3: ranged type fires projectiles that damage the player", () => {
  const { scene, campaign, player } = makeScene();
  const fr = campaign.floorRun;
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
  const spitter = fr.enemies.find((e) => e.kind === "butterfly");
  assert.ok(spitter);
  for (const e of fr.enemies) if (e !== spitter) e.alive = false;
  assert.equal(monsterDef(spitter.kind).behavior, "ranged");
  spitter.x = player.x + 150;
  spitter.y = player.y;
  spitter.fireCd = 0.05;
  player.weapons.length = 0;
  const rc = monsterDef(spitter.kind).ranged;
  const hp0 = player.hp;
  let shot = null;
  for (let i = 0; i < 150; i++) {
    scene.update(1 / 60);
    if (!shot && scene.enemyShots.length > 0) shot = { ...scene.enemyShots[0] };
    if (player.hp < hp0) break;
  }
  assert.ok(shot, "a projectile was fired");
  assert.ok(Math.abs(Math.hypot(shot.vx, shot.vy) - rc.projectileSpeed) < 1e-6);
  assert.equal(shot.dmg, rc.damage);
  assert.ok(shot.fxLevel >= 2);
  assert.ok(player.hp < hp0);
});

test("branch pools differ per theme monster roster", () => {
  const run = new FloorRun({ rng: cyclingRng() });
  run.start();
  run.floor = 4;
  const pools = {};
  for (const tpl of BRANCH_CONFIG.templates) {
    run.room.theme = tpl.id;
    const eff = {
      composition: tpl.composition,
      eliteAffixes: tpl.eliteAffixes,
      affixChance: tpl.affixChance,
      dropBias: tpl.dropBias,
      statMul: tpl.statMul,
    };
    const set = new Set();
    for (let i = 0; i < 300; i++) set.add(run.rollEnemyKind(eff));
    pools[tpl.id] = set;
    for (const k of set) assert.ok(THEME_MONSTERS[tpl.id][k], `${tpl.id} rolled ${k}`);
  }
  const sk = pools.skeletonCorridor;
  const al = pools.alchemyChamber;
  const tv = pools.treasureVault;
  for (const k of sk) assert.ok(k === "skeleton" || k === "archer");
  assert.ok(al.has("slime"));
  assert.ok(al.has("alchemist"));
  assert.ok(tv.has("gargoyle"));
  assert.ok(tv.has("curseMage"));
  const key = (s) => [...s].sort().join(",");
  assert.notEqual(key(sk), key(al));
  assert.notEqual(key(sk), key(tv));
  assert.notEqual(key(al), key(tv));
  assert.ok(BRANCH_CONFIG.templates[2].affixChance > BRANCH_CONFIG.templates[1].affixChance);
  assert.ok(BRANCH_CONFIG.templates[2].affixChance > BRANCH_CONFIG.templates[0].affixChance);
});

test("strength scales monotonically per floor, per round, and on average", () => {
  const cols = ["hpMul", "dmgMul", "speedMul", "xpMul"];
  let prev = null;
  for (const f of [1, 2, 3, 4, 5, "boss"]) {
    const row = FLOOR_ENEMY_CONFIG.floors[f];
    if (prev) for (const c of cols) assert.ok(row[c] > prev[c], `${f}:${c}`);
    prev = { ...row };
  }
  assert.ok(roundDifficulty(2).dmgMul > roundDifficulty(1).dmgMul);
  assert.ok(roundDifficulty(3).hpMul > roundDifficulty(2).hpMul);
  const run = new FloorRun({ rng: cyclingRng() });
  run.start();
  const avgs = [];
  for (const f of [1, 2, 3, 4, 5]) {
    run.floor = f;
    const fm = FLOOR_ENEMY_CONFIG.floors[f];
    let sum = 0;
    const n = 200;
    for (let i = 0; i < n; i++) {
      const type = monsterDef(run.rollEnemyKind(null));
      const gem = Math.max(1, Math.round(1 * (type.xp || 1) * fm.xpMul));
      sum += type.hp * fm.hpMul + 4 * type.dmg * fm.dmgMul + 10 * gem;
    }
    avgs.push(sum / n);
  }
  for (let i = 1; i < avgs.length; i++) assert.ok(avgs[i] > avgs[i - 1], `avg floor ${i + 1}`);
});

test("shield affix reduces incoming damage", () => {
  const { scene, campaign, player } = makeScene();
  const fr = campaign.floorRun;
  const e = {
    id: 9001,
    alive: true,
    hp: 100,
    maxHp: 100,
    x: player.x + 60,
    y: player.y,
    speed: 0,
    dmg: 5,
    kind: "bug",
    affix: "shield",
  };
  fr.enemies.push(e);
  scene.damageEnemyRecord(e, 10, false);
  const reduce = ELITE_AFFIXES.shield.damageReduce;
  assert.ok(Math.abs(e.hp - (100 - 10 * (1 - reduce))) < 1e-9);
});

test("split affix spawns children and keeps the floor uncleared", () => {
  const { scene, campaign, player } = makeScene();
  const fr = campaign.floorRun;
  const parent = {
    id: 9002,
    alive: true,
    hp: 500,
    maxHp: 500,
    x: player.x + 60,
    y: player.y,
    speed: 70,
    dmg: 8,
    kind: "bug",
    affix: "split",
  };
  fr.enemies.push(parent);
  scene.killRecord(parent);
  const children = fr.enemies.filter(
    (x) => x.alive && Math.abs(x.hp - 500 * ELITE_AFFIXES.split.splitHpMul) < 1e-9
  );
  assert.equal(children.length, ELITE_AFFIXES.split.splitCount);
  for (const c of children) {
    assert.equal(c.affix, null);
    assert.equal(c.kind, ELITE_AFFIXES.split.splitType);
  }
  assert.equal(fr.state, "fighting");
  assert.equal(fr.waves.isCleared(), false);
});

test("burn affix applies damage-over-time on contact", () => {
  const { scene, campaign, player } = makeScene();
  const fr = campaign.floorRun;
  const e = {
    id: 9003,
    alive: true,
    hp: 100,
    maxHp: 100,
    x: player.x,
    y: player.y,
    speed: 0,
    dmg: 8,
    kind: "skeleton",
    affix: "burn",
    hitCd: 0,
  };
  fr.enemies.push(e);
  player.weapons.length = 0;
  const hp0 = player.hp;
  scene.update(1 / 60);
  assert.ok(e.windup > 0);
  assert.equal(player.hp, hp0);
  for (let i = 0; i < 30; i++) scene.update(1 / 60);
  assert.ok(scene.burn.time > 0);
  const hpAfterContact = player.hp;
  assert.ok(hpAfterContact < hp0);
  for (let i = 0; i < 120; i++) scene.update(1 / 60);
  assert.ok(player.hp < hpAfterContact);
});