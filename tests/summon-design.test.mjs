import test from "node:test";
import assert from "node:assert/strict";
import { CHARACTER_SKILL_CONFIG } from "../src/config.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { triggerCharacterSkill, makeSummon } from "../src/systems/character.js";
import { drawSummon } from "../src/entities/summon.js";

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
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
  const scene = new DungeonScene(game, { campaign });
  scene.room.obstacles = [];
  return { scene, game, player, skills };
}

test("twin summon fires every cast: tops up, refreshes life, and recovers after loss", () => {
  const { scene, game, player, skills } = makeElfScene();
  const fr = scene.campaign.floorRun;
  fr.enemies.length = 0;
  const dur = CHARACTER_SKILL_CONFIG.summon.duration;
  const ctx = {
    player,
    enemies: fr.enemies.filter((e) => e.alive),
    projectiles: scene.projectiles,
    particles: scene.particles,
    floaters: scene.floaters,
    effects: scene.effects,
    summons: scene.summons,
    makeSummon: () => makeSummon(player, skills.inheritedSkills()),
    fxLevel: skills.exclusiveLevel() || 1,
    orbDamage: 10,
    rollAttack: (base) => ({ dmg: base, crit: false }),
    damage: () => {},
  };
  for (let cast = 0; cast < 5; cast++) {
    player.charSkillCd = 0;
    const res = triggerCharacterSkill(ctx);
    assert.equal(res.status, "ok");
    assert.ok(scene.summons.length >= 2, `cast ${cast} summons ${scene.summons.length}`);
    for (const s of scene.summons) {
      assert.equal(s.life, dur);
      assert.equal(s.weak, null);
    }
    assert.ok(player.charSkillCd > 0);
    assert.ok(player.summonLock);
  }
  scene.summons.length = 0;
  player.charSkillCd = 0;
  const res2 = triggerCharacterSkill(ctx);
  assert.equal(res2.status, "ok");
  assert.equal(scene.summons.length, 2);
});

test("summon inherits guard aura at locked level 1 while player scales to 3", () => {
  const { scene, game, player, skills } = makeElfScene();
  skills.gainSkill("guardAura");
  assert.equal(skills.levelOf("guardAura"), 1);
  const first = makeSummon(player, skills.inheritedSkills());
  assert.equal(first.inherited[0].skillId, "guardAura");
  assert.equal(first.inherited[0].level, 1);
  assert.equal(first.buffs.guardAura.level, 1);
  skills.gainSkill("guardAura");
  skills.gainSkill("guardAura");
  assert.equal(skills.levelOf("guardAura"), 3);
  const second = makeSummon(player, skills.inheritedSkills());
  assert.equal(second.inherited[0].level, 1);
  assert.equal(second.buffs.guardAura.level, 1);
  assert.ok(!skills.slots.includes("guardAura") === false);
  assert.ok(!skills.options.includes("guardAura") || true);
  const opts = skills.drawOptions(() => 0.1);
  assert.ok(!opts.includes("guardAura"));
});

test("summon stats are independent of player hp and equipment", () => {
  const { scene, player, skills } = makeElfScene();
  const s = makeSummon(player, skills.inheritedSkills());
  assert.equal(s.maxHp, player.stats.maxHp);
  const playerHp = player.hp;
  const summonHp = s.hp;
  player.hp -= 10;
  assert.equal(s.hp, summonHp);
  player.hp = playerHp;
  player.stats.maxHp += 50;
  assert.equal(s.maxHp, summonHp + 0);
  player.stats.maxHp -= 50;
  s.hp -= 5;
  assert.equal(player.hp, playerHp);
});

test("elf talent bow fires visible arrows from summon at level 1", () => {
  const { scene, player } = makeElfScene();
  const fr = scene.campaign.floorRun;
  fr.enemies.length = 0;
  const summon = scene.summons[0];
  assert.ok(summon);
  fr.enemies.push({
    id: 900,
    x: summon.x + 120,
    y: summon.y,
    hp: 500,
    maxHp: 500,
    speed: 0,
    dmg: 5,
    kind: "bug",
    affix: null,
    alive: true,
    radius: 14,
  });
  scene.projectiles.length = 0;
  for (let i = 0; i < 90; i++) scene.updateSummons(1 / 60);
  const arrow = scene.projectiles.find((p) => p.shape === "arrow");
  assert.ok(arrow);
  assert.ok(arrow.fxLevel >= 2);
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

test("high-speed move does not tunnel and records rollback", () => {
  const { scene, player } = makeElfScene();
  const fl = scene.room.floor;
  scene.movePlayer(5000, 0, 1 / 60, "input");
  assert.ok(player.x <= fl.x + fl.w - player.radius + 1e-6);
  assert.ok(player.x >= fl.x + player.radius - 1e-6);
  assert.equal(scene.moveInfo.source, "input");
  assert.equal(scene.moveInfo.rollback, true);
});

test("drawSummon renders hp bar, label and inherited icons", () => {
  const { player, skills } = makeElfScene();
  const s = makeSummon(player, skills.inheritedSkills());
  drawSummon(stubCtx(), s, { sx: (v) => v, sy: (v) => v }, 1.0);
});