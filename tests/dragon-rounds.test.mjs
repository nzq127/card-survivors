import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { FloorRun } from "../src/dungeon/floors.js";
import {
  BOSS_CONFIG,
  BOSS_STATE,
  DRAGON_CONFIG,
  DRAGON_ORDER,
  ENEMY_TYPES,
  FLOOR_CONFIG,
  TELEGRAPH_FLOOR,
  dragonRoundConfig,
  phase2RoundConfig,
  bossAssistConfig,
  wavesForFloor,
  giantSegmentForFloor,
  roundDifficulty,
} from "../src/config.js";

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

function constRng(v) {
  return () => v;
}

function makeDungeonScene(rng = constRng(0.9), charId = "mage") {
  stubStore();
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.setCharacter(charId);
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
    groundFilter: "all",
  };
  const campaign = new CampaignRun({ rng, playerHp: 1000000, characterId: charId });
  const scene = new DungeonScene(game, { campaign });
  return { scene, campaign, player, skills, game };
}

function clearCampaignFloor(run) {
  const fr = run.floorRun;
  let guard = 0;
  while (fr && fr.state === "fighting" && guard++ < 500) {
    const alive = fr.enemies.find((e) => e.alive);
    if (!alive) break;
    run.killEnemy(alive.id);
  }
}

function reachBossDoor(run) {
  for (let f = 1; f <= run.totalFloors; f++) {
    clearCampaignFloor(run);
    if (f < run.totalFloors) {
      const brs = run.branches;
      assert.ok(brs && brs.length >= 2);
      assert.equal(run.selectBranch(brs[0].id).ok, true);
      assert.equal(run.confirmNextFloor().ok, true);
    }
  }
}

test("req38/26-27: dragon strength scales monotonically per round; telegraph never below the reaction floor; second life amplifies per round", () => {
  // hp / damage / attack rate / projectile density scale monotonically per round
  const hp = [1, 2, 3].map((r) => BOSS_CONFIG.baseHp * (1 + BOSS_CONFIG.hpMulPerRound * (r - 1)));
  assert.ok(hp[0] < hp[1] && hp[1] < hp[2], "boss hp scales per round");
  const dmg = [1, 2, 3].map((r) => ENEMY_TYPES.boss.dmg * roundDifficulty(r).dmgMul);
  assert.ok(dmg[0] < dmg[1] && dmg[1] < dmg[2], "boss damage scales per round");
  const rate = [1, 2, 3].map((r) => dragonRoundConfig(r).rateMul);
  assert.ok(rate[0] < rate[1] && rate[1] < rate[2], "attack rate scales per round");
  const dens = [1, 2, 3].map((r) => dragonRoundConfig(r).densityMul);
  assert.ok(dens[0] < dens[1] && dens[1] < dens[2], "projectile density scales per round");
  // second life: damage / attack frequency / cooldown shortening amplify per round (30%/45%/60%)
  const p2 = [1, 2, 3].map((r) => phase2RoundConfig(r));
  assert.deepEqual([p2[0].dmgMul, p2[1].dmgMul, p2[2].dmgMul], [1.3, 1.45, 1.6]);
  assert.ok(p2[0].cdMul > p2[1].cdMul && p2[1].cdMul > p2[2].cdMul, "skill cooldown shortening scales per round");
  assert.ok(p2[0].attackCdMul > p2[1].attackCdMul && p2[1].attackCdMul > p2[2].attackCdMul, "attack cooldown scales per round");

  // measured: every dragon's every attack (incl. phase-2 multipliers) keeps the telegraph at/above the floor
  const { scene, campaign } = makeDungeonScene();
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  scene.bossIntro = null;
  const b = scene.bossEntity;
  for (let r = 1; r <= 3; r++) {
    campaign.round = r;
    b.dragonId = DRAGON_ORDER[r - 1];
    const cfg = phase2RoundConfig(r);
    b.dmgMul = cfg.dmgMul;
    b.attackCdMul = cfg.attackCdMul;
    b.cdMul = cfg.cdMul;
    b.telegraphMul = DRAGON_CONFIG[b.dragonId].phase2.telegraphMul;
    for (let alt = 0; alt < 2; alt++) {
      b.altSkill = alt;
      b.skillCd = 0;
      scene.bossAttacks.length = 0;
      scene.bossMinions.length = 0;
      scene.startDragonAttack(b);
      if (b.dragonId === "shadow" && alt === 1) {
        assert.ok(scene.bossMinions.length > 0, "phantom count scales with density");
        continue;
      }
      const a = scene.bossAttacks[0];
      assert.ok(a, `round ${r} ${b.dragonId} alt ${alt} spawns an attack`);
      assert.ok(a.t >= TELEGRAPH_FLOOR - 1e-9, `telegraph ${a.t} >= floor ${TELEGRAPH_FLOOR} (round ${r}, ${b.dragonId})`);
      assert.ok(a.maxT >= TELEGRAPH_FLOOR - 1e-9);
      if (b.dragonId === "ember") {
        assert.equal(a.marks.length, Math.round(5 * dragonRoundConfig(r).densityMul), "fireRain mark count scales with density");
      }
    }
  }
});

test("req38/28: round 2/3 boss floors add themed minions and affixed giants; wave counts and door rules unchanged", () => {
  const { scene, campaign } = makeDungeonScene();
  // round 1: 4 themed minions, no giants
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  assert.equal(scene.bossMinions.filter((m) => !m.giant).length, bossAssistConfig(1).minions);
  assert.equal(scene.bossMinions.filter((m) => m.giant).length, 0);
  // defeat dragon 1 -> round 2
  campaign.hitBoss(campaign.boss.hp);
  campaign.tickStun(999);
  campaign.hitBoss(campaign.boss.hp);
  campaign.nextRound();
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  assert.equal(campaign.round, 2);
  const giants2 = scene.bossMinions.filter((m) => m.giant);
  assert.equal(scene.bossMinions.filter((m) => !m.giant).length, bossAssistConfig(2).minions);
  assert.equal(giants2.length, bossAssistConfig(2).giants);
  assert.ok(giants2[0].funAffix, "round-2 giant carries a pool affix");
  assert.ok(giants2[0].giantSkill, "round-2 giant has a giant skill");
  // defeat dragon 2 -> round 3
  campaign.hitBoss(campaign.boss.hp);
  campaign.tickStun(999);
  campaign.hitBoss(campaign.boss.hp);
  campaign.nextRound();
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  assert.equal(campaign.round, 3);
  const giants3 = scene.bossMinions.filter((m) => m.giant);
  assert.equal(scene.bossMinions.filter((m) => !m.giant).length, bossAssistConfig(3).minions);
  assert.equal(giants3.length, bossAssistConfig(3).giants);
  for (const g of giants3) assert.ok(g.funAffix, "round-3 giants carry affixes");
  // wave counts and door rules unchanged
  assert.equal(wavesForFloor(5), 3);
  assert.equal(FLOOR_CONFIG.totalFloors, 5);
});

test("req38/29: floors 11-15 giants get 2 affixes and shortened skill cooldown; earlier floors keep 1", () => {
  let seed = 0.3;
  const rng = () => {
    seed = ((seed * 9301 + 49297) % 233280) / 233280;
    return seed;
  };
  const run = new FloorRun({ rng });
  run.enterFloor(11);
  let guard = 0;
  while (run.waves.wave < run.waves.totalWaves && guard++ < 50) {
    const targets = run.enemies.filter((e) => e.alive && !e.giant);
    if (targets.length === 0) break;
    for (const e of targets) run.killEnemy(e.id);
  }
  const giants = run.enemies.filter((e) => e.giant);
  assert.ok(giants.length >= 1, "giants spawn on the final wave");
  for (const g of giants) {
    assert.ok(g.funAffix && g.funAffix2, "floor 11-15 giants carry 2 affixes");
    assert.notEqual(g.funAffix, g.funAffix2, "affixes are distinct");
    assert.equal(g.skillCdMul, giantSegmentForFloor(11).cooldownMul, "special skill cooldown shortened by floor segment");
  }
  assert.equal(giantSegmentForFloor(11).cooldownMul, 0.7);
  assert.equal(giantSegmentForFloor(11).affixCount, 2);

  const run5 = new FloorRun({ rng });
  run5.enterFloor(5);
  guard = 0;
  while (run5.waves.wave < run5.waves.totalWaves && guard++ < 50) {
    const targets = run5.enemies.filter((e) => e.alive && !e.giant);
    if (targets.length === 0) break;
    for (const e of targets) run5.killEnemy(e.id);
  }
  for (const g of run5.enemies.filter((e) => e.giant)) {
    assert.equal(g.funAffix2, null, "pre-11 floors keep a single affix slot");
    assert.equal(g.skillCdMul, 1, "no cooldown shortening before floor 11");
  }
  assert.equal(giantSegmentForFloor(5).cooldownMul, 1);
  assert.equal(giantSegmentForFloor(5).affixCount, 1);
});

test("req38/30-32: 50%/25% phase-transition skills fire with telegraph; no conflict with the down/wake state machine; debug info exposed", () => {
  const { scene, campaign } = makeDungeonScene();
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  scene.bossIntro = null;
  const b = campaign.boss;
  // 50% trigger
  campaign.hitBoss(b.hp * 0.51);
  scene.update(1 / 60);
  assert.equal(scene.phaseSkillFired[50], true, "phase skill fires at 50%");
  let ps = scene.bossAttacks.filter((a) => a.kind === "phaseSkill");
  assert.equal(ps.length, 1);
  assert.ok(ps[0].t >= TELEGRAPH_FLOOR - 1e-9, "phase skill telegraph respects the floor");
  assert.ok(scene.floaters.some((f) => f.text && f.text.includes("\u9636\u6bb5\u8f6c\u6362")), "phase skill announcement floater");
  // 25% trigger
  campaign.hitBoss(b.hp - 99);
  scene.update(1 / 60);
  assert.equal(scene.phaseSkillFired[50], true);
  assert.equal(scene.phaseSkillFired[25], true, "phase skill fires at 25%");
  ps = scene.bossAttacks.filter((a) => a.kind === "phaseSkill");
  assert.equal(ps.length, 2, "each threshold fires exactly once");
  // while downed (stunned) no phase skill is added: no conflict with the down/wake machine
  campaign.hitBoss(b.hp);
  scene.update(1 / 60);
  assert.equal(b.state, "stunned");
  assert.equal(scene.bossAttacks.filter((a) => a.kind === "phaseSkill").length, 2, "no phase skill added while downed");
  // wake -> second life -> this kill is only the first (victory judgment unchanged)
  campaign.tickStun(BOSS_STATE.stunDuration + 1);
  assert.equal(b.state, "active");
  assert.equal(b.phase, 2);
  campaign.hitBoss(campaign.boss.hp);
  assert.equal(campaign.bossKills, 1);
  assert.notEqual(campaign.state, "victory");
  // F3 debug info
  const di = scene.bossDebugInfo();
  assert.ok(di, "bossDebugInfo exposed for F3");
  assert.equal(di.round, 1);
  assert.equal(di.dragonId, "ember");
  assert.equal(di.phase50, "Y");
  assert.equal(di.phase25, "Y");
  assert.ok(di.telegraphFloor >= 1.2, "debug shows the telegraph floor");
});