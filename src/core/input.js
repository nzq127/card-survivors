import { VIEW_W, VIEW_H, TOUCH_CONFIG } from "../config.js";

const keys = new Set();
let confirmFlag = false;
let cancelFlag = false;
let digitFlag = 0;
let equipSelectFlag = 0;
let skillRemoveFlag = false;
let skillPanelFlag = false;
let equipPanelFlag = false;
let debugUpgradeFlag = false;

export const Input = {
  move: { x: 0, y: 0 },
  pointer: { x: 0, y: 0, clicked: false, down: false, rightClicked: false },
  touch: { joystick: null, drag: null, operateArmed: false, pressed: null },
  touchQueue: [],
  touchActive: false,
  touchBlocked: false,
  zoneProbe: null,
  touchPressAt: 0,
  touchPressMeasured: true,
  lastPressLatency: null,
  safeInsets: { left: 0, right: 0, top: 0, bottom: 0 },
  muted: false,
  debugMove: false,
  wheelDelta: 0,
  touchButtonRects: {},
  touchHitRects: {},
  toLogical(x, y) {
    return { x, y };
  },

  applySafeInsets(insets) {
    const i = { left: 0, right: 0, top: 0, bottom: 0, ...(insets || {}) };
    this.safeInsets = i;
    const defs = {
      confirm: { x: VIEW_W - 131 - i.right, y: VIEW_H - 104 - i.bottom, w: 72, h: 72 },
      cancel: { x: VIEW_W - 132 - i.right, y: VIEW_H - 192 - i.bottom, w: 76, h: 48 },
      activeSkill: { x: VIEW_W - 236 - i.right, y: VIEW_H - 200 - i.bottom, w: 88, h: 60 },
      operate: { x: VIEW_W - 380 - i.right, y: VIEW_H - 200 - i.bottom, w: 128, h: 60 },
      skillPanel: { x: VIEW_W - 148 - i.right, y: 188 + i.top, w: 124, h: 44 },
      pause: { x: VIEW_W - 148 - i.right, y: 246 + i.top, w: 124, h: 44 },
    };
    const pad = TOUCH_CONFIG.hitPad;
    const minHit = TOUCH_CONFIG.hitMin;
    this.touchButtonRects = {};
    this.touchHitRects = {};
    for (const [name, r] of Object.entries(defs)) {
      this.touchButtonRects[name] = { x: r.x, y: r.y, w: r.w, h: r.h };
      this.touchHitRects[name] = {
        x: r.x - pad,
        y: r.y - pad,
        w: Math.max(r.w + pad * 2, minHit),
        h: Math.max(r.h + pad * 2, minHit),
      };
    }
  },

  handleKeyDown(code) {
    keys.add(code);
    if (code === "F3") {
      this.debugMove = !this.debugMove;
      return true;
    }
    if (
      code === "KeyU" &&
      (keys.has("ControlLeft") || keys.has("ControlRight") || keys.has("MetaLeft")) &&
      keys.has("ShiftLeft")
    ) {
      debugUpgradeFlag = true;
      return true;
    }
    if (code === "Space" || code === "Enter" || code === "KeyE") {
      confirmFlag = true;
      return true;
    }
    if (code === "Escape") {
      cancelFlag = true;
      return false;
    }
    if (code === "KeyM") {
      this.muted = !this.muted;
      return false;
    }
    if (/^Digit[1-9]$/.test(code)) {
      digitFlag = Number(code.slice(5));
      return false;
    }
    if (code === "BracketLeft") {
      equipSelectFlag = -1;
      return false;
    }
    if (code === "BracketRight") {
      equipSelectFlag = 1;
      return false;
    }
    if (code === "Delete" || code === "KeyD") {
      skillRemoveFlag = true;
    }
    if (code === "KeyK") {
      skillPanelFlag = true;
    }
    if (code === "KeyB") {
      equipPanelFlag = true;
    }
    return false;
  },

  handleKeyUp(code) {
    keys.delete(code);
  },

  touchButtonAt(lx, ly) {
    const rects = this.touchHitRects;
    for (const name of Object.keys(rects)) {
      const r = rects[name];
      if (lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h) return name;
    }
    return null;
  },

  markPress() {
    this.touchPressAt = performance.now();
    this.touchPressMeasured = false;
  },

  vibrateButton() {
    const ms = TOUCH_CONFIG.vibrateMs;
    if (ms > 0 && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(ms);
      } catch {
        /* ignore */
      }
    }
  },

  handleTouchButton(lx, ly, id) {
    const name = this.touchButtonAt(lx, ly);
    if (!name) return false;
    this.markPress();
    this.touch.pressed = { name, id: id ?? null };
    this.vibrateButton();
    if (name === "confirm") {
      confirmFlag = true;
      return true;
    }
    if (name === "cancel") {
      cancelFlag = true;
      return true;
    }
    if (name === "operate") {
      this.touch.operateArmed = !this.touch.operateArmed;
      return true;
    }
    if (name === "activeSkill") {
      this.pointer.x = lx;
      this.pointer.y = ly;
      this.pointer.rightClicked = true;
      return true;
    }
    if (name === "skillPanel") {
      skillPanelFlag = true;
      return true;
    }
    if (name === "pause") {
      cancelFlag = true;
      return true;
    }
    return false;
  },

  attachKeyboard() {
    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      const prevent = this.handleKeyDown(e.code);
      if (prevent || e.code.startsWith("Arrow")) e.preventDefault();
    });
    window.addEventListener("keyup", (e) => this.handleKeyUp(e.code));
    window.addEventListener("blur", () => keys.clear());
  },

  attachMouse(canvas) {
    canvas.addEventListener("mousemove", (e) => {
      const p = this.toLogical(e.clientX, e.clientY);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
    });
    canvas.addEventListener("mousedown", (e) => {
      const p = this.toLogical(e.clientX, e.clientY);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      if (e.button === 0) {
        this.pointer.down = true;
        this.pointer.clicked = true;
      }
    });
    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.pointer.rightClicked = true;
    });
    window.addEventListener("mouseup", () => {
      this.pointer.down = false;
    });
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.wheelDelta += e.deltaY;
      },
      { passive: false }
    );
  },

  attachTouch(canvas) {
    const push = (type, e) => {
      for (const touch of e.changedTouches) {
        this.touchQueue.push({ type, id: touch.identifier, x: touch.clientX, y: touch.clientY });
      }
    };
    const start = (e) => {
      this.touchActive = true;
      push("start", e);
      e.preventDefault();
    };
    const move = (e) => {
      push("move", e);
      e.preventDefault();
    };
    const release = (e) => {
      this.releaseTouchEnd(e.changedTouches);
      if (e.preventDefault) e.preventDefault();
    };
    canvas.addEventListener("touchstart", start, { passive: false });
    canvas.addEventListener("touchmove", move, { passive: false });
    canvas.addEventListener("touchend", release);
    canvas.addEventListener("touchcancel", release);
    const win = globalThis.window;
    if (win && typeof win.addEventListener === "function") {
      win.addEventListener("blur", () => {
        this.touch.joystick = null;
        this.touch.drag = null;
        this.touch.pressed = null;
        this.touchQueue.length = 0;
      });
    }
  },

  releaseTouchEnd(touches) {
    for (const touch of touches) {
      const id = touch.identifier;
      const js = this.touch.joystick;
      if (js && js.id === id) this.touch.joystick = null;
      const d = this.touch.drag;
      if (d && d.id === id) this.finishDrag(id);
      const pr = this.touch.pressed;
      if (pr && pr.id === id) this.touch.pressed = null;
      for (let i = this.touchQueue.length - 1; i >= 0; i--) {
        if (this.touchQueue[i].id === id) this.touchQueue.splice(i, 1);
      }
    }
  },

  finishDrag(id) {
    const d = this.touch.drag;
    if (!d || (id !== undefined && d.id !== id)) return;
    if (!d.moved && !d.consumed) {
      this.pointer.x = d.x;
      this.pointer.y = d.y;
      if (this.touch.operateArmed) {
        this.touch.operateArmed = false;
        this.pointer.rightClicked = true;
      } else {
        this.pointer.clicked = true;
      }
    }
    this.touch.drag = null;
  },

  updateTouch(dt) {
    const q = this.touchQueue;
    if (!q.length) return;
    const events = q.slice();
    q.length = 0;
    for (const ev of events) {
      if (ev.type === "start") this.processTouchStart(ev);
      else if (ev.type === "move") this.processTouchMove(ev);
    }
  },

  processTouchStart(ev) {
    this.touchActive = true;
    const p = this.toLogical(ev.x, ev.y);
    if (this.touchBlocked) {
      this.markPress();
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      this.pointer.clicked = true;
      return;
    }
    if (this.handleTouchButton(p.x, p.y, ev.id)) return;
    const gz = this.zoneProbe ? this.zoneProbe(p.x, p.y) : null;
    if (gz === "option") {
      this.markPress();
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      this.pointer.clicked = true;
      return;
    }
    const jz = TOUCH_CONFIG.joystickZone;
    const win = globalThis.window;
    const vw = win && win.innerWidth ? win.innerWidth : VIEW_W;
    const vh = win && win.innerHeight ? win.innerHeight : VIEW_H;
    const inJs = ev.x < vw * jz.xMax && ev.y > vh * jz.yMin;
    if (gz !== "rightclick" && inJs && !this.touch.joystick) {
      this.touch.joystick = { id: ev.id, ox: ev.x, oy: ev.y, x: ev.x, y: ev.y };
      return;
    }
    if (!this.touch.drag) {
      this.touch.drag = { id: ev.id, x: p.x, y: p.y, startX: p.x, startY: p.y, moved: false, consumed: false };
      this.pointer.x = p.x;
      this.pointer.y = p.y;
    }
  },

  processTouchMove(ev) {
    const js = this.touch.joystick;
    if (js && js.id === ev.id) {
      js.x = ev.x;
      js.y = ev.y;
    }
    const d = this.touch.drag;
    if (d && d.id === ev.id) {
      const p = this.toLogical(ev.x, ev.y);
      d.x = p.x;
      d.y = p.y;
      if (Math.hypot(p.x - d.startX, p.y - d.startY) > TOUCH_CONFIG.dragThreshold) d.moved = true;
    }
  },

  updateMove() {
    let x = 0;
    let y = 0;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) x -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) x += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) y -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) y += 1;
    const js = this.touch.joystick;
    if (js) {
      const dx = js.x - js.ox;
      const dy = js.y - js.oy;
      const d = Math.hypot(dx, dy);
      if (d > TOUCH_CONFIG.joystickDeadZone) {
        const m = Math.min(1, d / TOUCH_CONFIG.joystickRange);
        x = (dx / d) * m;
        y = (dy / d) * m;
      }
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    this.move.x = x;
    this.move.y = y;
    return this.move;
  },

  joystickLogical() {
    const js = this.touch.joystick;
    if (!js) return null;
    const o = this.toLogical(js.ox, js.oy);
    const c = this.toLogical(js.x, js.y);
    return { ox: o.x, oy: o.y, cx: c.x, cy: c.y };
  },

  consumeConfirm() {
    const v = confirmFlag;
    confirmFlag = false;
    return v;
  },
  consumeCancel() {
    const v = cancelFlag;
    cancelFlag = false;
    return v;
  },
  consumeDigit() {
    const v = digitFlag;
    digitFlag = 0;
    return v;
  },
  consumeClick() {
    const v = this.pointer.clicked;
    this.pointer.clicked = false;
    return v;
  },
  consumeRightClick() {
    const v = this.pointer.rightClicked;
    this.pointer.rightClicked = false;
    return v;
  },
  consumeEquipSelect() {
    const v = equipSelectFlag;
    equipSelectFlag = 0;
    return v;
  },
  consumeSkillRemove() {
    const v = skillRemoveFlag;
    skillRemoveFlag = false;
    return v;
  },
  consumeSkillPanel() {
    const v = skillPanelFlag;
    skillPanelFlag = false;
    return v;
  },

  consumeEquipPanel() {
    const v = equipPanelFlag;
    equipPanelFlag = false;
    return v;
  },

  consumeDebugUpgrade() {
    const v = debugUpgradeFlag;
    debugUpgradeFlag = false;
    return v;
  },
  consumeWheel() {
    const v = this.wheelDelta;
    this.wheelDelta = 0;
    return v;
  },
  flushFrame() {
    this.pointer.clicked = false;
    this.pointer.rightClicked = false;
    confirmFlag = false;
    cancelFlag = false;
    digitFlag = 0;
    equipSelectFlag = 0;
    skillRemoveFlag = false;
    skillPanelFlag = false;
    equipPanelFlag = false;
  },
};

Input.applySafeInsets(null);

export const InputChannels = {
  move() {
    return Input.updateMove();
  },
  confirm() {
    return Input.consumeConfirm();
  },
  cancel() {
    return Input.consumeCancel();
  },
  cardSelect() {
    return {
      digit: Input.consumeDigit(),
      clicked: Input.pointer.clicked,
      pointer: Input.pointer,
    };
  },
};
