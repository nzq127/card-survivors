import test from "node:test";
import assert from "node:assert/strict";
import { Input, InputChannels } from "../src/core/input.js";
import { t } from "../src/data/zh-CN.js";

test("channels exist: move / confirm / cancel / cardSelect", () => {
  assert.equal(typeof InputChannels.move, "function");
  assert.equal(typeof InputChannels.confirm, "function");
  assert.equal(typeof InputChannels.cancel, "function");
  assert.equal(typeof InputChannels.cardSelect, "function");
});

test("keyboard: E/Space/Enter feed ConfirmInput, Esc feeds CancelInput", () => {
  Input.flushFrame();
  Input.handleKeyDown("KeyE");
  assert.equal(InputChannels.confirm(), true);
  Input.handleKeyDown("Space");
  assert.equal(InputChannels.confirm(), true);
  Input.handleKeyDown("Enter");
  assert.equal(InputChannels.confirm(), true);
  Input.handleKeyDown("Escape");
  assert.equal(InputChannels.cancel(), true);
  Input.flushFrame();
  assert.equal(InputChannels.confirm(), false);
  assert.equal(InputChannels.cancel(), false);
});

test("movement: WASD/arrows and joystick share MoveInput", () => {
  Input.flushFrame();
  Input.handleKeyDown("KeyW");
  Input.handleKeyDown("KeyD");
  const m = InputChannels.move();
  assert.ok(Math.abs(m.x - Math.SQRT1_2) < 1e-6);
  assert.ok(Math.abs(m.y + Math.SQRT1_2) < 1e-6);
  Input.handleKeyUp("KeyW");
  Input.handleKeyUp("KeyD");
  Input.handleKeyDown("ArrowLeft");
  const m2 = InputChannels.move();
  assert.ok(m2.x < 0 && m2.y === 0);
  Input.handleKeyUp("ArrowLeft");
  Input.touch.joystick = { id: 1, ox: 0, oy: 0, x: 60, y: 0 };
  const m3 = InputChannels.move();
  assert.ok(m3.x > 0.9 && Math.abs(m3.y) < 1e-6);
  Input.touch.joystick = null;
  const m4 = InputChannels.move();
  assert.equal(m4.x, 0);
  assert.equal(m4.y, 0);
});

test("card select digits and mute toggle", () => {
  Input.flushFrame();
  Input.handleKeyDown("Digit3");
  const cs = InputChannels.cardSelect();
  assert.equal(cs.digit, 3);
  assert.equal(cs.pointer, Input.pointer);
  const mutedBefore = Input.muted;
  Input.handleKeyDown("KeyM");
  assert.equal(Input.muted, !mutedBefore);
  Input.handleKeyDown("KeyM");
  assert.equal(Input.muted, mutedBefore);
  Input.flushFrame();
});

test("touch buttons feed the same Confirm/Cancel channels", () => {
  const rects = Input.touchButtonRects;
  assert.ok(rects.confirm && rects.cancel);
  Input.flushFrame();
  const cc = { x: rects.confirm.x + rects.confirm.w / 2, y: rects.confirm.y + rects.confirm.h / 2 };
  const ca = { x: rects.cancel.x + rects.cancel.w / 2, y: rects.cancel.y + rects.cancel.h / 2 };
  assert.equal(Input.touchButtonAt(cc.x, cc.y), "confirm");
  assert.equal(Input.touchButtonAt(ca.x, ca.y), "cancel");
  assert.equal(Input.touchButtonAt(0, 0), null);
  assert.equal(Input.handleTouchButton(cc.x, cc.y), true);
  assert.equal(InputChannels.confirm(), true);
  Input.flushFrame();
  assert.equal(Input.handleTouchButton(ca.x, ca.y), true);
  assert.equal(InputChannels.cancel(), true);
  Input.flushFrame();
  assert.equal(Input.handleTouchButton(10, 10), false);
  assert.equal(InputChannels.confirm(), false);
});

test("zh-CN: ui keys resolve", () => {
  for (const key of ["ui.confirm", "ui.cancel", "ui.rotateHint"]) {
    assert.notEqual(t(key), key);
  }
});

test("right-click and bracket select feed equipment UI channels", () => {
  Input.flushFrame();
  assert.equal(Input.consumeRightClick(), false);
  Input.pointer.rightClicked = true;
  assert.equal(Input.consumeRightClick(), true);
  assert.equal(Input.consumeRightClick(), false);
  Input.pointer.rightClicked = true;
  Input.flushFrame();
  assert.equal(Input.consumeRightClick(), false);

  assert.equal(Input.consumeEquipSelect(), 0);
  Input.handleKeyDown("BracketLeft");
  assert.equal(Input.consumeEquipSelect(), -1);
  assert.equal(Input.consumeEquipSelect(), 0);
  Input.handleKeyDown("BracketRight");
  assert.equal(Input.consumeEquipSelect(), 1);
  Input.handleKeyDown("BracketLeft");
  Input.handleKeyDown("BracketRight");
  Input.flushFrame();
  assert.equal(Input.consumeEquipSelect(), 0);
  Input.handleKeyUp("BracketLeft");
  Input.handleKeyUp("BracketRight");
  Input.flushFrame();
});

test("Delete and D feed the skill remove channel", () => {
  Input.flushFrame();
  assert.equal(Input.consumeSkillRemove(), false);
  Input.handleKeyDown("Delete");
  assert.equal(Input.consumeSkillRemove(), true);
  assert.equal(Input.consumeSkillRemove(), false);
  Input.handleKeyDown("KeyD");
  assert.equal(Input.consumeSkillRemove(), true);
  Input.handleKeyUp("KeyD");
  Input.handleKeyDown("KeyD");
  Input.flushFrame();
  assert.equal(Input.consumeSkillRemove(), false);
  Input.handleKeyUp("KeyD");
  Input.flushFrame();
});