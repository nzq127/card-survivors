import { PLAYER, HIT_FEEDBACK, HIT_COLORS, ENEMY_FX, PLAYER_ART } from "../config.js";
import { t } from "../data/zh-CN.js";
import { compact } from "../core/pool.js";
import { makeGem } from "../entities/gem.js";
import { spawnParticles, spawnBurst } from "../entities/particles.js";
import { makeFloater } from "../entities/floater.js";
import { updateProjectile } from "../entities/projectile.js";
import { sfx } from "./audio.js";
import { applyLifesteal } from "./character.js";
import { onEnemyHit, onKill, onPlayerDamaged, tryUnbreakable } from "./skill-effects.js";
import {
  fxTier,
  fxLevelOf,
  fxEnabled,
  fxShakeEnabled,
  fxParticleCount,
  spawnHitSparks,
  spawnMuzzleFx,
  spawnCritFlash,
  spawnBurstFx,
  applyShake,
  applyHitStop,
  floaterSize,
  playUltimateFloater,
  drawChainArc,
  drawChainSeg,
} from "./fx.js";

function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function calcDamage(player, base) {
  let dmg = base * player.stats.dmgMul * (player.bloodRageMul || 1);
  const critChance = Math.min(0.6, (player.stats.critChance || 0) + 0.12 * (player.stacks.crit || 0));
  const crit = Math.random() < critChance;
  if (crit) dmg *= 2;
  return { dmg: Math.max(1, Math.round(dmg)), crit };
}

export function damageEnemy(game, enemy, dmg, crit, fxLevel = 1, skillId = null) {
  if (!enemy.alive) return;
  if (game.markCombatAttack) game.markCombatAttack();
  enemy.hp -= dmg;
  const enhanced = enemy.type === "boss" || !!enemy.affix;
  const tier = fxTier(fxLevel, enhanced);
  spawnHitSparks(game.particles, enemy.x, enemy.y, tier, enemy.color);
  if (crit) spawnCritFlash(game.particles, enemy.x, enemy.y);
  if (tier.burst) spawnBurstFx(game.particles, enemy.x, enemy.y, tier);
  applyShake(game, tier);
  applyHitStop(game, tier);
  makeFloater(
    game.floaters,
    enemy.x,
    enemy.y - enemy.radius,
    t(crit ? "floater.crit" : "floater.damage", { v: dmg }),
    { color: crit ? "#ffb300" : "#ffffff", size: floaterSize(crit ? 20 : 15, tier, crit) }
  );
  if (skillId && fxLevel >= 3) {
    playUltimateFloater(game.floaters, skillId, enemy.x, enemy.y - enemy.radius - 22, game);
  }
  applyLifesteal(game.player, game.floaters, dmg);
  if (enemy.hp <= 0) killEnemy(game, enemy);
}

function killEnemy(game, enemy) {
  if (!enemy.alive) return;
  enemy.alive = false;
  game.kills++;
  if (game.skillHost) onKill(game.skillHost(), enemy);
  game.gems.push(makeGem(enemy.x, enemy.y, enemy.xp));
  const enhanced = enemy.type === "boss" || !!enemy.affix;
  const n = fxEnabled() ? fxParticleCount(enhanced ? 24 : 8) : enemy.type === "boss" ? 24 : 6;
  spawnBurst(game.particles, enemy.x, enemy.y, enemy.color, n, { speedMax: 210, life: 0.5, rMax: 3.5 });
  sfx("kill");
  const blast = game.player.stacks.blast || 0;
  if (blast > 0) {
    spawnParticles(game.particles, enemy.x, enemy.y, "#ff7043", 10);
    for (const other of game.enemies) {
      if (other.alive && other !== enemy && dist2(other, enemy) < 70 * 70) {
        damageEnemy(game, other, 15 * blast, false);
      }
    }
  }
}

function nearestEnemy(game, p, maxDist) {
  let best = null;
  let bd = maxDist * maxDist;
  for (const e of game.enemies) {
    if (!e.alive) continue;
    const d = dist2(e, p);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}

export function updateWeapons(game, dt) {
  const p = game.player;
  for (const w of p.weapons) {
    w.timer -= dt;
    if (w.timer > 0) continue;
    const def = w.def;
    const par = def.params;
    if (def.behavior === "aura") {
      w.timer = (par.tick * p.stats.cdMul) / (p.stats.atkSpeedMul || 1);
      const lvl = fxLevelOf(def);
      const tier = fxTier(lvl, false);
      let hitAny = false;
      for (const e of game.enemies) {
        if (e.alive && dist2(e, p) < par.radius * par.radius) {
          const { dmg, crit } = calcDamage(p, par.damage);
          damageEnemy(game, e, dmg, crit, lvl, def.id);
          hitAny = true;
        }
      }
      if (hitAny) {
        sfx("hit");
        if (fxEnabled() && tier.pulseLife > 0) {
          game.effects.push({ kind: "pulse", x: p.x, y: p.y, radius: par.radius, life: tier.pulseLife, maxLife: tier.pulseLife, color: tier.glow });
        }
      }
      continue;
    }
    const target = nearestEnemy(game, p, def.behavior === "arc" ? par.radius * 1.4 : 900);
    if (!target) continue;
    const windFx = (game.skills && game.skills.activeEffects && game.skills.activeEffects.windwalker) || null;
    const windMul = 1 / (1 + (windFx ? Math.min(p.windStacks || 0, windFx.maxStacks) * windFx.speedPerStack : 0) / 100);
    w.timer = ((par.cooldown || par.tick) * p.stats.cdMul) / (p.bloodRageSpeedMul || 1) * windMul / (p.stats.atkSpeedMul || 1);
    p.attackAnim = PLAYER_ART.attackTime;
    const magFx = (game.skills && game.skills.activeEffects && game.skills.activeEffects.spareMagazine) || null;
    if (magFx && Math.random() < magFx.chance) {
      w.timer = 0;
      if (fxEnabled()) {
        makeFloater(game.floaters, p.x, p.y - 30, t("skill.trigger.magazine"), { color: "#a1887f", size: 13, life: 0.8 });
      }
    }
    if (def.behavior === "projectile") {
      const ang0 = Math.atan2(target.y - p.y, target.x - p.x);
      const lvl = fxLevelOf(def);
      spawnMuzzleFx(game.particles, p.x, p.y, fxTier(lvl, false));
      for (let i = 0; i < par.count; i++) {
        const ang = ang0 + (i - (par.count - 1) / 2) * 0.16;
        const { dmg, crit } = calcDamage(p, par.damage);
        game.projectiles.push({
          x: p.x,
          y: p.y,
          vx: Math.cos(ang) * par.speed,
          vy: Math.sin(ang) * par.speed,
          speed: par.speed,
          dmg,
          crit,
          pierce: par.pierce + (p.nextPierce ? 1 : 0),
          life: 1.6,
          r: 6,
          color: def.color || "#ffd166",
          trail: !!def.trail,
          boomer: false,
          t: 0,
          outTime: 0,
          hit: new Set(),
          alive: true,
          fxLevel: lvl,
          skillId: def.id,
        });
      }
      p.nextPierce = false;
      sfx("shoot");
    } else if (def.behavior === "boomerang") {
      const ang = Math.atan2(target.y - p.y, target.x - p.x);
      const lvl = fxLevelOf(def);
      spawnMuzzleFx(game.particles, p.x, p.y, fxTier(lvl, false));
      const { dmg, crit } = calcDamage(p, par.damage);
      game.projectiles.push({
        x: p.x,
        y: p.y,
        vx: Math.cos(ang) * par.speed,
        vy: Math.sin(ang) * par.speed,
        speed: par.speed,
        dmg,
        crit,
        pierce: par.pierce,
        life: 4,
        r: 9,
        color: "#4dd0e1",
        boomer: true,
        t: 0,
        outTime: par.range / par.speed,
        hit: new Set(),
        alive: true,
        fxLevel: lvl,
        skillId: def.id,
      });
      sfx("shoot");
    } else if (def.behavior === "arc") {
      const ang = Math.atan2(target.y - p.y, target.x - p.x);
      const lvl = fxLevelOf(def);
      const tier = fxTier(lvl, false);
      const life = fxEnabled() ? tier.slashLife : 0.18;
      game.effects.push({
        kind: "slash",
        x: p.x,
        y: p.y,
        ang,
        radius: par.radius,
        arc: par.arc,
        life,
        maxLife: life,
        alive: true,
        fxLevel: fxEnabled() ? lvl : 1,
      });
      for (const e of game.enemies) {
        if (!e.alive) continue;
        if (dist2(e, p) > par.radius * par.radius) continue;
        const a = Math.atan2(e.y - p.y, e.x - p.x);
        if (Math.abs(normalizeAngle(a - ang)) <= par.arc / 2) {
          const { dmg, crit } = calcDamage(p, par.damage);
          damageEnemy(game, e, dmg, crit, lvl, def.id);
        }
      }
      sfx("hit");
    }
  }
}

export function updateProjectiles(game, dt) {
  const p = game.player;
  for (const pr of game.projectiles) {
    if (!pr.alive) continue;
    updateProjectile(pr, dt, p);
    if (!pr.alive) continue;
    for (const e of game.enemies) {
      if (!e.alive || pr.hit.has(e)) continue;
      const rr = pr.r + e.radius;
      if (dist2(pr, e) < rr * rr) {
        pr.hit.add(e);
        if (pr.shape === "arrow") {
          game.effects.push({ kind: "stuckArrow", x: e.x, y: e.y, ang: Math.atan2(pr.vy, pr.vx), life: 0.7, maxLife: 0.7 });
        }
        const host = game.skillHost ? game.skillHost() : null;
        const dealt = host ? onEnemyHit(host, e, pr.dmg) : pr.dmg;
        damageEnemy(game, e, dealt, pr.crit, pr.fxLevel || 1, pr.skillId || null);
        pr.pierce--;
        if (pr.pierce <= 0) {
          pr.alive = false;
          break;
        }
      }
    }
  }
  compact(game.projectiles);
}

export function updateEnemies(game, dt) {
  const p = game.player;
  for (const e of game.enemies) {
    if (!e.alive) continue;
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (e.burnUntil !== undefined && game.elapsed < e.burnUntil) {
      e.hp -= e.burnDps * dt;
      if (e.hp <= 0) {
        killEnemy(game, e);
        continue;
      }
    }
    if (e.stunUntil !== undefined && game.elapsed < e.stunUntil) continue;
    e.update(dt, p);
    if (e.windup > 0) {
      e.windup = Math.max(0, e.windup - dt);
      if (e.windup <= 0) {
        e.windupKind = null;
        const dd = Math.hypot(p.x - e.x, p.y - e.y) || 1;
        if (dd < e.radius + p.radius + ENEMY_FX.windup.strikeGrace && p.invuln <= 0) {
          e.hitCd = 0.8;
          hurtPlayer(game, e.dmg, e);
        } else {
          e.hitCd = ENEMY_FX.windup.whiffCd;
        }
      }
      continue;
    }
    const reach = e.radius + p.radius + ENEMY_FX.windup.reachBonus;
    if (e.hitCd <= 0 && p.invuln <= 0 && dist2(e, p) < reach * reach) {
      e.windup = e.type === "boss" ? ENEMY_FX.windup.boss : ENEMY_FX.windup.melee;
      e.windupMax = e.windup;
      e.windupKind = e.type === "boss" ? "boss" : "melee";
    }
  }
  compact(game.enemies);
}

function hurtPlayer(game, dmg, attacker) {
  const p = game.player;
  if (p.invuln > 0) return;
  if (game.markCombatHit) game.markCombatHit();
  p.invuln = PLAYER.invulnTime;
  let final = dmg;
  if (attacker && attacker.weakenUntil !== undefined && game.elapsed < attacker.weakenUntil) {
    final *= 1 - (attacker.weakenFactor || 0);
  }
  const reduce = (game.skills && game.skills.activeEffects && game.skills.activeEffects.reduce) || 0;
  if (reduce) final *= 1 - reduce;
  const host = game.skillHost ? game.skillHost() : null;
  if (host) onPlayerDamaged(host, final, attacker);
  p.applyDamage(final);
  if (p.hp <= 0 && host && tryUnbreakable(host)) return;
  if (fxShakeEnabled()) {
    game.shake = ENEMY_FX.hit.shake.time;
    game.shakeMag = ENEMY_FX.hit.shake.mag;
  }
  game.hitGlow = HIT_FEEDBACK.glowTime;
  if (fxEnabled()) {
    spawnBurst(game.particles, p.x, p.y, ENEMY_FX.hit.color, fxParticleCount(ENEMY_FX.hit.sparks), { speedMax: 170, life: 0.4, rMax: 3 });
    if (attacker && attacker.type === "boss") {
      spawnBurst(game.particles, p.x, p.y, ENEMY_FX.hit.bossColor, fxParticleCount(ENEMY_FX.hit.bossBurst), { speedMax: 240, life: 0.55, rMax: 4 });
    }
  }
  makeFloater(game.floaters, p.x, p.y - 30, t("floater.hurt", { v: dmg }), { color: HIT_COLORS.hurt, size: 18 });
  sfx("hurt");
  const thorn = p.stacks.thorn || 0;
  if (thorn > 0 && attacker && attacker.alive) {
    damageEnemy(game, attacker, 12 * thorn, false);
  }
  if (p.hp <= 0) {
    p.hp = 0;
    game.gameOver();
  }
}

export function updateEffects(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i];
    e.life -= dt;
    if (e.life <= 0) {
      list[i] = list[list.length - 1];
      list.pop();
    }
  }
}

export function drawEffects(ctx, list, cam) {
  for (const e of list) {
    const a = Math.max(0, e.life / e.maxLife);
    if (e.kind === "slash") {
      const tier = fxTier(e.fxLevel || 1, false);
      ctx.globalAlpha = a;
      ctx.strokeStyle = tier.slashColor;
      ctx.lineWidth = tier.slashWidth;
      ctx.beginPath();
      ctx.arc(cam.sx(e.x), cam.sy(e.y), e.radius, e.ang - e.arc / 2, e.ang + e.arc / 2);
      ctx.stroke();
      if ((e.fxLevel || 1) >= 3) {
        ctx.globalAlpha = a * 0.5;
        ctx.lineWidth = tier.slashWidth * 1.8;
        ctx.beginPath();
        ctx.arc(cam.sx(e.x), cam.sy(e.y), e.radius * 1.06, e.ang - e.arc / 2, e.ang + e.arc / 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (e.kind === "pulse") {
      const prog = 1 - a;
      ctx.globalAlpha = a * 0.8;
      ctx.strokeStyle = e.color || "#ffd166";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cam.sx(e.x), cam.sy(e.y), e.radius * (0.6 + prog * 0.55), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (e.kind === "chainArc") {
      drawChainArc(ctx, e, cam);
    } else if (e.kind === "chainSeg") {
      drawChainSeg(ctx, e, cam);
    } else if (e.kind === "stuckArrow") {
      ctx.globalAlpha = a;
      ctx.strokeStyle = "#eceff1";
      ctx.lineWidth = 2;
      const sx = cam.sx(e.x);
      const sy = cam.sy(e.y);
      ctx.beginPath();
      ctx.moveTo(sx - Math.cos(e.ang) * 10, sy - Math.sin(e.ang) * 10);
      ctx.lineTo(sx + Math.cos(e.ang) * 6, sy + Math.sin(e.ang) * 6);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
}