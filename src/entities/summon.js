import { t } from "../data/zh-CN.js";
import { FONT } from "../config.js";
import { makeFloater } from "./floater.js";

let summonSeq = 0;

export class Summon {
  constructor(opts) {
    this.id = opts.id ?? `summon-${++summonSeq}`;
    this.x = opts.x;
    this.y = opts.y;
    this.maxHp = opts.maxHp;
    this.hp = opts.maxHp;
    this.speed = opts.speed;
    this.cooldown = opts.cooldown;
    this.range = opts.range;
    this.projectileSpeed = opts.projectileSpeed;
    this.radius = opts.radius;
    this.color = opts.color;
    this.downRegen = opts.downRegen;
    this.follow = opts.follow;
    this.hitCd = opts.hitCd;
    this.life = opts.life ?? Infinity;
    this.inherited = opts.inherited ?? [];
    this.buffs = {};
    for (const inh of this.inherited) this.buffs[inh.skillId] = { level: 1, params: inh.params };
    this.expired = false;
    this.state = "active";
    this.timer = 0;
    this.weak = null;
    this.contactCd = 0;
    this.wobble = Math.random() * Math.PI * 2;
  }

  reduceFactor() {
    const guard = this.buffs.guardAura;
    return guard ? guard.params.reduce || 0 : 0;
  }

  update(dt, ctx) {
    const p = ctx.player;
    if (this.state === "active") {
      this.life -= dt;
      if (this.life <= 0) {
        this.expired = true;
        return;
      }
    }
    if (this.state === "down") {
      this.hp += this.downRegen * dt;
      if (this.hp >= this.maxHp) {
        this.hp = this.maxHp;
        this.state = "active";
        makeFloater(ctx.floaters, this.x, this.y - 26, t("summon.back"), {
          color: "#a5d6a7",
          size: 15,
          life: 1.8,
        });
      }
      return;
    }
    if (this.weak) {
      this.weak.time -= dt;
      if (this.weak.time <= 0) {
        this.weak = null;
        makeFloater(ctx.floaters, this.x, this.y - 26, t("summon.weakEnd"), {
          color: "#c5e1a5",
          size: 15,
          life: 1.8,
        });
      }
    }
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > this.follow) {
      const sp = this.speed * (this.weak ? this.weak.speedMul : 1);
      this.x += (dx / d) * sp * dt;
      this.y += (dy / d) * sp * dt;
    }
    this.timer -= dt;
    this.contactCd = Math.max(0, this.contactCd - dt);
    const locked = !!ctx.lockActive;
    const dmgMul = (this.weak ? this.weak.dmgMul : 1) * (locked ? ctx.lockDmgMul || 1 : 1);
    const cd = this.cooldown / (this.weak ? this.weak.speedMul : 1);
    let target = null;
    let best = Infinity;
    for (const e of ctx.enemies) {
      if (!e.alive) continue;
      const ed = Math.hypot(e.x - this.x, e.y - this.y);
      if (ed <= this.range && ed < best) {
        best = ed;
        target = e;
      }
    }
    if (this.timer <= 0 && target) {
      this.timer = cd;
      const ang = Math.atan2(target.y - this.y, target.x - this.x);
      ctx.projectiles.push({
        x: this.x,
        y: this.y,
        vx: Math.cos(ang) * this.projectileSpeed,
        vy: Math.sin(ang) * this.projectileSpeed,
        speed: this.projectileSpeed,
        dmg: Math.max(1, Math.round((ctx.dmgBase || 10) * dmgMul)),
        crit: false,
        pierce: 1,
        life: this.range / this.projectileSpeed + 0.3,
        r: 5,
        color: this.color,
        shape: "arrow",
        boomer: false,
        t: 0,
        outTime: 0,
        hit: new Set(),
        alive: true,
        fxLevel: 2,
        skillId: ctx.skillId || null,
      });
    }
    if (this.contactCd <= 0 && !locked) {
      for (const e of ctx.enemies) {
        if (!e.alive) continue;
        const rr = this.radius + (e.radius ?? 14);
        if (Math.hypot(e.x - this.x, e.y - this.y) < rr) {
          this.hp -= e.dmg * (1 - this.reduceFactor());
          this.contactCd = this.hitCd;
          if (this.hp <= 0) {
            this.hp = 0;
            this.state = "down";
            makeFloater(ctx.floaters, this.x, this.y - 26, t("summon.down"), {
              color: "#90a4ae",
              size: 15,
              life: 2.0,
            });
          }
          break;
        }
      }
    }
  }
}

export function drawSummon(ctx, s, cam, time) {
  const x = cam.sx(s.x);
  const y = cam.sy(s.y);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(x, y + s.radius * 0.8, s.radius * 0.9, s.radius * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  const bw = 44;
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(x - bw / 2, y - s.radius - 16, bw, 5);
  ctx.fillStyle = s.state === "down" ? "#90a4ae" : "#66bb6a";
  ctx.fillRect(x - bw / 2, y - s.radius - 16, bw * Math.max(0, s.hp / s.maxHp), 5);
  ctx.fillStyle = "#c5e1a5";
  ctx.font = `10px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText(t("summon.label"), x, y - s.radius - 20);
  for (let i = 0; i < s.inherited.length; i++) {
    ctx.fillStyle = s.inherited[i].icon;
    ctx.beginPath();
    ctx.arc(x - 10 + i * 10, y - s.radius - 34, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  if (s.state === "down") {
    ctx.fillStyle = "#78909c";
    ctx.beginPath();
    ctx.ellipse(x, y, s.radius, s.radius * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#b0bec5";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, s.radius + 5, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }
  const bob = Math.sin(time * 6 + s.wobble) * 2;
  const main = s.weak ? "#8a9a8b" : s.color;
  const dark = s.weak ? "#6b7a6c" : "#1b5e20";
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(x - 4, y + bob - 4);
  ctx.lineTo(x - 9, y + bob + 8);
  ctx.lineTo(x - 2, y + bob + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = main;
  ctx.fillRect(x - 3, y + bob - 5, 6, 10);
  ctx.fillStyle = "#ffcc80";
  ctx.beginPath();
  ctx.arc(x, y + bob - 9, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - 4, y + bob - 10);
  ctx.lineTo(x - 6, y + bob - 13);
  ctx.lineTo(x - 3, y + bob - 11);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + 4, y + bob - 10);
  ctx.lineTo(x + 6, y + bob - 13);
  ctx.lineTo(x + 3, y + bob - 11);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = s.weak ? "#6b7a6c" : "#2e7d32";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x + 6, y + bob - 2, 6, -Math.PI / 2.4, Math.PI / 2.4);
  ctx.stroke();
  if (s.weak) {
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = "#90a4ae";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y + bob, s.radius + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}