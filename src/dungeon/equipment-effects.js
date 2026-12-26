const PERCENT_TYPES = new Set([
  "critRate",
  "damagePercent",
  "critDamage",
  "fireRes",
  "spellPower",
  "bossDamagePercent",
  "bossDamageReduction",
  "summonDamagePercent",
  "summonAttackSpeed",
  "healReceived",
  "shadowForm",
  "lifesteal",
  "orbDamagePercent",
  "chainLightningPercent",
  "slashDamagePercent",
  "bowDamagePercent",
]);

export function isPercentEffect(type) {
  return PERCENT_TYPES.has(type);
}

function stat(key) {
  return {
    onEquip(player, v) {
      if (!player.equipState) player.equipState = {};
      player.equipState[key] = (player.equipState[key] || 0) + v;
    },
    onUnequip(player, v) {
      if (!player.equipState) player.equipState = {};
      player.equipState[key] = (player.equipState[key] || 0) - v;
    },
  };
}

export const EFFECT_HANDLERS = {
  flatDamage: {
    onEquip(player, v) {
      player.equipState.flatDamage += v;
    },
    onUnequip(player, v) {
      player.equipState.flatDamage -= v;
    },
    onAttack(ctx, v) {
      ctx.damage += v;
    },
  },
  critRate: {
    onEquip(player, v) {
      player.equipState.critRate += v;
    },
    onUnequip(player, v) {
      player.equipState.critRate -= v;
    },
    onAttack(ctx, v) {
      ctx.critChance += v;
    },
  },
  damageReduction: {
    onEquip(player, v) {
      player.equipState.damageReduction += v;
    },
    onUnequip(player, v) {
      player.equipState.damageReduction -= v;
    },
    onHit(ctx, v) {
      ctx.damage -= v;
    },
  },
  damagePercent: {
    onEquip(player, v) {
      player.equipState.damagePercent += v;
    },
    onUnequip(player, v) {
      player.equipState.damagePercent -= v;
    },
    onAttack(ctx, v) {
      ctx.damage *= 1 + v;
    },
  },
  critDamage: {
    onEquip(player, v) {
      player.equipState.critDamage += v;
    },
    onUnequip(player, v) {
      player.equipState.critDamage -= v;
    },
    onAttack(ctx, v) {
      ctx.critMult += v;
    },
  },
  slotBonus: {
    onEquip(player, v) {
      player.equipState.slotBonus = (player.equipState.slotBonus || 0) + v;
    },
    onUnequip(player, v) {
      player.equipState.slotBonus = (player.equipState.slotBonus || 0) - v;
    },
  },
  fireRes: {
    ...stat("fireRes"),
    onHit(ctx, v) {
      ctx.damage *= 1 - v;
    },
  },
  armor: {
    ...stat("armor"),
    onHit(ctx, v) {
      ctx.damage -= v;
    },
  },
  burnReflect: stat("burnReflect"),
  killFlame: stat("killFlame"),
  bossDamagePercent: stat("bossDamagePercent"),
  bossDamageReduction: stat("bossDamageReduction"),
  spellPower: stat("spellPower"),
  manaRegen: stat("manaRegen"),
  starMark: stat("starMark"),
  starBurst: stat("starBurst"),
  lifesteal: stat("lifesteal"),
  counterWave: stat("counterWave"),
  summonDamagePercent: stat("summonDamagePercent"),
  summonAttackSpeed: stat("summonAttackSpeed"),
  summonCount: stat("summonCount"),
  summonAuraShare: stat("summonAuraShare"),
  shadowForm: stat("shadowForm"),
  hpRegen: stat("hpRegen"),
  healReceived: stat("healReceived"),
  lethalImmunity: stat("lethalImmunity"),
  orbDamagePercent: {
    ...stat("orbDamagePercent"),
    onAttack(ctx, v) {
      ctx.damage *= 1 + v;
    },
  },
  chainLightningPercent: {
    ...stat("chainLightningPercent"),
    onAttack(ctx, v) {
      ctx.damage *= 1 + v;
    },
  },
  slashDamagePercent: {
    ...stat("slashDamagePercent"),
    onAttack(ctx, v) {
      ctx.damage *= 1 + v;
    },
  },
  bowDamagePercent: {
    ...stat("bowDamagePercent"),
    onAttack(ctx, v) {
      ctx.damage *= 1 + v;
    },
  },
};

export function formatEffectValue(type, v) {
  if (isPercentEffect(type)) {
    return String(Math.round(v * 100));
  }
  return String(v);
}

export function dispatchHook(effects, hook, ctx) {
  for (const eff of effects) {
    const h = EFFECT_HANDLERS[eff.type];
    if (h && typeof h[hook] === "function") h[hook](ctx, eff.value);
  }
}

export function computeAttack(player, activeEffects, base, rng = Math.random) {
  const ctx = {
    damage: base * player.stats.dmgMul * (player.bloodRageMul || 1),
    critChance: Math.min(0.6, (player.stats.critChance || 0) + 0.12 * (player.stacks.crit || 0)),
    critMult: 2,
  };
  dispatchHook(activeEffects, "onAttack", ctx);
  ctx.critChance = Math.min(0.6, ctx.critChance);
  const crit = rng() < ctx.critChance;
  if (crit) ctx.damage *= ctx.critMult;
  return { dmg: Math.max(1, Math.round(ctx.damage)), crit };
}

export function computeIncoming(activeEffects, dmg) {
  const ctx = { damage: dmg };
  dispatchHook(activeEffects, "onHit", ctx);
  return Math.max(1, ctx.damage);
}