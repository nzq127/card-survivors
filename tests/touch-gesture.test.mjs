import test from "node:test";
import assert from "node:assert/strict";
import { Input } from "../src/core/input.js";
import { TOUCH_CONFIG, VIEW_W, VIEW_H } from "../src/config.js";
import { Game } from "../src/game.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { chestOptionLayout, shopPanelLayout } from "../src/ui/equipment-ui.js";
import { touchCardLayout } from "../src/ui/touch-ui.js";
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
  stubStore();
  const game = new Game();
  game.characterId = charId;
  game.resetRun();
  game.skills.setCharacter(charId);
  game.startDungeon();
  return game;
}

function clearFloor(scene) {
  const fr = scene.campaign.floorRun;
  let guard = 0;
  while (fr && fr.state === "fighting" && guard++ < 500) {
    const alive = fr.enemies.find((e) => e.alive);
    if (!alive) break;
    scene.damageEnemyRecord(alive, 999999, false);
  }
  return fr && fr.state === "cleared";
}

function fakeTouch() {
  const handlers = {};
  const canvas = { addEventListener: (ev, fn) => { handlers[ev] = fn; } };
  Input.attachTouch(canvas);
  return handlers;
}

test("requirement 15: HUD buttons fire on pointerdown with no delay; hit==visible >=44; resize-consistent; no gesture; 10 rapid clicks all succeed", () => {
  resetInput();
  const game = makeGame();
  game.startDungeon();
  Input.touchActive = true;
  const handlers = fakeTouch();
  const savedWindow = globalThis.window;
  globalThis.window = { innerWidth: VIEW_W, innerHeight: VIEW_H };
  try {
    const rects = Input.touchButtonRects;
    for (const name of Object.keys(rects)) {
      const r = rects[name];
      assert.ok(r.w >= 44 && r.h >= 44, `${name} >= 44px`);
    }
    // resize recompute keeps hit rects consistent with insets
    Input.applySafeInsets(null);
    const base = { ...Input.touchButtonRects.confirm };
    Input.applySafeInsets({ right: 30, bottom: 20 });
    const shifted = Input.touchButtonRects.confirm;
    assert.equal(shifted.x, base.x - 30);
    assert.equal(shifted.y, base.y - 20);
    Input.applySafeInsets(null);

    // pointerdown fires on the first per-frame queue drain (no 300ms wait), creates no gesture
    const btn = Input.touchButtonRects.confirm;
    handlers.touchstart({ changedTouches: [{ identifier: 1, clientX: btn.x + btn.w / 2, clientY: btn.y + btn.h / 2 }], preventDefault() {} });
    Input.updateTouch(1 / 60);
    assert.equal(Input.consumeConfirm(), true, "confirm fires on pointerdown drain");
    assert.equal(Input.touch.drag, null, "button press creates no gesture drag");
    assert.equal(Input.touch.joystick, null, "button press does not start joystick");
    Input.updateTouch(0.5);
    assert.equal(Input.pointer.rightClicked, false, "no long-press in button area");

    // hit rects extend the visible rects by padding and stay >= 56px (req 24)
    for (const name of Object.keys(Input.touchHitRects)) {
      const hv = Input.touchHitRects[name];
      const vr = Input.touchButtonRects[name];
      assert.ok(hv.w >= 56 && hv.h >= 56, `${name} hit >= 56px`);
      assert.ok(hv.x <= vr.x && hv.y <= vr.y && hv.x + hv.w >= vr.x + vr.w && hv.y + hv.h >= vr.y + vr.h, `${name} hit covers visible`);
    }
    // hit rects never overlap each other
    const names = Object.keys(Input.touchHitRects);
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        const a = Input.touchHitRects[names[i]];
        const b = Input.touchHitRects[names[j]];
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        assert.equal(overlap, false, `${names[i]} vs ${names[j]} hit overlap`);
      }
    }

    // 10 rapid clicks, each consumed independently (one frame each)
    let count = 0;
    for (let i = 0; i < 10; i++) {
      handlers.touchstart({ changedTouches: [{ identifier: 1, clientX: btn.x + btn.w / 2, clientY: btn.y + btn.h / 2 }], preventDefault() {} });
      Input.updateTouch(1 / 60);
      if (Input.consumeConfirm()) count++;
    }
    assert.equal(count, 10, "10 rapid clicks all succeed");
  } finally {
    globalThis.window = savedWindow;
    resetInput();
  }
});

test("requirement 16: landscape lock success/degrade never forces portrait; relock on foreground/fullscreen; guide only on user portrait", async () => {
  resetInput();
  const game = makeGame();
  const savedWindow = globalThis.window;
  const savedScreen = globalThis.screen;
  const savedDoc = globalThis.document;
  let lockCalls = 0;
  let unlockCalls = 0;
  try {
    globalThis.window = { innerWidth: 390, innerHeight: 844 };
    globalThis.screen = {
      orientation: {
        lock: (o) => {
          lockCalls++;
          assert.equal(o, "landscape", "only landscape is ever requested");
          return Promise.resolve();
        },
        unlock: () => { unlockCalls++; },
      },
    };
    globalThis.document = { documentElement: { requestFullscreen: () => Promise.resolve() }, hidden: false };
    Input.touchActive = true;
    game.attemptLandscape();
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(lockCalls >= 1);
    assert.equal(unlockCalls, 0, "never unlock");
    assert.equal(game.portraitGuideFallback, false, "lock success → no fallback");

    game.relockLandscape();
    assert.ok(lockCalls >= 2, "relock re-requests");
    assert.equal(unlockCalls, 0);

    // lock failure → degrade to fallback, still never unlock/force portrait
    lockCalls = 0;
    globalThis.screen = {
      orientation: {
        lock: () => Promise.reject(new Error("unsupported")),
        unlock: () => { unlockCalls++; },
      },
    };
    game.portraitGuideFallback = false;
    game.attemptLandscape();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(game.portraitGuideFallback, true, "lock failure → fallback");
    assert.equal(unlockCalls, 0, "failure does not unlock or force portrait");

    // guide only when user is truly portrait and pre-game
    globalThis.window = { innerWidth: 390, innerHeight: 844 };
    game.portraitGuideDismissed = false;
    game.state = "menu";
    assert.equal(game.portraitGuideVisible(), true);
    globalThis.window = { innerWidth: 844, innerHeight: 390 };
    assert.equal(game.portraitGuideVisible(), false, "landscape hides guide");
  } finally {
    globalThis.window = savedWindow;
    globalThis.screen = savedScreen;
    globalThis.document = savedDoc;
    resetInput();
  }
});

test("requirement 17: chest option fires on pointerdown same-frame, unaffected by 400ms/12px; long-press disabled in option panel", () => {
  resetInput();
  const game = makeDungeonGame();
  const scene = game.scene;
  assert.ok(clearFloor(scene));
  scene.update(1 / 60);
  assert.ok(scene.chest);
  scene.player.x = scene.chest.x;
  scene.player.y = scene.chest.y;
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
  assert.ok(scene.chestOptions);
  const selectedId = scene.chestOptions.drops[0].equipmentId;

  scene.camera.x = scene.chestCenter.x;
  scene.camera.y = scene.chestCenter.y;
  const rects = chestOptionLayout(scene.chestCenter, scene.chestOptions.drops.length);
  const wp = { x: rects[0].x + rects[0].w / 2, y: rects[0].y + rects[0].h / 2 };
  const sx = wp.x - scene.camera.x + VIEW_W / 2;
  const sy = wp.y - scene.camera.y + VIEW_H / 2;

  const handlers = fakeTouch();
  const savedWindow = globalThis.window;
  globalThis.window = { innerWidth: VIEW_W, innerHeight: VIEW_H };
  try {
    resetInput();
    Input.zoneProbe = (lx, ly) => game.computeGestureZone(lx, ly);
    assert.equal(game.computeGestureZone(sx, sy), "option", "chest option is an option-zone target");
    Input.touchActive = true;
    handlers.touchstart({ changedTouches: [{ identifier: 1, clientX: sx, clientY: sy }], preventDefault() {} });
    Input.updateTouch(1 / 60);
    assert.equal(Input.pointer.clicked, true, "option fires on pointerdown");
    assert.equal(Input.touch.drag, null, "no gesture in option area");
    Input.updateTouch(0.5);
    assert.equal(Input.pointer.rightClicked, false, "long-press disabled in option panel");
    handlers.touchmove({ changedTouches: [{ identifier: 1, clientX: sx + 30, clientY: sy }], preventDefault() {} });
    Input.updateTouch(1 / 60);
    assert.equal(Input.pointer.clicked, true, "move after down does not cancel the down-click");
    scene.updateChestOptions();
    assert.equal(scene.chestOptions, null);
    assert.ok(scene.campaign.equipment.items.includes(selectedId));
  } finally {
    globalThis.window = savedWindow;
    resetInput();
  }
});

test("requirement 17: shop item opens detail card on pointerdown; card buy button fires on pointerdown", () => {
  resetInput();
  const game = makeDungeonGame();
  const scene = game.scene;
  assert.ok(clearFloor(scene));
  scene.update(1 / 60);
  scene.roomEvent = { type: "merchant", x: scene.player.x, y: scene.player.y, used: false };
  scene.interactRoomEvent(scene.roomEvent, scene.campaign.floorRun);
  assert.ok(scene.shop);
  scene.gold = 500;

  const handlers = fakeTouch();
  const savedWindow = globalThis.window;
  globalThis.window = { innerWidth: VIEW_W, innerHeight: VIEW_H };
  try {
    resetInput();
    Input.zoneProbe = (lx, ly) => game.computeGestureZone(lx, ly);
    Input.touchActive = true;
    const sl = shopPanelLayout(scene.shop.items.length);
    const r0 = sl.items[0];
    const cx = r0.x + r0.w / 2;
    const cy = r0.y + r0.h / 2;
    assert.equal(game.computeGestureZone(cx, cy), "option", "shop item is an option-zone target");
    handlers.touchstart({ changedTouches: [{ identifier: 1, clientX: cx, clientY: cy }], preventDefault() {} });
    Input.updateTouch(1 / 60);
    assert.equal(Input.pointer.clicked, true, "shop item fires on pointerdown");
    scene.updateShop();
    assert.ok(game.touchCard);
    assert.equal(game.touchCard.kind, "shop");

    const cardLayout = touchCardLayout(game.touchCard);
    const buyBtn = cardLayout.buttons.find((b) => b.id === "buy");
    resetInput();
    Input.zoneProbe = (lx, ly) => game.computeGestureZone(lx, ly);
    Input.touchActive = true;
    handlers.touchstart({ changedTouches: [{ identifier: 1, clientX: buyBtn.rect.x + 10, clientY: buyBtn.rect.y + 10 }], preventDefault() {} });
    Input.updateTouch(1 / 60);
    assert.equal(Input.pointer.clicked, true, "card buy button fires on pointerdown");
    game.updateTouchCard();
    assert.equal(game.touchCard, null);
    assert.ok(scene.campaign.equipment.items.length >= 1, "purchase executed");
  } finally {
    globalThis.window = savedWindow;
    resetInput();
  }
});

test("requirement 36: long-press removed entirely; rightclick areas use tap/operate; option areas fire on pointerdown", () => {
  resetInput();
  const game = makeDungeonGame();
  const scene = game.scene;
  game.skills.gainSkill("knife");
  game.skills.tryEquip("knife", 0);
  const savedWindow = globalThis.window;
  globalThis.window = { innerWidth: VIEW_W, innerHeight: VIEW_H };
  try {
    resetInput();
    // long-press removed: holding a drag never fires right-click
    Input.touch.drag = { id: 1, x: 100, y: 600, startX: 100, startY: 600, moved: false, consumed: false };
    Input.updateTouch(10);
    assert.equal(Input.pointer.rightClicked, false, "held drag never fires right-click");
    // rightclick-area tap clicks (detail card / selection)
    resetInput();
    Input.touch.drag = { id: 2, x: 100, y: 600, startX: 100, startY: 600, moved: false, consumed: false };
    Input.finishDrag(2);
    assert.equal(Input.pointer.clicked, true, "rightclick-area tap clicks");
    assert.equal(Input.pointer.rightClicked, false);
    // operate-armed tap fires right-click (the explicit replacement for long-press)
    resetInput();
    Input.touch.operateArmed = true;
    Input.touch.drag = { id: 3, x: 100, y: 600, startX: 100, startY: 600, moved: false, consumed: false };
    Input.finishDrag(3);
    assert.equal(Input.pointer.rightClicked, true, "operate-armed tap fires right-click");
    assert.equal(Input.pointer.clicked, false);
    assert.equal(Input.touch.operateArmed, false);
  } finally {
    globalThis.window = savedWindow;
    resetInput();
  }
});