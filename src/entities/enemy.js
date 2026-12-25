import { ENEMY_TYPES, ENEMY_FX } from "../config.js";
import { fxEnabled } from "../systems/fx.js";

export class Enemy {
  constructor(type, x, y, hpMul) {
    const t = ENEMY_TYPES[type];
    this.type = type;
    this.x = x;
    this.y = y;
    this.hp = t.hp * hpMul;
    this.maxHp = this.hp;
    this.speed = t.speed;
    this.dmg = t.dmg;
    this.radius = t.radius;
    this.color = t.color;
    this.xp = t.xp;
    this.hitCd = 0;
    this.alive = true;
    this.wobble = Math.random() * Math.PI * 2;
    this.windup = 0;
    this.windupMax = 0;
    this.windupKind = null;
    this.facing = 0;
  }

  update(dt, player) {
    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    this.facing = Math.atan2(dy, dx);
    if (this.windup <= 0) {
      this.x += (dx / d) * this.speed * dt;
      this.y += (dy / d) * this.speed * dt;
    }
    this.hitCd = Math.max(0, this.hitCd - dt);
    this.wobble += dt * 6;
  }

  draw(ctx, cam) {
    const x = cam.sx(this.x);
    const y = cam.sy(this.y);
    const winding = this.windup > 0;
    const prog = winding && this.windupMax > 0 ? 1 - this.windup / this.windupMax : 0;
    const r = this.radius * (1 + 0.08 * Math.sin(this.wobble)) * (winding ? 1 + 0.18 * prog : 1);
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (winding && fxEnabled()) {
      const color = this.type === "boss" ? ENEMY_FX.telegraph.bossColor : ENEMY_FX.telegraph.meleeColor;
      const mul = this.type === "boss" ? ENEMY_FX.boss.telegraphMul : 1;
      ctx.globalAlpha = 0.4 + 0.45 * prog;
      ctx.strokeStyle = color;
      ctx.lineWidth = ENEMY_FX.telegraph.arcWidth;
      ctx.beginPath();
      ctx.arc(x, y, (r + 12) * mul * (0.55 + 0.45 * prog), this.facing - 0.6, this.facing + 0.6);
      ctx.stroke();
      ctx.globalAlpha = 0.3 * prog;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (this.type === "boss") {
      ctx.strokeStyle = "#e1bee7";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, Math.PI * 2);
      ctx.stroke();
      const w = 90;
      ctx.fillStyle = "#222";
      ctx.fillRect(x - w / 2, y - r - 18, w, 8);
      ctx.fillStyle = "#ab47bc";
      ctx.fillRect(x - w / 2, y - r - 18, w * Math.max(0, this.hp / this.maxHp), 8);
    }
  }
}