import test from "node:test";
import assert from "node:assert/strict";
import { COMBAT_CONFIG } from "../src/config.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Input } from "../src/core/input.js";
import { confirmRects, replacePanelLayout } from "../src/ui/equipment-ui.js";
import { Game } from "../src/game.js";
import { t } from "../src/data/zh-CN.js";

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
  const game = { player, kills: 0, skills, shake: 0, shakeMag: 0, hitGlow: 0, hitStop: 0, fxHitStopCd: 0, elapsed: 0, fxUltCd: {} };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  const scene = new DungeonScene(game, { campaign, combatRng: () => 0.5 });
  return { scene, game, campaign, player, skills };
}

function quietScene({ scene, player, campaign }) {
  const fr = campaign.floorRun;
  if (fr) {
    fr.enemies.length = 0;
    if (fr.room) fr.room.obstacles = [];
  }
  if (scene.room) scene.room.obstacles = [];
  player.weapons.length = 0;
}

function hasFloater(scene, text) {
  return scene.floaters.some((f) => f.text === text);
}

test("combat config: window defaults to 4 seconds", () => {
  assert.equal(COMBAT_CONFIG.combatWindow, 4);
});

test("displacement blocked out of combat: no movement, no cooldown spent, hint shown", () => {
  resetInput();
  const ctx = makeScene();
  quietScene(ctx);
  const { scene, player, skills } = ctx;
  skills.gainSkill("leapStrike");
  assert.ok(skills.activeEffects.leapStrike);
  const x0 = player.x;
  const y0 = player.y;
  scene.update(1 / 60);
  assert.equal(player.x, x0);
  assert.equal(player.y, y0);
  assert.ok(!scene.moveInfo || scene.moveInfo.source !== "skill");
  assert.ok(hasFloater(scene, t("combat.displacementBlocked")));
  const timers = player.skillTimers || {};
  assert.ok(timers.leap === undefined || timers.leap <= 0);
});

test("displacement in combat: leap fires with shockwave, moves player, then enters cooldown", () => {
  resetInput();
  const ctx = makeScene();
  quietScene(ctx);
  const { scene, player, skills } = ctx;
  skills.gainSkill("leapStrike");
  const x0 = player.x;
  const y0 = player.y;
  scene.markCombatAttack();
  scene.update(1 / 60);
  assert.equal(scene.combatActive, true);
  assert.equal(scene.moveInfo.source, "skill");
  assert.ok(player.x !== x0 || player.y !== y0);
  assert.ok(scene.effects.some((fx) => fx.kind === "shockwave"));
  const x1 = player.x;
  const y1 = player.y;
  scene.markCombatAttack();
  scene.update(1 / 60);
  assert.equal(player.x, x1);
  assert.equal(player.y, y1);
});

test("hit refreshes the window; window expiry exits combat and blocks displacement again", () => {
  resetInput();
  const ctx = makeScene();
  quietScene(ctx);
  const { scene, player, skills } = ctx;
  skills.gainSkill("leapStrike");
  scene.markCombatHit();
  scene.update(1 / 60);
  assert.equal(scene.combatActive, true);
  assert.equal(scene.moveInfo.source, "skill");
  const xAfterHit = player.x;
  const yAfterHit = player.y;
  for (let i = 0; i < 260; i++) scene.update(1 / 60);
  assert.equal(scene.combatActive, false);
  assert.ok(hasFloater(scene, t("combat.outOfCombat")));
  scene.update(1 / 60);
  assert.equal(player.x, xAfterHit);
  assert.equal(player.y, yAfterHit);
});

test("combat blocks equipment pickup; drop stays on the ground and is not destroyed", () => {
  resetInput();
  const ctx = makeScene();
  quietScene(ctx);
  const { scene, player, campaign } = ctx;
  const fr = campaign.floorRun;
  fr.drops.add({ kind: "equipment", equipmentId: "ironSword", x: player.x, y: player.y, cd: 0 });
  scene.markCombatAttack();
  scene.update(1 / 60);
  assert.equal(scene.pickupConfirm, null);
  assert.equal(scene.replacePanel, null);
  assert.equal(fr.drops.count(), 1);
  assert.ok(hasFloater(scene, t("combat.pickupBlocked")));
  for (let i = 0; i < 120; i++) {
    scene.markCombatAttack();
    scene.update(1 / 60);
  }
  assert.equal(fr.drops.count(), 1);
  assert.equal(fr.drops.drops[0].equipmentId, "ironSword");
  assert.equal(scene.pickupConfirm, null);
});

test("after exiting combat the player standing on the drop gets the pickup chance in place", () => {
  resetInput();
  const ctx = makeScene();
  quietScene(ctx);
  const { scene, player, campaign } = ctx;
  const fr = campaign.floorRun;
  fr.drops.add({ kind: "equipment", equipmentId: "ironSword", x: player.x, y: player.y, cd: 0 });
  scene.markCombatAttack();
  scene.update(1 / 60);
  assert.equal(scene.pickupConfirm, null);
  for (let i = 0; i < 260; i++) scene.update(1 / 60);
  assert.equal(scene.combatActive, false);
  scene.update(1 / 60);
  assert.ok(scene.pickupConfirm);
  assert.equal(scene.pickupConfirm.equipmentId, "ironSword");
  Input.pointer.x = confirmRects.yes.x + 10;
  Input.pointer.y = confirmRects.yes.y + 10;
  Input.pointer.clicked = true;
  scene.update(1 / 60);
  assert.ok(scene.campaign.equipment.items.includes("ironSword"));
  assert.equal(fr.drops.count(), 0);
});

test("full-slot replace flow unaffected out of combat and blocked in combat", () => {
  resetInput();
  const ctx = makeScene();
  quietScene(ctx);
  const { scene, player, campaign } = ctx;
  const fr = campaign.floorRun;
  const FILL = ["dragonShortSword", "dragonChestguard", "dragonEyeRing", "woodenShield", "ironSword", "swiftBoots"];
  for (const id of FILL) campaign.equipment.add(id);
  scene.manager.syncFromSlots();
  fr.drops.add({ kind: "equipment", equipmentId: "oathBlade", x: player.x, y: player.y, cd: 0 });
  scene.markCombatAttack();
  scene.update(1 / 60);
  assert.equal(scene.replacePanel, null);
  for (let i = 0; i < 260; i++) scene.update(1 / 60);
  assert.ok(scene.replacePanel);
  const layout = replacePanelLayout();
  Input.pointer.x = layout.items[2].x + 10;
  Input.pointer.y = layout.items[2].y + 10;
  Input.pointer.clicked = true;
  scene.update(1 / 60);
  assert.ok(scene.replaceConfirm);
  Input.pointer.x = confirmRects.yes.x + 10;
  Input.pointer.y = confirmRects.yes.y + 10;
  Input.pointer.clicked = true;
  scene.update(1 / 60);
  assert.equal(scene.campaign.equipment.items[2], "oathBlade");
  assert.ok(fr.drops.drops.some((d) => d.kind === "equipment" && d.equipmentId === "dragonEyeRing"));
});

test("combatInfo exposes the single authoritative state for both rules and F3", () => {
  resetInput();
  const ctx = makeScene();
  quietScene(ctx);
  const { scene } = ctx;
  const ci0 = scene.combatInfo();
  assert.equal(ci0.active, false);
  assert.ok(ci0.remaining >= 0);
  scene.markCombatHit();
  scene.update(1 / 60);
  const ci1 = scene.combatInfo();
  assert.equal(ci1.active, true);
  assert.ok(ci1.remaining > 0);
  assert.ok(ci1.remaining <= COMBAT_CONFIG.combatWindow + 0.02);
  assert.equal(typeof scene.combatActive, "boolean");
});

test("playing mode carries the same combat source for displacement gating", () => {
  const game = new Game();
  game.startRun();
  assert.equal(game.skillHost().isInCombat(), false);
  game.markCombatHit();
  game.updateCombatState(0);
  assert.equal(game.combatActive, true);
  assert.equal(game.skillHost().isInCombat(), true);
  const ci = game.combatInfo();
  assert.equal(ci.active, true);
  assert.ok(ci.remaining > 0);
});