import { FONT } from "../config.js";

export function makeFloater(list, x, y, text, opts = {}) {
  const life = opts.life ?? 0.9;
  list.push({
    x,
    y,
    text,
    life,
    maxLife: life,
    color: opts.color ?? "#ffffff",
    size: opts.size ?? 16,
    vy: opts.vy ?? -40,
    outline: opts.outline ?? null,
    alive: true,
  });
}

export function updateFloaters(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i];
    f.life -= dt;
    f.y += f.vy * dt;
    if (f.life <= 0) {
      list[i] = list[list.length - 1];
      list.pop();
    }
  }
}

export function drawFloaters(ctx, list, cam) {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const f of list) {
    ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
    ctx.font = `${f.size}px ${FONT}`;
    if (f.outline) {
      ctx.strokeStyle = f.outline;
      ctx.lineWidth = 3;
      ctx.strokeText(f.text, cam.sx(f.x), cam.sy(f.y));
    }
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, cam.sx(f.x), cam.sy(f.y));
  }
  ctx.globalAlpha = 1;
}