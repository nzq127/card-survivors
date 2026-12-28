import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Game } from "../src/game.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { BOSS_CONFIG, BOSS_STATE, DRAGON_ORDER, bossSkillDropForRound } from "../src/config.js";
import { t } from "../src/data/zh-CN.js";
import { saveSkillMirror, saveCharacter } from "../src/core/storage.js";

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

function defeatBoss(run) {
  run.enterBossFloor();
  const b = run.boss;
  run.hitBoss(b.hp);
  run.tickStun(BOSS_STATE.stunDuration + 1);
  run.hitBoss(run.boss.hp);
}

test("req34: dragon 1/2 each guarantee a dedicated skill into the library with Chinese prompt; dragon 3 drops nothing and wins directly", () => {
  const { scene, campaign, skills } = makeDungeonScene();
  // round 1 (ember) guarantees dragonFlame
  reachBossDoor(campaign);
  defeatBoss(campaign);
  assert.equal(campaign.bossKills, 1);
  assert.ok(skills.isUnlocked("dragonFlame"), "dragon 1 guarantees dragonFlame into the unlocked library");
  assert.equal(skills.bossSkills.dragonFlame, true, "drop recorded for legacy-save detection");
  const text1 = t("skill.bossUnlock", { name: t("skill.dragonFlame.name") });
  assert.ok(scene.floaters.some((f) => f.text === text1), "pops the unlock prompt");
  assert.ok(scene.particles.length > 0, "library-entry effect spawns particles");
  // round 2 (frost) guarantees dragonScale
  campaign.nextRound();
  reachBossDoor(campaign);
  defeatBoss(campaign);
  assert.equal(campaign.bossKills, 2);
  assert.ok(skills.isUnlocked("dragonScale"), "dragon 2 guarantees dragonScale into the library");
  assert.ok(scene.floaters.some((f) => f.text === t("skill.bossUnlock", { name: t("skill.dragonScale.name") })));
  // round 3 (shadow) drops no skill and wins directly
  campaign.nextRound();
  reachBossDoor(campaign);
  defeatBoss(campaign);
  assert.equal(campaign.state, "victory");
  assert.equal(scene.result, "victory");
  assert.ok(!skills.isUnlocked("dragonStep"), "dragon 3 drops no skill");
  assert.ok(!scene.floaters.some((f) => f.text && f.text.includes(t("skill.dragonStep.name"))), "no skill prompt for dragon 3");
});

test("req34: same-name dragon skill only upgrades (no duplicate entry); unified drop entry maps rounds to skills", () => {
  const { skills } = makeDungeonScene();
  skills.setCharacter("mage");
  const first = skills.grantBossSkill("dragonFlame");
  assert.equal(first.status, "unlocked");
  assert.equal(skills.levelOf("dragonFlame"), 1);
  const entriesBefore = skills.unlocked.length;
  const second = skills.grantBossSkill("dragonFlame");
  assert.notEqual(second.status, "unknown");
  assert.equal(skills.unlocked.length, entriesBefore, "same-name skill does not add a library entry");
  assert.equal(skills.levelOf("dragonFlame"), 2, "same-name skill upgrades per existing rules");
  // unified entry: round -> dragon -> skill
  assert.equal(DRAGON_ORDER[0], "ember");
  assert.equal(bossSkillDropForRound(1), "dragonFlame");
  assert.equal(bossSkillDropForRound(2), "dragonScale");
  assert.equal(bossSkillDropForRound(3), null, "dragon 3 has no skill drop");
  assert.equal(BOSS_CONFIG.dropCount, 1, "boss equipment drop unchanged");
});

test("req34: first-defeat-only flag and boss three-choice removed; no anomalous prompt text anywhere", () => {
  stubStore();
  const game = new Game();
  assert.equal(game.openBossCardSelect, undefined, "boss three-choice entry removed");
  assert.equal(game.bossCardsOffered, undefined, "first-defeat-only flag removed");
  assert.equal(game.bossCardPool, undefined, "boss card pool flag removed");
  const src = readFileSync(new URL("../src/data/zh-CN.js", import.meta.url), "utf8");
  assert.ok(!src.includes("\u672a\u653e\u5230\u6280\u80fd\u5e93"), "the anomalous prompt text does not exist");
});

test("req34: legacy save missing dragon skill records -> no regrant, only Chinese loss notice", () => {
  // legacy mirror (no bossSkills field) reports loss and never regrants
  stubStore();
  saveCharacter("mage");
  saveSkillMirror({ charId: "mage", slots: new Array(6).fill(null), levels: {}, unlocked: ["knife"] });
  const game = new Game();
  assert.equal(game.characterId, "mage");
  assert.equal(game.bossSkillLostNotice, true, "legacy mirror reports loss");
  game.state = "playing";
  game.checkDedupNotice();
  assert.ok(game.floaters.some((f) => f.text === t("boss.bossSkillLost")), "pops the loss notice");
  assert.ok(!game.skills.isUnlocked("dragonFlame") && !game.skills.isUnlocked("dragonScale"), "no regrant");

  // new mirror with a record whose skill is missing from the library reports loss
  stubStore();
  saveCharacter("mage");
  saveSkillMirror({ charId: "mage", slots: new Array(6).fill(null), levels: {}, unlocked: ["knife"], bossSkills: { dragonFlame: true } });
  const game2 = new Game();
  assert.equal(game2.bossSkillLostNotice, true);
  assert.ok(!game2.skills.isUnlocked("dragonFlame"), "missing recorded skill is not regranted");

  // new mirror whose record matches the library shows no notice
  stubStore();
  saveCharacter("mage");
  saveSkillMirror({ charId: "mage", slots: new Array(6).fill(null), levels: {}, unlocked: ["knife", "dragonFlame"], bossSkills: { dragonFlame: true } });
  const game3 = new Game();
  assert.equal(game3.bossSkillLostNotice, false);
  assert.ok(game3.skills.isUnlocked("dragonFlame"));
});

test("req34/Bug2: floor switch destroys all transient fx; cross-room entities and non-finite durations are force-cleaned; bad durations fall back", () => {
  const { scene, campaign } = makeDungeonScene();
  clearCampaignFloor(campaign);
  // simulate leftovers from the previous room
  scene.effects.push({ kind: "shockwave", x: 1, y: 1, radius: 5, life: 3, maxLife: 3, color: "#fff" });
  scene.zones.push({ x: 1, y: 1, radius: 5, dps: 1, life: 3, maxLife: 3, color: "#0f0" });
  scene.enemyPools.push({ x: 1, y: 1, radius: 5, dps: 1, life: 3, maxLife: 3, color: "#f00" });
  scene.bossAttacks.push({ kind: "fireRain", t: 3, maxT: 3, marks: [], data: {}, done: false, alive: true });
  scene.floaters.push({ text: "old-room", x: 1, y: 1, life: 3, maxLife: 3, color: "#fff" });
  scene.particles.push({ x: 1, y: 1, vx: 0, vy: 0, life: 3, maxLife: 3, color: "#fff", r: 2 });
  const roomBefore = scene.roomInstance;
  campaign.selectBranch(campaign.branches[0].id);
  campaign.confirmNextFloor();
  scene.update(1 / 60);
  assert.ok(scene.roomInstance > roomBefore, "room instance increments on floor switch");
  assert.equal(scene.effects.length, 0, "effects destroyed on floor switch");
  assert.equal(scene.zones.length, 0, "ground zones destroyed on floor switch");
  assert.equal(scene.enemyPools.length, 0, "poison pools destroyed on floor switch");
  assert.equal(scene.bossAttacks.length, 0, "boss attacks destroyed on floor switch");
  assert.ok(!scene.floaters.some((f) => f.text === "old-room"), "floaters destroyed on floor switch");
  assert.equal(scene.particles.length, 0, "particles destroyed on floor switch");

  // cross-room leftovers (missed destruction) are force-cleaned per frame; non-finite lives are removed
  const oldRoom = scene.roomInstance - 1;
  scene.effects.push({ kind: "shockwave", x: 1, y: 1, radius: 5, life: 3, maxLife: 3, color: "#fff", room: oldRoom });
  scene.zones.push({ x: 1, y: 1, radius: 5, dps: 1, life: 3, maxLife: 3, color: "#0f0", room: oldRoom });
  scene.effects.push({ kind: "shockwave", x: 2, y: 2, radius: 5, life: NaN, maxLife: NaN, color: "#fff" });
  scene.update(1 / 60);
  assert.equal(scene.effects.length, 0, "cross-room and NaN-life effects cleaned");
  assert.equal(scene.zones.length, 0, "cross-room zones cleaned");

  // bad durations fall back to finite positive defaults
  scene.spawnPoisonPool(5, 5, { radius: 10, dps: 1, life: NaN }, "#f00");
  scene.spawnPoisonPool(6, 6, { radius: 10, dps: 1, life: -3 }, "#f00");
  assert.equal(scene.enemyPools.length, 2);
  for (const p of scene.enemyPools) {
    assert.ok(Number.isFinite(p.life) && p.life > 0, "poison pool life falls back to finite positive");
  }
  scene.update(1 / 60);
  for (const e of scene.effects) assert.ok(Number.isFinite(e.life), "effect life finite");
});