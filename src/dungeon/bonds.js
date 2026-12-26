import { SERIES, SERIES_TIER_RULES } from "../config.js";

const PERCENT_TYPES = new Set(["critRate", "damagePercent", "critDamage"]);

export function bondSeriesFor(equipmentId, series = SERIES) {
  const out = [];
  for (const [id, def] of Object.entries(series)) {
    if (def.members.includes(equipmentId)) out.push(id);
  }
  return out;
}

export function countSeriesMembers(equippedIds, seriesId, series = SERIES) {
  const def = series[seriesId];
  if (!def) return 0;
  const members = new Set(def.members);
  const held = new Set();
  for (const id of equippedIds) if (members.has(id)) held.add(id);
  return held.size;
}

export function computeBondState(equippedIds, series = SERIES) {
  const state = {};
  for (const [id, def] of Object.entries(series)) {
    const members = new Set(def.members);
    const heldAll = equippedIds.filter((eid) => members.has(eid));
    const held = [...new Set(heldAll)];
    const count = held.length;
    const missing = def.members.filter((m) => !held.includes(m));
    const activeThresholds = def.thresholds.filter((th) => count >= th.count);
    const nextThreshold = def.thresholds.find((th) => count < th.count) ?? null;
    state[id] = {
      tier: def.tier,
      count,
      held,
      missing,
      duplicates: heldAll.length - held.length,
      activeThresholds,
      nextThreshold,
      nextNeed: nextThreshold ? nextThreshold.count - count : 0,
    };
  }
  return state;
}

export function collectBondEffects(bondState) {
  const effects = [];
  for (const [id, st] of Object.entries(bondState)) {
    for (const th of st.activeThresholds) {
      for (const eff of th.effects) {
        effects.push({ type: eff.type, value: eff.value, source: `bond:${id}:${th.count}` });
      }
    }
  }
  return effects;
}

export function effectScore(effects) {
  let s = 0;
  for (const eff of effects) {
    s += PERCENT_TYPES.has(eff.type) ? eff.value * 100 : eff.value;
  }
  return s;
}

export function itemsWithoutSeries(equipment, series = SERIES) {
  const covered = new Set();
  for (const def of Object.values(series)) {
    for (const m of def.members) covered.add(m);
  }
  return equipment.filter((eq) => !covered.has(eq.id)).map((eq) => eq.id);
}

export function validateSeriesConfig(series = SERIES, rules = SERIES_TIER_RULES) {
  const problems = [];
  const tierOrder = Object.keys(rules);
  for (const [id, def] of Object.entries(series)) {
    if (!rules[def.tier]) problems.push(`${id}: unknown tier ${def.tier}`);
    const base = rules[def.tier] ? rules[def.tier].baseCount : null;
    if (base != null && def.thresholds.length > 0 && def.thresholds[0].count !== base) {
      problems.push(`${id}: first threshold ${def.thresholds[0].count} != tier baseCount ${base}`);
    }
    const maxCount = def.thresholds.length ? def.thresholds[def.thresholds.length - 1].count : 0;
    if (def.members.length < maxCount) {
      problems.push(`${id}: ${def.members.length} members < max threshold ${maxCount}`);
    }
    for (let i = 1; i < def.thresholds.length; i++) {
      if (def.thresholds[i].count <= def.thresholds[i - 1].count) {
        problems.push(`${id}: thresholds not ascending`);
      }
    }
  }
  let prev = -1;
  for (const tier of tierOrder) {
    if (rules[tier].baseCount < prev) problems.push(`tier rules not monotonic at ${tier}`);
    prev = rules[tier].baseCount;
  }
  return problems;
}