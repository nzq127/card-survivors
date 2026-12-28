import { VIEW_W, VIEW_H } from "./config.js";
import { t } from "./data/zh-CN.js";
import { Game } from "./game.js";
import { startLoop } from "./core/loop.js";
import { Input } from "./core/input.js";
import { initAudio } from "./systems/audio.js";
import { drawPortraitGuide, drawTouchKeyHint } from "./ui/touch-ui.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
document.title = t("app.title");

const view = { scale: 1, ox: 0, oy: 0, dpr: 1, rectLeft: 0, rectTop: 0 };

function resize() {
  view.dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(window.innerWidth * view.dpr);
  canvas.height = Math.floor(window.innerHeight * view.dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  const rect = canvas.getBoundingClientRect();
  view.rectLeft = rect.left || 0;
  view.rectTop = rect.top || 0;
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  view.scale = scale;
  view.ox = (window.innerWidth - VIEW_W * scale) / 2;
  view.oy = (window.innerHeight - VIEW_H * scale) / 2;
}
function measureSafeInsets() {
  if (typeof document.createElement !== "function") return;
  const read = (value) => {
    const probe = document.createElement("div");
    probe.style.cssText = `position:fixed;top:0;left:0;width:${value};height:0;visibility:hidden;pointer-events:none;`;
    document.body.appendChild(probe);
    const px = probe.offsetWidth;
    probe.remove();
    return px;
  };
  const scale = view.scale || 1;
  Input.applySafeInsets({
    left: read("env(safe-area-inset-left)") / scale,
    right: read("env(safe-area-inset-right)") / scale,
    top: read("env(safe-area-inset-top)") / scale,
    bottom: read("env(safe-area-inset-bottom)") / scale,
  });
}

function onResize() {
  resize();
  measureSafeInsets();
}
window.addEventListener("resize", onResize);
window.addEventListener("orientationchange", onResize);
onResize();

if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) Input.touchActive = true;

Input.toLogical = (x, y) => ({
  x: (x - view.rectLeft - view.ox) / view.scale,
  y: (y - view.rectTop - view.oy) / view.scale,
});
Input.attachKeyboard();
Input.attachMouse(canvas);
Input.attachTouch(canvas);

const unlock = () => initAudio();
window.addEventListener("pointerdown", unlock, { once: true });
window.addEventListener("keydown", unlock, { once: true });

const game = new Game();

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) game.relockLandscape();
});
document.addEventListener("fullscreenchange", () => {
  game.relockLandscape();
});

startLoop(
  (dt) => game.update(dt),
  () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, view.dpr * view.ox, view.dpr * view.oy);
    game.render(ctx);
    if (game.touchKeyHint) drawTouchKeyHint(ctx);
    if (game.portraitGuideVisible()) drawPortraitGuide(ctx, game);
  }
);
