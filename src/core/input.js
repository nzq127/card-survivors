import { VIEW_W, VIEW_H } from "../config.js";

const keys = new Set();
let confirmFlag = false;
let cancelFlag = false;
let digitFlag = 0;
let equipSelectFlag = 0;
let skillRemoveFlag = false;
let skillPanelFlag = false;
let debugUpgradeFlag = false;

export const Input = {
  move: { x: 0, y: 0 },
  pointer: { x: 0, y: 0, clicked: false, down: false, rightClicked: false },
  touch: { joystick: null },
  touchActive: false,
  muted: false,
  debugMove: false,
  wheelDelta: 0,
  touchButtonRects: {
    confirm: { x: VIEW_W - 170, y: VIEW_H - 100, w: 150, h: 64 },
    cancel: { x: VIEW_W - 335, y: VIEW_H - 100, w: 150, h: 64 },
  },
  toLogical(x, y) {
    return { x, y };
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

  handleTouchButton(lx, ly) {
    const name = this.touchButtonAt(lx, ly);
    if (name === "confirm") {
      confirmFlag = true;
      return true;
    }
    if (name === "cancel") {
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
        if (this.handleTouchButton(p.x, p.y)) continue;
        if (touch.clientX < window.innerWidth / 2 && !this.touch.joystick) {
          this.touch.joystick = { id: touch.identifier, ox: touch.clientX, oy: touch.clientY, x: touch.clientX, y: touch.clientY };
        } else {
          this.pointer.x = p.x;
          this.pointer.y = p.y;
          this.pointer.clicked = true;
        }
      }
      e.preventDefault();
    };
    const move = (e) => {
      const js = this.touch.joystick;
      if (!js) return;
      for (const touch of e.changedTouches) {
        if (touch.identifier === js.id) {
          js.x = touch.clientX;
          js.y = touch.clientY;
        }
      }
      e.preventDefault();
    };
    const end = (e) => {
      const js = this.touch.joystick;
      if (!js) return;
      for (const touch of e.changedTouches) {
        if (touch.identifier === js.id) this.touch.joystick = null;
      }
    };
    canvas.addEventListener("touchstart", start, { passive: false });
    canvas.addEventListener("touchmove", move, { passive: false });
    canvas.addEventListener("touchend", end);
    canvas.addEventListener("touchcancel", end);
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
      if (d > 8) {
        const m = Math.min(1, d / 60);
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
  },
};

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