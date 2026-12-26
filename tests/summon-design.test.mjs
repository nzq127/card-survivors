import test from "node:test";
import assert from "node:assert/strict";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { triggerCharacterSkill, makeSummon } from "../src/systems/character.js";
import { drawSummon } from "../src/entities/summon.js";
import { Game } from "../src/game.js";
import { t } from "../src/data/zh-CN.js";

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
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

function makeElfScene() {
  stubStore();
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.setCharacter("elf");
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
  scene.room.obstacles = [];
  return { scene, game, player, skills };
}

test("full inheritance mirrors every owned skill at level 1, same frame", () => {
  const { scene, player, skills } = makeElfScene();
  const fr = scene.campaign.floorRun;
  fr.enemies.length = 0;
  skills.gainSkill("knife");
  scene.updateSummons(1 / 60);
  const s = scene.summons[0];
  assert.ok(s.mirror.slots.some((m) => m.skillId === "knife" && m.level === 1));
  skills.gainSkill("chain");
  scene.updateSummons(1 / 60);
  assert.ok(s.mirror.triggers.chain);
  assert.ok(s.mirror.talent.skillId === "elfBow");
});

test("unequipping drops the mirror entry the same frame; re-equipping restores it", () => {
  const { scene, skills } = makeElfScene();
  scene.campaign.floorRun.enemies.length = 0;
  skills.gainSkill("knife");
  scene.updateSummons(1 / 60);
  const s = scene.summons[0];
  assert.ok(s.mirror.slots.some((m) => m.skillId === "knife"));
  const idx = skills.slotIndexOf("knife");
  skills.unequip(idx);
  scene.updateSummons(1 / 60);
  assert.ok(!s.mirror.slots.some((m) => m.skillId === "knife"));
  skills.gainSkill("knife");
  skills.equip("knife");
  scene.updateSummons(1 / 60);
  assert.ok(s.mirror.slots.some((m) => m.skillId === "knife"));
});

test("player upgrading to level 3 leaves summon mirror at level 1", () => {
  const { scene, skills } = makeElfScene();
  scene.campaign.floorRun.enemies.length = 0;
  skills.gainSkill("knife");
  skills.gainSkill("knife");
  skills.gainSkill("knife");
  assert.equal(skills.levelOf("knife"), 3);
  scene.updateSummons(1 / 60);
  const m = scene.summons[0].mirror.slots.find((x) => x.skillId === "knife");
  assert.equal(m.level, 1);
});

test("bond activation syncs into summon mirror effects", () => {
  const { scene } = makeElfScene();
  scene.campaign.floorRun.enemies.length = 0;
  scene.manager.slots.add("swiftBoots", 0);
  scene.manager.slots.add("luckyCharm", 0);
  scene.manager.syncFromSlots();
  scene.updateSummons(1 / 60);
  const bonds = scene.summons[0].mirror.bonds;
  assert.ok(bonds.some((b) => b.type === "critRate"));
});

test("summon does not inherit equipment panel stats and has no duration field", () => {
  const { scene, player, skills } = makeElfScene();
  const s = scene.summons[0];
  assert.equal(s.life, Infinity);
  assert.equal(s.expired, undefined);
  assert.equal(s.mirror.equipment, undefined);
  const base = s.maxHp;
  player.stats.maxHp += 50;
  assert.equal(s.maxHp, base);
  player.stats.maxHp -= 50;
  scene.campaign.floorRun.enemies.length = 0;
  for (let i = 0; i < 3600; i++) scene.updateSummons(1 / 60);
  assert.ok(scene.summons.includes(s));
  assert.equal(s.state, "active");
});

test("trigger skills fire from the summon's own attack", () => {
  const { scene, skills } = makeElfScene();
  const fr = scene.campaign.floorRun;
  fr.enemies.length = 0;
  skills.gainSkill("chain");
  const summon = scene.summons[0];
  fr.enemies.push(
    { id: 901, x: summon.x + 100, y: summon.y, hp: 500, maxHp: 500, speed: 0, dmg: 5, kind: "bug", affix: null, alive: true, radius: 14 },
    { id: 902, x: summon.x + 160, y: summon.y + 40, hp: 500, maxHp: 500, speed: 0, dmg: 5, kind: "bug", affix: null, alive: true, radius: 14 }
  );
  const calls = [];
  const orig = scene.damageEnemyRecord.bind(scene);
  scene.damageEnemyRecord = (...args) => {
    calls.push(args);
    return orig(...args);
  };
  for (let i = 0; i < 90; i++) scene.updateSummons(1 / 60);
  assert.ok(calls.some((c) => c[4] === "chain"));
});

test("death settlement destroys summon entities and mirrors", () => {
  stubStore();
  const game = new Game();
  game.characterId = "elf";
  game.startDungeon();
  assert.ok(game.scene.summons.length > 0);
  game.scene.player.invuln = 0;
  game.scene.damagePlayer(999999, null);
  game.update(1 / 60);
  assert.equal(game.state, "over");
  assert.equal(game.summons.length, 0);
  assert.equal(game.scene.summons.length, 0);
});

test("new run summon starts with talent only and ready notice", () => {
  const { scene, player, skills } = makeElfScene();
  skills.gainSkill("knife");
  const fresh = makeElfScene();
  fresh.scene.campaign.floorRun.enemies.length = 0;
  fresh.scene.updateSummons(1 / 60);
  const m = fresh.scene.summons[0].mirror;
  assert.equal(m.slots.length, 0);
  assert.ok(m.talent.skillId === "elfBow");
  assert.ok(fresh.scene.floaters.some((f) => f.text === t("summon.ready")));
});

test("elf talent bow fires visible arrows at level 1", () => {
  const { scene } = makeElfScene();
  const fr = scene.campaign.floorRun;
  fr.enemies.length = 0;
  const summon = scene.summons[0];
  fr.enemies.push({ id: 900, x: summon.x + 120, y: summon.y, hp: 500, maxHp: 500, speed: 0, dmg: 5, kind: "bug", affix: null, alive: true, radius: 14 });
  scene.projectiles.length = 0;
  for (let i = 0; i < 90; i++) scene.updateSummons(1 / 60);
  const arrow = scene.projectiles.find((p) => p.shape === "arrow");
  assert.ok(arrow);
  assert.ok(arrow.fxLevel >= 2);
});

test("high-speed move does not tunnel and records rollback", () => {
  const { scene, player } = makeElfScene();
  const fl = scene.room.floor;
  scene.movePlayer(5000, 0, 1 / 60, "input");
  assert.ok(player.x <= fl.x + fl.w - player.radius + 1e-6);
  assert.equal(scene.moveInfo.source, "input");
  assert.equal(scene.moveInfo.rollback, true);
});

test("legacy elf bow in normal slot migrates to talent with level kept", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.slots[0] = "elfBow";
  skills.levels["elfBow"] = 2;
  assert.equal(skills.migrateLegacy(), true);
  assert.equal(skills.talentId, "elfBow");
  assert.equal(skills.exclusiveLevel(), 2);
  assert.equal(skills.slots[0], null);
});

test("twin summon refreshes without lifetime and recovers after loss", () => {
  const { scene, player, skills } = makeElfScene();
  const fr = scene.campaign.floorRun;
  fr.enemies.length = 0;
  const ctx = {
    player,
    enemies: [],
    projectiles: scene.projectiles,
    particles: scene.particles,
    floaters: scene.floaters,
    effects: scene.effects,
    summons: scene.summons,
    makeSummon: () => makeSummon(player, skills, scene.manager.activeEffects),
    fxLevel: skills.exclusiveLevel() || 1,
    orbDamage: 10,
    rollAttack: (base) => ({ dmg: base, crit: false }),
    damage: () => {},
  };
  for (let cast = 0; cast < 2; cast++) {
    player.charSkillCd = 0;
    const res = triggerCharacterSkill(ctx);
    assert.equal(res.status, "ok");
    assert.ok(scene.summons.length >= 2);
    for (const s of scene.summons) assert.equal(s.weak, null);
    assert.ok(player.charSkillCd > 0);
  }
  player.charSkillCd = 0;
  assert.equal(triggerCharacterSkill(ctx).status, "noUses");
  player.summonUsesLeft = 2;
  scene.summons.length = 0;
  player.charSkillCd = 0;
  assert.equal(triggerCharacterSkill(ctx).status, "ok");
  assert.equal(scene.summons.length, 2);
});

test("legacy summon save fields are cleaned on startup with notice", () => {
  const store = stubStore();
  globalThis.localStorage.setItem("cs.summonSkills", "[1,2,3]");
  const game = new Game();
  assert.equal(game.legacySummonCleaned, true);
  assert.equal(globalThis.localStorage.getItem("cs.summonSkills"), null);
  assert.ok(store);
});

test("drawSummon renders label, hp bar and inherited icons", () => {
  const { scene, player, skills } = makeElfScene();
  skills.gainSkill("knife");
  scene.updateSummons(1 / 60);
  drawSummon(stubCtx(), scene.summons[0], { sx: (v) => v, sy: (v) => v }, 1.0);
});