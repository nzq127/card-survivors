import test from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/game.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { EQUIPMENT } from "../src/data/equipment.js";
import { confirmRects, chestOptionLayout } from "../src/ui/equipment-ui.js";
import { Input } from "../src/core/input.js";
import { VIEW_W, VIEW_H } from "../src/config.js";
import { t } from "../src/data/zh-CN.js";
import { loadGroundFilter, saveGroundFilter } from "../src/core/storage.js";

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

const RARE = EQUIPMENT.find((e) => e.quality === "rare" && !e.roleOnly);
const EPIC = EQUIPMENT.find((e) => e.quality === "epic" && !e.roleOnly);
const LEGENDARY = EQUIPMENT.find((e) => e.quality === "legendary" && !e.roleOnly);

function makeDungeonScene(charId = "mage") {
  stubStore();
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.setCharacter(charId);
  const game = {
    player,
    kills: 0,
    skills,
    shake: 0,
    shakeMag: 0,
    hitGlow: 0,
    hitStop: 0,
    fxHitStopCd: 0,
    elapsed: 0,
    fxUltCd: {},
    groundFilter: "all",
  };
  const campaign = new CampaignRun({ rng: () => 0.9, playerHp: 1000000, characterId: charId });
  const scene = new DungeonScene(game, { campaign });
  return { scene, campaign, player, skills, game };
}

// kill via campaign (does not mark combat state, unlike damageEnemyRecord)
function clearFloorViaScene(scene) {
  const fr = scene.campaign.floorRun;
  let guard = 0;
  while (fr && fr.state === "fighting" && guard++ < 500) {
    const alive = fr.enemies.find((e) => e.alive);
    if (!alive) break;
    scene.campaign.killEnemy(alive.id);
  }
  return fr && fr.state === "cleared";
}

test("req35: epic+ threshold -> rare ground gear vanishes on touch (no panel, no block, no xp/bond, light notice); epic+ still picks up; disabling restores", () => {
  const { scene, campaign, player, game } = makeDungeonScene();
  assert.ok(clearFloorViaScene(scene));
  scene.update(1 / 60);
  game.groundFilter = "epic";
  const field = campaign.floorRun.drops;
  field.drops.length = 0; // exclude enemy death drops
  const itemsBefore = campaign.equipment.items.length;
  const xpBefore = player.xp;

  // rare gear (below threshold) vanishes on touch
  field.add({ kind: "equipment", equipmentId: RARE.id, x: player.x + 5, y: player.y + 5 });
  scene.update(1 / 60);
  assert.equal(field.drops.length, 0, "rare gear vanishes on touch");
  assert.equal(scene.pickupConfirm, null, "no pickup/abandon panel");
  assert.equal(scene.replacePanel, null, "no replace panel");
  assert.equal(campaign.equipment.items.length, itemsBefore, "no equipment gained");
  assert.equal(player.xp, xpBefore, "no xp granted");
  const notices = [...scene.light.notifications, ...scene.light.queue];
  assert.ok(
    notices.some((n) => n.text === t("equipment.filtered", { name: t(`equipment.${RARE.id}.name`) })),
    "Chinese light notice with the filtered item name"
  );
  // world not frozen (no panel opened -> movement not blocked)
  assert.equal(campaign.state, "floors");

  // epic gear (>= threshold) opens the normal pickup panel
  field.add({ kind: "equipment", equipmentId: EPIC.id, x: player.x + 5, y: player.y + 5 });
  scene.update(1 / 60);
  assert.ok(scene.pickupConfirm, "epic gear opens the normal pickup panel");
  assert.equal(scene.pickupConfirm.equipmentId, EPIC.id);
  // abandon via the existing route
  Input.pointer.x = confirmRects.no.x + 5;
  Input.pointer.y = confirmRects.no.y + 5;
  Input.pointer.clicked = true;
  scene.update(1 / 60);
  assert.equal(scene.pickupConfirm, null);
  assert.equal(field.drops.length, 0);

  // legendary (>= threshold) also picks up normally
  field.add({ kind: "equipment", equipmentId: LEGENDARY.id, x: player.x + 5, y: player.y + 5 });
  scene.update(1 / 60);
  assert.ok(scene.pickupConfirm, "legendary gear opens the pickup panel under epic+ threshold");
  Input.pointer.x = confirmRects.no.x + 5;
  Input.pointer.y = confirmRects.no.y + 5;
  Input.pointer.clicked = true;
  scene.update(1 / 60);

  // filter off -> rare gear picks up normally again
  game.groundFilter = "all";
  field.add({ kind: "equipment", equipmentId: RARE.id, x: player.x + 5, y: player.y + 5 });
  scene.update(1 / 60);
  assert.ok(scene.pickupConfirm, "filter off -> rare gear picks up normally");
  Input.pointer.x = confirmRects.no.x + 5;
  Input.pointer.y = confirmRects.no.y + 5;
  Input.pointer.clicked = true;
  scene.update(1 / 60);

  // threshold change applies immediately to existing ground gear
  game.groundFilter = "epic";
  field.add({ kind: "equipment", equipmentId: RARE.id, x: player.x + 5, y: player.y + 5 });
  scene.update(1 / 60);
  assert.equal(field.drops.length, 0, "threshold change applies immediately to existing ground gear");
  assert.equal(scene.pickupConfirm, null);
});

test("req35: threshold does not change drop generation (giant/boss 100% drops) nor chest three-choice; interacts with combat pickup ban", () => {
  const { scene, campaign, player, game } = makeDungeonScene();
  game.groundFilter = "epic";
  assert.ok(clearFloorViaScene(scene));
  scene.update(1 / 60);
  const field = campaign.floorRun.drops;
  field.drops.length = 0;

  // below-threshold gear still spawns on the ground (filter only affects touch behavior)
  field.add({ kind: "equipment", equipmentId: RARE.id, x: player.x + 300, y: player.y + 300 });
  scene.update(1 / 60);
  assert.equal(field.drops.length, 1, "below-threshold gear still spawns on the ground");

  // combat pickup ban unchanged: above-threshold gear stays on the ground, no panel
  scene.markCombatHit();
  field.add({ kind: "equipment", equipmentId: EPIC.id, x: player.x + 5, y: player.y + 5 });
  scene.update(1 / 60);
  assert.equal(scene.combatActive, true, "combat window active");
  assert.equal(scene.pickupConfirm, null, "combat pickup ban unchanged for above-threshold gear");
  assert.equal(field.drops.length, 2, "above-threshold gear stays on ground during combat");
  scene.combatLastHit = -1e9;
  scene.combatLastAttack = -1e9;
  // after combat the epic gear opens the pickup panel
  scene.update(1 / 60);
  assert.ok(scene.pickupConfirm, "after combat the epic gear opens pickup panel");
  Input.pointer.x = confirmRects.no.x + 5;
  Input.pointer.y = confirmRects.no.y + 5;
  Input.pointer.clicked = true;
  scene.update(1 / 60);

  // chest three-choice unaffected by the threshold
  assert.ok(scene.chest, "chest spawned after floor clear");
  player.x = scene.chest.x;
  player.y = scene.chest.y;
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
  assert.ok(scene.chestOptions, "chest three-choice opens under threshold");
  assert.equal(scene.chestOptions.drops.length, 3);
  const selectedId = scene.chestOptions.drops[0].equipmentId;
  scene.camera.x = scene.chestCenter.x;
  scene.camera.y = scene.chestCenter.y;
  const rects = chestOptionLayout(scene.chestCenter, 3);
  const wp = { x: rects[0].x + rects[0].w / 2, y: rects[0].y + rects[0].h / 2 };
  Input.pointer.x = wp.x - scene.camera.x + VIEW_W / 2;
  Input.pointer.y = wp.y - scene.camera.y + VIEW_H / 2;
  Input.pointer.clicked = true;
  scene.updateChestOptions();
  assert.equal(scene.chestOptions, null);
  assert.ok(campaign.equipment.items.includes(selectedId), "chest option still equips under threshold");
});

test("req35: boss 100% epic+ drops auto-collected unaffected by threshold", () => {
  const { scene, campaign, game } = makeDungeonScene();
  game.groundFilter = "epic";
  const before = campaign.equipment.items.length;
  for (let f = 1; f <= campaign.totalFloors; f++) {
    const fr = campaign.floorRun;
    let guard = 0;
    while (fr && fr.state === "fighting" && guard++ < 500) {
      const alive = fr.enemies.find((e) => e.alive);
      if (!alive) break;
      campaign.killEnemy(alive.id);
    }
    if (f < campaign.totalFloors) {
      campaign.selectBranch(campaign.branches[0].id);
      campaign.confirmNextFloor();
    }
  }
  campaign.enterBossFloor();
  const b = campaign.boss;
  campaign.hitBoss(b.hp);
  campaign.tickStun(999);
  campaign.hitBoss(campaign.boss.hp);
  assert.equal(campaign.equipment.items.length, before + 1, "boss epic+ drop auto-collected under threshold");
});

test("req35: threshold state persists in local save with validation", () => {
  stubStore();
  assert.equal(loadGroundFilter(), "all", "default is show-all");
  saveGroundFilter("rare");
  assert.equal(loadGroundFilter(), "rare");
  saveGroundFilter("epic");
  assert.equal(loadGroundFilter(), "epic");
  saveGroundFilter("bogus");
  assert.equal(loadGroundFilter(), "epic", "invalid values rejected");
});