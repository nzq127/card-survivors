import test from "node:test";
import assert from "node:assert/strict";
import { FX_CONFIG } from "../src/config.js";
import {
  fxEnabled,
  fxTier,
  fxParticleCount,
  spawnHitSparks,
  ultimateFloaterSpec,
  noteFrame,
} from "../src/systems/fx.js";
import { damageEnemy } from "../src/systems/combat.js";
import { Game } from "../src/game.js";
import { t } from "../src/data/zh-CN.js";

globalThis.localStorage = {
  store: new Map(),
  getItem(k) {
    return this.store.has(k) ? this.store.get(k) : null;
  },
  setItem(k, v) {
    this.store.set(k, String(v));
  },
};
globalThis.window = {
  innerWidth: 1280,
  innerHeight: 720,
  addEventListener() {},
};

function stubGame() {
  return {
    particles: [],
    floaters: [],
    kills: 0,
    gems: [],
    enemies: [],
    elapsed: 0,
    hitStop: 0,
    fxHitStopCd: 0,
    shake: 0,
    shakeMag: 0,
    fxUltCd: {},
    player: { stacks: {} },
  };
}

function stubEnemy(over = {}) {
  return { alive: true, hp: 100000, x: 10, y: 10, radius: 14, color: "#8bc34a", type: "crawler", ...over };
}

test("fx tier parameters increase with skill level", () => {
  const t1 = fxTier(1);
  const t2 = fxTier(2);
  const t3 = fxTier(3);
  assert.ok(t1.particles < t2.particles && t2.particles < t3.particles);
  assert.ok(t1.sparkRadius < t2.sparkRadius && t2.sparkRadius < t3.sparkRadius);
  assert.ok(t1.life < t2.life && t2.life < t3.life);
  assert.ok(t1.trail < t2.trail && t2.trail < t3.trail);
  assert.ok(t1.slashWidth < t2.slashWidth && t2.slashWidth < t3.slashWidth);
  assert.ok(t1.shake === 0 && t1.hitStop === 0 && t2.hitStop === 0);
  assert.ok(t3.shake > 0 && t3.hitStop > 0 && t3.burst > 0);
});

test("simulated L1/L2/L3 hits: particles increase, L3 triggers hit-stop and shake", () => {
  const counts = [];
  for (const lvl of [1, 2, 3]) {
    const game = stubGame();
    damageEnemy(game, stubEnemy(), 10, false, lvl, "knife");
    counts.push(game.particles.length);
    if (lvl < 3) {
      assert.equal(game.hitStop, 0);
      assert.equal(game.shake, 0);
    }
  }
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2]);
  const game = stubGame();
  damageEnemy(game, stubEnemy(), 10, false, 3, "knife");
  assert.ok(game.hitStop > 0);
  assert.ok(game.hitStop <= FX_CONFIG.hitStopMax);
  assert.ok(game.shake > 0);
  assert.ok(game.shakeMag > 0);
});

test("crit adds flash particles and enlarges the damage number", () => {
  const g1 = stubGame();
  damageEnemy(g1, stubEnemy(), 10, false, 1);
  const g2 = stubGame();
  damageEnemy(g2, stubEnemy(), 10, true, 1);
  assert.ok(g2.particles.length > g1.particles.length);
  assert.ok(g2.floaters[0].size > g1.floaters[0].size);
  assert.equal(g2.floaters[0].color, "#ffb300");
  assert.equal(g2.floaters[0].text, t("floater.crit", { v: 10 }));
});

test("L3 hits play the ultimate floater with a cooldown", () => {
  const game = stubGame();
  const ultText = ultimateFloaterSpec("knife").text;
  damageEnemy(game, stubEnemy(), 10, false, 3, "knife");
  assert.equal(game.floaters.filter((f) => f.text === ultText).length, 1);
  game.elapsed = 0.5;
  damageEnemy(game, stubEnemy(), 10, false, 3, "knife");
  assert.equal(game.floaters.filter((f) => f.text === ultText).length, 1);
  game.elapsed = FX_CONFIG.ultimateCooldown + 1;
  damageEnemy(game, stubEnemy(), 10, false, 3, "knife");
  assert.equal(game.floaters.filter((f) => f.text === ultText).length, 2);
});

test("ultimate floater specs resolve from the zh-CN table", () => {
  assert.equal(ultimateFloaterSpec("guardAura").text, t("fx.ultimate.guardAura"));
  assert.notEqual(t("fx.ultimate.guardAura"), "fx.ultimate.aura");
  assert.equal(ultimateFloaterSpec("chain").text, t("fx.ultimate.chain"));
  assert.equal(ultimateFloaterSpec("boots").text, t("fx.level3", { name: t("skill.boots.name") }));
});

test("boss and elite hits use the enhanced tier", () => {
  const g1 = stubGame();
  damageEnemy(g1, stubEnemy({ type: "boss" }), 10, false, 1);
  assert.ok(g1.hitStop > 0);
  assert.ok(g1.shake > 0);
  const g2 = stubGame();
  damageEnemy(g2, stubEnemy({ affix: "tank" }), 10, false, 1);
  assert.ok(g2.hitStop > 0);
  assert.equal(fxTier(1, true), FX_CONFIG.tiers.boss);
  assert.notEqual(fxTier(1, true), fxTier(1, false));
});

test("disabling fx leaves combat logic untouched", () => {
  FX_CONFIG.enabled = false;
  try {
    assert.equal(fxEnabled(), false);
    const game = stubGame();
    const enemy = stubEnemy();
    damageEnemy(game, enemy, 12, true, 3, "knife");
    assert.equal(enemy.hp, 100000 - 12);
    assert.equal(game.particles.length, 0);
    assert.equal(game.hitStop, 0);
    assert.equal(game.shake, 0);
    assert.equal(game.floaters.length, 1);
    assert.equal(game.floaters[0].size, 20);
    assert.equal(game.floaters[0].text, t("floater.crit", { v: 12 }));
    const list = [];
    spawnHitSparks(list, 0, 0, fxTier(3), "#8bc34a");
    assert.equal(list.length, 0);
  } finally {
    FX_CONFIG.enabled = true;
  }
});

test("low quality degrades particles and disables shake but keeps hit-stop", () => {
  FX_CONFIG.quality = "low";
  try {
    const game = stubGame();
    damageEnemy(game, stubEnemy(), 10, false, 3, "knife");
    assert.equal(game.shake, 0);
    assert.ok(game.hitStop > 0);
    assert.ok(fxParticleCount(10) === 5);
    const lo = [];
    spawnHitSparks(lo, 0, 0, fxTier(2), "#8bc34a");
    FX_CONFIG.quality = "high";
    const hi = [];
    spawnHitSparks(hi, 0, 0, fxTier(2), "#8bc34a");
    assert.ok(lo.length < hi.length);
  } finally {
    FX_CONFIG.quality = "high";
  }
});

test("auto-degrade downgrades quality when fps drops", () => {
  FX_CONFIG.autoDegrade = true;
  FX_CONFIG.quality = "high";
  for (let i = 0; i < 300; i++) noteFrame(1 / 10);
  assert.equal(FX_CONFIG.quality, "low");
  for (let i = 0; i < 500; i++) noteFrame(1 / 60);
  FX_CONFIG.quality = "high";
});

test("hit-stop freezes the world briefly then resumes", () => {
  const game = new Game();
  game.startRun();
  game.hitStop = 0.05;
  const e = {
    alive: true,
    hp: 50,
    x: game.player.x + 500,
    y: game.player.y,
    radius: 14,
    dmg: 5,
    hitCd: 99,
    speed: 70,
    update(dt) {
      this.x += this.speed * dt;
    },
    color: "#8bc34a",
    type: "crawler",
    xp: 1,
  };
  game.enemies.push(e);
  const x0 = e.x;
  game.update(1 / 60);
  assert.equal(e.x, x0);
  assert.ok(game.hitStop < 0.05);
  game.hitStop = 0;
  game.update(1 / 60);
  assert.ok(e.x > x0);
});