import test from "node:test";
import assert from "node:assert/strict";
import { DRAGON_ORDER, DRAGON_CONFIG, dragonForRound, BOSS_CONFIG, BOSS_STATE } from "../src/config.js";
import { CampaignRun, CAMPAIGN_EVENTS } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { equipmentById } from "../src/data/equipment.js";
import { t } from "../src/data/zh-CN.js";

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
  scene.room.obstacles = [];
  return { scene, game, campaign, player };
}

function reachBossDoor(campaign) {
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
  return campaign.state;
}

test("dragons map to encounters 1/2/3 with distinct mechanics", () => {
  assert.equal(dragonForRound(1).mechanic, "fireRain");
  assert.equal(dragonForRound(2).mechanic, "iceRingLightning");
  assert.equal(dragonForRound(3).mechanic, "shadowBurstPhantom");
  const mechs = new Set(DRAGON_ORDER.map((id) => DRAGON_CONFIG[id].mechanic));
  assert.equal(mechs.size, 3);
  const names = new Set(DRAGON_ORDER.map((id) => DRAGON_CONFIG[id].nameKey));
  assert.equal(names.size, 3);
  for (const id of DRAGON_ORDER) {
    assert.notEqual(t(DRAGON_CONFIG[id].nameKey), DRAGON_CONFIG[id].nameKey);
  }
});

test("first life zero stuns the dragon: untargetable and invulnerable", () => {
  const { scene, campaign, player } = makeScene();
  assert.equal(reachBossDoor(campaign), "bossDoor");
  campaign.enterBossFloor();
  assert.equal(campaign.floorRun, null);
  assert.equal(campaign.boss.dragonId, "ember");
  assert.equal(campaign.boss.phase, 1);
  campaign.hitBoss(campaign.boss.hp);
  assert.equal(campaign.boss.state, "stunned");
  assert.equal(campaign.boss.alive, true);
  assert.equal(campaign.boss.phase, 2);
  assert.equal(campaign.hitBoss(500), null);
  scene.applyHit(scene.bossEntity, { dmg: 500, crit: false }, 1, "knife");
  assert.equal(campaign.boss.hp, 0);
  player.weapons.length = 0;
  scene.projectiles.push({
    x: scene.bossEntity.x,
    y: scene.bossEntity.y,
    vx: 0,
    vy: 0,
    speed: 0,
    dmg: 500,
    crit: false,
    pierce: 1,
    life: 2,
    r: 6,
    color: "#fff",
    boomer: false,
    t: 0,
    outTime: 0,
    hit: new Set(),
    alive: true,
  });
  scene.updateProjectiles(1 / 60);
  assert.equal(campaign.boss.hp, 0);
  const targets = scene.combatTargets();
  assert.ok(!targets.includes(scene.bossEntity));
});

test("wake restores attackability with boosted stats; second life zero defeats", () => {
  const { scene, campaign } = makeScene();
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  const dragon = DRAGON_CONFIG.ember;
  campaign.hitBoss(campaign.boss.hp);
  campaign.tickStun(BOSS_STATE.stunDuration + 0.1);
  assert.equal(campaign.boss.state, "active");
  assert.equal(campaign.boss.phase, 2);
  assert.ok(Math.abs(campaign.boss.hp - campaign.boss.phase2Hp) < 1e-9);
  assert.ok(campaign.boss.dmgMul > 1 && campaign.boss.dmgMul <= 1.5);
  assert.ok(campaign.boss.cdMul < 1);
  assert.ok(campaign.boss.telegraphMul < 1);
  const hp1 = campaign.boss.hp;
  campaign.hitBoss(hp1);
  assert.equal(campaign.boss.alive, false);
  assert.equal(campaign.bossKills, 1);
  assert.equal(campaign.state, "roundEnd");
  assert.ok(campaign.bossKills < campaign.roundsToWin);
});

test("victory only after three dragon defeats", () => {
  const { campaign } = makeScene();
  campaign.bossKills = 2;
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  campaign.hitBoss(campaign.boss.hp);
  campaign.tickStun(999);
  campaign.hitBoss(campaign.boss.hp);
  assert.equal(campaign.state, "victory");
  assert.equal(campaign.bossKills, 3);
});

test("full-screen attack telegraph precedes damage resolution", () => {
  const { scene, campaign, player } = makeScene();
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  scene.bossEntity.skillCd = 0;
  scene.updateBoss(0.016);
  assert.equal(scene.bossAttacks.length, 1);
  const attack = scene.bossAttacks[0];
  assert.equal(attack.kind, "fireRain");
  assert.ok(attack.t > 0);
  const hp0 = player.hp;
  scene.updateBoss(0.016);
  assert.equal(player.hp, hp0);
  player.x = attack.marks[0].x;
  player.y = attack.marks[0].y;
  let guard = 0;
  while (scene.bossAttacks.length && guard++ < 400) {
    player.invuln = 0;
    scene.updateBoss(0.016);
  }
  assert.ok(player.hp < hp0);
  assert.ok(scene.enemyPools.length > 0);
});

test("boss drops guarantee epic-or-better", () => {
  const { campaign } = makeScene();
  let payload = null;
  campaign.on(CAMPAIGN_EVENTS.BOSS_DEFEATED, (p) => {
    payload = p;
  });
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  campaign.hitBoss(campaign.boss.hp);
  campaign.tickStun(999);
  campaign.hitBoss(campaign.boss.hp);
  assert.equal(campaign.state, "roundEnd");
  assert.ok(payload && payload.drops.length >= 1);
  for (const d of payload.drops) {
    const eq = equipmentById(d.equipmentId);
    assert.ok(eq.quality === "epic" || eq.quality === "legendary");
  }
});