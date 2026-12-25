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
  innerWidth: 1600,
  innerHeight: 1000,
  addEventListener() {},
};

const { Game } = await import("../src/game.js");
const { Input } = await import("../src/core/input.js");
const { VIEW_W, VIEW_H } = await import("../src/config.js");
const { uiRects } = await import("../src/ui/overlays.js");

const winW = 1600;
const winH = 1000;
const scale = Math.min(winW / VIEW_W, winH / VIEW_H);
const ox = (winW - VIEW_W * scale) / 2;
const oy = (winH - VIEW_H * scale) / 2;
Input.toLogical = (x, y) => ({ x: (x - ox) / scale, y: (y - oy) / scale });

const game = new Game();

const btn = uiRects.start;
const screenX = (btn.x + btn.w / 2) * scale + ox;
const screenY = (btn.y + btn.h / 2) * scale + oy;

const p = Input.toLogical(screenX, screenY);
console.log("scale:", scale, "ox:", ox, "oy:", oy);
console.log("click logical:", p.x.toFixed(1), p.y.toFixed(1));

Input.pointer.x = p.x;
Input.pointer.y = p.y;
Input.pointer.clicked = true;

game.update(1 / 60);
console.log("state after click:", game.state);

Input.flushFrame();
for (let i = 0; i < 120; i++) game.update(1 / 60);
console.log("state after 2s:", game.state, "enemies:", game.enemies.length, "hp:", game.player.hp);

if (game.state !== "playing") {
  console.error("CLICK TEST FAIL");
  process.exit(1);
}
console.log("CLICK TEST OK");