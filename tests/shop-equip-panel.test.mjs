import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game.js";
import { Input } from "../src/core/input.js";
import { skillPanelLayout, skillConfirmRects } from "../src/ui/skill-ui.js";
import { equipPanelLayout, shopPanelLayout } from "../src/ui/equipment-ui.js";
import { equipPanelButtonRect } from "../src/ui/hud.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { equipmentById } from "../src/data/equipment.js";
import { MERCHANT_SHOP_CONFIG } from "../src/config.js";
import { t } from "../src/data/zh-CN.js";

const FILL_IDS = ["knife", "whip", "boots", "vigor", "edge", "magnet"];
const EXTRA_ID = "chain";
const SWAPS = ["chain", "slow", "lucky", "greedy", "boots"];

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

function resetInput() {
  Input.flushFrame();
  Input.pointer.x = 0;
  Input.pointer.y = 0;
  Input.pointer.down = false;
  Input.pointer.clicked = false;
  Input.pointer.rightClicked = false;
}

function makeGame(charId = "mage") {
  stubStore();
  const game = new Game();
  game.characterId = charId;
  game.resetRun();
  game.skills.setCharacter(charId);
  return game;
}

function makeDungeonGame(charId = "mage") {
  stubStore();
  const game = new Game();
  game.characterId = charId;
  game.resetRun();
  game.skills.setCharacter(charId);
  game.startDungeon();
  return game;
}

function makeShopScene() {
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills, shake: 0, shakeMag: 0, hitGlow: 0, hitStop: 0, fxHitStopCd: 0, elapsed: 0, fxUltCd: {} };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  const scene = new DungeonScene(game, { campaign, combatRng: () => 0.5 });
  scene.roomEvent = { type: "merchant", x: player.x, y: player.y, used: false };
  scene.interactRoomEvent(scene.roomEvent, campaign.floorRun);
  return { scene, campaign, player };
}

function clickShopItem(scene, index) {
  const layout = shopPanelLayout(scene.shop.items.length);
  resetInput();
  Input.pointer.x = layout.items[index].x + 10;
  Input.pointer.y = layout.items[index].y + 10;
  Input.pointer.clicked = true;
  scene.updateShop();
}

function rightClickPanelSlot(game, index) {
  const layout = skillPanelLayout(game.skills, 0);
  const r = layout.slots[index];
  resetInput();
  Input.pointer.x = r.x + 10;
  Input.pointer.y = r.y + 10;
  Input.pointer.rightClicked = true;
  game.updateSkillPanel();
}

function confirmUnequip(game, which) {
  const btns = skillConfirmRects();
  const r = which === "yes" ? btns.yes : btns.no;
  resetInput();
  Input.pointer.x = r.x + 10;
  Input.pointer.y = r.y + 10;
  Input.pointer.clicked = true;
  game.updateSkillPanel();
}

function clickLibraryChip(game, skillId) {
  const layout = skillPanelLayout(game.skills, 0);
  const idx = layout.library.findIndex((c) => c.skillId === skillId);
  assert.ok(idx >= 0, `library chip missing for ${skillId}`);
  resetInput();
  Input.pointer.x = layout.library[idx].rect.x + 5;
  Input.pointer.y = layout.library[idx].rect.y + 5;
  Input.pointer.clicked = true;
  game.updateSkillPanel();
}

test("requirement 18: confirm unequip then library click equips into the first empty slot", () => {
  const game = makeGame();
  const skills = game.skills;
  for (const id of FILL_IDS) skills.gainSkill(id);
  skills.gainSkill(EXTRA_ID);
  assert.equal(skills.equippedCount(), 6);
  game.state = "skillPanel";
  rightClickPanelSlot(game, 2);
  assert.equal(game.skillUnequip, 2);
  assert.equal(skills.slots[2], FILL_IDS[2]);
  confirmUnequip(game, "yes");
  assert.equal(game.skillUnequip, null);
  assert.equal(skills.slots[2], null);
  assert.equal(skills.equippedCount(), 5);
  assert.equal(game.skillEquipSlot, -1);
  assert.equal(game.skillLibSelected, -1);
  clickLibraryChip(game, EXTRA_ID);
  assert.equal(skills.slots[2], EXTRA_ID);
  assert.equal(skills.equippedCount(), 6);
  assert.equal(game.lastEquipAttempt.skillId, EXTRA_ID);
  assert.equal(game.lastEquipAttempt.slot, 2);
  assert.equal(game.lastEquipAttempt.reason, null);
});

test("requirement 18: library click targets a selected empty slot instead of the first empty one", () => {
  const game = makeGame();
  const skills = game.skills;
  for (const id of FILL_IDS) skills.gainSkill(id);
  skills.gainSkill(EXTRA_ID);
  skills.unequip(1);
  skills.unequip(4);
  game.state = "skillPanel";
  game.skillEquipSlot = 4;
  clickLibraryChip(game, EXTRA_ID);
  assert.equal(skills.slots[4], EXTRA_ID);
  assert.equal(skills.slots[1], null);
  assert.equal(game.lastEquipAttempt.slot, 4);
  assert.equal(game.lastEquipAttempt.reason, null);
});

test("requirement 18: rejected library clicks report a Chinese reason and record the F3 target", () => {
  const game = makeGame();
  const skills = game.skills;
  for (const id of FILL_IDS) skills.gainSkill(id);
  skills.gainSkill(EXTRA_ID);
  game.state = "skillPanel";
  clickLibraryChip(game, EXTRA_ID);
  assert.equal(skills.equippedCount(), 6);
  assert.ok(!skills.isEquipped(EXTRA_ID));
  assert.equal(game.lastEquipAttempt.reason, "full");
  assert.equal(game.lastEquipAttempt.slot, -1);
  let last = game.floaters[game.floaters.length - 1];
  assert.equal(last.text, t("skill.slotFull"));
  clickLibraryChip(game, FILL_IDS[0]);
  assert.equal(game.lastEquipAttempt.reason, "duplicate");
  last = game.floaters[game.floaters.length - 1];
  assert.equal(last.text, t("skill.alreadyEquipped"));
  assert.equal(skills.equippedCount(), 6);
});

test("requirement 18: cancel close clears stale focus and keeps the skill equipped", () => {
  const game = makeGame();
  const skills = game.skills;
  for (const id of FILL_IDS) skills.gainSkill(id);
  game.state = "skillPanel";
  game.skillEquipSlot = 3;
  rightClickPanelSlot(game, 3);
  assert.equal(game.skillUnequip, 3);
  confirmUnequip(game, "no");
  assert.equal(game.skillUnequip, null);
  assert.equal(skills.slots[3], FILL_IDS[3]);
  assert.equal(game.skillEquipSlot, -1);
  assert.equal(game.skillLibSelected, -1);
});

test("requirement 18: five fill-unequip-equip UI cycles keep order clean with no residue", () => {
  const game = makeGame();
  const skills = game.skills;
  for (const id of FILL_IDS) skills.gainSkill(id);
  for (const id of SWAPS) skills.gainSkill(id);
  game.state = "skillPanel";
  for (let cycle = 0; cycle < 5; cycle++) {
    rightClickPanelSlot(game, 2);
    assert.equal(game.skillUnequip, 2);
    confirmUnequip(game, "yes");
    assert.equal(skills.slots[2], null);
    assert.equal(game.skillEquipSlot, -1);
    assert.equal(game.skillLibSelected, -1);
    clickLibraryChip(game, SWAPS[cycle]);
    assert.equal(skills.slots[2], SWAPS[cycle], `cycle ${cycle}`);
    assert.equal(skills.equippedCount(), 6);
    assert.equal(skills.slots[0], FILL_IDS[0]);
    assert.equal(skills.slots[1], FILL_IDS[1]);
    assert.equal(skills.slots[3], FILL_IDS[3]);
    assert.equal(skills.slots[4], FILL_IDS[4]);
    assert.equal(skills.slots[5], FILL_IDS[5]);
  }
  assert.deepEqual(skills.slots, FILL_IDS);
});

test("requirement 19: equip panel button and B key toggle; Esc and close button close", () => {
  const game = makeDungeonGame();
  const scene = game.scene;
  resetInput();
  const btn = equipPanelButtonRect();
  Input.pointer.x = btn.x + btn.w / 2;
  Input.pointer.y = btn.y + btn.h / 2;
  Input.pointer.clicked = true;
  game.update(1 / 60);
  assert.equal(game.state, "equipPanel");
  Input.handleKeyDown("KeyB");
  game.update(1 / 60);
  assert.equal(game.state, "dungeon");
  Input.handleKeyDown("KeyB");
  game.update(1 / 60);
  assert.equal(game.state, "equipPanel");
  Input.handleKeyDown("Escape");
  game.update(1 / 60);
  assert.equal(game.state, "dungeon");
  Input.handleKeyDown("KeyB");
  game.update(1 / 60);
  assert.equal(game.state, "equipPanel");
  const layout = equipPanelLayout(scene.manager);
  resetInput();
  Input.pointer.x = layout.closeBtn.x + 5;
  Input.pointer.y = layout.closeBtn.y + 5;
  Input.pointer.clicked = true;
  game.update(1 / 60);
  assert.equal(game.state, "dungeon");
});

test("requirement 19: panel right-click confirm discards equipment, recalculates bonds, leaves no ground drop", () => {
  const game = makeDungeonGame();
  const scene = game.scene;
  const ids = ["dragonShortSword", "dragonChestguard", "dragonEyeRing"];
  for (const id of ids) scene.campaign.equipment.add(id);
  scene.manager.syncFromSlots();
  assert.equal(scene.manager.activeBondLines("dragon").length, 1);
  game.openEquipPanel();
  assert.equal(game.state, "equipPanel");
  const layout = equipPanelLayout(scene.manager);
  resetInput();
  Input.pointer.x = layout.items[0].x + 10;
  Input.pointer.y = layout.items[0].y + 10;
  Input.pointer.rightClicked = true;
  game.updateEquipPanel();
  assert.equal(game.equipPanelConfirm, ids[0]);
  for (let i = 0; i < 30; i++) game.updateEquipPanel();
  assert.equal(game.equipPanelConfirm, ids[0]);
  Input.handleKeyDown("Enter");
  game.updateEquipPanel();
  assert.equal(game.equipPanelConfirm, null);
  assert.equal(scene.campaign.equipment.items.length, 2);
  assert.ok(!scene.campaign.equipment.items.includes(ids[0]));
  assert.equal(scene.manager.activeBondLines("dragon").length, 0);
  const last = scene.floaters[scene.floaters.length - 1];
  assert.equal(last.text, t("equipment.unequipped", { name: t(`equipment.${ids[0]}.name`) }));
  assert.equal(scene.campaign.floorRun.drops.drops.length, 0);
  assert.equal(scene.hoverIndex, -1);
  assert.equal(scene.selectedIndex, -1);
  resetInput();
  Input.pointer.x = layout.items[0].x + 10;
  Input.pointer.y = layout.items[0].y + 10;
  Input.pointer.rightClicked = true;
  game.updateEquipPanel();
  assert.equal(game.equipPanelConfirm, ids[1]);
  Input.handleKeyDown("Escape");
  game.updateEquipPanel();
  assert.equal(game.equipPanelConfirm, null);
  assert.equal(scene.campaign.equipment.items.length, 2);
});

test("requirement 19: shop opens with full slots and shows goods without the old full-slot block", () => {
  const { scene, campaign } = makeShopScene();
  assert.ok(scene.shop);
  const count = scene.shop.items.length;
  assert.ok(count >= MERCHANT_SHOP_CONFIG.minItems && count <= MERCHANT_SHOP_CONFIG.maxItems);
  for (const item of scene.shop.items) {
    const eq = equipmentById(item.id);
    assert.ok(eq, `shop item ${item.id} exists`);
    assert.equal(item.price, MERCHANT_SHOP_CONFIG.priceByQuality[eq.quality]);
  }
  assert.equal(campaign.equipment.items.length, 0);
});

test("requirement 20: shop buys item A and leaves item B in stock", () => {
  const { scene, campaign } = makeShopScene();
  const a = scene.shop.items[0];
  const b = scene.shop.items[1];
  scene.gold = a.price;
  clickShopItem(scene, 0);
  assert.equal(scene.gold, 0);
  assert.ok(campaign.equipment.items.includes(a.id));
  assert.ok(!campaign.equipment.items.includes(b.id));
  assert.ok(scene.shop.items.some((it) => it.id === b.id));
  assert.ok(!scene.shop.items.some((it) => it.id === a.id));
});

test("requirement 20: shop buys multiple items while gold and slots allow", () => {
  const { scene, campaign } = makeShopScene();
  const first = scene.shop.items[0];
  const second = scene.shop.items[1];
  scene.gold = first.price + second.price;
  clickShopItem(scene, 0);
  clickShopItem(scene, 0);
  assert.equal(scene.gold, 0);
  assert.ok(campaign.equipment.items.includes(first.id));
  assert.ok(campaign.equipment.items.includes(second.id));
  assert.equal(campaign.equipment.items.length, 2);
});

test("requirement 20: insufficient gold is rejected with the required amount and nothing is consumed", () => {
  const { scene, campaign } = makeShopScene();
  const item = scene.shop.items[0];
  scene.gold = item.price - 1;
  const before = scene.shop.items.length;
  scene.light.notifications.length = 0;
  clickShopItem(scene, 0);
  assert.equal(scene.gold, item.price - 1);
  assert.equal(scene.shop.items.length, before);
  assert.ok(!campaign.equipment.items.includes(item.id));
  assert.ok(scene.light.notifications.some((n) => n.text === t("event.merchantNoGold", { v: item.price })));
});

test("requirement 20: closing without buying makes unpurchased items vanish with no ground drops", () => {
  const { scene, campaign } = makeShopScene();
  const fr = campaign.floorRun;
  const count = scene.shop.items.length;
  scene.gold = 500;
  resetInput();
  Input.handleKeyDown("Escape");
  scene.updateShop();
  assert.equal(scene.shop, null);
  assert.equal(scene.roomEvent.used, true);
  assert.equal(campaign.equipment.items.length, 0);
  assert.equal(fr.drops.drops.length, 0);
  assert.ok(count >= MERCHANT_SHOP_CONFIG.minItems);
});

test("requirement 20: shop purchases never create ground drops (drop sources untouched)", () => {
  const { scene, campaign } = makeShopScene();
  const fr = campaign.floorRun;
  const total = scene.shop.items.length;
  scene.gold = 500;
  let guard = 0;
  while (scene.shop && scene.shop.items.length > 0 && guard++ < 10) {
    clickShopItem(scene, 0);
    if (scene.replacePanel) {
      scene.replacePanel = null;
      scene.replaceConfirm = null;
    }
  }
  assert.equal(scene.shop.items.length, 0);
  assert.equal(campaign.equipment.items.length, total);
  assert.equal(fr.drops.drops.length, 0);
});

test("requirement 20: shop open does not block the world", () => {
  const { scene, campaign } = makeShopScene();
  resetInput();
  const e0 = campaign.elapsed;
  for (let i = 0; i < 10; i++) scene.update(1 / 60);
  assert.ok(scene.shop);
  assert.ok(campaign.elapsed > e0);
});