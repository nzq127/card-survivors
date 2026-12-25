import test from "node:test";
import assert from "node:assert/strict";
import { BOND_FX, FX_CONFIG } from "../src/config.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { fxParticleCount } from "../src/systems/fx.js";
import { Input } from "../src/core/input.js";
import { replacePanelLayout, confirmRects } from "../src/ui/equipment-ui.js";
import { t } from "../src/data/zh-CN.js";

function makeScene() {
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills, shake: 0, shakeMag: 0, hitGlow: 0 };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  return new DungeonScene(game, { campaign });
}

function pickup(scene, equipmentId) {
  const field = scene.campaign.floorRun.drops;
  const d = field.add({ kind: "equipment", equipmentId, x: scene.player.x + 10, y: scene.player.y + 10 });
  return scene.manager.pickupFromField(field, d.id);
}

function resetInput() {
  Input.flushFrame();
  Input.pointer.x = 0;
  Input.pointer.y = 0;
  Input.pointer.down = false;
  Input.pointer.clicked = false;
  Input.pointer.rightClicked = false;
}

function clickAt(rect) {
  Input.pointer.x = rect.x + rect.w / 2;
  Input.pointer.y = rect.y + rect.h / 2;
  Input.pointer.clicked = true;
}

function announceText(seriesId, resKey) {
  return t("bond.announce", { set: t(`series.${seriesId}.name`), res: t(resKey) });
}

test("bond: two alchemy pieces activate with announcement and fx", () => {
  const scene = makeScene();
  assert.equal(pickup(scene, "woodenShield").status, "ok");
  assert.equal(pickup(scene, "ironSword").status, "ok");
  const text = announceText("alchemy", "series.alchemy.resonance1");
  const ann = scene.floaters.find((f) => f.text === text);
  assert.ok(ann);
  assert.equal(ann.size, BOND_FX.tiers.common.announceSize);
  assert.ok(scene.bondFx.burst);
  assert.equal(scene.bondFx.burst.tierKey, "common");
  assert.ok(scene.effects.some((e) => e.kind === "bondRing"));
  assert.ok(scene.particles.length > 0);
  assert.ok(scene.bondFx.flash > 0);
  assert.ok(scene.manager.activeBondCounts.alchemy.includes(2));
  assert.equal(scene.game.shake, 0);
});

test("bond: third astral piece upgrades and overrides the previous fx", () => {
  const scene = makeScene();
  pickup(scene, "swiftBoots");
  pickup(scene, "luckyCharm");
  const burst1 = scene.bondFx.burst;
  assert.ok(burst1);
  assert.ok(scene.floaters.some((f) => f.text === announceText("astral", "series.astral.resonance1")));
  pickup(scene, "dragonHeart");
  assert.notEqual(scene.bondFx.burst, burst1);
  assert.equal(scene.bondFx.burst.tierKey, "rare");
  assert.equal(scene.bondFx.burst.timer, BOND_FX.tiers.rare.ringLife);
  assert.ok(scene.floaters.some((f) => f.text === announceText("astral", "series.astral.resonance2")));
  assert.ok(scene.manager.activeBondCounts.astral.includes(2));
  assert.ok(scene.manager.activeBondCounts.astral.includes(3));
});

test("bond: dropping a piece plays the break fx and notification", () => {
  const scene = makeScene();
  pickup(scene, "swiftBoots");
  pickup(scene, "luckyCharm");
  pickup(scene, "dragonHeart");
  scene.manager.drop("dragonHeart");
  assert.ok(scene.floaters.some((f) => f.text === t("bond.deactivated", { set: t("series.astral.name") })));
  assert.ok(scene.effects.some((e) => e.kind === "bondBreakRing"));
  assert.ok(scene.particles.length > 0);
  assert.deepEqual(scene.manager.activeBondCounts.astral, [2]);
});

test("bond: legendary activation triggers full-screen fx and shake", () => {
  const scene = makeScene();
  for (const id of ["shadowFang", "shadowCloak", "voidEdge", "oathBlade"]) pickup(scene, id);
  assert.ok(scene.bondFx.full > 0);
  assert.equal(scene.bondFx.burst.tierKey, "legendary");
  assert.ok(scene.game.shake > 0);
  assert.ok(scene.floaters.some((f) => f.text === announceText("shadow", "series.shadow.resonance1")));
});

test("bond: replace-panel swap refreshes bond fx immediately", () => {
  resetInput();
  const scene = makeScene();
  scene.campaign.equipment.add("luckyCharm");
  scene.campaign.equipment.add("swiftBoots");
  scene.manager.syncFromSlots();
  for (const id of ["woodenShield", "ironSword", "shadowFang", "voidEdge", "oathBlade"]) {
    scene.campaign.equipment.add(id);
  }
  scene.manager.syncFromSlots();
  const field = scene.campaign.floorRun.drops;
  field.add({ kind: "equipment", equipmentId: "dragonHeart", x: scene.player.x + 10, y: scene.player.y + 10 });
  scene.update(1 / 60);
  assert.ok(scene.replacePanel);
  const burstBefore = scene.bondFx.burst;
  const ringsBefore = scene.effects.filter((e) => e.kind === "bondRing").length;

  clickAt(replacePanelLayout().items[2]);
  scene.update(1 / 60);
  assert.ok(scene.replaceConfirm);
  clickAt(confirmRects.yes);
  scene.update(1 / 60);

  assert.equal(scene.replacePanel, null);
  assert.equal(scene.campaign.equipment.items[2], "dragonHeart");
  assert.ok(scene.manager.activeBondCounts.astral.includes(3));
  assert.notEqual(scene.bondFx.burst, burstBefore);
  assert.ok(scene.effects.filter((e) => e.kind === "bondRing").length > ringsBefore);
  assert.ok(scene.floaters.some((f) => f.text === announceText("astral", "series.astral.resonance2")));
});

test("bond fx disabled: logic unaffected, announcement kept, no visual fx", () => {
  FX_CONFIG.enabled = false;
  try {
    const scene = makeScene();
    pickup(scene, "woodenShield");
    pickup(scene, "ironSword");
    assert.ok(scene.manager.activeBondCounts.alchemy.includes(2));
    assert.equal(scene.player.equipState.damageReduction, 2);
    assert.equal(scene.player.equipState.flatDamage, 3);
    assert.ok(scene.floaters.some((f) => f.text === announceText("alchemy", "series.alchemy.resonance1")));
    assert.equal(scene.particles.length, 0);
    assert.ok(!scene.effects.some((e) => e.kind === "bondRing"));
    assert.equal(scene.bondFx.flash, 0);
    assert.equal(scene.bondFx.burst, null);
    assert.equal(scene.game.shake, 0);
  } finally {
    FX_CONFIG.enabled = true;
  }
});

test("bond fx tiers escalate with rarity and degrade with quality", () => {
  const c = BOND_FX.tiers.common;
  const r = BOND_FX.tiers.rare;
  const e = BOND_FX.tiers.epic;
  const l = BOND_FX.tiers.legendary;
  assert.ok(c.auraRadius < r.auraRadius && r.auraRadius < e.auraRadius && e.auraRadius < l.auraRadius);
  assert.ok(c.particles < r.particles && r.particles < e.particles && e.particles < l.particles);
  assert.ok(c.shake <= r.shake && r.shake <= e.shake && e.shake <= l.shake);
  assert.notEqual(c.sfx, e.sfx);
  assert.notEqual(e.sfx, l.sfx);
  assert.ok(l.fullScreen && !e.fullScreen && !r.fullScreen && !c.fullScreen);
  FX_CONFIG.quality = "low";
  assert.ok(fxParticleCount(l.particles) < l.particles);
  FX_CONFIG.quality = "high";
});