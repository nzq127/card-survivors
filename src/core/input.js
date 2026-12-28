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
  touch: { joystick: null, drag: null, operateArmed: false },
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
  toLogical(x, y) {
    return { x, y };
  },

  applySafeInsets(insets) {
    const i = { left: 0, right: 0, top: 0, bottom: 0, ...(insets || {}) };
    this.safeInsets = i;
    this.touchButtonRects = {
      confirm: { x: VIEW_W - 131 - i.right, y: VIEW_H - 104 - i.bottom, w: 72, h: 72 },
      cancel: { x: VIEW_W - 132 - i.right, y: VIEW_H - 192 - i.bottom, w: 76, h: 48 },
      activeSkill: { x: VIEW_W - 236 - i.right, y: VIEW_H - 200 - i.bottom, w: 88, h: 60 },
      operate: { x: VIEW_W - 380 - i.right, y: VIEW_H - 200 - i.bottom, w: 128, h: 60 },
      skillPanel: { x: VIEW_W - 148 - i.right, y: 182 + i.top, w: 124, h: 44 },
      pause: { x: VIEW_W - 148 - i.right, y: 234 + i.top, w: 124, h: 44 },
    };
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
    const rects = this.touchButtonRects;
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

  handleTouchButton(lx, ly) {
    const name = this.touchButtonAt(lx, ly);
    if (!name) return false;
    this.markPress();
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
    const start = (e) => {
      for (const touch of e.changedTouches) {
        this.touchActive = true;
        const p = this.toLogical(touch.clientX, touch.clientY);
        if (this.touchBlocked) {
          this.markPress();
          this.pointer.x = p.x;
          this.pointer.y = p.y;
          this.pointer.clicked = true;
          continue;
        }
        if (this.handleTouchButton(p.x, p.y)) continue;
        const gz = this.zoneProbe ? this.zoneProbe(p.x, p.y) : null;
        if (gz === "option") {
          this.markPress();
          this.pointer.x = p.x;
          this.pointer.y = p.y;
          this.pointer.clicked = true;
          continue;
        }
        const jz = TOUCH_CONFIG.joystickZone;
        const inJs = touch.clientX < window.innerWidth * jz.xMax && touch.clientY > window.innerHeight * jz.yMin;
        if (gz !== "rightclick" && inJs && !this.touch.joystick) {
          this.touch.joystick = { id: touch.identifier, ox: touch.clientX, oy: touch.clientY, x: touch.clientX, y: touch.clientY };
          continue;
        }
        if (!this.touch.drag) {
          this.touch.drag = {
            id: touch.identifier,
            x: p.x,
            y: p.y,
            startX: p.x,
            startY: p.y,
            held: 0,
            moved: false,
            fired: false,
            consumed: false,
            longPress: gz === "rightclick",
          };
          this.pointer.x = p.x;
          this.pointer.y = p.y;
        }
      }
      e.preventDefault();
    };
    const move = (e) => {
      const js = this.touch.joystick;
      if (js) {
        for (const touch of e.changedTouches) {
          if (touch.identifier === js.id) {
            js.x = touch.clientX;
            js.y = touch.clientY;
          }
        }
      }
      const d = this.touch.drag;
      if (d) {
        for (const touch of e.changedTouches) {
          if (touch.identifier === d.id) {
            const p = this.toLogical(touch.clientX, touch.clientY);
            d.x = p.x;
            d.y = p.y;
            if (Math.hypot(p.x - d.startX, p.y - d.startY) > TOUCH_CONFIG.dragThreshold) d.moved = true;
          }
        }
      }
      e.preventDefault();
    };
    const end = (e) => {
      const js = this.touch.joystick;
      if (js) {
        for (const touch of e.changedTouches) {
          if (touch.identifier === js.id) this.touch.joystick = null;
        }
      }
      const d = this.touch.drag;
      if (d) {
        for (const touch of e.changedTouches) {
          if (touch.identifier === d.id) this.finishDrag(d.id);
        }
      }
    };
    canvas.addEventListener("touchstart", start, { passive: false });
    canvas.addEventListener("touchmove", move, { passive: false });
    canvas.addEventListener("touchend", end);
    canvas.addEventListener("touchcancel", end);
  },

  finishDrag(id) {
    const d = this.touch.drag;
    if (!d || (id !== undefined && d.id !== id)) return;
    if (!d.moved && !d.fired && !d.consumed) {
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
    const d = this.touch.drag;
    if (!d || d.moved || d.fired || d.consumed || !d.longPress) return;
    d.held += dt;
    if (d.held * 1000 >= TOUCH_CONFIG.longPressMs) {
      this.pointer.x = d.x;
      this.pointer.y = d.y;
      this.pointer.rightClicked = true;
      d.fired = true;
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