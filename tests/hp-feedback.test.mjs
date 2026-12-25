import test from "node:test";
import assert from "node:assert/strict";
import { Player } from "../src/entities/player.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { SkillSystem } from "../src/systems/skills.js";
import { updateEnemies } from "../src/systems/combat.js";
import { drawHud } from "../src/ui/hud.js";
import { HP_FEEDBACK, PLAYER } from "../src/config.js";
import { t } from "../src/data/zh-CN.js";

function captureCtx() {
  const ops = [];
  const ctx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "measureText") return () => ({ width: 10 });
        return (...args) => ops.push({ op: prop, args });
      },
      set() {
        return true;
      },
    }
  );
  return { ctx, ops };
}

function makeScene(playerHp = 100) {
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills, shake: 0, hitGlow: 0 };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp });
  const scene = new DungeonScene(game, { campaign });
  player.hp = playerHp;
  player.hpTrail = playerHp;
  return { scene, game, campaign, player };
}

test("scene: hit deducts player hp, syncs campaign hp, fires hit feedback", () => {
  const { scene, game, campaign, player } = makeScene(100);
  scene.damagePlayer(15, null);
  assert.equal(player.hp, 85);
  assert.equal(campaign.playerHp, 85);
  assert.equal(player.invuln, PLAYER.invulnTime);
  assert.ok(player.hpFlash > 0);
  assert.ok(player.hpTrail > player.hp);
  assert.ok(game.shake > 0);
  assert.ok(game.hitGlow > 0);
  const hurt = scene.floaters[scene.floaters.length - 1];
  assert.equal(hurt.text, t("floater.hurt", { v: 15 }));
  assert.equal(hurt.color, "#ff5252");
});

test("scene: damageReduction deducts only the reduced final value", () => {
  const { scene, player, campaign } = makeScene(100);
  scene.manager.activeEffects.push({ type: "damageReduction", value: 5 });
  scene.damagePlayer(20, null);
  assert.equal(player.hp, 85);
  assert.equal(campaign.playerHp, 85);
});

test("scene: hp zero triggers failed settlement with no negative hp", () => {
  const { scene, campaign, player } = makeScene(10);
  scene.damagePlayer(25, null);
  assert.equal(player.hp, 0);
  assert.equal(campaign.playerHp, 0);
  assert.equal(campaign.state, "failed");
  assert.equal(scene.result, "failed");
  assert.equal(campaign.settlement.success, false);
  assert.equal(campaign.settlement.text, t("campaign.failedText"));
  assert.notEqual(t("campaign.failedText"), "campaign.failedText");
});

test("player: hp trail catches up within trailTime and flash decays", () => {
  const p = new Player();
  p.applyDamage(30);
  assert.equal(p.hp, 70);
  assert.equal(p.hpFlash, HP_FEEDBACK.flashTime);
  assert.ok(p.hpTrail > p.hp);
  p.updateHitFeedback(HP_FEEDBACK.flashTime);
  assert.equal(p.hpFlash, 0);
  p.updateHitFeedback(HP_FEEDBACK.trailTime);
  assert.equal(p.hpTrail, p.hp);
  p.heal(10);
  assert.equal(p.hpTrail, p.hp);
});

test("combat: survivor enemy contact deducts hp through the same path", () => {
  const player = new Player();
  const game = {
    player,
    enemies: [],
    floaters: [],
    particles: [],
    shake: 0,
    shakeMag: 0,
    hitGlow: 0,
    gameOver() {
      game.dead = true;
    },
  };
  const enemy = { x: player.x, y: player.y, radius: 14, dmg: 15, hitCd: 0, alive: true, update() {} };
  game.enemies.push(enemy);
  updateEnemies(game, 1 / 60);
  assert.equal(player.hp, 100);
  for (let i = 0; i < 25; i++) updateEnemies(game, 1 / 60);
  assert.equal(player.hp, 85);
  assert.ok(player.hpFlash > 0);
  assert.ok(game.shake > 0);
  assert.ok(game.hitGlow > 0);
  assert.equal(game.floaters.length, 1);
  assert.equal(game.floaters[0].text, t("floater.hurt", { v: 15 }));
});

test("hud: hp bar and label read player hp directly", () => {
  const player = new Player();
  player.applyDamage(15);
  const skills = new SkillSystem(player);
  const game = {
    player,
    skills,
    elapsed: 0,
    kills: 0,
    hitGlow: 0,
    skillHoverIndex: -1,
    skillSelectedIndex: -1,
    skillUnequip: null,
  };
  const { ctx, ops } = captureCtx();
  drawHud(ctx, game);
  const texts = ops.filter((o) => o.op === "fillText").map((o) => o.args[0]);
  assert.ok(texts.includes(`${t("hud.hp")} ${Math.ceil(player.hp)} / ${player.stats.maxHp}`));
  assert.ok(t("hud.hp").endsWith("\uFF1A"));
  const bars = ops.filter((o) => o.op === "fillRect" && o.args[1] === 24).map((o) => o.args[2]);
  assert.ok(bars.length >= 3);
  assert.ok(bars[1] > bars[2]);
});