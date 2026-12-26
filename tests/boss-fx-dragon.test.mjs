import test from "node:test";
import assert from "node:assert/strict";
import { DRAGON_CONFIG, FX_CONFIG, ENEMY_RADIUS, GIANT_CONFIG } from "../src/config.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

function makeBossScene(dragonId = "ember") {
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
  for (let f = 1; f <= 5; f++) {
    const fr = campaign.floorRun;
    let guard = 0;
    while (fr.state === "fighting" && guard++ < 600) {
      const alive = fr.enemies.find((e) => e.alive);
      if (!alive) break;
      fr.killEnemy(alive.id);
    }
    if (f < 5) {
      campaign.selectBranch(fr.branches[0].id);
      campaign.confirmNextFloor();
    }
  }
  campaign.enterBossFloor();
  scene.bossIntro.done = true;
  scene.bossIntro = null;
  return { scene, game, player, campaign };
}

test("boss room attack effects and floaters survive degradation", () => {
  const { scene, player } = makeBossScene();
  FX_CONFIG.quality = "low";
  scene.applyHit(scene.bossEntity, { dmg: 25, crit: true }, 2, "knife");
  assert.ok(scene.particles.length > 0);
  assert.ok(scene.floaters.length > 0);
  FX_CONFIG.quality = "high";
});

test("effect timers freeze during intro and resume after", () => {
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
  for (let f = 1; f <= 5; f++) {
    const fr = campaign.floorRun;
    let guard = 0;
    while (fr.state === "fighting" && guard++ < 600) {
      const alive = fr.enemies.find((e) => e.alive);
      if (!alive) break;
      fr.killEnemy(alive.id);
    }
    if (f < 5) {
      campaign.selectBranch(fr.branches[0].id);
      campaign.confirmNextFloor();
    }
  }
  campaign.enterBossFloor();
  assert.ok(scene.introActive);
  scene.pushEffect({ kind: "shockwave", x: player.x, y: player.y, radius: 10, life: 5, maxLife: 5 });
  for (let i = 0; i < 60; i++) scene.update(1 / 60);
  assert.equal(scene.effects[0].life, 5);
  scene.bossIntro.done = true;
  scene.bossIntro = null;
  scene.update(1 / 60);
  assert.ok(scene.effects[0].life < 5);
});

test("effect pool never overflows in boss fight", () => {
  const { scene } = makeBossScene();
  scene.fxPoolCap = 50;
  for (let i = 0; i < 80; i++) {
    scene.pushEffect({ kind: "shockwave", x: 100 + i, y: 100, radius: 5, life: 1, maxLife: 1 });
  }
  assert.ok(scene.effects.length <= 50);
  assert.ok(scene.effects.length > 0);
});

test("three dragons have distinct dragon-shaped part sets", () => {
  const ids = ["ember", "frost", "shadow"];
  const builds = new Set();
  const extras = new Set();
  for (const id of ids) {
    const v = DRAGON_CONFIG[id].visual;
    for (const part of ["torso", "neck", "head", "wings", "tail", "legs"]) {
      assert.ok(v.parts.includes(part), `${id} missing part ${part}`);
    }
    builds.add(v.build);
    extras.add(v.extras);
  }
  assert.equal(builds.size, 3);
  assert.equal(extras.size, 3);
});

test("boss collision uses body zones, not a single circle", () => {
  const { scene, player } = makeBossScene();
  const b = scene.bossEntity;
  const zones = scene.bossZones(b);
  assert.ok(zones.length >= 3);
  const ang = Math.atan2(player.y - b.y, player.x - b.x);
  const v = DRAGON_CONFIG[b.dragonId].visual;
  const s = v.scale;
  const BL = v.bodyLen * s;
  assert.ok(scene.dragonHit(b, b.x + Math.cos(ang) * BL * 0.85, b.y + Math.sin(ang) * BL * 0.85, 6));
  assert.ok(scene.dragonHit(b, b.x, b.y, 6));
  assert.ok(scene.dragonHit(b, b.x - Math.cos(ang) * BL * 0.9, b.y - Math.sin(ang) * BL * 0.9, 6));
  assert.ok(!scene.dragonHit(b, b.x + 2000, b.y + 2000, 6));
});

test("boss body exceeds giant size and stays inside the arena", () => {
  const { scene } = makeBossScene();
  const b = scene.bossEntity;
  const v = DRAGON_CONFIG[b.dragonId].visual;
  assert.ok(v.bodyLen * v.scale * 0.45 > ENEMY_RADIUS * GIANT_CONFIG.sizeMax);
  const fl = scene.bossArena.floor;
  b.x = fl.x + 5;
  b.y = fl.y + fl.h - 5;
  scene.updateBoss(1 / 60);
  assert.ok(b.x > fl.x);
  assert.ok(b.y < fl.y + fl.h);
  const margin = (v.wingSpan * v.scale) / 2 + 24;
  assert.ok(b.x >= fl.x + margin - 1e-6);
});