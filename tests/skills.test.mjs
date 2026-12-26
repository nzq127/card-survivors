import test from "node:test";
import assert from "node:assert/strict";
import { SKILL_CONFIG, BASIC_WEAPON, PLAYER } from "../src/config.js";
import { SKILLS, skillById } from "../src/data/skills.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Player } from "../src/entities/player.js";
import { DropField } from "../src/dungeon/drops.js";
import { EquipmentSlots } from "../src/dungeon/equipment-slots.js";
import { EquipmentManager } from "../src/dungeon/equipment-manager.js";
import { EQUIPMENT } from "../src/data/equipment.js";
import {
  skillPanelLayout,
  routeSkillPanelAction,
  routeSkillUnequipConfirm,
  skillConfirmRects,
  skillConfirmDialogRect,
} from "../src/ui/skill-ui.js";
import { Input } from "../src/core/input.js";
import { t } from "../src/data/zh-CN.js";

function pickup(field, skills, skillId) {
  const drop = field.add({ kind: "skillCard", skillId, x: 0, y: 0 });
  return skills.pickupFromField(field, drop.id);
}

test("initial state: empty library and slots, basic weapon seeded", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  assert.deepEqual(skills.unlocked, []);
  assert.equal(skills.equippedCount(), 0);
  assert.ok(skills.slots.every((s) => s === null));
  assert.equal(player.weapons.length, 1);
  assert.equal(player.weapons[0].def.id, BASIC_WEAPON.id);
});

test("first pickup auto-equips into the first empty slot at level 1", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  const field = new DropField();
  const res = pickup(field, skills, "knife");
  assert.equal(res.status, "acquired");
  assert.equal(res.level, 1);
  assert.equal(res.slotIndex, 0);
  assert.ok(skills.isUnlocked("knife"));
  assert.equal(skills.levelOf("knife"), 1);
  assert.equal(skills.slots[0], "knife");
  assert.equal(field.count(), 0);
  assert.equal(player.weapons.find((w) => w.def.id === "knife").def.params.damage, 10);
});

test("same-name pickup upgrades to 2 then 3 in the same slot", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  const field = new DropField();
  assert.equal(pickup(field, skills, "knife").status, "acquired");
  assert.equal(pickup(field, skills, "knife").status, "upgraded");
  assert.equal(skills.levelOf("knife"), 2);
  assert.equal(player.weapons.find((w) => w.def.id === "knife").def.params.damage, 14);
  assert.equal(pickup(field, skills, "knife").status, "upgraded");
  assert.equal(skills.levelOf("knife"), 3);
  assert.equal(player.weapons.find((w) => w.def.id === "knife").def.params.damage, 18);
  assert.equal(skills.slots.filter((s) => s === "knife").length, 1);
  assert.equal(skills.equippedCount(), 1);
});

test("max level rejects further pickups without consuming a second slot", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  const field = new DropField();
  pickup(field, skills, "knife");
  pickup(field, skills, "knife");
  pickup(field, skills, "knife");
  assert.equal(skills.levelOf("knife"), 3);
  const res = pickup(field, skills, "knife");
  assert.deepEqual(res, { status: "maxed", skillId: "knife", level: 3 });
  assert.equal(skills.levelOf("knife"), 3);
  assert.equal(skills.equippedCount(), 1);
});

test("full bar: a new skill is stored in the library without equipping", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  const field = new DropField();
  for (const id of ["knife", "whip", "guardAura", "boots", "vigor", "edge"]) {
    assert.equal(pickup(field, skills, id).status, "acquired");
  }
  assert.equal(skills.equippedCount(), 6);
  const res = pickup(field, skills, "magnet");
  assert.deepEqual(res, { status: "stored", skillId: "magnet", level: 1 });
  assert.ok(skills.isUnlocked("magnet"));
  assert.equal(skills.equippedCount(), 6);
  assert.equal(skills.slots.filter((s) => s === "magnet").length, 0);
});

test("unlocked-but-unequipped pickup upgrades in the library and offers equipping", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  const field = new DropField();
  pickup(field, skills, "knife");
  pickup(field, skills, "knife");
  skills.unequip(0);
  assert.equal(skills.levelOf("knife"), 2);
  assert.equal(skills.isEquipped("knife"), false);
  const res = pickup(field, skills, "knife");
  assert.equal(res.status, "upgradedUnequipped");
  assert.equal(res.level, 3);
  assert.equal(res.emptySlot, 0);
  assert.equal(skills.isEquipped("knife"), false);
  const eq = skills.tryEquip("knife", 0);
  assert.equal(eq.status, "ok");
  assert.equal(skills.isEquipped("knife"), true);
  assert.equal(skills.levelOf("knife"), 3);
  assert.equal(player.weapons.find((w) => w.def.id === "knife").def.params.damage, skillById("knife").levels[2].damage);
});

test("unlocked-but-unequipped pickup upgrades in library even with full bar", () => {
  const skills = new SkillSystem(new Player());
  for (const id of ["knife", "whip", "guardAura", "boots", "vigor", "edge", "magnet"]) skills.unlock(id);
  for (const id of ["knife", "whip", "guardAura", "boots", "vigor", "edge"]) skills.equip(id);
  assert.equal(skills.equippedCount(), 6);
  const res = skills.gainSkill("magnet");
  assert.equal(res.status, "upgradedUnequipped");
  assert.equal(res.level, 2);
  assert.equal(res.emptySlot, -1);
  assert.equal(skills.isEquipped("magnet"), false);
  assert.equal(skills.levelOf("magnet"), 2);
});

test("stored skill can be equipped later when a slot frees", () => {
  const skills = new SkillSystem(new Player());
  const field = new DropField();
  for (const id of ["knife", "whip", "guardAura", "boots", "vigor", "edge"]) pickup(field, skills, id);
  assert.equal(pickup(field, skills, "magnet").status, "stored");
  skills.unequip(0);
  const res = skills.equip("magnet");
  assert.equal(res.status, "equipped");
  assert.equal(res.level, 1);
  assert.equal(skills.isEquipped("magnet"), true);
});

test("duplicate skills in slots are migrated to one entry keeping the level", () => {
  const skills = new SkillSystem(new Player());
  skills.unlock("knife");
  skills.levels["knife"] = 2;
  skills.slots[0] = "knife";
  skills.slots[3] = "knife";
  skills.applyAll();
  assert.equal(skills.equippedCount(), 2);
  const removed = skills.dedupeSlots();
  assert.deepEqual(removed, ["knife"]);
  assert.equal(skills.equippedCount(), 1);
  assert.equal(skills.slots.filter((s) => s === "knife").length, 1);
  assert.equal(skills.levelOf("knife"), 2);
  assert.ok(skills.isUnlocked("knife"));
});

test("unequip keeps unlock and level; re-equip restores the same level", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.unlock("knife");
  skills.equip("knife");
  skills.equip("knife");
  assert.equal(skills.levelOf("knife"), 2);
  const res = skills.unequip(0);
  assert.equal(res.status, "unequipped");
  assert.equal(res.skillId, "knife");
  assert.ok(skills.isUnlocked("knife"));
  assert.equal(skills.levelOf("knife"), 2);
  assert.equal(skills.isEquipped("knife"), false);
  assert.equal(player.weapons.filter((w) => w.def.id === "knife").length, 0);
  const re = skills.equip("knife");
  assert.equal(re.status, "equipped");
  assert.equal(re.level, 2);
  assert.equal(skills.levelOf("knife"), 2);
  assert.equal(player.weapons.find((w) => w.def.id === "knife").def.params.damage, 14);
});

test("normal operations never place a skill in two slots", () => {
  const skills = new SkillSystem(new Player());
  skills.unlock("knife");
  skills.equip("knife");
  skills.equip("knife", 2);
  assert.equal(skills.slots.filter((s) => s === "knife").length, 1);
  assert.equal(skills.slotIndexOf("knife"), 0);
  assert.equal(skills.levelOf("knife"), 2);
});

test("upgrade immediately recalculates stats and combat effects", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.unlock("boots");
  skills.equip("boots");
  assert.ok(Math.abs(player.stats.speed - PLAYER.speed * 1.1) < 1e-9);
  skills.equip("boots");
  assert.ok(Math.abs(player.stats.speed - PLAYER.speed * 1.2) < 1e-9);
  skills.unlock("edge");
  skills.equip("edge");
  skills.equip("edge");
  skills.equip("edge");
  assert.ok(Math.abs(player.stats.dmgMul - 1.3) < 1e-9);
});

test("sacrifice trades max HP for damage at each level", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.unlock("sacrifice");
  skills.equip("sacrifice");
  skills.equip("sacrifice");
  assert.equal(player.stats.maxHp, PLAYER.maxHp * 0.8);
  assert.ok(Math.abs(player.stats.dmgMul - 1.3) < 1e-9);
  assert.ok(player.hp <= player.stats.maxHp);
});

test("vigor heals on acquire", () => {
  const player = new Player();
  player.hp = 50;
  const skills = new SkillSystem(player);
  skills.unlock("vigor");
  assert.equal(player.hp, 70);
  skills.equip("vigor");
  assert.equal(player.stats.maxHp, PLAYER.maxHp + 20);
  assert.equal(player.hp, 70);
});

test("pack expands the equipment cap through the pickup path", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  skills.unlock("pack");
  skills.equip("pack");
  assert.equal(player.equipSlotBonus, 1);
  for (let i = 0; i < 6; i++) slots.add("woodenShield");
  const field = new DropField();
  const drop = field.add({ kind: "equipment", equipmentId: "ironSword", x: 0, y: 0 });
  assert.equal(manager.pickupFromField(field, drop.id).status, "ok");
  assert.equal(slots.items.length, 7);
});

test("greedy, chain, slow and lucky effects aggregate per level", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.unlock("greedy");
  skills.equip("greedy");
  skills.equip("greedy");
  skills.equip("greedy");
  assert.equal(skills.activeEffects.salvageChance, 0.25);
  assert.equal(skills.activeEffects.salvageHeal, 30);
  assert.equal(player.stats.magnet, PLAYER.magnet + 60);
  skills.unlock("chain");
  skills.equip("chain");
  assert.equal(skills.activeEffects.chainChance, 0.15);
  skills.unlock("slow");
  skills.equip("slow");
  skills.equip("slow");
  assert.equal(skills.activeEffects.slowFactor, 0.5);
  skills.unlock("lucky");
  skills.equip("lucky");
  skills.equip("lucky");
  assert.equal(skills.activeEffects.rerollChance, 0.3);
});

test("decoupling: equipment changes never touch skills", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  const skillEvents = [];
  skills.on((e) => skillEvents.push(e));
  skills.unlock("knife");
  skills.equip("knife");
  const eventsBefore = skillEvents.length;
  const field = new DropField();
  const drop = field.add({ kind: "equipment", equipmentId: "ironSword", x: 0, y: 0 });
  manager.pickupFromField(field, drop.id);
  manager.drop("ironSword");
  assert.equal(skillEvents.length, eventsBefore);
  assert.ok(skills.isUnlocked("knife"));
  assert.equal(skills.levelOf("knife"), 1);
  const eqIds = new Set(EQUIPMENT.map((e) => e.id));
  for (const sk of SKILLS) assert.ok(!eqIds.has(sk.id));
});

test("pickupFromField ignores non-skill-card drops and unknown ids", () => {
  const skills = new SkillSystem(new Player());
  const field = new DropField();
  const gem = field.add({ kind: "gem", value: 1, x: 0, y: 0 });
  assert.deepEqual(skills.pickupFromField(field, gem.id), { status: "missing" });
  assert.equal(field.count(), 1);
  assert.deepEqual(skills.pickupFromField(field, 999), { status: "missing" });
});

test("equip guards locked skills; unequip guards empty slots; gainSkill guards unknown", () => {
  const skills = new SkillSystem(new Player());
  assert.deepEqual(skills.equip("knife"), { status: "locked", skillId: "knife" });
  assert.deepEqual(skills.unequip(0), { status: "missing", slotIndex: 0 });
  assert.deepEqual(skills.gainSkill("nope"), { status: "unknown", skillId: "nope" });
});

test("drawOptions prefers unowned skills, three distinct", () => {
  const skills = new SkillSystem(new Player());
  skills.unlock("knife");
  const opts = skills.drawOptions(() => 0.0);
  assert.equal(opts.length, 3);
  assert.equal(new Set(opts).size, 3);
  assert.ok(!opts.includes("knife"));
});

test("skill panel routing: library click is read-only select, right-click slot unequips", () => {
  const skills = new SkillSystem(new Player());
  skills.unlock("knife");
  skills.equip("knife");
  const layout = skillPanelLayout(skills);
  assert.equal(layout.slots.length, 6);
  assert.equal(layout.library.length, 1);
  const chip = layout.library[0];
  const fake = {
    pointer: { x: chip.rect.x + 10, y: chip.rect.y + 10, rightClicked: false },
    consumeCancel: () => false,
    consumeClick: () => true,
  };
  assert.deepEqual(routeSkillPanelAction(fake, skills), { type: "selectLib", slotIndex: 0 });
  const slot = layout.slots[0];
  const fake2 = {
    pointer: { x: slot.x + 10, y: slot.y + 10, rightClicked: true },
    consumeCancel: () => false,
    consumeClick: () => false,
  };
  assert.deepEqual(routeSkillPanelAction(fake2, skills), { type: "unequip", slotIndex: 0 });
  assert.equal(fake2.pointer.rightClicked, false);
  const fake3 = {
    pointer: { x: layout.slots[2].x + 10, y: layout.slots[2].y + 10, rightClicked: false },
    consumeCancel: () => false,
    consumeClick: () => true,
  };
  assert.deepEqual(routeSkillPanelAction(fake3, skills), { type: "slotClick", slotIndex: 2 });
  const fake4 = {
    pointer: { x: 0, y: 0, rightClicked: false },
    consumeCancel: () => true,
    consumeClick: () => false,
  };
  assert.deepEqual(routeSkillPanelAction(fake4, skills), { type: "close" });
});

test("unequip confirm routing: cancel, Enter, yes, no, outside click, hover-out", () => {
  const base = {
    consumeCancel: () => false,
    consumeConfirm: () => false,
    consumeClick: () => false,
    pointer: { x: 0, y: 0 },
  };
  assert.equal(routeSkillUnequipConfirm({ ...base, consumeCancel: () => true }), "cancel");
  assert.equal(routeSkillUnequipConfirm({ ...base, consumeConfirm: () => true }), "confirm");
  const btns = skillConfirmRects();
  assert.equal(
    routeSkillUnequipConfirm({
      ...base,
      consumeClick: () => true,
      pointer: { x: btns.yes.x + 5, y: btns.yes.y + 5 },
    }),
    "confirm"
  );
  assert.equal(
    routeSkillUnequipConfirm({
      ...base,
      consumeClick: () => true,
      pointer: { x: btns.no.x + 5, y: btns.no.y + 5 },
    }),
    "cancel"
  );
  const dlg = skillConfirmDialogRect();
  assert.equal(
    routeSkillUnequipConfirm({
      ...base,
      consumeClick: () => true,
      pointer: { x: dlg.x + dlg.w + 60, y: dlg.y + 60 },
    }),
    "cancel"
  );
  assert.equal(routeSkillUnequipConfirm({ ...base }, true), "cancel");
  assert.equal(routeSkillUnequipConfirm({ ...base }, false), null);
  assert.equal(
    routeSkillUnequipConfirm({ ...base, pointer: { x: dlg.x + 10, y: dlg.y + 10 } }, true),
    null
  );
});

test("K key feeds the skill panel channel", () => {
  Input.flushFrame();
  assert.equal(Input.consumeSkillPanel(), false);
  Input.handleKeyDown("KeyK");
  assert.equal(Input.consumeSkillPanel(), true);
  assert.equal(Input.consumeSkillPanel(), false);
  Input.handleKeyDown("KeyK");
  Input.flushFrame();
  assert.equal(Input.consumeSkillPanel(), false);
});

test("zh-CN: pickup, dedup and level-preview keys resolve", () => {
  for (const key of [
    "skill.got",
    "skill.storedFull",
    "skill.needSlot",
    "skill.deduped",
    "skill.upgraded",
    "skill.maxed",
    "skill.locked",
    "skill.confirmUnequip",
    "skill.unequipped",
    "skill.cancelled",
    "skill.removeYes",
    "skill.removeNo",
    "skill.maxLevelHint",
    "skill.levelLabel",
    "skill.nextLevel",
    "skill.optionNew",
    "skill.optionUnlocked",
  ]) {
    assert.notEqual(t(key), key);
  }
  assert.notEqual(t("skill.got", { name: "x", level: 1 }), "skill.got");
  assert.notEqual(t("skill.levelLabel", { level: 2, max: 3 }), "skill.levelLabel");
  for (const sk of SKILLS) {
    assert.notEqual(t(`skill.${sk.id}.name`), `skill.${sk.id}.name`);
    for (const lv of [1, 2, 3]) {
      assert.notEqual(t(`skill.${sk.id}.levels.${lv}`), `skill.${sk.id}.levels.${lv}`);
    }
  }
});