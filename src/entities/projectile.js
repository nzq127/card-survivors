import { FX_CONFIG } from "../config.js";
import { fxEnabled } from "../systems/fx.js";

export function updateProjectile(p, dt, player) {
  p.life -= dt;
  if (p.boomer) {
    p.t += dt;
    if (p.t > p.outTime) {
      const dx = player.x - p.x;
      const dy = player.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      p.vx = (dx / d) * p.speed;
      p.vy = (dy / d) * p.speed;
      if (d < 26) {
        p.alive = false;
        return;
      }
    }
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (p.life <= 0) p.alive = false;
}

export function drawProjectiles(ctx, list, cam) {
  for (const p of list) {
    const lv = fxEnabled() ? Math.max(1, Math.min(3, p.fxLevel || 1)) : 1;
    const tier = FX_CONFIG.tiers[lv];
    const segs = tier.trail || 0;
    for (let s = 0; s < segs; s++) {
      const len = (tier.trailLen || 0.08) * (1 + s * 0.7);
      const tx = p.x - (p.vx || 0) * len;
      const ty = p.y - (p.vy || 0) * len;
      ctx.globalAlpha = 0.45 - s * 0.18;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(1, p.r * (tier.trailWidth || 1) * (1 - s * 0.35));
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cam.sx(tx), cam.sy(ty));
      ctx.lineTo(cam.sx(p.x), cam.sy(p.y));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (lv >= 3) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = tier.glow;
      ctx.beginPath();
      ctx.arc(cam.sx(p.x), cam.sy(p.y), p.r * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    const px = cam.sx(p.x);
    const py = cam.sy(p.y);
    if (p.shape === "ring") {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, p.r * 0.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === "arrow") {
      const ang = Math.atan2(p.vy || 0, p.vx || 1);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px - Math.cos(ang) * p.r * 2.2, py - Math.sin(ang) * p.r * 2.2);
      ctx.lineTo(px + Math.cos(ang) * p.r * 1.6, py + Math.sin(ang) * p.r * 1.6);
      ctx.stroke();
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(ang) * p.r * 2.4, py + Math.sin(ang) * p.r * 2.4);
      ctx.lineTo(px + Math.cos(ang + 2.6) * p.r, py + Math.sin(ang + 2.6) * p.r);
      ctx.lineTo(px + Math.cos(ang - 2.6) * p.r, py + Math.sin(ang - 2.6) * p.r);
      ctx.closePath();
      ctx.fill();
    } else if (p.shape === "potion") {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py + 1, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#eceff1";
      ctx.fillRect(px - p.r * 0.35, py - p.r * 1.5, p.r * 0.7, p.r);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py - p.r * 1.5, p.r * 0.35, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === "homing") {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, p.r + 3 + Math.sin((p.vx + p.vy) * 0.05) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (p.shape === "powder") {
      ctx.fillStyle = p.color;
      for (let i = 0; i < 4; i++) {
        const ang = (p.vx + p.vy) * 0.02 + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(px + Math.cos(ang) * p.r * 0.8, py + Math.sin(ang) * p.r * 0.8, p.r * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      if (p.trail) {
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(px - (p.vx || 0) * 0.06, py - (p.vy || 0) * 0.06);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}