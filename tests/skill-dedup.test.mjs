import test from "node:test";
import assert from "node:assert/strict";
import { SKILLS, skillById } from "../src/data/skills.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Player } from "../src/entities/player.js";
import { t } from "../src/data/zh-CN.js";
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

test("skill library holds a single record per display name", () => {
  const byName = new Map();
  for (const sk of SKILLS) {
    const name = t(`skill.${sk.id}.name`);
    if (name === `skill.${sk.id}.name`) continue;
    assert.ok(!byName.has(name), `duplicate display name: ${name}`);
    byName.set(name, sk.id);
  }
  assert.equal(SKILLS.filter((s) => s.id === "guardAura").length, 1);
  assert.equal(SKILLS.filter((s) => s.id === "aura").length, 0);
});

test("upgrading to level 3 keeps a single library entry", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.gainSkill("guardAura");
  skills.gainSkill("guardAura");
  skills.gainSkill("guardAura");
  assert.equal(skills.levelOf("guardAura"), 3);
  assert.equal(skills.unlocked.filter((id) => id === "guardAura").length, 1);
  assert.equal(skills.slots.filter((id) => id === "guardAura").length, 1);
  assert.equal(SKILLS.filter((s) => s.id === "guardAura").length, 1);
});

test("legacy duplicate aura entries merge into guardAura keeping slots and levels", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.slots[0] = "aura";
  skills.slots[2] = "guardAura";
  skills.levels["aura"] = 2;
  skills.levels["guardAura"] = 1;
  skills.unlocked = ["aura", "guardAura"];
  assert.equal(skills.migrateDuplicates(), true);
  assert.equal(skills.slots[0], "guardAura");
  assert.equal(skills.slots[2], null);
  assert.equal(skills.levelOf("guardAura"), 2);
  assert.equal(skills.unlocked.filter((id) => id === "guardAura").length, 1);
  assert.equal(skills.unlocked.includes("aura"), false);
  assert.equal(skills.migrationNotice, true);
});

test("legacy aura-only slot migrates in place", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.slots[1] = "aura";
  skills.levels["aura"] = 3;
  assert.equal(skills.migrateDuplicates(), true);
  assert.equal(skills.slots[1], "guardAura");
  assert.equal(skills.levelOf("guardAura"), 3);
});

test("old save duplicate skill data is cleaned on startup with notice", () => {
  stubStore();
  globalThis.localStorage.setItem("cs.skillSlots", "[\"aura\",\"aura\"]");
  const game = new Game();
  assert.equal(game.skillMigrationNotice, true);
  assert.equal(globalThis.localStorage.getItem("cs.skillSlots"), null);
  assert.notEqual(t("skill.mergedNotice"), "skill.mergedNotice");
});