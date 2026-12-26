import { CHARACTERS, CHARACTER_SKILL_CONFIG } from "../config.js";
import { skillById } from "../data/skills.js";
import { t } from "../data/zh-CN.js";
import { makeFloater } from "../entities/floater.js";
import { Summon } from "../entities/summon.js";
import { fxTier, fxEnabled, spawnHitSparks, spawnCritFlash, spawnBurstFx } from "./fx.js";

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
    for (const e of chosen) {
      const roll = ctx.rollAttack(base * cfg.damageMul);
      ctx.damage(e, roll.dmg, roll.crit, fxLevel, "chainLightning");
      if (fxEnabled()) {
        spawnHitSparks(ctx.particles, e.x, e.y, fxTier(fxLevel, !!e.affix), cfg.color);
        if (roll.crit) spawnCritFlash(ctx.particles, e.x, e.y);
      }
    }
    if (fxEnabled()) {
      ctx.effects.push({
        kind: "chainArc",
        points,
        life: cfg.arcLife,
        maxLife: cfg.arcLife,
        color: cfg.color,
        fxLevel,
      });
    }
    p.charSkillCd = cfg.cooldown * (cfg.levelCdMul[lvIdx] || 1);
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

export function summonContext(player, skills) {
  const lv = skills.exclusiveLevel() || 1;
  const sk = skillById(skills.exclusiveId());
  return {
    dmgBase: sk ? sk.levels[lv - 1].damage : 10,
    skillId: skills.exclusiveId(),
  };
}