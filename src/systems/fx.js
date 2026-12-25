import { FX_CONFIG } from "../config.js";
import { spawnBurst } from "../entities/particles.js";
import { makeFloater } from "../entities/floater.js";
import { t } from "../data/zh-CN.js";

let fpsEma = 60;

export function fxEnabled() {
  return FX_CONFIG.enabled === true;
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

export function fxParticleCount(base) {
  const scale = FX_CONFIG.particleScale[fxQuality()] ?? 1;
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
  game.shakeMag = tier.shake;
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