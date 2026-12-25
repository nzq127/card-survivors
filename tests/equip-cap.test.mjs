import test from "node:test";
import assert from "node:assert/strict";
import { EQUIPMENT } from "../src/data/equipment.js";
import { EQUIP_LOG, DROP_CONFIG } from "../src/config.js";
import { Player } from "../src/entities/player.js";
import { EquipmentManager } from "../src/dungeon/equipment-manager.js";
import { EquipmentSlots, collectEquipment } from "../src/dungeon/equipment-slots.js";
import { DropField } from "../src/dungeon/drops.js";
import { equipBarRects, drawEquipmentBar, EQUIP_SLOT } from "../src/ui/equipment-ui.js";
import { t } from "../src/data/zh-CN.js";

function captureCtx() {
  const ops = [];
  const ctx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "measureText") return () => ({ width: 10 });
        return (...args) => ops.push({ op: prop, args });
      },
      set() {
        return true;
      },
    }
  );
  return { ctx, ops };
}

function pickup(manager, field, equipmentId) {
  const d = field.add({ kind: "equipment", equipmentId, x: 0, y: 0 });
  return manager.pickupFromField(field, d.id);
}

function barBackgroundCount(manager) {
  const { ctx, ops } = captureCtx();
  drawEquipmentBar(ctx, manager, { hoverIndex: -1, selectedIndex: -1 });
  return ops.filter((o) => o.op === "fillRect" && o.args[1] === EQUIP_SLOT.y0).length;
}

test("capacity equipment: pickup raises cap, bar UI and full check sync", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  const field = new DropField();
  assert.equal(pickup(manager, field, "luckyCharm").status, "ok");
  assert.equal(player.equipState.slotBonus, 1);
  assert.equal(manager.capBonus(), 1);
  assert.equal(slots.bonus, 1);
  assert.equal(equipBarRects(manager.capBonus()).length, DROP_CONFIG.equipmentSlotCap + 1);
  assert.equal(barBackgroundCount(manager), DROP_CONFIG.equipmentSlotCap + 1);
  assert.equal(pickup(manager, field, "ironSword").status, "ok");
  assert.equal(slots.items.length, 2);
});

test("capacity equipment: drop restores the cap and UI", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  const field = new DropField();
  pickup(manager, field, "luckyCharm");
  assert.equal(equipBarRects(manager.capBonus()).length, DROP_CONFIG.equipmentSlotCap + 1);
  assert.equal(manager.drop("luckyCharm").status, "ok");
  assert.equal(player.equipState.slotBonus, 0);
  assert.equal(manager.capBonus(), 0);
  assert.equal(slots.bonus, 0);
  assert.equal(equipBarRects(manager.capBonus()).length, DROP_CONFIG.equipmentSlotCap);
  assert.equal(barBackgroundCount(manager), DROP_CONFIG.equipmentSlotCap);
});

test("capacity effect registers once per item; recalc does not double-stack", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  const field = new DropField();
  pickup(manager, field, "luckyCharm");
  manager.syncFromSlots();
  assert.equal(player.equipState.slotBonus, 1);
  manager.syncFromSlots();
  assert.equal(player.equipState.slotBonus, 1);
  pickup(manager, field, "luckyCharm");
  assert.equal(player.equipState.slotBonus, 2);
  manager.syncFromSlots();
  assert.equal(player.equipState.slotBonus, 2);
  manager.drop("luckyCharm");
  assert.equal(player.equipState.slotBonus, 1);
});

test("swap triggers exactly one unmount and one mount", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  slots.add("luckyCharm");
  slots.add("ironSword");
  manager.syncFromSlots();
  assert.equal(player.equipState.slotBonus, 1);
  manager.swapEquipment(0, "woodenShield");
  assert.equal(player.equipState.slotBonus, 0);
  assert.equal(manager.capBonus(), 0);
  manager.swapEquipment(0, "luckyCharm");
  assert.equal(player.equipState.slotBonus, 1);
  assert.equal(manager.capBonus(), 1);
  assert.equal(manager.slots.items.filter((i) => i === "luckyCharm").length, 1);
});

test("every equipment item registers its effects on pickup", () => {
  for (const eq of EQUIPMENT) {
    const player = new Player();
    const manager = new EquipmentManager(player);
    const field = new DropField();
    assert.equal(pickup(manager, field, eq.id).status, "ok", eq.id);
    const expect = { flatDamage: 0, critRate: 0, damageReduction: 0, damagePercent: 0, critDamage: 0, slotBonus: 0 };
    for (const eff of eq.effects) expect[eff.type] += eff.value;
    for (const k of Object.keys(expect)) {
      assert.ok(Math.abs(player.equipState[k] - expect[k]) < 1e-9, `${eq.id}:${k}`);
    }
    assert.ok(manager.activeEffects.some((e) => e.source === "item"), eq.id);
  }
});

test("debug log toggles equipment change messages", () => {
  const logs = [];
  const origLog = console.log;
  console.log = (...args) => logs.push(args.join(" "));
  EQUIP_LOG.enabled = true;
  try {
    const player = new Player();
    const manager = new EquipmentManager(player);
    const field = new DropField();
    pickup(manager, field, "ironSword");
    assert.ok(logs.some((l) => l === t("equipLog.equipped", { name: t("equipment.ironSword.name") })));
    logs.length = 0;
    manager.drop("ironSword");
    assert.ok(logs.some((l) => l === t("equipLog.unequipped", { name: t("equipment.ironSword.name") })));
    logs.length = 0;
    EQUIP_LOG.enabled = false;
    pickup(manager, field, "ironSword");
    assert.equal(logs.length, 0);
  } finally {
    console.log = origLog;
    EQUIP_LOG.enabled = false;
  }
});

test("full check uses cap+bonus; the extra slot accepts pickup", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  const field = new DropField();
  const ids = ["luckyCharm", "woodenShield", "ironSword", "dragonChestguard", "dragonEyeRing", "dragonShortSword"];
  for (const id of ids) assert.equal(pickup(manager, field, id).status, "ok", id);
  assert.equal(slots.items.length, 6);
  assert.equal(manager.capBonus(), 1);
  assert.equal(slots.isFull(), false);
  assert.equal(pickup(manager, field, "swiftBoots").status, "ok");
  assert.equal(slots.items.length, 7);
  assert.equal(slots.isFull(), true);
  const res = pickup(manager, field, "dragonHeart");
  assert.equal(res.status, "full");
  assert.equal(field.count(), 1);
});

test("cap bonus combines equipment and skill sources; boss auto-collect registers on resync", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  player.equipSlotBonus = 2;
  manager.syncSlotBonus();
  assert.equal(manager.capBonus(), 2);
  const field = new DropField();
  pickup(manager, field, "luckyCharm");
  assert.equal(manager.capBonus(), 3);
  assert.equal(equipBarRects(manager.capBonus()).length, DROP_CONFIG.equipmentSlotCap + 3);

  const player2 = new Player();
  const slots2 = new EquipmentSlots();
  const manager2 = new EquipmentManager(player2, { slots: slots2 });
  const field2 = new DropField();
  const d2 = field2.add({ kind: "equipment", equipmentId: "luckyCharm", x: 0, y: 0 });
  assert.equal(collectEquipment(field2, slots2, d2.id).status, "ok");
  assert.equal(player2.equipState.slotBonus, 0);
  manager2.syncFromSlots();
  assert.equal(player2.equipState.slotBonus, 1);
  assert.equal(manager2.capBonus(), 1);
  assert.equal(slots2.bonus, 1);
});