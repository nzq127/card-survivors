import { t } from "../data/zh-CN.js";
import { makeFloater } from "../entities/floater.js";
import { fxEnabled, spawnBurstFx } from "./fx.js";

function floater(host, x, y, key, color, params) {
  if (!fxEnabled()) return;
  makeFloater(host.floaters, x, y, t(key, params || {}), { color, size: 15, life: 1.2 });
}

function zoneLifeOf(s) {
  const v = s.zoneLife;
  return Number.isFinite(v) && v > 0 ? v : 3;
}

function displacementAllowed(host) {
  return host.isInCombat ? host.isInCombat() : true;
}

export function updateSkillEffects(host, dt) {
  const fx = host.skills.activeEffects;
  const p = host.player;
  if (!p.skillTimers) p.skillTimers = {};
  const T = p.skillTimers;

  const br = fx.bloodRage;
  if (br) {
    const active = p.hp < p.stats.maxHp * br.threshold;
    p.bloodRage = active;
    p.bloodRageMul = active ? 1 + br.dmgPct / 100 : 1;
    p.bloodRageSpeedMul = active ? 1 + br.speedPct / 100 : 1;
    p.bloodRageLifesteal = active ? br.lifestealBonus : 0;
  } else {
    p.bloodRage = false;
    p.bloodRageMul = 1;
    p.bloodRageSpeedMul = 1;
    p.bloodRageLifesteal = 0;
  }

  if (fx.frostNova) {
    const s = fx.frostNova;
    T.nova = (T.nova ?? 0) - dt;
    if (T.nova <= 0) {
      T.nova = s.tick;
      for (const e of host.enemies) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) <= s.radius) {
          e.slowUntil = host.time + s.slowTime;
          e.slowFactor = 1 - s.slow;
          host.damageEnemy(e, s.damage, false, 1, "frostNova");
        }
      }
      if (fxEnabled()) {
        host.effects.push({ kind: "shockwave", x: p.x, y: p.y, radius: s.radius, life: 0.4, maxLife: 0.4, color: "#4fc3f7" });
        floater(host, p.x, p.y - 40, "skill.trigger.nova", "#4fc3f7");
      }
    }
  }

  if (fx.whirlwindSlash) {
    const s = fx.whirlwindSlash;
    T.whirl = (T.whirl ?? 0) - dt;
    if (T.whirl <= 0) {
      T.whirl = s.cooldown;
      for (const e of host.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d <= s.radius) {
          host.damageEnemy(e, s.damage, false, 1, "whirlwindSlash");
          const nx = (e.x - p.x) / (d || 1);
          const ny = (e.y - p.y) / (d || 1);
          e.x += nx * s.knockback;
          e.y += ny * s.knockback;
        }
      }
      if (fxEnabled()) {
        host.effects.push({ kind: "shockwave", x: p.x, y: p.y, radius: s.radius, life: 0.4, maxLife: 0.4, color: "#ff8a65" });
        floater(host, p.x, p.y - 40, "skill.trigger.whirlwind", "#ff8a65");
      }
    }
  }

  if (fx.warCry) {
    const s = fx.warCry;
    T.cry = (T.cry ?? 0) - dt;
    if (T.cry <= 0) {
      T.cry = s.tick;
      for (const e of host.enemies) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) <= s.radius) {
          e.weakenUntil = host.time + s.weakenTime;
          e.weakenFactor = s.weaken;
          host.damageEnemy(e, s.damage, false, 1, "warCry");
        }
      }
      if (fxEnabled()) floater(host, p.x, p.y - 40, "skill.trigger.warcry", "#ffb300");
    }
  }

  if (fx.natureWrath) {
    const s = fx.natureWrath;
    T.nature = (T.nature ?? 0) - dt;
    if (T.nature <= 0) {
      T.nature = s.tick;
      const alive = host.enemies.filter((e) => e.alive);
      if (alive.length) {
        const e = alive[Math.floor(host.rng() * alive.length)];
        host.damageEnemy(e, s.damage, false, 1, "natureWrath");
        host.zones.push({ x: e.x, y: e.y, radius: s.radius, dps: s.dps, life: zoneLifeOf(s), maxLife: zoneLifeOf(s), color: "#9ccc65" });
        if (fxEnabled()) floater(host, e.x, e.y - 30, "skill.trigger.nature", "#9ccc65");
      }
    }
  }

  if (fx.vineGrowth) {
    const s = fx.vineGrowth;
    T.vine = (T.vine ?? 0) - dt;
    if (T.vine <= 0) {
      T.vine = s.tick;
      const alive = host.enemies.filter((e) => e.alive);
      if (alive.length) {
        const e = alive[Math.floor(host.rng() * alive.length)];
        host.zones.push({ x: e.x, y: e.y, radius: 60, dps: s.dps, life: zoneLifeOf(s), maxLife: zoneLifeOf(s), color: "#43a047", slow: s.slow });
        if (fxEnabled()) floater(host, e.x, e.y - 30, "skill.trigger.vine", "#43a047");
      }
    }
  }

  if (fx.annihilationCollapse) {
    const s = fx.annihilationCollapse;
    T.collapse = (T.collapse ?? 0) - dt;
    if (T.collapse <= 0) {
      T.collapse = s.tick;
      const m = host.mouseWorld();
      host.zones.push({ x: m.x, y: m.y, radius: s.radius, dps: s.dps, life: zoneLifeOf(s), maxLife: zoneLifeOf(s), color: "#5e35b1", pull: 0.8 });
      if (fxEnabled()) floater(host, m.x, m.y - 30, "skill.trigger.collapse", "#b39ddb");
    }
  }

  if (fx.mirrorImage) {
    const s = fx.mirrorImage;
    T.mirror = (T.mirror ?? 0) - dt;
    if (T.mirror <= 0) {
      T.mirror = s.tick;
      host.spawnMirror(s.life);
      if (fxEnabled()) floater(host, p.x, p.y - 40, "skill.trigger.mirror", "#b39ddb");
    }
  }

  if (fx.leapStrike) {
    const s = fx.leapStrike;
    T.leap = (T.leap ?? 0) - dt;
    if (T.leap <= 0) {
      if (!displacementAllowed(host)) {
        T.leapHint = (T.leapHint ?? 0) - dt;
        if (T.leapHint <= 0) {
          T.leapHint = 2;
          floater(host, p.x, p.y - 40, "combat.displacementBlocked", "#ffb300");
        }
      } else {
        T.leap = s.tick;
        const m = host.mouseWorld();
        const dx = m.x - p.x;
        const dy = m.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const jump = Math.min(d, 260);
        host.jumpPlayer((dx / d) * jump, (dy / d) * jump);
        for (const e of host.enemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - p.x, e.y - p.y) <= s.radius) {
            host.damageEnemy(e, s.damage, false, 1, "leapStrike");
            e.stunUntil = host.time + s.stun;
          }
        }
        if (fxEnabled()) {
          host.effects.push({ kind: "shockwave", x: p.x, y: p.y, radius: s.radius, life: 0.4, maxLife: 0.4, color: "#ef5350" });
          floater(host, p.x, p.y - 40, "skill.trigger.leap", "#ef5350");
        }
      }
    }
  }

  for (let i = host.zones.length - 1; i >= 0; i--) {
    const z = host.zones[i];
    z.life -= dt;
    if (z.life <= 0) {
      host.zones.splice(i, 1);
      continue;
    }
    for (const e of host.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - z.x, e.y - z.y);
      if (d <= z.radius) {
        host.damageEnemy(e, z.dps * dt, false, 1, "zone");
        if (z.slow) {
          e.slowUntil = host.time + 0.3;
          e.slowFactor = 1 - z.slow;
        }
        if (z.pull) {
          e.x += (z.x - e.x) * z.pull * dt;
          e.y += (z.y - e.y) * z.pull * dt;
        }
      }
    }
  }
}

export function onEnemyHit(host, e, dmg) {
  const fx = host.skills.activeEffects;
  const p = host.player;
  let out = dmg;
  if (fx.hunterInstinct && e.maxHp > 0 && e.hp / e.maxHp < fx.hunterInstinct.threshold) {
    out = out * (1 + fx.hunterInstinct.dmgPct / 100);
  }
  if (fx.dragonFlame) {
    e.burnUntil = host.time + 3;
    e.burnDps = fx.dragonFlame.burnDps;
  }
  if (fx.arcaneOverload) {
    p.stacks.arcane = (p.stacks.arcane || 0) + 1;
    if (p.stacks.arcane >= fx.arcaneOverload.stacks) {
      p.stacks.arcane = 0;
      for (const other of host.enemies) {
        if (!other.alive || other === e) continue;
        if (Math.hypot(other.x - e.x, other.y - e.y) <= 120) {
          host.damageEnemy(other, fx.arcaneOverload.aoeDamage, false, 1, "arcaneOverload");
        }
      }
      if (fxEnabled()) {
        host.effects.push({ kind: "shockwave", x: e.x, y: e.y, radius: 120, life: 0.35, maxLife: 0.35, color: "#7e57c2" });
        floater(host, e.x, e.y - 30, "skill.trigger.arcane", "#7e57c2");
      }
    }
  }
  if (fx.brambleBind && host.rng() < fx.brambleBind.chance) {
    e.stunUntil = host.time + fx.brambleBind.root;
    if (fxEnabled()) floater(host, e.x, e.y - 26, "skill.trigger.bind", "#66bb6a");
  }
  if (fx.windwalker) {
    if (p.lastHitId === e.id) {
      p.windStacks = Math.min(fx.windwalker.maxStacks, (p.windStacks || 0) + 1);
    } else {
      p.windStacks = 1;
      p.lastHitId = e.id;
    }
    if (p.windStacks > 1 && fxEnabled()) floater(host, e.x, e.y - 26, "skill.trigger.wind", "#26c6da", { n: p.windStacks });
  }
  return out;
}

export function onKill(host, e) {
  const fx = host.skills.activeEffects;
  const p = host.player;
  if (fx.manaSiphon) {
    p.killCount = (p.killCount || 0) + 1;
    if (p.killCount >= fx.manaSiphon.killPerPierce) {
      p.killCount = 0;
      p.nextPierce = true;
      if (fxEnabled()) floater(host, p.x, p.y - 44, "skill.trigger.mana", "#26a69a");
    }
  }
}

export function onPlayerDamaged(host, dmg, attacker) {
  const fx = host.skills.activeEffects;
  const p = host.player;
  if (fx.shieldCounter && attacker && attacker.alive && host.rng() < fx.shieldCounter.chance) {
    host.damageEnemy(attacker, dmg * fx.shieldCounter.reflect, false, 1, "shieldCounter");
    if (fxEnabled()) floater(host, p.x, p.y - 36, "skill.trigger.counter", "#90a4ae");
  }
}

export function tryUnbreakable(host) {
  const fx = host.skills.activeEffects;
  const p = host.player;
  if (!fx.unbreakable || p.unbreakableUsed) return false;
  p.unbreakableUsed = true;
  p.hp = Math.max(1, Math.round(p.stats.maxHp * fx.unbreakable.hpPct));
  makeFloater(host.floaters, p.x, p.y - 40, t("skill.trigger.unbreakable", { v: Math.round(p.hp) }), {
    color: "#ff5252",
    size: 17,
    life: 1.6,
  });
  return true;
}

export function drawZones(ctx, zones, cam, time) {
  for (const z of zones) {
    const a = Math.max(0, z.life / z.maxLife);
    ctx.globalAlpha = 0.18 + 0.14 * a;
    ctx.fillStyle = z.color || "#9ccc65";
    ctx.beginPath();
    ctx.ellipse(cam.sx(z.x), cam.sy(z.y), z.radius, z.radius * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.35 * a;
    ctx.strokeStyle = z.color || "#9ccc65";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cam.sx(z.x), cam.sy(z.y), z.radius * (0.7 + 0.3 * Math.sin(time * 4)), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
