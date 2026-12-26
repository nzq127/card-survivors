import test from "node:test";
import assert from "node:assert/strict";
import { ROLE_POOLS, CHARACTER_SKILL_CONFIG } from "../src/config.js";
import { SKILLS, skillById } from "../src/data/skills.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Player } from "../src/entities/player.js";
import { Game } from "../src/game.js";

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

test("role pools do not cross-contaminate and boss pool is exclusive", () => {
  stubStore();
  for (const char of ["mage", "warrior", "elf"]) {
    const player = new Player();
    const skills = new SkillSystem(player);
    skills.setCharacter(char);
    const allowed = new Set([...ROLE_POOLS[char === "mage" ? "mage" : char === "warrior" ? "melee" : "nature"], ...ROLE_POOLS.general]);
    for (let i = 0; i < 40; i++) {
      const opts = skills.drawOptions(() => i / 40);
      for (const id of opts) {
        assert.ok(allowed.has(id), `${char} drew cross-pool skill ${id}`);
        assert.ok(!ROLE_POOLS.boss.includes(id));
      }
    }
    const bossOpts = skills.drawOptions(() => 0.1, { bossPool: true });
    assert.equal(bossOpts.length, 3);
    for (const id of bossOpts) assert.ok(ROLE_POOLS.boss.includes(id));
  }
});

test("new skills upgrade to level 3 with real effect changes", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.setCharacter("mage");
  skills.gainSkill("arcaneOverload");
  skills.gainSkill("arcaneOverload");
  skills.gainSkill("arcaneOverload");
  assert.equal(skills.levelOf("arcaneOverload"), 3);
  assert.equal(skills.activeEffects.arcaneOverload.stacks, 3);
  assert.equal(skillById("arcaneOverload").levels[2].aoeDamage, 42);
  skills.gainSkill("frostNova");
  skills.gainSkill("frostNova");
  skills.gainSkill("frostNova");
  assert.equal(skills.activeEffects.frostNova.tick, 4);
});

test("pool synergy activates at 2 and 4 and deactivates on unequip", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.setCharacter("mage");
  skills.gainSkill("arcaneOverload");
  skills.gainSkill("frostNova");
  assert.equal(skills.synergyActive.mage, 0);
  assert.ok(skills.player.skillStats.dmgPct >= 8);
  skills.gainSkill("manaSiphon");
  skills.gainSkill("chainAmplify");
  assert.equal(skills.synergyActive.mage, 1);
  assert.ok(skills.player.skillStats.dmgPct >= 15);
  assert.ok(skills.player.skillStats.critRate >= 0.05);
  skills.unequip(skills.slotIndexOf("chainAmplify"));
  assert.equal(skills.synergyActive.mage, 0);
  assert.ok(skills.player.skillStats.dmgPct >= 8 && skills.player.skillStats.dmgPct < 15);
  assert.ok(!skills.player.skillStats.critRate);
});

test("boss-exclusive skills only appear in post-boss draws", () => {
  stubStore();
  const game = new Game();
  game.characterId = "mage";
  game.resetRun();
  game.skills.setCharacter("mage");
  game.openBossCardSelect();
  assert.equal(game.bossCardPool, true);
  assert.equal(game.skills.options.length, 3);
  for (const id of game.skills.options) assert.ok(ROLE_POOLS.boss.includes(id));
  game.bossCardPool = false;
  const normal = game.skills.drawOptions(() => 0.2);
  for (const id of normal) assert.ok(!ROLE_POOLS.boss.includes(id));
});

test("all new skill ids exist with Chinese text and pools", () => {
  const expected = [
    ...ROLE_POOLS.mage,
    ...ROLE_POOLS.melee,
    ...ROLE_POOLS.nature,
    ...ROLE_POOLS.boss,
    "hunterInstinct",
    "spareMagazine",
    "scholarNotes",
  ];
  for (const id of expected) {
    const sk = skillById(id);
    assert.ok(sk, `missing skill ${id}`);
    assert.ok(sk.rolePool, `missing rolePool ${id}`);
    assert.notEqual(t(`skill.${id}.name`), `skill.${id}.name`);
    for (const lv of [1, 2, 3]) {
      assert.notEqual(t(`skill.${id}.levels.${lv}`), `skill.${id}.levels.${lv}`);
    }
  }
});

import { t } from "../src/data/zh-CN.js";