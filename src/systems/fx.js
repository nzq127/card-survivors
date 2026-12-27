import { FX_CONFIG, TOUCH_CONFIG } from "../config.js";
import { spawnBurst } from "../entities/particles.js";
import { makeFloater } from "../entities/floater.js";
import { t } from "../data/zh-CN.js";
import { Input } from "../core/input.js";

let fpsEma = 60;
let warnedFx = false;

export function fxEnabled() {
  return FX_CONFIG.enabled === true;
}

export function fxDegraded() {
  return fxQuality() === "low";
}

export function warnFxOnce() {
  if (warnedFx) return;
  warnedFx = true;
  console.warn(t("fx.createFailed"));
}

export function pushEffectBounded(list, effect, cap) {
  try {
    const limit = Input.touchActive ? Math.min(cap, TOUCH_CONFIG.touchFx.effectsCap) : cap;
    if (list.length >= limit) list.shift();
    list.push(effect);
  } catch {
    warnFxOnce();
  }
}

export function fxQuality() {
  return FX_CONFIG.quality === "low" ? "low" : "high";
}

export function fxShakeEnabled() {
  return fxEnabled() && FX_CONFIG.shakeEnabled[fxQuality()] !== false;
}

export function fxTier(level, enhanced) {
  if (enhanced) return FX_CONFIG.tiers.boss;
  const lv = Math.max(1, Math.min(3, Math.floor(level || 1)));
  return FX_CONFIG.tiers[lv];
}

export function fxLevelOf(def) {
  return Math.max(1, Math.min(3, (def && def.level) || 1));
}

export function drawChainArc(ctx, e, cam) {
  const a = Math.max(0, e.life / e.maxLife);
  const tier = fxTier(e.fxLevel || 1, false);
  ctx.globalAlpha = a * 0.9;
  ctx.strokeStyle = e.color || "#81d4fa";
  ctx.lineWidth = 2 + (e.fxLevel || 1);
  ctx.lineCap = "round";
  for (let i = 0; i + 1 < e.points.length; i++) {
    const p0 = e.points[i];
    const p1 = e.points[i + 1];
    ctx.beginPath();
    ctx.moveTo(cam.sx(p0.x), cam.sy(p0.y));
    const mx = (p0.x + p1.x) / 2 + (i % 2 === 0 ? 10 : -10);
    const my = (p0.y + p1.y) / 2 + (i % 2 === 0 ? -10 : 10);
    ctx.lineTo(cam.sx(mx), cam.sy(my));
    ctx.lineTo(cam.sx(p1.x), cam.sy(p1.y));
    ctx.stroke();
  }
  if ((e.fxLevel || 1) >= 3) {
    ctx.globalAlpha = a * 0.4;
    ctx.lineWidth = 6;
    for (let i = 0; i + 1 < e.points.length; i++) {
      ctx.beginPath();
      ctx.moveTo(cam.sx(e.points[i].x), cam.sy(e.points[i].y));
      ctx.lineTo(cam.sx(e.points[i + 1].x), cam.sy(e.points[i + 1].y));
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function strokeChainJitter(ctx, e, cam, jitterScale) {
  const dx = e.to.x - e.from.x;
  const dy = e.to.y - e.from.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const segments = e.segments || 6;
  const jitter = (e.jitter || 12) * jitterScale;
  ctx.beginPath();
  ctx.moveTo(cam.sx(e.from.x), cam.sy(e.from.y));
  for (let i = 1; i < segments; i++) {
    const k = i / segments;
    const off = (i % 2 === 0 ? 1 : -1) * jitter * (0.45 + 0.55 * Math.sin(i * 2.7 + e.index * 1.3));
    ctx.lineTo(cam.sx(e.from.x + dx * k + nx * off), cam.sy(e.from.y + dy * k + ny * off));
  }
  ctx.lineTo(cam.sx(e.to.x), cam.sy(e.to.y));
  ctx.stroke();
}

export function drawChainSeg(ctx, e, cam) {
  const a = Math.max(0, e.life / e.maxLife);
  const alpha = (e.alpha ?? 1) * a;
  ctx.lineCap = "round";
  ctx.globalAlpha = alpha * 0.3;
  ctx.strokeStyle = e.color;
  ctx.lineWidth = (e.width || 3) * 2.4;
  strokeChainJitter(ctx, e, cam, 0.6);
  ctx.globalAlpha = alpha;
  ctx.lineWidth = e.width || 3;
  strokeChainJitter(ctx, e, cam, 1);
  ctx.globalAlpha = 1;
}

export function fxParticleCount(base) {
  const scale = (FX_CONFIG.particleScale[fxQuality()] ?? 1) * (Input.touchActive ? TOUCH_CONFIG.touchFx.particleScale : 1);
  return Math.max(1, Math.round(base * scale));
}

export function spawnHitSparks(particles, x, y, tier, bloodColor) {
  if (!fxEnabled() || !particles || !tier) return;
  const n = fxParticleCount(tier.particles);
  spawnBurst(particles, x, y, tier.glow, n, {
    speedMax: 70 + tier.sparkRadius * 2.5,
    life: tier.life,
    rMax: 1.5 + tier.sizeScale * 1.6,
  });
  if (bloodColor) {
    spawnBurst(particles, x, y, bloodColor, Math.max(2, Math.round(n / 2)), {
      speedMax: 60 + tier.sparkRadius * 2,
      life: tier.life * 0.9,
      rMax: 1.2 + tier.sizeScale,
    });
  }
}

export function spawnMuzzleFx(particles, x, y, tier) {
  if (!fxEnabled() || !particles || !tier) return;
  spawnBurst(particles, x, y, tier.glow, fxParticleCount(tier.muzzle), {
    speedMax: 120,
    life: 0.2,
    rMax: 2,
  });
}

export function spawnCritFlash(particles, x, y) {
  if (!fxEnabled() || !particles) return;
  const c = FX_CONFIG.crit;
  spawnBurst(particles, x, y, c.flashColor, fxParticleCount(c.flashParticles), {
    speedMax: 240,
    life: 0.3,
    rMax: 3.5,
  });
}

export function spawnBurstFx(particles, x, y, tier) {
  if (!fxEnabled() || !particles || !tier || !(tier.burst > 0)) return;
  spawnBurst(particles, x, y, tier.glow, fxParticleCount(tier.burst), {
    speedMax: 280,
    life: tier.life * 1.25,
    rMax: 3 + tier.sizeScale * 2,
  });
}

export function applyShake(game, tier) {
  if (!game || !tier || !(tier.shake > 0) || !fxShakeEnabled()) return;
  game.shake = FX_CONFIG.shakeTime;
  game.shakeMag = tier.shake * (Input.touchActive ? TOUCH_CONFIG.touchFx.shakeScale : 1);
}

export function applyHitStop(game, tier) {
  if (!game || !fxEnabled() || !tier || !(tier.hitStop > 0)) return false;
  if ((game.fxHitStopCd || 0) > 0) return false;
  game.hitStop = Math.min(tier.hitStop, FX_CONFIG.hitStopMax);
  game.fxHitStopCd = FX_CONFIG.hitStopCooldown;
  return true;
}

export function floaterSize(base, tier, crit) {
  if (!fxEnabled()) return base;
  let s = base * ((tier && tier.floaterScale) || 1);
  if (crit) s *= FX_CONFIG.crit.floaterScale || 1;
  return Math.round(s);
}

export function ultimateFloaterSpec(skillId) {
  const key = `fx.ultimate.${skillId}`;
  const named = t(key);
  if (named !== key) {
    return { text: named, color: FX_CONFIG.tiers[3].glow, size: 24, life: 1.6 };
  }
  return {
    text: t("fx.level3", { name: t(`skill.${skillId}.name`) }),
    color: FX_CONFIG.tiers[3].glow,
    size: 21,
    life: 1.4,
  };
}

export function playUltimateFloater(floaters, skillId, x, y, game) {
  if (!fxEnabled() || !floaters || !skillId || !game) return;
  game.fxUltCd = game.fxUltCd || {};
  const now = game.elapsed || 0;
  if ((game.fxUltCd[skillId] || 0) > now) return;
  game.fxUltCd[skillId] = now + FX_CONFIG.ultimateCooldown;
  const spec = ultimateFloaterSpec(skillId);
  makeFloater(floaters, x, y, spec.text, { color: spec.color, size: spec.size, life: spec.life });
}

export function noteFrame(dt) {
  if (!FX_CONFIG.autoDegrade) return;
  if (dt > 0 && Number.isFinite(dt)) fpsEma = fpsEma * 0.95 + (1 / dt) * 0.05;
  if (FX_CONFIG.quality === "high" && fpsEma < FX_CONFIG.degradeFps) FX_CONFIG.quality = "low";
}