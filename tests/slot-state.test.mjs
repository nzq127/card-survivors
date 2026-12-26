import test from "node:test";
import assert from "node:assert/strict";
import { SkillSystem } from "../src/systems/skills.js";
import { Player } from "../src/entities/player.js";
import { Game } from "../src/game.js";
import { Input } from "../src/core/input.js";
import { skillPanelLayout } from "../src/ui/skill-ui.js";
import { SKILLS } from "../src/data/skills.js";

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

const FILL_IDS = ["knife", "whip", "boots", "vigor", "edge", "magnet"];
const EXTRA_ID = "chain";

function makeGame(charId = "mage") {
  stubStore();
  const game = new Game();
  game.characterId = charId;
  game.resetRun();
  game.skills.setCharacter(charId);
  return game;
}

test("unequip nulls the slot; library click selects only; explicit equip refills", () => {
  const game = makeGame();
  const skills = game.skills;
  for (const id of FILL_IDS) skills.gainSkill(id);
  assert.equal(skills.equippedCount(), 6);
  skills.gainSkill(EXTRA_ID);
  assert.ok(skills.isUnlocked(EXTRA_ID));
  assert.equal(skills.equippedCount(), 6);
  const res = skills.unequip(2);
  assert.equal(res.status, "unequipped");
  assert.equal(skills.slots[2], null);
  assert.equal(skills.equippedCount(), 5);
  game.state = "skillPanel";
  const layout = skillPanelLayout(skills);
  const libIndex = skills.unlocked.indexOf(EXTRA_ID);
  assert.ok(libIndex >= 0);
  const chip = layout.library[libIndex];
  Input.pointer.clicked = true;
  Input.pointer.rightClicked = false;
  Input.pointer.x = chip.rect.x + 5;
  Input.pointer.y = chip.rect.y + 5;
  game.skillEquipSlot = -1;
  game.updateSkillPanel();
  assert.equal(game.skillLibSelected, libIndex);
  assert.equal(skills.slots[2], null);
  assert.equal(skills.equippedCount(), 5);
  const refill = skills.tryEquip(EXTRA_ID, -1);
  assert.equal(refill.status, "ok");
  assert.equal(refill.slotIndex, 2);
  assert.equal(skills.slots[2], EXTRA_ID);
  assert.equal(skills.equippedCount(), 6);
});

test("fill-unequip-equip cycles keep slot count and order clean", () => {
  const game = makeGame();
  const skills = game.skills;
  for (const id of FILL_IDS) skills.gainSkill(id);
  const swaps = ["chain", "slow", "lucky", "greedy", "boots"];
  for (let cycle = 0; cycle < 5; cycle++) {
    const out = skills.unequip(2);
    assert.equal(out.status, "unequipped");
    assert.equal(skills.slots[2], null);
    const refill = skills.tryEquip(swaps[cycle], -1);
    assert.equal(refill.status, "ok");
    assert.equal(refill.slotIndex, 2);
    assert.equal(skills.slots[2], swaps[cycle]);
    assert.equal(skills.equippedCount(), 6);
    assert.ok(skills.slots.every((id) => id !== null));
    assert.equal(skills.slots[0], FILL_IDS[0]);
  }
});

test("unequip clears buffs, timers and synergy; duplicate equip rejected", () => {
  const game = makeGame();
  const skills = game.skills;
  skills.gainSkill("arcaneOverload");
  skills.gainSkill("frostNova");
  assert.equal(skills.synergyActive.mage, 0);
  assert.ok(skills.activeEffects.arcaneOverload);
  skills.unequip(skills.slotIndexOf("arcaneOverload"));
  assert.equal(skills.synergyActive.mage, -1);
  assert.ok(!skills.activeEffects.arcaneOverload);
  assert.equal(game.player.stacks.arcane, 0);
  const dup = skills.tryEquip("frostNova", -1);
  assert.equal(dup.status, "reject");
  assert.equal(dup.reason, "duplicate");
});

test("library click auto-targets first empty slot; bad target never silent", () => {
  const game = makeGame();
  const skills = game.skills;
  skills.gainSkill("knife");
  skills.gainSkill("whip");
  skills.gainSkill("boots");
  skills.gainSkill("vigor");
  skills.gainSkill("edge");
  skills.gainSkill("magnet");
  skills.gainSkill("chain");
  const bad = skills.tryEquip("slow", 99);
  assert.equal(bad.status, "reject");
  assert.equal(bad.reason, "full");
  skills.unequip(0);
  const ok = skills.tryEquip("slow", 99);
  assert.equal(ok.status, "ok");
  assert.equal(ok.slotIndex, 0);
  assert.equal(skills.slots[0], "slow");
});

test("mirror persistence keeps save and logic in sync", () => {
  stubStore();
  const game = makeGame();
  const skills = game.skills;
  for (const id of FILL_IDS) skills.gainSkill(id);
  skills.unequip(3);
  const mirror = JSON.parse(globalThis.localStorage.getItem("cs.skillMirror"));
  assert.equal(mirror.charId, "mage");
  assert.equal(mirror.slots[3], null);
  assert.equal(mirror.slots[2], "boots");
});