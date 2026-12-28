import test from "node:test";
import assert from "node:assert/strict";
import { Input } from "../src/core/input.js";
import { TOUCH_CONFIG, VIEW_W, VIEW_H } from "../src/config.js";
import { Game } from "../src/game.js";
import { SKILLS } from "../src/data/skills.js";
import { skillPanelLayout, skillConfirmRects } from "../src/ui/skill-ui.js";
import { touchCardLayout, drawTouchKeyHint, drawPortraitGuide } from "../src/ui/touch-ui.js";
import { fxParticleCount, applyShake } from "../src/systems/fx.js";
import { t } from "../src/data/zh-CN.js";

const FILL_IDS = ["knife", "whip", "boots", "vigor", "edge", "magnet"];
const NON_EXCLUSIVE_IDS = SKILLS.filter((s) => !s.exclusive).map((s) => s.id);

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

function resetInput() {
  Input.flushFrame();
  Input.touch.joystick = null;
  Input.touch.drag = null;
  Input.touch.operateArmed = false;
  Input.touchActive = false;
  Input.pointer.x = 0;
  Input.pointer.y = 0;
  Input.pointer.down = false;
  Input.pointer.clicked = false;
  Input.pointer.rightClicked = false;
}

function makeGame(charId = "mage") {
  stubStore();
  const game = new Game();
  game.characterId = charId;
  game.resetRun();
  game.skills.setCharacter(charId);
  return game;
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

test("requirement 16: joystick drag produces normalized MoveInput with dead zone", () => {
  resetInput();
  Input.handleKeyDown("KeyD");
  const km = Input.updateMove();
  assert.equal(km.x, 1);
  assert.equal(km.y, 0);
  Input.handleKeyUp("KeyD");

  Input.touch.joystick = { id: 1, ox: 100, oy: 100, x: 104, y: 100 };
  let m = Input.updateMove();
  assert.equal(m.x, 0);
  assert.equal(m.y, 0);

  Input.touch.joystick = { id: 1, ox: 100, oy: 100, x: 160, y: 100 };
  m = Input.updateMove();
  assert.ok(Math.abs(m.x - 1) < 1e-9 && Math.abs(m.y) < 1e-9);

  Input.touch.joystick = { id: 1, ox: 0, oy: 0, x: 60, y: 60 };
  m = Input.updateMove();
  assert.ok(Math.abs(m.x - Math.SQRT1_2) < 1e-6 && Math.abs(m.y - Math.SQRT1_2) < 1e-6);

  Input.touch.joystick = { id: 1, ox: 0, oy: 0, x: 300, y: 0 };
  m = Input.updateMove();
  assert.ok(Math.abs(m.x - 1) < 1e-9 && Math.hypot(m.x, m.y) <= 1 + 1e-9);
  resetInput();
});

test("requirement 16/36: long-press removed; explicit touch button opens the same unequip confirm; mouse path unchanged", () => {
  resetInput();
  const game = makeGame();
  const skills = game.skills;
  for (const id of FILL_IDS) skills.gainSkill(id);
  game.state = "skillPanel";
  const layout = skillPanelLayout(skills, 0);
  Input.touchActive = true;
  // long-press removed: holding a drag never fires right-click
  Input.touch.drag = { id: 1, x: layout.slots[2].x + 10, y: layout.slots[2].y + 10, startX: layout.slots[2].x + 10, startY: layout.slots[2].y + 10, moved: false, consumed: false };
  Input.updateTouch(10);
  assert.equal(Input.pointer.rightClicked, false, "long-press removed");
  // explicit button opens the existing unequip confirm
  const btn = layout.slotButtons[2];
  Input.pointer.x = btn.x + 10;
  Input.pointer.y = btn.y + 10;
  Input.pointer.clicked = true;
  game.updateSkillPanel();
  assert.equal(game.skillUnequip, 2);
  const btns = skillConfirmRects();
  Input.pointer.x = btns.yes.x + 10;
  Input.pointer.y = btns.yes.y + 10;
  Input.pointer.clicked = true;
  game.updateSkillPanel();
  assert.equal(game.skillUnequip, null);
  assert.equal(skills.slots[2], null);
  assert.equal(game.skillEquipSlot, -1);
  assert.equal(game.skillLibSelected, -1);

  resetInput();
  const game2 = makeGame();
  for (const id of FILL_IDS) game2.skills.gainSkill(id);
  game2.state = "skillPanel";
  const layout2 = skillPanelLayout(game2.skills, 0);
  Input.pointer.x = layout2.slots[2].x + 10;
  Input.pointer.y = layout2.slots[2].y + 10;
  Input.pointer.rightClicked = true;
  game2.updateSkillPanel();
  assert.equal(game2.skillUnequip, 2);
  const btns2 = skillConfirmRects();
  Input.pointer.x = btns2.yes.x + 10;
  Input.pointer.y = btns2.yes.y + 10;
  Input.pointer.clicked = true;
  game2.updateSkillPanel();
  assert.equal(game2.skills.slots[2], null);
  resetInput();
});

test("requirement 16: touch tap opens the detail card; a single tap neither equips nor upgrades", () => {
  resetInput();
  const game = makeGame();
  const skills = game.skills;
  for (const id of FILL_IDS) skills.gainSkill(id);
  skills.gainSkill("chain");
  game.state = "skillPanel";
  Input.touchActive = true;
  const layout = skillPanelLayout(skills, 0);
  const libIndex = layout.library.findIndex((c) => c.skillId === "chain");
  assert.ok(libIndex >= 0);
  const chip = layout.library[libIndex];
  Input.pointer.x = chip.rect.x + 5;
  Input.pointer.y = chip.rect.y + 5;
  Input.pointer.clicked = true;
  game.updateSkillPanel();
  assert.ok(game.touchCard);
  assert.equal(game.touchCard.kind, "skill");
  assert.equal(game.touchCard.skillId, "chain");
  assert.equal(game.touchCard.libIndex, libIndex);
  assert.ok(!skills.isEquipped("chain"));
  assert.equal(skills.levelOf("chain"), 1);

  skills.unequip(2);
  const cardLayout = touchCardLayout(game.touchCard);
  const equipBtn = cardLayout.buttons.find((b) => b.id === "equip");
  assert.ok(equipBtn);
  Input.pointer.x = equipBtn.rect.x + 10;
  Input.pointer.y = equipBtn.rect.y + 10;
  Input.pointer.clicked = true;
  game.updateTouchCard();
  assert.equal(game.touchCard, null);
  assert.equal(skills.slots[2], "chain");
  assert.equal(game.lastEquipAttempt.reason, null);
  resetInput();
});

test("requirement 16: library swipe scrolls without losing items", () => {
  resetInput();
  const game = makeGame();
  const skills = game.skills;
  for (const id of NON_EXCLUSIVE_IDS.slice(0, 14)) skills.gainSkill(id);
  game.state = "skillPanel";
  Input.touchActive = true;
  const layout = skillPanelLayout(skills, 0);
  assert.ok(layout.maxScroll > 0);
  const unlockedBefore = skills.unlocked.length;
  const vp = layout.libViewport;
  Input.touch.drag = {
    id: 1,
    x: vp.x + 100,
    y: vp.y + 200,
    startX: vp.x + 100,
    startY: vp.y + 200,
    held: 0,
    moved: true,
    fired: false,
    consumed: false,
  };
  Input.touch.drag.y = vp.y + 100;
  game.updateSkillPanel();
  assert.equal(game.libScroll, layout.maxScroll);
  assert.equal(Input.touch.drag.consumed, true);
  assert.equal(skills.unlocked.length, unlockedBefore);
  assert.equal(skills.equippedCount(), 6);
  resetInput();
});

test("requirement 16: joystick still works while a detail card is open", () => {
  resetInput();
  const game = makeGame();
  game.state = "skillPanel";
  game.openTouchCard({ kind: "skill", skillId: "chain", libIndex: 0 });
  assert.ok(game.touchCard);
  Input.touchActive = true;
  Input.touch.joystick = { id: 1, ox: 100, oy: 400, x: 160, y: 400 };
  const m = Input.updateMove();
  assert.ok(m.x > 0.9 && Math.abs(m.y) < 1e-6);
  Input.touch.joystick = null;
  game.update(1 / 60);
  assert.ok(game.touchCard);
  Input.pointer.x = 10;
  Input.pointer.y = 10;
  Input.pointer.clicked = true;
  game.update(1 / 60);
  assert.equal(game.touchCard, null);
  resetInput();
});

test("requirement 9/10: safe insets shift touch buttons; render and guide/hint do not throw", () => {
  resetInput();
  const game = makeGame();
  game.startDungeon();
  Input.touchActive = true;
  Input.applySafeInsets({ left: 44, right: 20, top: 0, bottom: 34 });
  const confirm = Input.touchButtonRects.confirm;
  assert.equal(confirm.x, VIEW_W - 151);
  assert.equal(confirm.y, VIEW_H - 138);
  const skillPanel = Input.touchButtonRects.skillPanel;
  assert.equal(skillPanel.x, VIEW_W - 168);
  for (const name of ["confirm", "cancel", "operate", "activeSkill", "skillPanel", "pause"]) {
    const b = Input.touchButtonRects[name];
    assert.ok(b.w >= 44 && b.h >= 44, `${name} button >= 44px`);
  }
  const ctx = stubCtx();
  game.update(1 / 60);
  game.render(ctx);
  drawTouchKeyHint(ctx);
  drawPortraitGuide(ctx, game);
  assert.notEqual(t("guide.title"), "guide.title");
  assert.notEqual(t("hint.gotIt"), "hint.gotIt");
  Input.applySafeInsets(null);
  game.update(1 / 60);
  game.render(ctx);
  assert.equal(Input.touchButtonRects.confirm.x, VIEW_W - 131);
  resetInput();
});

test("requirement 11: touch mode degrades particles and shake without disabling feedback", () => {
  resetInput();
  assert.equal(fxParticleCount(20), 20);
  Input.touchActive = true;
  assert.equal(fxParticleCount(20), Math.round(20 * TOUCH_CONFIG.touchFx.particleScale));
  const g = { shake: 0, shakeMag: 0 };
  applyShake(g, { shake: 6 });
  assert.ok(Math.abs(g.shakeMag - 6 * TOUCH_CONFIG.touchFx.shakeScale) < 1e-9);
  Input.touchActive = false;
  applyShake(g, { shake: 6 });
  assert.equal(g.shakeMag, 6);
  resetInput();
});

test("requirement 3/4: touch buttons route to existing channels; finishDrag tap semantics", () => {
  resetInput();
  const rects = Input.touchButtonRects;
  assert.ok(rects.confirm && rects.cancel && rects.operate && rects.activeSkill && rects.skillPanel && rects.pause);
  Input.handleTouchButton(rects.operate.x + 5, rects.operate.y + 5);
  assert.equal(Input.touch.operateArmed, true);
  Input.handleTouchButton(rects.operate.x + 5, rects.operate.y + 5);
  assert.equal(Input.touch.operateArmed, false);
  Input.handleTouchButton(rects.skillPanel.x + 5, rects.skillPanel.y + 5);
  assert.equal(Input.consumeSkillPanel(), true);
  Input.handleTouchButton(rects.pause.x + 5, rects.pause.y + 5);
  assert.equal(Input.consumeCancel(), true);
  Input.handleTouchButton(rects.activeSkill.x + 5, rects.activeSkill.y + 5);
  assert.equal(Input.pointer.rightClicked, true);
  assert.equal(Input.pointer.x, rects.activeSkill.x + 5);
  Input.pointer.rightClicked = false;
  Input.flushFrame();

  Input.touch.drag = { id: 7, x: 600, y: 300, startX: 600, startY: 300, held: 0.1, moved: false, fired: false, consumed: false };
  Input.finishDrag(7);
  assert.equal(Input.pointer.clicked, true);
  assert.equal(Input.pointer.x, 600);
  assert.equal(Input.touch.drag, null);
  Input.flushFrame();

  Input.touch.drag = { id: 8, x: 700, y: 300, startX: 700, startY: 300, held: 0.1, moved: false, fired: false, consumed: false };
  Input.touch.operateArmed = true;
  Input.finishDrag(8);
  assert.equal(Input.pointer.rightClicked, true);
  assert.equal(Input.pointer.clicked, false);
  assert.equal(Input.touch.operateArmed, false);
  Input.flushFrame();

  Input.touch.drag = { id: 9, x: 800, y: 400, startX: 800, startY: 300, held: 0.1, moved: true, fired: false, consumed: false };
  Input.finishDrag(9);
  assert.equal(Input.pointer.clicked, false);
  assert.equal(Input.pointer.rightClicked, false);
  Input.flushFrame();

  Input.touch.drag = { id: 10, x: 900, y: 300, startX: 900, startY: 300, moved: false, consumed: true };
  Input.finishDrag(10);
  assert.equal(Input.pointer.clicked, false);
  Input.flushFrame();
  resetInput();
});