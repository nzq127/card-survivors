import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Input } from "../src/core/input.js";
import { TOUCH_CONFIG, VIEW_W, VIEW_H } from "../src/config.js";
import { Game } from "../src/game.js";
import { EQUIPMENT } from "../src/data/equipment.js";
import { confirmRects, equipPanelLayout } from "../src/ui/equipment-ui.js";
import { skillBarLayout, skillPanelLayout, skillConfirmRects } from "../src/ui/skill-ui.js";
import { equipPanelButtonRect, equipPanelButtonHitRect } from "../src/ui/hud.js";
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

function resetInput() {
  Input.flushFrame();
  Input.touch.joystick = null;
  Input.touch.drag = null;
  Input.touch.operateArmed = false;
  Input.touch.pressed = null;
  Input.touchQueue.length = 0;
  Input.touchActive = false;
  Input.touchBlocked = false;
  Input.zoneProbe = null;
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

function makeDungeonGame(charId = "mage") {
  const game = makeGame(charId);
  game.startDungeon();
  return game;
}

function fakeTouch() {
  const handlers = {};
  const canvas = { addEventListener: (ev, fn) => { handlers[ev] = fn; } };
  Input.attachTouch(canvas);
  return handlers;
}

// kill via campaign (does not mark combat state)
function clearFloor(scene) {
  const fr = scene.campaign.floorRun;
  let guard = 0;
  while (fr && fr.state === "fighting" && guard++ < 500) {
    const alive = fr.enemies.find((e) => e.alive);
    if (!alive) break;
    scene.campaign.killEnemy(alive.id);
  }
  return fr && fr.state === "cleared";
}

test("req37: event queue accumulates without loss; pointercancel zeroes immediately; dual pointerIds stay independent; third finger does not interfere", () => {
  stubStore();
  const game = makeGame();
  game.startDungeon();
  resetInput();
  Input.touchActive = true;
  const handlers = fakeTouch();
  const savedWindow = globalThis.window;
  globalThis.window = { innerWidth: VIEW_W, innerHeight: VIEW_H };
  try {
    // two fingers' start + move in the same frame: all queued, all consumed once per frame
    handlers.touchstart({ changedTouches: [{ identifier: 1, clientX: 200, clientY: 600 }], preventDefault() {} });
    handlers.touchstart({ changedTouches: [{ identifier: 2, clientX: 900, clientY: 300 }], preventDefault() {} });
    handlers.touchmove({ changedTouches: [{ identifier: 1, clientX: 260, clientY: 600 }], preventDefault() {} });
    assert.equal(Input.touchQueue.length, 3, "events accumulate in the queue");
    Input.updateTouch(1 / 60);
    assert.equal(Input.touchQueue.length, 0, "queue consumed once per frame");
    assert.ok(Input.touch.joystick && Input.touch.joystick.id === 1, "finger 1 owns the joystick");
    assert.ok(Input.touch.drag && Input.touch.drag.id === 2, "finger 2 owns an independent drag");
    assert.equal(Input.touch.joystick.x, 260, "pointermove updates the joystick vector in real time");

    // pointercancel (incoming call / system gesture) zeroes immediately without affecting the other finger
    handlers.touchcancel({ changedTouches: [{ identifier: 1 }], preventDefault() {} });
    assert.equal(Input.touch.joystick, null, "pointercancel zeroes the joystick immediately");
    assert.ok(Input.touch.drag && Input.touch.drag.id === 2, "cancel does not affect the other finger");

    // touchend -> finishDrag tap semantics
    handlers.touchend({ changedTouches: [{ identifier: 2 }], preventDefault() {} });
    assert.equal(Input.touch.drag, null);
    assert.equal(Input.pointer.clicked, true, "release tap clicks");
    Input.flushFrame();

    // joystick and button hold independent pointerIds: no preemption, no mutual cancel
    resetInput();
    Input.touchActive = true;
    handlers.touchstart({ changedTouches: [{ identifier: 3, clientX: 200, clientY: 600 }], preventDefault() {} });
    Input.updateTouch(1 / 60);
    assert.ok(Input.touch.joystick && Input.touch.joystick.id === 3);
    const hit = Input.touchHitRects.confirm;
    handlers.touchstart({ changedTouches: [{ identifier: 4, clientX: hit.x + hit.w / 2, clientY: hit.y + hit.h / 2 }], preventDefault() {} });
    Input.updateTouch(1 / 60);
    assert.ok(Input.touch.joystick && Input.touch.joystick.id === 3, "button press does not preempt the joystick");
    assert.equal(Input.consumeConfirm(), true, "button fires independently");
    handlers.touchend({ changedTouches: [{ identifier: 4 }], preventDefault() {} });
    assert.ok(Input.touch.joystick && Input.touch.joystick.id === 3, "button release does not cancel the joystick");

    // third finger in the joystick zone does not hijack the existing joystick
    handlers.touchstart({ changedTouches: [{ identifier: 5, clientX: 220, clientY: 620 }], preventDefault() {} });
    Input.updateTouch(1 / 60);
    assert.equal(Input.touch.joystick.id, 3, "third finger in joystick zone does not hijack");
    handlers.touchend({ changedTouches: [{ identifier: 3 }], preventDefault() {} });
    handlers.touchend({ changedTouches: [{ identifier: 5 }], preventDefault() {} });
  } finally {
    globalThis.window = savedWindow;
    resetInput();
  }
});

test("req37/23: hit rects recompute on resize/safe insets and match visible rects (cover, >=56, visible >=44)", () => {
  resetInput();
  Input.touchActive = true;
  Input.applySafeInsets({ top: 20, right: 10, left: 5, bottom: 8 });
  for (const name of Object.keys(Input.touchButtonRects)) {
    const v = Input.touchButtonRects[name];
    const h = Input.touchHitRects[name];
    assert.ok(v.w >= 44 && v.h >= 44, `${name} visible >= 44`);
    assert.ok(h.w >= 56 && h.h >= 56, `${name} hit >= 56`);
    assert.ok(h.x <= v.x && h.y <= v.y && h.x + h.w >= v.x + v.w && h.y + h.h >= v.y + v.h, `${name} hit covers visible`);
    assert.equal(h.x, v.x - TOUCH_CONFIG.hitPad, `${name} hit x = visible - pad`);
    assert.equal(h.y, v.y - TOUCH_CONFIG.hitPad, `${name} hit y = visible - pad`);
  }
  // equipment button hit expansion
  const ev = equipPanelButtonRect();
  const eh = equipPanelButtonHitRect();
  assert.ok(eh.w >= 56 && eh.h >= 56);
  assert.ok(eh.x <= ev.x && eh.y <= ev.y && eh.x + eh.w >= ev.x + ev.w && eh.y + eh.h >= ev.y + ev.h);
  Input.applySafeInsets(null);
  resetInput();
});

test("req36: joystick still works while a detail card is open; long-press fully removed", () => {
  stubStore();
  const game = makeGame();
  game.startDungeon();
  resetInput();
  Input.touchActive = true;
  const handlers = fakeTouch();
  const savedWindow = globalThis.window;
  globalThis.window = { innerWidth: VIEW_W, innerHeight: VIEW_H };
  try {
    game.openTouchCard({ kind: "equipment", equipmentId: EQUIPMENT.find((e) => !e.roleOnly).id, source: "bar" });
    handlers.touchstart({ changedTouches: [{ identifier: 1, clientX: 200, clientY: 600 }], preventDefault() {} });
    Input.updateTouch(1 / 60);
    assert.ok(Input.touch.joystick, "joystick usable while the detail card is open");
    game.closeTouchCard();
    handlers.touchend({ changedTouches: [{ identifier: 1 }], preventDefault() {} });

    // long-press fully removed: holding a drag of any duration never fires right-click
    resetInput();
    Input.touchActive = true;
    Input.touch.drag = { id: 1, x: 100, y: 600, startX: 100, startY: 600, moved: false, consumed: false };
    Input.updateTouch(60);
    assert.equal(Input.pointer.rightClicked, false, "held drag never fires right-click");
    assert.ok(Input.touch.drag, "drag persists until release (no long-press timer)");
  } finally {
    globalThis.window = savedWindow;
    resetInput();
  }
});

test("req36: the four explicit touch buttons route to the existing confirm dialogs with unchanged effects", () => {
  const GENERAL = EQUIPMENT.find((e) => !e.roleOnly);
  // 1) skill-bar button opens the existing unequip confirm, then confirms
  resetInput();
  const game = makeGame();
  game.state = "playing";
  game.skills.gainSkill("knife");
  game.skills.tryEquip("knife", 0);
  Input.touchActive = true;
  const bar = skillBarLayout();
  const btn = bar.slotButtons[0];
  Input.pointer.x = btn.x + 5;
  Input.pointer.y = btn.y + 5;
  Input.pointer.clicked = true;
  game.handleSkillInput();
  assert.equal(game.skillUnequip, 0, "skill-bar button opens the existing unequip confirm");
  const dlg = skillConfirmRects();
  Input.pointer.x = dlg.yes.x + 5;
  Input.pointer.y = dlg.yes.y + 5;
  Input.pointer.clicked = true;
  game.handleSkillInput();
  assert.equal(game.skills.slots[0], null, "confirm unequips (same effect as the mouse path)");

  // 2) equipment panel delete button opens the existing drop confirm, then confirms
  resetInput();
  const dgame = makeDungeonGame();
  const scene = dgame.scene;
  assert.ok(clearFloor(scene));
  scene.update(1 / 60);
  const field = scene.campaign.floorRun.drops;
  field.drops.length = 0;
  field.add({ kind: "equipment", equipmentId: GENERAL.id, x: scene.player.x + 5, y: scene.player.y + 5 });
  scene.update(1 / 60);
  assert.ok(scene.pickupConfirm);
  Input.pointer.x = confirmRects.yes.x + 5;
  Input.pointer.y = confirmRects.yes.y + 5;
  Input.pointer.clicked = true;
  scene.update(1 / 60);
  assert.ok(scene.campaign.equipment.items.includes(GENERAL.id), "gear equipped via pickup panel");
  dgame.state = "equipPanel";
  Input.touchActive = true;
  const layout = equipPanelLayout(scene.manager);
  const del = layout.deleteButtons[0];
  Input.pointer.x = del.x + 5;
  Input.pointer.y = del.y + 5;
  Input.pointer.clicked = true;
  dgame.updateEquipPanel();
  assert.equal(dgame.equipPanelConfirm, GENERAL.id, "panel delete opens the existing drop confirm");
  Input.pointer.x = confirmRects.yes.x + 5;
  Input.pointer.y = confirmRects.yes.y + 5;
  Input.pointer.clicked = true;
  dgame.updateEquipPanel();
  assert.equal(dgame.equipPanelConfirm, null);
  assert.ok(!scene.campaign.equipment.items.includes(GENERAL.id), "confirm drops the gear (same effect as the mouse path)");

  // 3) ground gear abandon uses the pickup panel's existing abandon button (instant tap)
  resetInput();
  const g3 = makeDungeonGame();
  const s3 = g3.scene;
  assert.ok(clearFloor(s3));
  s3.update(1 / 60);
  const f3 = s3.campaign.floorRun.drops;
  f3.drops.length = 0;
  f3.add({ kind: "equipment", equipmentId: GENERAL.id, x: s3.player.x + 5, y: s3.player.y + 5 });
  s3.update(1 / 60);
  assert.ok(s3.pickupConfirm, "ground gear opens the pickup panel");
  Input.pointer.x = confirmRects.no.x + 5;
  Input.pointer.y = confirmRects.no.y + 5;
  Input.pointer.clicked = true;
  s3.update(1 / 60);
  assert.equal(s3.pickupConfirm, null);
  assert.equal(f3.drops.length, 0, "abandon collects the drop");
  assert.ok(s3.floaters.some((fl) => fl.text === t("equipment.abandoned")), "abandon floater unchanged");

  // 4) active skill fires on a single click of the skill button (right-click channel)
  resetInput();
  const g4 = makeGame();
  g4.state = "playing";
  Input.touchActive = true;
  const act = Input.touchHitRects.activeSkill;
  Input.handleTouchButton(act.x + act.w / 2, act.y + act.h / 2, 9);
  assert.equal(Input.pointer.rightClicked, true, "skill button single-click routes to the fire channel");
  g4.handleSkillInput();
  assert.ok(g4.floaters.some((fl) => fl.text === t("char.noTarget")) || g4.player.charSkillCd > 0, "active skill fires on single click");
});

test("req36: the active-skill label is renamed to skill everywhere in the copy table", () => {
  assert.equal(t("touch.activeLabel"), "\u6280\u80fd");
  assert.equal(t("skill.activeTitle"), "\u6280\u80fd");
  assert.ok(t("hud.activeCd", { s: 3 }).includes("\u6280\u80fd\u51b7\u5374"));
  assert.ok(t("hint.active").includes("\u6280\u80fd"));
  assert.equal(t("touch.operateLabel"), "\u53f3\u952e");
  assert.ok(!t("hint.operate").includes("\u957f\u6309=\u53f3\u952e") && !t("hint.operate").includes("400ms"), "key hint uses tap semantics");
  const src = readFileSync(new URL("../src/data/zh-CN.js", import.meta.url), "utf8");
  assert.ok(!src.includes("\u4e3b\u52a8"), "no legacy active-skill wording remains in the copy table");
});