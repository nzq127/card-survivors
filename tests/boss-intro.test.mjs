import test from "node:test";
import assert from "node:assert/strict";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Input } from "../src/core/input.js";
import { DRAGON_CONFIG } from "../src/config.js";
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

function enterBoss(scene, campaign) {
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  for (let i = 0; i < 400 && scene.introActive; i++) scene.update(1 / 60);
}

test("boss intro freezes the world, shows three lines in order, then activates", () => {
  const { scene, campaign, player } = makeScene();
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  assert.equal(scene.introActive, true);
  const intro = scene.bossIntro;
  assert.equal(intro.lines.length, 3);
  assert.equal(intro.lines[0], t("dragon.ember.introLines")[0]);
  assert.notEqual(intro.lines[0], "dragon.ember.introLines");
  const px = player.x;
  const bx = scene.bossEntity.x;
  const mx = scene.bossMinions[0].x;
  const hp = player.hp;
  for (let i = 0; i < 30; i++) scene.update(1 / 60);
  assert.equal(player.x, px);
  assert.equal(scene.bossEntity.x, bx);
  assert.equal(scene.bossMinions[0].x, mx);
  assert.equal(player.hp, hp);
  assert.equal(scene.bossIntro.index, 0);
  for (let i = 0; i < 120; i++) scene.update(1 / 60);
  assert.equal(scene.bossIntro.index, 1);
  assert.equal(scene.introActive, true);
  for (let i = 0; i < 400 && scene.introActive; i++) scene.update(1 / 60);
  assert.equal(scene.introActive, false);
  const bx2 = scene.bossEntity.x;
  for (let i = 0; i < 60; i++) scene.update(1 / 60);
  assert.notEqual(scene.bossEntity.x, bx2);
});

test("boss intro accelerates per line with click or key but never skips the whole intro", () => {
  const { scene, campaign } = makeScene();
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  assert.equal(scene.introActive, true);
  Input.pointer.clicked = true;
  scene.update(1 / 60);
  assert.equal(scene.bossIntro.index, 1);
  assert.equal(scene.introActive, true);
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
  assert.equal(scene.bossIntro.index, 2);
  assert.equal(scene.introActive, true);
  Input.handleKeyDown("Digit1");
  scene.update(1 / 60);
  assert.equal(scene.introActive, false);
});

test("boss and player spawn at opposite ends of the enlarged arena", () => {
  const { scene, campaign } = makeScene();
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  const fl = scene.bossArena.floor;
  const cx = fl.x + fl.w / 2;
  assert.ok(scene.player.x < cx - 200);
  assert.ok(scene.bossEntity.x > cx + 200);
  assert.ok(Math.abs(scene.bossEntity.x - scene.player.x) > fl.w * 0.5);
});

test("re-entering the boss floor after restart replays the full intro", () => {
  const { scene, campaign } = makeScene();
  enterBoss(scene, campaign);
  assert.equal(scene.introActive, false);
  campaign.restart();
  reachBossDoor(campaign);
  campaign.enterBossFloor();
  assert.equal(scene.introActive, true);
  assert.equal(scene.bossIntro.lines.length, 3);
  assert.equal(scene.bossIntro.index, 0);
});

test("intro lines are configured per dragon with distinct colors", () => {
  const ids = ["ember", "frost", "shadow"];
  const lineSets = new Set();
  for (const id of ids) {
    const lines = t(`dragon.${id}.introLines`);
    assert.ok(Array.isArray(lines));
    assert.equal(lines.length, 3);
    lineSets.add(lines.join("|"));
  }
  assert.equal(lineSets.size, 3);
  const colors = new Set(ids.map((id) => DRAGON_CONFIG[id].colors.body));
  assert.equal(colors.size, 3);
});