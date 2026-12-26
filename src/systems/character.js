import { CHARACTERS, CHARACTER_SKILL_CONFIG } from "../config.js";
import { skillById } from "../data/skills.js";
import { t } from "../data/zh-CN.js";
import { makeFloater } from "../entities/floater.js";
import { Summon } from "../entities/summon.js";
import { fxTier, fxEnabled, spawnHitSparks, spawnCritFlash, spawnBurstFx } from "./fx.js";
import { sfx } from "./audio.js";

export function makeSummon(player, skills, bonds = [], life = undefined) {
  const cfg = CHARACTER_SKILL_CONFIG.summon;
  return new Summon({
    life: life ?? Infinity,
    x: player.x + 40,
    y: player.y + 20,
    maxHp: player.stats.maxHp,
    speed: cfg.speed,
    cooldown: cfg.cooldown,
    range: cfg.range,
    projectileSpeed: cfg.projectileSpeed,
    radius: cfg.radius,
    color: cfg.color,
    downRegen: cfg.downRegen,
    follow: cfg.follow,
    hitCd: cfg.hitCd,
    mirror: skills ? skills.summonMirror(bonds) : undefined,
  });
}

export function applyLifesteal(player, floaters, dmg) {
  const bb = player.bloodBattle;
  if (!bb || bb.time <= 0 || dmg <= 0) return 0;
  const heal = Math.max(1, Math.round(dmg * CHARACTER_SKILL_CONFIG.bloodBattle.lifesteal * (bb.mul || 1)));
  player.heal(heal);
  makeFloater(floaters, player.x, player.y - 36, t("floater.heal", { v: heal }), {
    color: "#ef9a9a",
    size: 15,
    life: 1.0,
  });
  return heal;
}

export function updateCharacterTimers(player, dt) {
  player.charSkillCd = Math.max(0, (player.charSkillCd || 0) - dt);
  if (player.bloodBattle) {
    player.bloodBattle.time -= dt;
    if (player.bloodBattle.time <= 0) player.bloodBattle = null;
  }
  let lockEnded = false;
  if (player.summonLock) {
    player.summonLock.time -= dt;
    if (player.summonLock.time <= 0) {
      player.summonLock = null;
      lockEnded = true;
    }
  }
  return lockEnded;
}

export function exclusiveDamage(player, skills) {
  const id = skills.exclusiveId();
  if (!id) return 10;
  const sk = skillById(id);
  const level = skills.exclusiveLevel() || 1;
  return sk.levels[level - 1].damage;
}

export function triggerCharacterSkill(ctx) {
  const p = ctx.player;
  const ch = p.characterId ? CHARACTERS[p.characterId] : null;
  if (!ch) return { status: "none" };
  if ((p.charSkillCd || 0) > 0) return { status: "cooldown", cd: p.charSkillCd };
  const fxLevel = ctx.fxLevel || 1;
  const lvIdx = Math.max(0, Math.min(2, fxLevel - 1));
  if (ch.activeSkill === "chainLightning") {
    const cfg = CHARACTER_SKILL_CONFIG.chainLightning;
    const base = (ctx.orbDamage || 10) * (cfg.levelMul[lvIdx] || 1);
    const within = ctx.enemies
      .filter((e) => e.alive && Math.hypot(e.x - p.x, e.y - p.y) <= cfg.radius)
      .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    const maxChain = Math.min(
      ctx.chainCap || cfg.chainCap || cfg.chainCount + (ctx.chainExtra || 0),
      cfg.chainCount + (ctx.chainExtra || 0)
    );
    const chosen = within.slice(0, maxChain);
    if (chosen.length === 0) return { status: "noTarget" };
    const points = [{ x: p.x, y: p.y }].concat(chosen.map((e) => ({ x: e.x, y: e.y })));
    const rolls = chosen.map((e) => ctx.rollAttack(base * cfg.damageMul));
    p.chainQueue = {
      targets: chosen,
      points,
      rolls,
      damageFn: ctx.damage,
      idx: 0,
      timer: 0,
      fxLevel,
      color: cfg.color,
      fx: cfg.chainFx,
    };
    p.charSkillCd = cfg.cooldown * (cfg.levelCdMul[lvIdx] || 1);
    sfx("zap");
    return { status: "ok", targets: chosen.length };
  }
  if (ch.activeSkill === "bloodBattle") {
    const cfg = CHARACTER_SKILL_CONFIG.bloodBattle;
    p.bloodBattle = { time: cfg.duration, mul: cfg.levelMul[lvIdx] || 1 };
    p.charSkillCd = cfg.cooldown * (cfg.levelCdMul[lvIdx] || 1);
    return { status: "ok" };
  }
  if (ch.activeSkill === "twinSummon") {
    const cfg = CHARACTER_SKILL_CONFIG.twinSummon;
    if ((p.summonUsesLeft ?? 2) <= 0) return { status: "noUses" };
    p.summonUsesLeft -= 1;
    while (ctx.summons.length < 2) {
      const idx = ctx.summons.length;
      ctx.summons.push(ctx.makeSummon(idx >= 1 ? CHARACTER_SKILL_CONFIG.summon.duration : undefined));
    }
    for (const s of ctx.summons) {
      s.weak = null;
    }
    p.summonLock = { time: cfg.duration, dmgMul: cfg.dmgMul * (cfg.levelMul[lvIdx] || 1) };
    p.charSkillCd = cfg.cooldown * (cfg.levelCdMul[lvIdx] || 1);
    makeFloater(ctx.floaters, p.x, p.y - 44, t(`skill.${ch.activeSkill}.name`), {
      color: "#a5d6a7",
      size: 18,
      life: 1.4,
    });
    if (fxEnabled()) {
      spawnBurstFx(ctx.particles, p.x, p.y - 20, fxTier(fxLevel, false));
    }
    return { status: "ok", count: ctx.summons.length };
  }
  return { status: "none" };
}

export function updateChainQueue(host, dt) {
  const p = host.player;
  const q = p.chainQueue;
  if (!q) return;
  q.timer -= dt;
  if (q.timer > 0) return;
  const i = q.idx;
  if (i >= q.targets.length) {
    p.chainQueue = null;
    return;
  }
  const e = q.targets[i];
  const roll = q.rolls[i];
  const fx = q.fx;
  const decay = Math.pow(fx.decay, i);
  if (e.alive && q.damageFn) q.damageFn(e, roll.dmg, roll.crit, q.fxLevel, "chainLightning");
  if (e.alive) e.hitFlash = 0.14;
  if (fxEnabled()) {
    host.effects.push({
      kind: "chainSeg",
      from: q.points[i],
      to: q.points[i + 1],
      life: fx.segLife,
      maxLife: fx.segLife,
      color: q.color,
      width: (2 + q.fxLevel) * decay,
      alpha: decay,
      segments: fx.segments,
      jitter: fx.jitter,
      index: i,
    });
    host.effects.push({
      kind: "shockwave",
      x: q.points[i + 1].x,
      y: q.points[i + 1].y,
      radius: fx.burstRadius,
      life: 0.22,
      maxLife: 0.22,
      color: q.color,
    });
  }
  if (roll.crit && e.alive) {
    makeFloater(host.floaters, e.x, e.y - (e.radius ?? 12), t("floater.crit", { v: roll.dmg }), {
      color: q.color,
      size: 21,
      life: 0.9,
      outline: q.color,
    });
  }
  sfx("zap");
  q.idx += 1;
  q.timer += fx.jumpDelay;
}

export function summonContext(player, skills) {
  const lv = skills.exclusiveLevel() || 1;
  const sk = skillById(skills.exclusiveId());
  const ctx = {
    dmgBase: sk ? sk.levels[lv - 1].damage : 10,
    skillId: skills.exclusiveId(),
  };
  if (skills.exclusiveId() === "elfBow" && sk && sk.levels[lv - 1]) {
    ctx.cooldown = sk.levels[lv - 1].cooldown;
  }
  return ctx;
}