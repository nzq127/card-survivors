import test from "node:test";
import assert from "node:assert/strict";
import { EQUIP_QUALITY, VIEW_W, VIEW_H, CHARACTERS } from "../src/config.js";
import { EQUIPMENT, equipmentById, equipmentAllowedFor, equipmentPoolFor } from "../src/data/equipment.js";
import {
  EFFECT_HANDLERS,
  formatEffectValue,
  dispatchHook,
  computeAttack,
  computeIncoming,
} from "../src/dungeon/equipment-effects.js";
import { EquipmentManager } from "../src/dungeon/equipment-manager.js";
import { pickEquipmentId, DropField } from "../src/dungeon/drops.js";
import { EquipmentSlots, describeEquipment } from "../src/dungeon/equipment-slots.js";
import {
  equipBarRects,
  hitEquipSlot,
  tooltipSize,
  clampTooltipPos,
  buildTooltipData,
  confirmRects,
  confirmDialogRect,
  routeDropConfirm,
} from "../src/ui/equipment-ui.js";
import { t } from "../src/data/zh-CN.js";
import { Player } from "../src/entities/player.js";

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function seqRng(values) {
  let i = 0;
  return () => values[i++];
}

test("config: EQUIP_QUALITY defines four tiers with weights summing to 100", () => {
  assert.deepEqual(Object.keys(EQUIP_QUALITY), ["common", "rare", "epic", "legendary"]);
  assert.equal(EQUIP_QUALITY.common.weight, 50);
  assert.equal(EQUIP_QUALITY.rare.weight, 28);
  assert.equal(EQUIP_QUALITY.epic.weight, 18);
  assert.equal(EQUIP_QUALITY.legendary.weight, 4);
  const total = Object.values(EQUIP_QUALITY).reduce((s, q) => s + q.weight, 0);
  assert.equal(total, 100);
  assert.equal(EQUIP_QUALITY.common.color, "#9aa5b1");
  assert.equal(EQUIP_QUALITY.rare.color, "#4f8ef7");
  assert.equal(EQUIP_QUALITY.epic.color, "#b45cf0");
  assert.equal(EQUIP_QUALITY.legendary.color, "#ffb300");
});

test("equipment table: 36 items, stable order, unique ids, valid effect refs", () => {
  assert.equal(EQUIPMENT.length, 36);
  assert.equal(EQUIPMENT[0].id, "woodenShield");
  assert.equal(EQUIPMENT[4].id, "dragonShortSword");
  const ids = new Set(EQUIPMENT.map((e) => e.id));
  assert.equal(ids.size, EQUIPMENT.length);
  for (const eq of EQUIPMENT) {
    assert.ok(EQUIP_QUALITY[eq.quality], eq.id);
    assert.ok(Array.isArray(eq.effects) && eq.effects.length > 0, eq.id);
    for (const eff of eq.effects) {
      assert.ok(EFFECT_HANDLERS[eff.type], `${eq.id}:${eff.type}`);
      assert.equal(typeof eff.value, "number");
    }
    assert.notEqual(t(`equipment.${eq.id}.name`), `equipment.${eq.id}.name`);
    assert.notEqual(t(`equipment.${eq.id}.desc`), `equipment.${eq.id}.desc`);
  }
  assert.equal(equipmentById("notARealId"), null);
});

test("equipment table: roleOnly exclusives, at least two per character", () => {
  const exclusives = EQUIPMENT.filter((e) => e.roleOnly);
  assert.ok(exclusives.length >= 6);
  for (const cid of Object.keys(CHARACTERS)) {
    const n = exclusives.filter((e) => e.roleOnly === cid).length;
    assert.ok(n >= 2, cid);
  }
  for (const eq of exclusives) {
    assert.ok(CHARACTERS[eq.roleOnly], eq.id);
    assert.notEqual(t(`roleLabel.${eq.roleOnly}`), `roleLabel.${eq.roleOnly}`);
  }
  assert.equal(equipmentAllowedFor(equipmentById("arcaneSource"), "mage"), true);
  assert.equal(equipmentAllowedFor(equipmentById("arcaneSource"), "warrior"), false);
  assert.equal(equipmentAllowedFor(equipmentById("ironSword"), "warrior"), true);
  assert.equal(equipmentAllowedFor(equipmentById("ironSword"), null), true);
  assert.ok(equipmentPoolFor("elf").every((e) => !e.roleOnly || e.roleOnly === "elf"));
});

test("formatEffectValue: critRate renders as percent number, others as-is", () => {
  assert.equal(formatEffectValue("critRate", 0.08), "8");
  assert.equal(formatEffectValue("critRate", 0.05), "5");
  assert.equal(formatEffectValue("flatDamage", 5), "5");
  assert.equal(formatEffectValue("damageReduction", 3), "3");
});

test("dispatchHook: unknown effect types are skipped safely", () => {
  const ctx = { damage: 0, critChance: 0 };
  dispatchHook([{ type: "nope", value: 5 }], "onAttack", ctx);
  assert.deepEqual(ctx, { damage: 0, critChance: 0 });
});

test("computeAttack: flat damage applies before crit and is doubled by it", () => {
  const player = { stats: { dmgMul: 1 }, stacks: {} };
  const never = () => 0.99;
  const always = () => 0;
  assert.deepEqual(computeAttack(player, [], 10, never), { dmg: 10, crit: false });
  assert.deepEqual(
    computeAttack(player, [{ type: "flatDamage", value: 5 }], 10, never),
    { dmg: 15, crit: false }
  );
  assert.deepEqual(
    computeAttack(player, [{ type: "critRate", value: 0.5 }], 10, always),
    { dmg: 20, crit: true }
  );
  assert.deepEqual(
    computeAttack(
      player,
      [
        { type: "flatDamage", value: 5 },
        { type: "critRate", value: 0.5 },
      ],
      10,
      always
    ),
    { dmg: 30, crit: true }
  );
});

test("computeAttack: crit chance capped at 0.6, dmgMul applied, floor at 1", () => {
  const player = { stats: { dmgMul: 1 }, stacks: {} };
  assert.equal(computeAttack(player, [{ type: "critRate", value: 0.9 }], 10, () => 0.5).crit, true);
  assert.equal(computeAttack(player, [{ type: "critRate", value: 0.9 }], 10, () => 0.7).crit, false);
  const boosted = { stats: { dmgMul: 1.1 }, stacks: {} };
  assert.deepEqual(computeAttack(boosted, [], 10, () => 0.99), { dmg: 11, crit: false });
  const zero = { stats: { dmgMul: 0 }, stacks: {} };
  assert.deepEqual(computeAttack(zero, [], 10, () => 0.99), { dmg: 1, crit: false });
});

test("computeIncoming: reductions stack and floor at 1", () => {
  assert.equal(computeIncoming([], 8), 8);
  assert.equal(computeIncoming([{ type: "damageReduction", value: 3 }], 8), 5);
  assert.equal(
    computeIncoming(
      [
        { type: "damageReduction", value: 3 },
        { type: "damageReduction", value: 2 },
      ],
      8
    ),
    3
  );
  assert.equal(computeIncoming([{ type: "damageReduction", value: 20 }], 8), 1);
});

test("manager: pickup equips effects, emits equip, removes the drop", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  assert.deepEqual(player.equipState, {
    flatDamage: 0,
    critRate: 0,
    damageReduction: 0,
    damagePercent: 0,
    critDamage: 0,
    slotBonus: 0,
  });
  const events = [];
  manager.on((e) => events.push(e));
  const field = new DropField();
  const drop = field.add({ kind: "equipment", equipmentId: "ironSword", x: 0, y: 0 });
  const res = manager.pickupFromField(field, drop.id);
  assert.equal(res.status, "ok");
  assert.equal(res.equipmentId, "ironSword");
  assert.equal(res.text, describeEquipment("ironSword"));
  assert.equal(player.equipState.flatDamage, 2);
  assert.equal(slots.items.length, 1);
  assert.equal(field.count(), 0);
  assert.deepEqual(events[0], { type: "equip", equipmentId: "ironSword", text: res.text });
});

test("manager: full slots reject pickup and emit full", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  for (let i = 0; i < 6; i++) slots.add("woodenShield");
  const events = [];
  manager.on((e) => events.push(e));
  const field = new DropField();
  const drop = field.add({ kind: "equipment", equipmentId: "ironSword", x: 0, y: 0 });
  const res = manager.pickupFromField(field, drop.id);
  assert.equal(res.status, "full");
  assert.equal(res.text, t("equipment.full"));
  assert.equal(field.count(), 1);
  assert.equal(player.equipState.flatDamage, 0);
  assert.deepEqual(events[0], { type: "full", text: t("equipment.full") });
});

test("manager: missing or non-equipment drops report missing", () => {
  const manager = new EquipmentManager(new Player());
  const field = new DropField();
  assert.deepEqual(manager.pickupFromField(field, 99999), { status: "missing" });
  const gem = field.add({ kind: "gem", value: 1, x: 0, y: 0 });
  assert.deepEqual(manager.pickupFromField(field, gem.id), { status: "missing" });
  assert.equal(field.count(), 1);
});

test("manager: syncFromSlots applies effects for externally added items (boss loot path)", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  slots.add("dragonShortSword");
  slots.add("dragonChestguard");
  slots.add("dragonEyeRing");
  manager.syncFromSlots();
  assert.equal(player.equipState.flatDamage, 11);
  assert.ok(Math.abs(player.equipState.critRate - 0.08) < 1e-9);
  assert.equal(player.equipState.damageReduction, 3);
  assert.equal(player.equipState.damagePercent, 0.15);
  assert.equal(manager.activeBondLines("dragon").length, 1);
  assert.equal(
    manager.activeBondLines("dragon")[0],
    t("bond.line", {
      n: 3,
      effects: [
        t("equipment.effect.damagePercent", { v: "15" }),
        t("equipment.effect.flatDamage", { v: "6" }),
      ].join("，"),
    })
  );
});

test("manager: drop reverses item effects and bond effects", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  slots.add("dragonShortSword");
  slots.add("dragonChestguard");
  slots.add("dragonEyeRing");
  manager.syncFromSlots();
  const events = [];
  manager.on((e) => events.push(e));
  const res = manager.drop("dragonShortSword");
  assert.equal(res.status, "ok");
  assert.equal(player.equipState.flatDamage, 0);
  assert.equal(player.equipState.damagePercent, 0);
  assert.ok(Math.abs(player.equipState.critRate - 0.08) < 1e-9);
  assert.equal(manager.activeBondLines("dragon").length, 0);
  assert.deepEqual(events[0], { type: "bondDeactivate", seriesId: "dragon", threshold: 3, held: 2 });
  assert.ok(events.some((e) => e.type === "drop" && e.equipmentId === "dragonShortSword"));
  assert.deepEqual(manager.drop("dragonShortSword"), { status: "missing" });
});

test("pickEquipmentId: stubbed rolls resolve quality tier then item within tier", () => {
  assert.equal(pickEquipmentId(seqRng([0.1, 0.0])), "woodenShield");
  assert.equal(pickEquipmentId(seqRng([0.6, 0.0])), "swiftBoots");
  assert.equal(pickEquipmentId(seqRng([0.9, 0.0])), "dragonChestguard");
  assert.equal(pickEquipmentId(seqRng([0.9, 0.999999])), "dewCharm");
  assert.equal(pickEquipmentId(seqRng([0.99, 0.0])), "shadowFang");
});

test("pickEquipmentId: distribution follows EQUIP_QUALITY weights", () => {
  const rng = mulberry32(20261224);
  const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
  const N = 20000;
  for (let i = 0; i < N; i++) {
    const id = pickEquipmentId(rng);
    const eq = equipmentById(id);
    assert.ok(eq, id);
    counts[eq.quality]++;
  }
  assert.ok(counts.legendary / N < 0.05);
  assert.ok(counts.legendary / N > 0.005);
  assert.ok(counts.common / N > 0.4);
  assert.ok(counts.rare / N > 0.2);
});

test("tooltip: buildTooltipData resolves name, quality, effects, bond blocks", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  slots.add("dragonShortSword");
  slots.add("dragonChestguard");
  slots.add("dragonEyeRing");
  manager.syncFromSlots();

  const dragon = buildTooltipData(manager, "dragonShortSword");
  assert.equal(dragon.name, t("equipment.dragonShortSword.name"));
  assert.equal(dragon.quality, t("equipment.quality.epic"));
  assert.equal(dragon.color, EQUIP_QUALITY.epic.color);
  assert.deepEqual(dragon.effectLines, [t("equipment.effect.flatDamage", { v: "5" })]);
  assert.equal(dragon.bondBlocks.length, 1);
  const block = dragon.bondBlocks[0];
  assert.equal(block.header, t("equipment.seriesLine", { set: t("series.dragon.name"), n: 3 }));
  const list = ["dragonShortSword", "dragonChestguard", "dragonEyeRing"]
    .map((id) => t(`equipment.${id}.name`))
    .join(" · ");
  assert.equal(block.held, t("bond.held", { list }));
  assert.equal(block.activeLines.length, 1);
  assert.equal(block.nextText, "");
  assert.equal(dragon.desc, t("equipment.dragonShortSword.desc"));

  const fresh = new EquipmentManager(new Player());
  const partial = buildTooltipData(fresh, "woodenShield");
  assert.equal(partial.bondBlocks.length, 1);
  assert.deepEqual(partial.bondBlocks[0].activeLines, []);
  assert.equal(partial.bondBlocks[0].nextText, t("bond.nextNeed", { n: 2 }));

  assert.equal(buildTooltipData(manager, "notARealId"), null);
});

test("tooltip: size and clamping stay on screen", () => {
  const size = tooltipSize();
  assert.equal(size.w, 360);
  assert.equal(size.h, 300);
  assert.deepEqual(clampTooltipPos(-100, -100, size.w, size.h), { x: 8, y: 8 });
  assert.deepEqual(clampTooltipPos(99999, 99999, size.w, size.h), {
    x: VIEW_W - size.w - 8,
    y: VIEW_H - size.h - 8,
  });
});

test("equipment bar: six slots laid out and hittable", () => {
  const rects = equipBarRects();
  assert.equal(rects.length, 6);
  assert.deepEqual(rects[0], { x: 16, y: 140, w: 52, h: 52 });
  assert.deepEqual(rects[1], { x: 74, y: 140, w: 52, h: 52 });
  assert.equal(hitEquipSlot(rects, { x: rects[0].x + 26, y: rects[0].y + 26 }), 0);
  assert.equal(hitEquipSlot(rects, { x: rects[2].x + 26, y: rects[2].y + 26 }), 2);
  assert.equal(hitEquipSlot(rects, { x: 0, y: 0 }), -1);
});

test("drop confirm: cancel key, Enter, yes click, no click, inside-box, outside", () => {
  const yesCenter = {
    x: confirmRects.yes.x + confirmRects.yes.w / 2,
    y: confirmRects.yes.y + confirmRects.yes.h / 2,
  };
  const noCenter = {
    x: confirmRects.no.x + confirmRects.no.w / 2,
    y: confirmRects.no.y + confirmRects.no.h / 2,
  };
  const boxCenter = {
    x: confirmDialogRect.x + confirmDialogRect.w / 2,
    y: confirmDialogRect.y + 40,
  };
  assert.equal(
    routeDropConfirm({ consumeCancel: () => true, consumeClick: () => false, pointer: { x: 0, y: 0 } }),
    "cancel"
  );
  assert.equal(
    routeDropConfirm({ consumeCancel: () => false, consumeConfirm: () => true, consumeClick: () => false, pointer: { x: 0, y: 0 } }),
    "confirm"
  );
  assert.equal(
    routeDropConfirm({ consumeCancel: () => false, consumeClick: () => true, pointer: yesCenter }),
    "confirm"
  );
  assert.equal(
    routeDropConfirm({ consumeCancel: () => false, consumeClick: () => true, pointer: noCenter }),
    "cancel"
  );
  assert.equal(
    routeDropConfirm({ consumeCancel: () => false, consumeClick: () => true, pointer: boxCenter }),
    null
  );
  assert.equal(
    routeDropConfirm({ consumeCancel: () => false, consumeClick: () => true, pointer: { x: 0, y: 0 } }),
    "cancel"
  );
  assert.equal(
    routeDropConfirm({ consumeCancel: () => false, consumeClick: () => false, pointer: { x: 0, y: 0 } }),
    null
  );
});

test("zh-CN: equipment UI keys resolve", () => {
  for (const key of [
    "hud.equipment",
    "ui.yes",
    "ui.no",
    "equipment.confirmDrop",
    "equipment.unequipped",
    "equipment.cancelled",
    "equipment.setLine",
    "equipment.seriesLine",
    "equipment.tooltip.rarity",
    "equipment.quality.legendary",
  ]) {
    assert.notEqual(t(key), key);
  }
  assert.notEqual(t("equipment.effect.critRate", { v: "8" }), "equipment.effect.critRate");
});