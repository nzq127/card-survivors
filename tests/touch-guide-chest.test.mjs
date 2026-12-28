import test from "node:test";
import assert from "node:assert/strict";
import { Input } from "../src/core/input.js";
import { TOUCH_CONFIG, VIEW_W, VIEW_H } from "../src/config.js";
import { Game } from "../src/game.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { chestOptionLayout } from "../src/ui/equipment-ui.js";
import { skillBarLayout } from "../src/ui/skill-ui.js";
import { portraitGuideLayout, touchKeyHintLayout } from "../src/ui/touch-ui.js";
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

function makeChestScene() {
  const player = new Player();
  const skills = new SkillSystem(player);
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
  const scene = new DungeonScene(game, { campaign, combatRng: () => 0.5 });
  return { scene, campaign, player };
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

function openChestAtPlayer(scene, player) {
  player.x = scene.chest.x;
  player.y = scene.chest.y;
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
}

test("requirement 18: portrait guide shows switch button; lock failure shows fallback; continue dismisses; landscape collapses", async () => {
  resetInput();
  const game = makeGame();
  const savedWindow = globalThis.window;
  const savedScreen = globalThis.screen;
  const savedDoc = globalThis.document;
  try {
    globalThis.window = { innerWidth: 390, innerHeight: 844 };
    Input.touchActive = true;
    assert.equal(game.isPortrait(), true);
    assert.equal(game.portraitGuideVisible(), true);

    globalThis.document = { documentElement: {} };
    globalThis.screen = { orientation: { lock: () => Promise.reject(new Error("unsupported")) } };
    game.attemptLandscape();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(game.portraitGuideFallback, true);

    const layout = portraitGuideLayout();
    Input.pointer.x = layout.button.x + 10;
    Input.pointer.y = layout.button.y + 10;
    Input.pointer.clicked = true;
    game.updatePortraitGuide();
    assert.equal(game.portraitGuideDismissed, true);
    assert.equal(game.portraitGuideFallback, false);
    assert.equal(game.portraitGuideVisible(), false);

    globalThis.window = { innerWidth: 844, innerHeight: 390 };
    game.portraitGuideDismissed = false;
    assert.equal(game.isPortrait(), false);
    assert.equal(game.portraitGuideVisible(), false);
  } finally {
    globalThis.window = savedWindow;
    globalThis.screen = savedScreen;
    globalThis.document = savedDoc;
    resetInput();
  }
});

test("requirement 19: touch buttons have resolving labels, >=44px hit areas, non-overlapping zones", () => {
  resetInput();
  Input.applySafeInsets(null);
  const rects = Input.touchButtonRects;
  const names = Object.keys(rects);
  const labelKeys = {
    confirm: "touch.confirmLabel",
    cancel: "touch.cancelLabel",
    operate: "touch.operateLabel",
    activeSkill: "touch.activeLabel",
    skillPanel: "touch.skillPanelLabel",
    pause: "touch.pauseLabel",
  };
  assert.ok(names.length >= 6);
  for (const name of names) {
    const r = rects[name];
    assert.ok(r.w >= 44 && r.h >= 44, `${name} >= 44px`);
    const key = labelKeys[name];
    assert.ok(key, `${name} has a label key`);
    assert.notEqual(t(key), key, `${name} label resolves`);
  }
  const inter = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      assert.equal(inter(rects[names[i]], rects[names[j]]), false, `${names[i]} vs ${names[j]}`);
    }
  }
  const bar = skillBarLayout();
  const barRects = [bar.talent, ...bar.slots, bar.active];
  for (const name of names) {
    for (const br of barRects) {
      assert.equal(inter(rects[name], br), false, `${name} vs skill bar`);
    }
  }
  const zoneX = TOUCH_CONFIG.joystickZone.xMax * VIEW_W;
  const zoneY = TOUCH_CONFIG.joystickZone.yMin * VIEW_H;
  for (const name of names) {
    const r = rects[name];
    const inZone = r.x < zoneX && r.y + r.h > zoneY;
    assert.equal(inZone, false, `${name} outside joystick zone`);
  }
  resetInput();
});

test("requirement 19: key hint shows once on first entry, closes with gotIt, persisted", () => {
  resetInput();
  const game = makeGame();
  Input.touchActive = true;
  game.state = "playing";
  game.touchKeyHintSeen = false;
  game.touchKeyHint = false;
  game.maybeShowTouchKeyHint();
  assert.equal(game.touchKeyHint, true);
  game.maybeShowTouchKeyHint();
  assert.equal(game.touchKeyHint, true);
  const layout = touchKeyHintLayout();
  Input.pointer.x = layout.button.x + 10;
  Input.pointer.y = layout.button.y + 10;
  Input.pointer.clicked = true;
  game.updateTouchKeyHint();
  assert.equal(game.touchKeyHint, false);
  assert.equal(game.touchKeyHintSeen, true);
  assert.equal(globalThis.localStorage.getItem("cs.touchKeyHintSeen"), "1");
  game.maybeShowTouchKeyHint();
  assert.equal(game.touchKeyHint, false);
  game.touchKeyHintSeen = false;
  game.state = "menu";
  game.maybeShowTouchKeyHint();
  assert.equal(game.touchKeyHint, false);
  resetInput();
});

test("requirement 20: touch tap on chest option selects it (probe beats joystick zone); others vanish; chest not reopenable", () => {
  const { scene, campaign, player } = makeChestScene();
  assert.ok(clearFloor(scene));
  scene.update(1 / 60);
  assert.ok(scene.chest);
  openChestAtPlayer(scene, player);
  assert.ok(scene.chestOptions);
  assert.equal(scene.chestOptions.drops.length, 3);
  const selectedId = scene.chestOptions.drops[0].equipmentId;

  scene.camera.x = scene.chestCenter.x;
  scene.camera.y = scene.chestCenter.y;
  const cam = scene.camera;
  const rects = chestOptionLayout(scene.chestCenter, scene.chestOptions.drops.length);
  const wp = { x: rects[0].x + rects[0].w / 2, y: rects[0].y + rects[0].h / 2 };
  const sx = wp.x - cam.x + VIEW_W / 2;
  const sy = wp.y - cam.y + VIEW_H / 2;

  const handlers = {};
  const canvas = { addEventListener: (ev, fn) => { handlers[ev] = fn; } };
  Input.attachTouch(canvas);
  const savedWindow = globalThis.window;
  globalThis.window = { innerWidth: VIEW_W, innerHeight: VIEW_H };
  resetInput();
  Input.zoneProbe = (lx, ly) => (scene.isChestInteractive(lx, ly) ? "option" : null);

  // option 0 sits inside the bottom-left joystick zone; the zone probe must win
  const zoneX = TOUCH_CONFIG.joystickZone.xMax * VIEW_W;
  const zoneY = TOUCH_CONFIG.joystickZone.yMin * VIEW_H;
  assert.ok(sx < zoneX && sy > zoneY, "option 0 is inside the joystick zone");

  handlers.touchstart({ changedTouches: [{ identifier: 1, clientX: sx, clientY: sy }], preventDefault() {} });
  Input.updateTouch(1 / 60);
  assert.equal(Input.touch.joystick, null, "zone probe beat the joystick zone");
  assert.equal(Input.touch.drag, null, "option target consumed on pointerdown (no gesture)");
  assert.equal(Input.pointer.clicked, true, "option fires on pointerdown");
  assert.equal(Math.round(Input.pointer.x), Math.round(sx));
  assert.equal(Math.round(Input.pointer.y), Math.round(sy));

  scene.updateChestOptions();
  assert.equal(scene.chestOptions, null);
  assert.ok(campaign.equipment.items.includes(selectedId));
  assert.equal(scene.chestField.drops.length, 0);
  assert.equal(scene.chest, null);
  assert.equal(scene.chestOpenedFloor, campaign.floorRun.floor);
  const last = scene.floaters[scene.floaters.length - 1];
  assert.equal(last.text, t("equipment.got", { name: t(`equipment.${selectedId}.name`) }));
  assert.equal(scene.isChestInteractive(sx, sy), false, "probe clears after selection");

  globalThis.window = savedWindow;
  resetInput();
});

test("requirement 20: rerolled chest options are equally tappable", () => {
  const { scene, campaign, player } = makeChestScene();
  assert.ok(clearFloor(scene));
  scene.update(1 / 60);
  openChestAtPlayer(scene, player);
  assert.ok(scene.chestOptions);
  scene.rerollChest();
  assert.equal(scene.chestOptions.drops.length, 3);
  const selectedId = scene.chestOptions.drops[1].equipmentId;
  scene.camera.x = scene.chestCenter.x;
  scene.camera.y = scene.chestCenter.y;
  const cam = scene.camera;
  const rects = chestOptionLayout(scene.chestCenter, 3);
  const wp = { x: rects[1].x + rects[1].w / 2, y: rects[1].y + rects[1].h / 2 };
  Input.pointer.x = wp.x - cam.x + VIEW_W / 2;
  Input.pointer.y = wp.y - cam.y + VIEW_H / 2;
  Input.pointer.clicked = true;
  scene.updateChestOptions();
  assert.equal(scene.chestOptions, null);
  assert.ok(campaign.equipment.items.includes(selectedId));
  resetInput();
});