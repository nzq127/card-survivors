import { BRANCH_CONFIG } from "../config.js";
import { t } from "../data/zh-CN.js";
import { pickEquipmentId } from "./drops.js";

export function layoutEntrance(room, index, total, e) {
  const totalH = total * e.h + (total - 1) * e.gap;
  const y0 = room.floor.y + (room.floor.h - totalH) / 2;
  return {
    x: room.floor.x + room.floor.w - e.w - 20,
    y: y0 + index * (e.h + e.gap),
    w: e.w,
    h: e.h,
  };
}

export function generateBranches(floor, opts = {}) {
  const rng = opts.rng ?? Math.random;
  const room = opts.room ?? null;
  let picked;
  if (opts.templateIds && opts.templateIds.length > 0) {
    picked = [];
    for (const id of opts.templateIds) {
      const tpl = BRANCH_CONFIG.templates.find((x) => x.id === id);
      if (tpl) picked.push(tpl);
    }
  } else {
    const min = BRANCH_CONFIG.minCount;
    const max = BRANCH_CONFIG.maxCount;
    const count = max > min ? min + Math.floor(rng() * (max - min + 1)) : min;
    const pool = BRANCH_CONFIG.templates.slice();
    picked = [];
    for (let i = 0; i < count && pool.length > 0; i++) {
      const idx = Math.floor(rng() * pool.length);
      picked.push(pool.splice(idx, 1)[0]);
    }
  }
  const e = BRANCH_CONFIG.entrance;
  return picked.map((tpl, i) => {
    const name = t(`branch.${tpl.id}.name`);
    const desc = t(`branch.${tpl.id}.desc`);
    return {
      id: tpl.id,
      floor,
      templateId: tpl.id,
      name,
      desc,
      info: t("branch.infoFormat", { name, desc }),
      rect: room
        ? layoutEntrance(room, i, picked.length, e)
        : { x: i * (e.w + e.gap), y: 0, w: e.w, h: e.h },
      locked: false,
      selected: false,
      effects: {
        templateId: tpl.id,
        composition: { ...tpl.composition },
        eliteAffixes: tpl.eliteAffixes.slice(),
        affixChance: tpl.affixChance,
        dropBias: { ...tpl.dropBias },
        statMul: { ...tpl.statMul },
      },
    };
  });
}

export class BranchSelector {
  constructor(branches) {
    this.branches = branches;
    this.chosenId = null;
    this.paused = false;
  }

  get chosen() {
    return this.branches.find((b) => b.id === this.chosenId) ?? null;
  }

  canSelect(id) {
    const b = this.branches.find((x) => x.id === id);
    if (!b) return { ok: false, reason: "unknown" };
    if (b.selected) return { ok: false, reason: "already-selected" };
    if (b.locked) return { ok: false, reason: "locked" };
    return { ok: true };
  }

  select(id) {
    const check = this.canSelect(id);
    if (!check.ok) return check;
    const b = this.branches.find((x) => x.id === id);
    b.selected = true;
    this.chosenId = id;
    this.paused = true;
    for (const other of this.branches) {
      if (other.id !== id) other.locked = true;
    }
    return { ok: true, branch: b };
  }
}

export function rollComposition(composition, rng) {
  const keys = Object.keys(composition);
  let total = 0;
  for (const k of keys) total += composition[k];
  let r = rng() * total;
  for (const k of keys) {
    r -= composition[k];
    if (r < 0) return k;
  }
  return keys[keys.length - 1];
}

export function applyDropBias(spec, effects, rng) {
  if (!spec || spec.kind !== "gem") return spec;
  const bias = effects && effects.dropBias ? effects.dropBias.equipment : 0;
  if (!(bias > 0) || rng() >= bias) return spec;
  return { kind: "equipment", equipmentId: pickEquipmentId(rng) };
}

export function isNearBranch(branch, x, y, radius = 40) {
  const cx = Math.max(branch.rect.x, Math.min(x, branch.rect.x + branch.rect.w));
  const cy = Math.max(branch.rect.y, Math.min(y, branch.rect.y + branch.rect.h));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}