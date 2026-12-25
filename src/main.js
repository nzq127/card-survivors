import { VIEW_W, VIEW_H } from "./config.js";
import { t } from "./data/zh-CN.js";
import { Game } from "./game.js";
import { startLoop } from "./core/loop.js";
import { Input } from "./core/input.js";
import { initAudio } from "./systems/audio.js";
import { drawOrientationHint } from "./ui/hud.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
document.title = t("app.title");

const view = { scale: 1, ox: 0, oy: 0, dpr: 1 };

function resize() {
  view.dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(window.innerWidth * view.dpr);
  canvas.height = Math.floor(window.innerHeight * view.dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  view.scale = scale;
  view.ox = (window.innerWidth - VIEW_W * scale) / 2;
  view.oy = (window.innerHeight - VIEW_H * scale) / 2;
}
window.addEventListener("resize", resize);
resize();

Input.toLogical = (x, y) => ({ x: (x - view.ox) / view.scale, y: (y - view.oy) / view.scale });
Input.attachKeyboard();
Input.attachMouse(canvas);
Input.attachTouch(canvas);

const unlock = () => initAudio();
window.addEventListener("pointerdown", unlock, { once: true });
window.addEventListener("keydown", unlock, { once: true });

const game = new Game();

startLoop(
  (dt) => game.update(dt),
  () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, view.dpr * view.ox, view.dpr * view.oy);
    game.render(ctx);
    if (Input.touchActive && window.innerHeight > window.innerWidth) drawOrientationHint(ctx);
  }
);