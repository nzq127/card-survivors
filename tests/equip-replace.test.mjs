import test from "node:test";
import assert from "node:assert/strict";
import { DROP_CONFIG } from "../src/config.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { EquipmentManager } from "../src/dungeon/equipment-manager.js";
import { EquipmentSlots } from "../src/dungeon/equipment-slots.js";
import { Input } from "../src/core/input.js";
import {
  confirmRects,
  replacePanelLayout,
  routeReplacePanel,
  routeReplaceConfirm,
} from "../src/ui/equipment-ui.js";
import { t } from "../src/data/zh-CN.js";

function stubCtx() {
  const calls = [];
  const ctx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "fillText") return (...args) => { calls.push(args); };
        if (prop === "measureText") return () => ({ width: 10 });
        return () => {};
      },
      set() {
        return true;
      },
    }
  );
  return { ctx, calls };
}

function drawnTexts(calls) {
  return calls.map((c) => c[0]);
}

const FILL = ["dragonShortSword", "dragonChestguard", "dragonEyeRing", "woodenShield", "ironSword", "swiftBoots"];

function resetInput() {
  Input.flushFrame();
  Input.pointer.x = 0;
  Input.pointer.y = 0;
  Input.pointer.down = false;
  Input.pointer.clicked = false;
  Input.pointer.rightClicked = false;
}

function makeScene() {
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  return new DungeonScene(game, { campaign });
}

function fillSlots(scene) {
  for (const id of FILL) scene.campaign.equipment.add(id);
  scene.manager.syncFromSlots();
}

function dropNearPlayer(scene, equipmentId) {
  const field = scene.campaign.floorRun.drops;
  return field.add({ kind: "equipment", equipmentId, x: scene.player.x + 10, y: scene.player.y + 10 });
}

function clickAt(rect) {
  Input.pointer.x = rect.x + rect.w / 2;
  Input.pointer.y = rect.y + rect.h / 2;
  Input.pointer.clicked = true;
}

test("full slots + contact opens the replace panel without direct pickup", () => {
  resetInput();
  const scene = makeScene();
  fillSlots(scene);
  const field = scene.campaign.floorRun.drops;
  const drop = dropNearPlayer(scene, "oathBlade");
  scene.update(1 / 60);
  assert.ok(scene.replacePanel);
  assert.equal(scene.replacePanel.equipmentId, "oathBlade");
  assert.equal(scene.campaign.equipment.items.length, 6);
  assert.ok(field.find(drop.id));
  assert.ok(scene.floaters.some((f) => f.text === t("equipment.fullReplaceHint")));
});

test("replace flow: old equipment drops in place, new enters slot, bonds recalc", () => {
  resetInput();
  const scene = makeScene();
  fillSlots(scene);
  assert.equal(scene.manager.activeBondLines("dragon").length, 1);
  const field = scene.campaign.floorRun.drops;
  dropNearPlayer(scene, "oathBlade");
  scene.update(1 / 60);
  assert.ok(scene.replacePanel);

  const layout = replacePanelLayout();
  clickAt(layout.items[2]);
  scene.update(1 / 60);
  assert.ok(scene.replaceConfirm);
  assert.equal(scene.replaceConfirm.slotIndex, 2);
  assert.equal(scene.replaceConfirm.oldId, "dragonEyeRing");
  assert.equal(scene.replaceConfirm.newId, "oathBlade");

  clickAt(confirmRects.yes);
  scene.update(1 / 60);
  assert.equal(scene.replacePanel, null);
  assert.equal(scene.replaceConfirm, null);
  assert.equal(scene.campaign.equipment.items[2], "oathBlade");
  assert.ok(!scene.campaign.equipment.items.includes("dragonEyeRing"));
  assert.equal(scene.campaign.equipment.items.length, 6);
  assert.ok(field.drops.some((d) => d.kind === "equipment" && d.equipmentId === "dragonEyeRing"));
  assert.equal(scene.manager.activeBondLines("dragon").length, 0);
});

test("replace confirm 'no' returns to the panel without changes", () => {
  resetInput();
  const scene = makeScene();
  fillSlots(scene);
  dropNearPlayer(scene, "oathBlade");
  scene.update(1 / 60);
  const layout = replacePanelLayout();
  clickAt(layout.items[0]);
  scene.update(1 / 60);
  assert.ok(scene.replaceConfirm);
  clickAt(confirmRects.no);
  scene.update(1 / 60);
  assert.equal(scene.replaceConfirm, null);
  assert.ok(scene.replacePanel);
  assert.equal(scene.campaign.equipment.items[0], "dragonShortSword");
});

test("abandon destroys the pending ground drop", () => {
  resetInput();
  const scene = makeScene();
  fillSlots(scene);
  const field = scene.campaign.floorRun.drops;
  const drop = dropNearPlayer(scene, "oathBlade");
  scene.update(1 / 60);
  assert.ok(scene.replacePanel);
  const itemsBefore = [...scene.campaign.equipment.items];
  clickAt(replacePanelLayout().abandon);
  scene.update(1 / 60);
  assert.equal(scene.replacePanel, null);
  assert.deepEqual(scene.campaign.equipment.items, itemsBefore);
  assert.equal(field.find(drop.id), null);
  assert.ok(scene.floaters.some((f) => f.text === t("equipment.abandoned")));
});

test("Esc abandons the replace panel", () => {
  resetInput();
  const scene = makeScene();
  fillSlots(scene);
  const field = scene.campaign.floorRun.drops;
  const drop = dropNearPlayer(scene, "oathBlade");
  scene.update(1 / 60);
  assert.ok(scene.replacePanel);
  Input.handleKeyDown("Escape");
  scene.update(1 / 60);
  assert.equal(scene.replacePanel, null);
  assert.ok(field.find(drop.id));
  assert.equal(scene.campaign.equipment.items.length, 6);
});

test("world is frozen while the replace panel is open", () => {
  resetInput();
  const scene = makeScene();
  fillSlots(scene);
  dropNearPlayer(scene, "oathBlade");
  scene.update(1 / 60);
  assert.ok(scene.replacePanel);
  const elapsedBefore = scene.campaign.elapsed;
  const hpBefore = scene.campaign.playerHp;
  for (let i = 0; i < 10; i++) scene.update(1 / 60);
  assert.equal(scene.campaign.elapsed, elapsedBefore);
  assert.equal(scene.campaign.playerHp, hpBefore);
  assert.ok(scene.replacePanel);
});

test("replacePanelLayout: box, pending area, six item slots, abandon button", () => {
  const layout = replacePanelLayout();
  assert.ok(layout.box.w > 0 && layout.box.h > 0);
  assert.ok(layout.pending.w > 0);
  assert.equal(layout.items.length, DROP_CONFIG.equipmentSlotCap);
  assert.ok(layout.abandon.w > 0 && layout.abandon.h > 0);
});

test("routeReplacePanel: abandon button, occupied item, empty slot swallow, Esc", () => {
  const manager = new EquipmentManager(new Player());
  manager.slots.items.push("woodenShield");
  const layout = replacePanelLayout();
  assert.deepEqual(
    routeReplacePanel(
      { consumeCancel: () => false, consumeClick: () => true, pointer: { x: layout.abandon.x + 5, y: layout.abandon.y + 5 } },
      manager
    ),
    { type: "abandon" }
  );
  assert.deepEqual(
    routeReplacePanel(
      { consumeCancel: () => false, consumeClick: () => true, pointer: { x: layout.items[0].x + 5, y: layout.items[0].y + 5 } },
      manager
    ),
    { type: "replace", slotIndex: 0 }
  );
  assert.equal(
    routeReplacePanel(
      { consumeCancel: () => false, consumeClick: () => true, pointer: { x: layout.items[3].x + 5, y: layout.items[3].y + 5 } },
      manager
    ),
    null
  );
  assert.deepEqual(
    routeReplacePanel({ consumeCancel: () => true, consumeClick: () => false, pointer: { x: 0, y: 0 } }, manager),
    { type: "cancel" }
  );
});

test("routeReplaceConfirm: yes, no, Esc cancels, no input null", () => {
  assert.equal(
    routeReplaceConfirm({ consumeCancel: () => false, consumeClick: () => true, pointer: { x: confirmRects.yes.x + 5, y: confirmRects.yes.y + 5 } }),
    "confirm"
  );
  assert.equal(
    routeReplaceConfirm({ consumeCancel: () => false, consumeClick: () => true, pointer: { x: confirmRects.no.x + 5, y: confirmRects.no.y + 5 } }),
    "cancel"
  );
  assert.equal(routeReplaceConfirm({ consumeCancel: () => true, consumeClick: () => false, pointer: { x: 0, y: 0 } }), "cancel");
  assert.equal(routeReplaceConfirm({ consumeCancel: () => false, consumeClick: () => false, pointer: { x: 0, y: 0 } }), null);
});

test("manager.swapEquipment: in-slot replace, bond recalc, cap preserved, invalid guarded", () => {
  const player = new Player();
  const slots = new EquipmentSlots();
  const manager = new EquipmentManager(player, { slots });
  for (const id of FILL) slots.add(id);
  manager.syncFromSlots();
  assert.equal(manager.activeBondLines("dragon").length, 1);
  const res = manager.swapEquipment(2, "oathBlade");
  assert.equal(res.status, "ok");
  assert.equal(res.oldId, "dragonEyeRing");
  assert.equal(res.newId, "oathBlade");
  assert.equal(slots.items[2], "oathBlade");
  assert.equal(slots.items.length, 6);
  assert.equal(manager.activeBondLines("dragon").length, 0);
  assert.equal(manager.swapEquipment(99, "oathBlade").status, "invalid");
  assert.equal(manager.swapEquipment(0, "nope").status, "invalid");
});

test("panel with no replaceable items shows details and abandon only (no error)", () => {
  resetInput();
  const scene = makeScene();
  const field = scene.campaign.floorRun.drops;
  field.add({ kind: "equipment", equipmentId: "oathBlade", x: scene.player.x + 10, y: scene.player.y + 10 });
  scene.replacePanel = { dropId: 1, equipmentId: "oathBlade", field };
  const { ctx, calls } = stubCtx();
  scene.renderEquipmentUi(ctx);
  const texts = drawnTexts(calls);
  assert.ok(texts.includes(t("equipment.panelTitle")));
  assert.ok(texts.includes(t("equipment.pendingTitle")));
  assert.ok(texts.includes(t("equipment.abandonButton")));
  assert.ok(!texts.includes(t("equipment.currentTitle")));
  assert.equal(scene.replacePanel.equipmentId, "oathBlade");
});