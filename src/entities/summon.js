import { t } from "../data/zh-CN.js";
import { FONT } from "../config.js";
import { circleRectHit, obstacleRect } from "../dungeon/obstacles.js";
import { makeFloater } from "./floater.js";
import { spawnBurst } from "./particles.js";

function hitsObstacles(obs, x, y, r) {
  for (const o of obs) {
    if (!o.alive || o.kind === "semi") continue;
    if (circleRectHit(x, y, r, obstacleRect(o))) return true;
  }
  return false;
}

function bondSum(mirror, type) {
  if (!mirror || !mirror.bonds) return 0;
  let sum = 0;
  for (const b of mirror.bonds) {
    if (b.type === type) sum += b.value;
  }
  return sum;
}

export class Summon {
  constructor(opts) {
    this.id = opts.id ?? `summon-${Summon.seq++}`;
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
    this.mirror = opts.mirror ?? { talent: null, slots: [], triggers: {}, bonds: [] };
    this.kind = opts.kind ?? "summon";
    this.projectileShape = opts.projectileShape ?? "arrow";
    this.dmgBaseOverride = opts.dmgBase ?? null;
    this.life = opts.life ?? Infinity;
    this.buff = null;
    this.state = "active";
    this.timer = 0;
    this.weak = null;
    this.contactCd = 0;
    this.wobble = Math.random() * Math.PI * 2;
  }

  reduceFactor() {
    const guard = this.mirror.slots.find((s) => s.skillId === "guardAura");
    return guard ? guard.params.reduce || 0 : 0;
  }

  update(dt, ctx) {
    const p = ctx.player;
    if (this.life !== Infinity) {
      this.life -= dt;
      if (this.life <= 0) {
        this.expired = true;
        makeFloater(ctx.floaters, this.x, this.y - 26, t("summon.despawned"), {
          color: "#b0bec5",
          size: 15,
          life: 1.6,
        });
        spawnBurst(ctx.particles, this.x, this.y, "#b0bec5", 10, { speedMax: 120, life: 0.4, rMax: 3 });
        return;
      }
    }
    if (this.buff) {
      this.buff.time -= dt;
      if (this.buff.time <= 0) this.buff = null;
    }
    if (this.state === "down") {
      this.hp += this.downRegen * (ctx.regenMul || 1) * dt;
      if (this.hp >= this.maxHp) {
        this.hp = this.maxHp;
        this.state = "active";
        if (ctx.moonBuff) {
          this.buff = { time: ctx.moonBuff.time, dmgMul: 1 + ctx.moonBuff.dmgPct / 100 };
        }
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
    if (d > this.follow && this.kind !== "mirror") {
      const sp = this.speed * (ctx.summonSpeedMul || 1) * (this.weak ? this.weak.speedMul : 1);
      const obs = ctx.obstacles || [];
      const nx = this.x + (dx / d) * sp * dt;
      if (!hitsObstacles(obs, nx, this.y, this.radius)) this.x = nx;
      const ny = this.y + (dy / d) * sp * dt;
      if (!hitsObstacles(obs, this.x, ny, this.radius)) this.y = ny;
    }
    for (const other of ctx.summons || []) {
      if (other === this) continue;
      const ox = this.x - other.x;
      const oy = this.y - other.y;
      const od = Math.hypot(ox, oy) || 1;
      const minD = this.radius + other.radius;
      if (od < minD) {
        this.x += (ox / od) * (minD - od) * 0.5;
        this.y += (oy / od) * (minD - od) * 0.5;
      }
    }
    const pd = Math.hypot(p.x - this.x, p.y - this.y) || 1;
    if (pd < this.radius + p.radius) {
      const push = this.radius + p.radius - pd;
      this.x -= ((p.x - this.x) / pd) * push;
      this.y -= ((p.y - this.y) / pd) * push;
    }
    this.timer -= dt;
    this.contactCd = Math.max(0, this.contactCd - dt);
    const locked = !!ctx.lockActive;
    const dmgMul =
      (this.weak ? this.weak.dmgMul : 1) *
      (locked ? ctx.lockDmgMul || 1 : 1) *
      (this.buff ? this.buff.dmgMul : 1) *
      (ctx.summonDmgMul || 1) *
      (1 + bondSum(this.mirror, "damagePercent") / 100);
    const critChance = bondSum(this.mirror, "critRate");
    const cd = (ctx.cooldown ?? this.cooldown) / (this.weak ? this.weak.speedMul : 1);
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
      const crit = ctx.rng ? ctx.rng() < critChance : false;
      ctx.projectiles.push({
        x: this.x,
        y: this.y,
        vx: Math.cos(ang) * this.projectileSpeed,
        vy: Math.sin(ang) * this.projectileSpeed,
        speed: this.projectileSpeed,
        dmg: Math.max(1, Math.round((this.dmgBaseOverride ?? ctx.dmgBase ?? 10) * dmgMul * (crit ? 2 : 1))),
        crit,
        pierce: 1,
        life: this.range / this.projectileSpeed + 0.3,
        r: 5,
        color: this.color,
        shape: this.projectileShape,
        boomer: false,
        t: 0,
        outTime: 0,
        hit: new Set(),
        alive: true,
        fxLevel: 2,
        skillId: ctx.skillId || null,
      });
      if (ctx.beastChance && ctx.rng && ctx.rng() < ctx.beastChance) {
        const ang2 = ang + 0.12;
        ctx.projectiles.push({
          x: this.x,
          y: this.y,
          vx: Math.cos(ang2) * this.projectileSpeed,
          vy: Math.sin(ang2) * this.projectileSpeed,
          speed: this.projectileSpeed,
          dmg: Math.max(1, Math.round((this.dmgBaseOverride ?? ctx.dmgBase ?? 10) * dmgMul * 0.5)),
          crit: false,
          pierce: 1,
          life: this.range / this.projectileSpeed + 0.3,
          r: 3.5,
          color: this.color,
          shape: this.projectileShape,
          boomer: false,
          t: 0,
          outTime: 0,
          hit: new Set(),
          alive: true,
          fxLevel: 2,
          skillId: ctx.skillId || null,
        });
      }
      const mir = this.mirror;
      if (mir && mir.triggers && ctx.rng) {
        const chain = mir.triggers.chain;
        if (chain && ctx.rng() < chain.chainChance) {
          let other = null;
          let bd = Infinity;
          for (const e of ctx.enemies) {
            if (!e.alive || e === target) continue;
            const ed = Math.hypot(e.x - this.x, e.y - this.y);
            if (ed <= chain.chainRadius && ed < bd) {
              bd = ed;
              other = e;
            }
          }
          if (other && ctx.damageEnemy) ctx.damageEnemy(other, chain.chainDamage, false, 1, "chain");
        }
        const slow = mir.triggers.slow;
        if (slow && ctx.rng() < slow.chainChance) {
          if (ctx.slowEnemy) ctx.slowEnemy(target, slow.slowFactor, slow.slowDuration);
        }
      }
    }
    if (this.contactCd <= 0 && !locked && this.kind !== "mirror") {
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

Summon.seq = 0;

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
  const icons = s.mirror ? s.mirror.slots : [];
  for (let i = 0; i < icons.length && i < 6; i++) {
    const sk = icons[i];
    ctx.fillStyle = sk.icon || "#81c784";
    ctx.beginPath();
    ctx.arc(x - 15 + i * 10, y - s.radius - 34, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
}