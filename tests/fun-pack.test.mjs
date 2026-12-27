import test from "node:test";
import assert from "node:assert/strict";
import {
  ROOM_EVENT_CONFIG,
  MONSTER_AFFIX_POOL,
  COMBO_CONFIG,
  ACHIEVEMENT_CONFIG,
  GOLD_CONFIG,
  CHEST_REROLL_CONFIG,
  LIGHT_CONFIG,
  CHEST_CONFIG,
  ELITE_AFFIXES,
  MERCHANT_SHOP_CONFIG,
} from "../src/config.js";
import { shopPanelLayout, replacePanelLayout } from "../src/ui/equipment-ui.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { FloorRun } from "../src/dungeon/floors.js";
import { rollRoomEvent, rollFunAffix } from "../src/dungeon/events.js";
import { LightFx } from "../src/systems/lightfx.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Input } from "../src/core/input.js";
import { t } from "../src/data/zh-CN.js";

function resetInput() {
  Input.flushFrame();
  Input.pointer.x = 0;
  Input.pointer.y = 0;
  Input.pointer.down = false;
  Input.pointer.clicked = false;
  Input.pointer.rightClicked = false;
}

function cyclingRng(step = 0.137) {
  let v = step;
  return () => {
    v = (v + step) % 1;
    return v;
  };
}

function makeScene(combatRng = () => 0.5) {
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills, shake: 0, shakeMag: 0, hitGlow: 0, hitStop: 0, fxHitStopCd: 0, elapsed: 0, fxUltCd: {} };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  const scene = new DungeonScene(game, { campaign, combatRng });
  return { scene, game, campaign, player, skills };
}

function clearFloor(scene) {
  const fr = scene.campaign.floorRun;
  let guard = 0;
  while (fr && fr.state === "fighting" && guard++ < 500) {
    const alive = fr.enemies.find((e) => e.alive);
    if (!alive) break;
    scene.damageEnemyRecord(alive, 999999, false);
  }
  return fr && fr.state === "cleared";
}

function makeEnemy(over = {}) {
  return {
    id: 9000 + Math.floor(Math.random() * 1000),
    x: 100,
    y: 100,
    hp: 100,
    maxHp: 100,
    speed: 50,
    dmg: 5,
    kind: "bug",
    affix: null,
    funAffix: null,
    alive: true,
    radius: 13,
    ...over,
  };
}

test("fun pack configs: combo thresholds, reroll limit, gold, affix pool weights", () => {
  assert.equal(COMBO_CONFIG.window, 3);
  assert.deepEqual(COMBO_CONFIG.thresholds.map((th) => th.count), [10, 25, 50]);
  assert.deepEqual(COMBO_CONFIG.thresholds.map((th) => th.reward), ["speed", "gold", "bulletTime"]);
  assert.equal(CHEST_REROLL_CONFIG.perFloor, 1);
  assert.ok(GOLD_CONFIG.base > 0 && GOLD_CONFIG.eliteBonus > 0 && GOLD_CONFIG.giantBonus > 0);
  for (const id of ["swift", "shield", "split", "burn", "frost"]) {
    const def = MONSTER_AFFIX_POOL.pool[id];
    assert.ok(def, `affix ${id} missing`);
    assert.ok(def.color && def.weight > 0);
    assert.notEqual(t(def.nameKey), def.nameKey);
  }
  assert.equal(MONSTER_AFFIX_POOL.unlockFloor, 2);
  assert.ok(MONSTER_AFFIX_POOL.pool.burn.fireZone.radius > 0);
  assert.ok(MONSTER_AFFIX_POOL.pool.frost.slowFactor < 1);
  assert.equal(LIGHT_CONFIG.notify.maxVisible, 2);
  assert.equal(LIGHT_CONFIG.notify.queueCap, 5);
});

test("fun pack texts: events, combo, achievements, chest reroll, taunts, chat", () => {
  const keys = [
    "event.merchant.name", "event.altar.name", "event.chestMonster.name",
    "event.merchantBought", "event.merchantNoGold", "event.merchantFull",
    "event.altarUsed", "event.altarNoHp", "event.chestMonsterXp", "event.spawn",
    "combo.speed", "combo.gold", "combo.bulletTime",
    "ach.firstGiant", "ach.noDamageFloor", "ach.bondFour", "ach.talentFifteen", "ach.firstDragon",
    "chest.reroll", "chest.rerollUsed", "chest.rerollBoss", "chest.rerolled",
    "hud.gold", "hud.combo", "chat.title", "enemy.shieldBreak", "enemy.frostSlow",
  ];
  for (const k of keys) assert.notEqual(t(k), k, `missing text ${k}`);
  for (const d of ["ember", "frost", "shadow"]) {
    const lines = t(`dragon.${d}.tauntLines`);
    assert.ok(Array.isArray(lines) && lines.length === 3, `tauntLines ${d}`);
    for (const line of lines) assert.ok(typeof line === "string" && line.length > 0);
  }
  for (const c of ["mage", "warrior", "elf"]) {
    assert.ok(Array.isArray(t(`chat.self.${c}`)));
  }
  assert.ok(Array.isArray(t("chat.summon")) && Array.isArray(t("chat.monster")) && Array.isArray(t("chat.system")));
});

test("room event roll: weighted pick covers all three types", () => {
  assert.equal(rollRoomEvent(() => 0.0), "merchant");
  assert.equal(rollRoomEvent(() => 0.5), "altar");
  assert.equal(rollRoomEvent(() => 0.9), "chestMonster");
  const ids = new Set([rollRoomEvent(() => 0.0), rollRoomEvent(() => 0.5), rollRoomEvent(() => 0.9)]);
  assert.equal(ids.size, 3);
});

test("fun affix roll: weighted pick returns pool ids only", () => {
  const ids = new Set(["swift", "shield", "split", "burn", "frost"]);
  for (const v of [0.0, 0.2, 0.45, 0.6, 0.8, 0.95]) {
    assert.ok(ids.has(rollFunAffix(() => v)));
  }
});

test("fun affix spawn: floor 1 clean, floor 2+ gated by chance and unlocked", () => {
  const run1 = new FloorRun({ rng: () => 0.1, skillRng: () => 0.99 });
  run1.enterFloor(1);
  assert.ok(run1.enemies.length > 0);
  for (const e of run1.enemies) assert.equal(e.funAffix, null);

  const run2 = new FloorRun({ rng: () => 0.1, skillRng: () => 0.99 });
  run2.enterFloor(2);
  assert.ok(run2.enemies.length > 0);
  for (const e of run2.enemies) {
    assert.equal(e.funAffix, "swift");
    assert.ok(e.speed > 0);
  }
});

test("fun affix shield: first hit fully absorbed, later hits land, stacks with elite affix", () => {
  const { scene, campaign, player } = makeScene();
  const fr = campaign.floorRun;
  const e = makeEnemy({ funAffix: "shield", affix: "shield", x: player.x + 40, y: player.y });
  fr.enemies.push(e);
  const hp0 = e.hp;
  scene.damageEnemyRecord(e, 20, false);
  assert.equal(e.hp, hp0);
  assert.equal(e.shieldUsed, true);
  scene.damageEnemyRecord(e, 20, false);
  const reduce = ELITE_AFFIXES.shield.damageReduce;
  assert.ok(Math.abs(e.hp - (hp0 - 20 * (1 - reduce))) < 1e-9);
});

test("fun affix split: death spawns two smaller children without affixes", () => {
  const run = new FloorRun({ rng: () => 0.1, skillRng: () => 0.99 });
  run.enterFloor(1);
  const e = run.enemies[0];
  e.funAffix = "split";
  const idsBefore = new Set(run.enemies.map((x) => x.id));
  run.killEnemy(e.id);
  const kids = run.enemies.filter((x) => !idsBefore.has(x.id));
  assert.equal(kids.length, 2);
  for (const k of kids) {
    assert.equal(k.funAffix, null);
    assert.ok(Math.abs(k.maxHp - e.maxHp * MONSTER_AFFIX_POOL.pool.split.splitHpMul) < 1e-9);
  }
});

test("fun affix burn: death leaves a damaging fire pool", () => {
  const { scene, campaign, player } = makeScene();
  const e = makeEnemy({ funAffix: "burn", x: player.x + 30, y: player.y });
  campaign.floorRun.enemies.push(e);
  scene.killRecord(e);
  const pool = scene.enemyPools.find((p) => p.color === "#ff7043");
  assert.ok(pool);
  assert.equal(pool.dps, MONSTER_AFFIX_POOL.pool.burn.fireZone.dps);
  assert.equal(e.alive, false);
});

test("fun affix frost: hitting the player slows the player", () => {
  const { scene } = makeScene();
  scene.damagePlayer(10, { alive: true, funAffix: "frost" });
  assert.equal(scene.playerSlow.factor, MONSTER_AFFIX_POOL.pool.frost.slowFactor);
  assert.ok(scene.playerSlow.until > scene.time);
});

test("combo: stacking within window, threshold rewards, reset on break", () => {
  const { scene } = makeScene();
  for (let i = 0; i < 9; i++) scene.onKillCombo();
  assert.equal(scene.comboCount, 9);
  assert.equal(scene.comboSpeedMul(), 1);
  scene.onKillCombo();
  assert.equal(scene.comboCount, 10);
  assert.equal(scene.comboSpeedMul(), COMBO_CONFIG.thresholds[0].speedMul);
  assert.ok(scene.light.notifications.some((n) => n.text === t("combo.speed")));
  for (let i = 0; i < 15; i++) scene.onKillCombo();
  assert.equal(scene.comboCount, 25);
  assert.ok(scene.gold >= COMBO_CONFIG.thresholds[1].amount);
  assert.ok(scene.light.notifications.some((n) => n.text === t("combo.gold", { v: COMBO_CONFIG.thresholds[1].amount })));
  for (let i = 0; i < 25; i++) scene.onKillCombo();
  assert.equal(scene.comboCount, 50);
  assert.equal(scene.bulletTimeMul(), COMBO_CONFIG.thresholds[2].enemySpeedMul);
  scene.time += COMBO_CONFIG.window + 0.2;
  scene.updateComboState(0);
  assert.equal(scene.comboCount, 0);
  assert.equal(scene.comboInfo().count, 0);
});

test("combo countdown exposed for the HUD", () => {
  const { scene } = makeScene();
  scene.onKillCombo();
  const info = scene.comboInfo();
  assert.equal(info.count, 1);
  assert.ok(info.remaining > 0 && info.remaining <= COMBO_CONFIG.window);
});

test("gold: kills grant base/elite/giant amounts", () => {
  const { scene } = makeScene();
  scene.grantKillReward(makeEnemy({ alive: false }));
  assert.equal(scene.gold, GOLD_CONFIG.base);
  scene.grantKillReward(makeEnemy({ alive: false, affix: "swift" }));
  assert.equal(scene.gold, GOLD_CONFIG.base * 2 + GOLD_CONFIG.eliteBonus);
  scene.grantKillReward(makeEnemy({ alive: false, funAffix: "frost" }));
  assert.equal(scene.gold, GOLD_CONFIG.base * 3 + GOLD_CONFIG.eliteBonus * 2);
  scene.grantKillReward(makeEnemy({ alive: false, giant: true }));
  assert.equal(scene.gold, GOLD_CONFIG.base * 4 + GOLD_CONFIG.eliteBonus * 2 + GOLD_CONFIG.giantBonus);
});

test("room event: merchant opens a free-choice shop; buying deducts gold and closing consumes the event", () => {
  const { scene, campaign, player } = makeScene();
  const fr = campaign.floorRun;
  scene.roomEvent = { type: "merchant", x: player.x, y: player.y, used: false };
  scene.interactRoomEvent(scene.roomEvent, fr);
  assert.ok(scene.shop);
  assert.equal(scene.roomEvent.used, false);
  const count = scene.shop.items.length;
  assert.ok(count >= MERCHANT_SHOP_CONFIG.minItems && count <= MERCHANT_SHOP_CONFIG.maxItems);
  const first = scene.shop.items[0];
  scene.gold = first.price;
  const layout = shopPanelLayout(scene.shop.items.length);
  resetInput();
  Input.pointer.x = layout.items[0].x + 10;
  Input.pointer.y = layout.items[0].y + 10;
  Input.pointer.clicked = true;
  scene.updateShop();
  assert.equal(scene.gold, 0);
  assert.equal(campaign.equipment.items.length, 1);
  assert.ok(campaign.equipment.items.includes(first.id));
  assert.equal(scene.shop.items.length, count - 1);
  assert.ok(!scene.shop.items.some((it) => it.id === first.id));
  assert.equal(scene.roomEvent.used, false);
  assert.equal(fr.drops.drops.length, 0);
  Input.handleKeyDown("Escape");
  scene.updateShop();
  assert.equal(scene.shop, null);
  assert.equal(scene.roomEvent.used, true);
});

test("room event: merchant shop opens with full slots; purchase enters the replace flow, abandon keeps everything", () => {
  const { scene, campaign, player } = makeScene();
  const fr = campaign.floorRun;
  const FILL = ["dragonShortSword", "dragonChestguard", "dragonEyeRing", "woodenShield", "ironSword", "swiftBoots"];
  for (const id of FILL) campaign.equipment.add(id);
  scene.manager.syncFromSlots();
  assert.equal(campaign.equipment.items.length, 6);
  scene.roomEvent = { type: "merchant", x: player.x, y: player.y, used: false };
  scene.gold = 200;
  scene.interactRoomEvent(scene.roomEvent, fr);
  assert.ok(scene.shop);
  assert.ok(!scene.light.notifications.some((n) => n.text === t("event.merchantFull")));
  const first = scene.shop.items[0];
  const layout = shopPanelLayout(scene.shop.items.length);
  resetInput();
  Input.pointer.x = layout.items[0].x + 10;
  Input.pointer.y = layout.items[0].y + 10;
  Input.pointer.clicked = true;
  scene.updateShop();
  assert.equal(scene.shop, null);
  assert.ok(scene.replacePanel);
  assert.equal(scene.replacePanel.shop, true);
  assert.equal(scene.replacePanel.equipmentId, first.id);
  assert.equal(scene.replacePanel.price, first.price);
  assert.equal(scene.roomEvent.used, true);
  const layoutR = replacePanelLayout(scene.manager.capBonus());
  resetInput();
  Input.pointer.x = layoutR.abandon.x + 10;
  Input.pointer.y = layoutR.abandon.y + 10;
  Input.pointer.clicked = true;
  scene.updateReplacePanel();
  assert.equal(scene.replacePanel, null);
  assert.equal(scene.gold, 200);
  assert.equal(campaign.equipment.items.length, 6);
  assert.ok(!campaign.equipment.items.includes(first.id));
  assert.equal(fr.drops.drops.length, 0);
});

test("room event: altar sacrifices 10% current hp for a timed attack speed buff", () => {
  const { scene, campaign, player } = makeScene();
  const fr = campaign.floorRun;
  player.hp = 100;
  scene.roomEvent = { type: "altar", x: player.x, y: player.y, used: false };
  scene.interactRoomEvent(scene.roomEvent, fr);
  assert.equal(scene.roomEvent.used, true);
  assert.ok(Math.abs(player.hp - 90) < 1e-9);
  const cfg = ROOM_EVENT_CONFIG.types.altar;
  assert.equal(scene.atkSpeedBuffMul(), cfg.speedMul);
  scene.time += cfg.duration + 0.1;
  assert.equal(scene.atkSpeedBuffMul(), 1);
});

test("room event: chest monster wanders, kills grant bonus xp and no equipment", () => {
  const { scene, campaign, player } = makeScene(() => 0.8);
  const fr = campaign.floorRun;
  scene.spawnRoomEvent(fr);
  assert.ok(scene.chestMonster);
  assert.equal(scene.chestMonster.chestMonster, true);
  assert.ok(fr.enemies.includes(scene.chestMonster));
  const dropsBefore = fr.drops.count();
  const xp0 = player.xp;
  const lvl0 = player.level;
  scene.killRecord(scene.chestMonster);
  assert.equal(scene.chestMonster, null);
  assert.equal(fr.enemies.includes(scene.chestMonster), false);
  assert.ok(player.level > lvl0 || player.xp > xp0);
  assert.equal(fr.drops.count(), dropsBefore);
  assert.ok(scene.light.notifications.some((n) => n.text === t("event.chestMonsterXp", { v: ROOM_EVENT_CONFIG.types.chestMonster.xpBonus })));
});

test("achievements: giant, no-damage floor, bond four, talent 15, first dragon", () => {
  const { scene, campaign, player } = makeScene();
  scene.grantKillReward(makeEnemy({ alive: false, giant: true }));
  assert.equal(scene.ach.firstGiant, true);
  assert.ok(scene.light.notifications.some((n) => n.text === t("ach.firstGiant")));

  clearFloor(scene);
  scene.floorDamageTaken = 0;
  scene.checkFloorCleared();
  assert.equal(scene.ach.noDamageFloor, true);

  scene.playBondActivate({ seriesId: "shadow", threshold: 4, held: ACHIEVEMENT_CONFIG.bondFourCount });
  assert.equal(scene.ach.bondFour, true);

  player.level = ACHIEVEMENT_CONFIG.talentLevel;
  scene.checkTalentAchievement();
  assert.equal(scene.ach.talentFifteen, true);

  scene.onBossDefeated({ fightLabel: "x", drops: [] });
  assert.equal(scene.ach.firstDragon, true);

  scene.light.notifications.length = 0;
  scene.light.queue.length = 0;
  scene.grantKillReward(makeEnemy({ alive: false, giant: true }));
  assert.equal(scene.light.notifications.filter((n) => n.text === t("ach.firstGiant")).length, 0);
});

test("damage taken on a floor blocks the no-damage achievement", () => {
  const { scene } = makeScene();
  clearFloor(scene);
  scene.floorDamageTaken = 5;
  scene.checkFloorCleared();
  assert.equal(scene.ach.noDamageFloor, false);
});

test("chest reroll: one per floor, replaces options, boss floor disabled", () => {
  resetInput();
  const { scene, campaign, player } = makeScene(cyclingRng());
  clearFloor(scene);
  scene.update(1 / 60);
  assert.ok(scene.chest);
  player.x = scene.chest.x;
  player.y = scene.chest.y;
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
  assert.ok(scene.chestOptions);
  assert.equal(scene.canRerollChest(), true);
  const beforeIds = scene.chestOptions.drops.map((d) => d.equipmentId);
  const notice = (text) =>
    scene.light.notifications.some((n) => n.text === text) || scene.light.queue.some((n) => n.text === text);
  scene.rerollChest();
  assert.equal(scene.chestRerollUsed, true);
  assert.equal(scene.canRerollChest(), false);
  assert.equal(scene.chestOptions.drops.length, CHEST_CONFIG.optionCount);
  assert.equal(scene.chestField.count(), CHEST_CONFIG.optionCount);
  assert.ok(notice(t("chest.rerolled")));
  const afterFirst = scene.chestOptions.drops.map((d) => d.equipmentId);
  scene.rerollChest();
  assert.deepEqual(scene.chestOptions.drops.map((d) => d.equipmentId), afterFirst);
  assert.ok(notice(t("chest.rerollUsed")));
  campaign.floorRun.floor = CHEST_CONFIG.bossFloor;
  assert.equal(scene.canRerollChest(), false);
  assert.ok(beforeIds.length === 3);
});

test("chest reroll button click routes through the panel", () => {
  resetInput();
  const { scene, campaign, player } = makeScene(cyclingRng());
  clearFloor(scene);
  scene.update(1 / 60);
  player.x = scene.chest.x;
  player.y = scene.chest.y;
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
  assert.ok(scene.chestOptions);
  const rr = scene.chestRerollRect();
  Input.pointer.x = scene.camera.sx(rr.x + rr.w / 2);
  Input.pointer.y = scene.camera.sy(rr.y + rr.h / 2);
  Input.pointer.clicked = true;
  scene.update(1 / 60);
  assert.equal(scene.chestRerollUsed, true);
  assert.ok(scene.chestOptions);
});

test("boss taunt: picked from the dragon pool, never repeats back-to-back, fires after intro", () => {
  const { scene } = makeScene(() => 0.5);
  scene.selectBossTaunt("ember");
  const lines = t("dragon.ember.tauntLines");
  assert.ok(lines.includes(scene.pendingTaunt.text));
  const first = scene.pendingTaunt.text;
  scene.selectBossTaunt("ember");
  const second = scene.pendingTaunt.text;
  assert.notEqual(second, first);
  scene.fireBossTaunt();
  assert.equal(scene.pendingTaunt, null);
  assert.ok(scene.light.notifications.some((n) => n.text === second));
  const narration = t("chat.dragon.ember");
  assert.ok(scene.light.chatLines.some((l) => narration.includes(l.text)));
});

test("boss taunt enters the flow on boss enter and clears when intro completes", () => {
  resetInput();
  const { scene } = makeScene(() => 0.5);
  scene.onBossEnter({ round: 1, hp: 400, dragonId: "ember" });
  assert.ok(scene.bossIntro);
  assert.ok(scene.pendingTaunt);
  const taunt = scene.pendingTaunt.text;
  for (let i = 0; i < 600 && scene.introActive; i++) scene.update(1 / 60);
  assert.equal(scene.introActive, false);
  assert.equal(scene.pendingTaunt, null);
  assert.ok(scene.light.notifications.some((n) => n.text === taunt));
});

test("chatbox: short-term no-repeat, cap, collapse toggle hit area", () => {
  const light = new LightFx();
  assert.equal(light.say("aaa"), true);
  assert.equal(light.say("aaa"), false);
  assert.equal(light.say("bbb"), true);
  assert.equal(light.chatLines.length, 2);
  for (let i = 0; i < 10; i++) light.say(`line${i}`);
  assert.equal(light.chatLines.length, LIGHT_CONFIG.chat.maxLines);
  light.toggleChat();
  assert.equal(light.chatCollapsed, true);
  const iconY = 720 - 16 - LIGHT_CONFIG.chat.iconSize;
  assert.equal(light.chatToggleHit(LIGHT_CONFIG.chat.x + 5, iconY + 5), true);
  assert.equal(light.chatToggleHit(600, 400), false);
  light.toggleChat();
  assert.equal(light.chatCollapsed, false);
});

test("chatbox: ambient chatter appears over time and stays presentation-only", () => {
  const { scene } = makeScene();
  scene.chatAmbientCd = 0;
  scene.updateChatAmbient(0);
  assert.ok(scene.light.chatLines.length >= 1);
  scene.chatAmbientCd = 0;
  scene.updateChatAmbient(0);
  assert.ok(scene.light.chatLines.length >= 1);
});

test("light notifications: two visible, queue capped at five", () => {
  const light = new LightFx();
  for (let i = 0; i < 9; i++) light.notify(`n${i}`);
  assert.equal(light.notifications.length, LIGHT_CONFIG.notify.maxVisible);
  assert.equal(light.queue.length, LIGHT_CONFIG.notify.queueCap);
  light.update(LIGHT_CONFIG.notify.barLife + 0.1);
  assert.equal(light.notifications.length, LIGHT_CONFIG.notify.maxVisible);
  assert.ok(light.queue.length < LIGHT_CONFIG.notify.queueCap);
});

test("F3 affix debug reports the nearest affixed enemy", () => {
  const { scene, campaign, player } = makeScene();
  const e = makeEnemy({ affix: "swift", funAffix: "frost", x: player.x + 30, y: player.y });
  campaign.floorRun.enemies.push(e);
  const info = scene.nearestAffixDebug();
  assert.equal(info, `${t("enemy.affix.swift.name")}+${t("enemy.funAffix.frost.name")}`);
});