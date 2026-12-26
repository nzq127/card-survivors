import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game.js";
import { Input } from "../src/core/input.js";
import { skillSlots, skillConfirmRects, skillConfirmDialogRect } from "../src/ui/skill-ui.js";
import { t } from "../src/data/zh-CN.js";

globalThis.localStorage = {
  store: new Map(),
  getItem(k) {
    return this.store.has(k) ? this.store.get(k) : null;
  },
  setItem(k, v) {
    this.store.set(k, String(v));
  },
};
globalThis.window = {
  innerWidth: 1280,
  innerHeight: 720,
  addEventListener() {},
};

function makePlayingGame() {
  const game = new Game();
  game.startRun();
  return game;
}

function equipToMax(game, skillId) {
  game.skills.gainSkill(skillId);
  while (game.skills.levelOf(skillId) < 3) game.skills.gainSkill(skillId);
  return game.skills.slotIndexOf(skillId);
}

function rightClickSlot(game, index) {
  const rects = skillSlots();
  const r = rects[index];
  Input.pointer.x = r.x + r.w / 2;
  Input.pointer.y = r.y + r.h / 2;
  Input.pointer.rightClicked = true;
  game.update(1 / 60);
}

test("max-level slot right-click opens confirm and it does not auto-close", () => {
  const game = makePlayingGame();
  const idx = equipToMax(game, "knife");
  assert.equal(game.skills.levelOf("knife"), 3);
  rightClickSlot(game, idx);
  assert.equal(game.skillUnequip, idx);
  const elapsedBefore = game.elapsed;
  for (let i = 0; i < 30; i++) game.update(1 / 60);
  assert.equal(game.skillUnequip, idx);
  assert.equal(game.skills.slots[idx], "knife");
  assert.equal(game.elapsed, elapsedBefore);
});

test("confirm click removes the skill, keeps unlock and level, fires floater", () => {
  const game = makePlayingGame();
  const idx = equipToMax(game, "knife");
  rightClickSlot(game, idx);
  const btns = skillConfirmRects();
  Input.pointer.x = btns.yes.x + 10;
  Input.pointer.y = btns.yes.y + 10;
  Input.pointer.clicked = true;
  game.update(1 / 60);
  assert.equal(game.skillUnequip, null);
  assert.equal(game.skills.slots[idx], null);
  assert.ok(game.skills.isUnlocked("knife"));
  assert.equal(game.skills.levelOf("knife"), 3);
  assert.ok(!game.player.weapons.some((w) => w.def.id === "knife"));
  const last = game.floaters[game.floaters.length - 1];
  assert.equal(last.text, t("skill.unequipped", { name: t("skill.knife.name") }));
});

test("cancel click changes nothing and shows the cancelled floater", () => {
  const game = makePlayingGame();
  const idx = equipToMax(game, "knife");
  rightClickSlot(game, idx);
  const btns = skillConfirmRects();
  Input.pointer.x = btns.no.x + 10;
  Input.pointer.y = btns.no.y + 10;
  Input.pointer.clicked = true;
  game.update(1 / 60);
  assert.equal(game.skillUnequip, null);
  assert.equal(game.skills.slots[idx], "knife");
  assert.equal(game.skills.levelOf("knife"), 3);
  const last = game.floaters[game.floaters.length - 1];
  assert.equal(last.text, t("skill.cancelled"));
});

test("Enter confirms and Esc cancels the open panel", () => {
  const game = makePlayingGame();
  const idx = equipToMax(game, "knife");
  rightClickSlot(game, idx);
  Input.handleKeyDown("Escape");
  game.update(1 / 60);
  assert.equal(game.skillUnequip, null);
  assert.equal(game.skills.slots[idx], "knife");
  rightClickSlot(game, idx);
  Input.handleKeyDown("Enter");
  game.update(1 / 60);
  assert.equal(game.skillUnequip, null);
  assert.equal(game.skills.slots[idx], null);
  assert.ok(game.skills.isUnlocked("knife"));
});

test("Delete/D opens the same confirm for the selected slot", () => {
  const game = makePlayingGame();
  const idx = equipToMax(game, "knife");
  game.skillSelectedIndex = idx;
  Input.handleKeyDown("KeyD");
  game.update(1 / 60);
  assert.equal(game.skillUnequip, idx);
  Input.handleKeyDown("Enter");
  game.update(1 / 60);
  assert.equal(game.skillUnequip, null);
  assert.equal(game.skills.slots[idx], null);
});

test("empty slot right-click opens nothing and does not throw", () => {
  const game = makePlayingGame();
  equipToMax(game, "knife");
  const rects = skillSlots();
  const r = rects[1];
  Input.pointer.x = r.x + r.w / 2;
  Input.pointer.y = r.y + r.h / 2;
  Input.pointer.rightClicked = true;
  assert.doesNotThrow(() => game.update(1 / 60));
  assert.equal(game.skillUnequip, null);
  for (let i = 0; i < 5; i++) game.update(1 / 60);
  assert.equal(game.skillUnequip, null);
});

test("hover-out after entering the panel cancels it", () => {
  const game = makePlayingGame();
  const idx = equipToMax(game, "knife");
  rightClickSlot(game, idx);
  const dlg = skillConfirmDialogRect();
  Input.pointer.x = dlg.x + 20;
  Input.pointer.y = dlg.y + 20;
  game.update(1 / 60);
  assert.equal(game.skillUnequip, idx);
  Input.pointer.x = 5;
  Input.pointer.y = 5;
  game.update(1 / 60);
  assert.equal(game.skillUnequip, null);
  assert.equal(game.skills.slots[idx], "knife");
});

test("dungeon: world frozen while confirm open; confirm unequips", () => {
  const game = new Game();
  game.startDungeon();
  const idx = equipToMax(game, "knife");
  rightClickSlot(game, idx);
  assert.equal(game.skillUnequip, idx);
  const elapsedBefore = game.scene.campaign.elapsed;
  const hpBefore = game.scene.campaign.playerHp;
  for (let i = 0; i < 30; i++) game.update(1 / 60);
  assert.equal(game.scene.campaign.elapsed, elapsedBefore);
  assert.equal(game.scene.campaign.playerHp, hpBefore);
  assert.equal(game.skillUnequip, idx);
  const btns = skillConfirmRects();
  Input.pointer.x = btns.yes.x + 10;
  Input.pointer.y = btns.yes.y + 10;
  Input.pointer.clicked = true;
  game.update(1 / 60);
  assert.equal(game.skills.slots[idx], null);
  assert.ok(game.skills.isUnlocked("knife"));
  assert.equal(game.skillUnequip, null);
});