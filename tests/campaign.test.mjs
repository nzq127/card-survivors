import test from "node:test";
import assert from "node:assert/strict";
import { BOSS_CONFIG, ROUND_CONFIG, FLOOR_CONFIG, FLOOR_ENEMY_CONFIG, monsterDef, roundDifficulty } from "../src/config.js";
import { CampaignRun, CAMPAIGN_EVENTS } from "../src/dungeon/campaign.js";
import { describeEquipment } from "../src/dungeon/equipment-slots.js";
import { EQUIPMENT, equipmentById } from "../src/data/equipment.js";
import { t } from "../src/data/zh-CN.js";

function constRng(v) {
  return () => v;
}

function clearCampaignFloor(run) {
  const fr = run.floorRun;
  let guard = 0;
  while (fr && fr.state === "fighting" && guard++ < 500) {
    const alive = fr.enemies.find((e) => e.alive);
    if (!alive) break;
    run.killEnemy(alive.id);
  }
}

function reachBossDoor(run) {
  for (let f = 1; f <= run.totalFloors; f++) {
    clearCampaignFloor(run);
    if (f < run.totalFloors) {
      const brs = run.branches;
      assert.ok(brs && brs.length >= 2);
      assert.equal(run.selectBranch(brs[0].id).ok, true);
      assert.equal(run.confirmNextFloor().ok, true);
    }
  }
}

test("round config: boss and round difficulty scale per round", () => {
  const d1 = roundDifficulty(1);
  const d2 = roundDifficulty(2);
  const d3 = roundDifficulty(3);
  assert.deepEqual(d1, { hpMul: 1, dmgMul: 1, speedMul: 1, countMul: 1 });
  assert.ok(d2.hpMul > d1.hpMul && d2.dmgMul > d1.dmgMul && d2.speedMul > d1.speedMul && d2.countMul > d1.countMul);
  assert.ok(d3.hpMul > d2.hpMul && d3.dmgMul > d2.dmgMul && d3.speedMul > d2.speedMul && d3.countMul > d2.countMul);
  assert.ok(Math.abs(d2.hpMul - (1 + ROUND_CONFIG.hpMulPerRound)) < 1e-9);
  assert.ok(Math.abs(d2.dmgMul - (1 + ROUND_CONFIG.dmgMulPerRound)) < 1e-9);
  assert.ok(Math.abs(d2.countMul - (1 + ROUND_CONFIG.countMulPerRound)) < 1e-9);
  assert.ok(BOSS_CONFIG.dropCount >= 1);
  const hp2 = BOSS_CONFIG.baseHp * (1 + BOSS_CONFIG.hpMulPerRound);
  assert.ok(hp2 > BOSS_CONFIG.baseHp);
});

test("campaign: three rounds with boss each, victory settlement", () => {
  const events = [];
  const run = new CampaignRun({ rng: constRng(0.9) });
  for (const ev of Object.values(CAMPAIGN_EVENTS)) run.on(ev, (p) => events.push({ ev, p }));
  run.addElapsed(10);
  run.recordCard("knife");
  run.recordCard("whip");
  assert.deepEqual(run.start(), { ok: true });
  assert.equal(run.state, "floors");
  assert.equal(run.round, 1);

  for (let round = 1; round <= 3; round++) {
    reachBossDoor(run);
    assert.equal(run.state, "bossDoor");
    assert.deepEqual(run.enterBossFloor(), { ok: true });
    assert.equal(run.state, "boss");
    assert.equal(run.floorRun, null);
    assert.equal(run.branches, null);
    const expectedHp = BOSS_CONFIG.baseHp * (1 + BOSS_CONFIG.hpMulPerRound * (round - 1));
    assert.ok(Math.abs(run.boss.hp - expectedHp) < 1e-9);

    const bossRef = run.boss;
    run.hitBoss(bossRef.hp);
    assert.equal(bossRef.alive, true);
    assert.equal(bossRef.state, "stunned");
    assert.equal(bossRef.phase, 2);
    run.tickStun(999);
    assert.equal(bossRef.state, "active");
    assert.ok(Math.abs(bossRef.hp - bossRef.phase2Hp) < 1e-9);
    run.hitBoss(bossRef.hp);
    assert.equal(bossRef.alive, false);
    assert.equal(run.bossKills, round);

    const defeated = events.filter((e) => e.ev === CAMPAIGN_EVENTS.BOSS_DEFEATED).pop();
    assert.equal(defeated.p.drops.length, BOSS_CONFIG.dropCount);
    assert.ok(defeated.p.drops.length >= 1);
    const dropInfo = defeated.p.drops[0];
    assert.ok(EQUIPMENT.some((e) => e.id === dropInfo.equipmentId));
    const dropEq = equipmentById(dropInfo.equipmentId);
    assert.ok(dropEq.quality === "epic" || dropEq.quality === "legendary");
    const display = describeEquipment(dropInfo.equipmentId);
    assert.ok(display.includes(t(`equipment.quality.${dropEq.quality}`)));
    assert.ok(display.includes(t(`equipment.${dropInfo.equipmentId}.name`)));
    assert.ok(display.includes(t(`equipment.${dropInfo.equipmentId}.desc`)));
    assert.equal(dropInfo.display, display);
    assert.equal(dropInfo.pickedUp, true);
    assert.equal(defeated.p.bossKillNumber, round);
    assert.equal(defeated.p.fightLabel, t("campaign.bossFight", { n: round }));
    assert.equal(run.equipment.items.length, round);

    if (round < 3) {
      assert.equal(run.state, "roundEnd");
      assert.deepEqual(run.nextRound(), { ok: true });
      assert.equal(run.round, round + 1);
      assert.equal(run.state, "floors");
      assert.equal(run.floorRun.floor, 1);
      const firstEnemy = run.floorRun.enemies.find((e) => e.alive);
      const diff = roundDifficulty(round + 1);
      const base = monsterDef(firstEnemy.kind);
      assert.ok(
        Math.abs(firstEnemy.hp - base.hp * FLOOR_ENEMY_CONFIG.floors[1].hpMul * diff.hpMul) < 1e-9
      );
      run.addElapsed(10);
    }
  }

  assert.equal(run.state, "victory");
  assert.equal(run.bossKills, 3);
  assert.equal(run.settlement.success, true);
  assert.equal(run.settlement.text, t("campaign.victoryText"));
  assert.ok(Math.abs(run.settlement.elapsed - 30) < 1e-9);
  assert.equal(run.settlement.kills, 465);
  assert.equal(run.settlement.equipment.length, 3);
  assert.deepEqual(run.settlement.deck, ["knife", "whip"]);
  assert.equal(run.settlement.bossKills, 3);
  const victoryEvent = events[events.length - 1];
  assert.equal(victoryEvent.ev, CAMPAIGN_EVENTS.VICTORY);
});

test("campaign: boss door gating, no branches on boss floor", () => {
  const run = new CampaignRun({ rng: constRng(0.9) });
  run.start();
  assert.deepEqual(run.enterBossFloor(), { ok: false, reason: "not-at-boss-door" });
  assert.deepEqual(run.nextRound(), { ok: false, reason: "not-at-round-end" });
  assert.equal(run.hitBoss(10), null);
  reachBossDoor(run);
  assert.equal(run.state, "bossDoor");
  assert.deepEqual(run.selectBranch("whatever"), { ok: false, reason: "not-in-floors" });
  assert.deepEqual(run.confirmNextFloor(), { ok: false, reason: "not-in-floors" });
  run.enterBossFloor();
  assert.equal(run.state, "boss");
  assert.equal(run.branches, null);
  assert.equal(run.floorRun, null);
  run.hitBoss(run.boss.hp);
  assert.equal(run.boss.state, "stunned");
  run.tickStun(999);
  run.hitBoss(run.boss.hp);
  assert.equal(run.state, "roundEnd");
  assert.equal(run.hitBoss(10), null);
});

test("campaign: hp zero → failed settlement; restart resets run", () => {
  const run = new CampaignRun({ rng: constRng(0.9), playerHp: 30 });
  run.start();
  run.recordCard("knife");
  const res = run.damagePlayer(30);
  assert.equal(res.ok, true);
  assert.equal(run.playerHp, 0);
  assert.equal(run.state, "failed");
  assert.equal(run.settlement.success, false);
  assert.equal(run.settlement.text, t("campaign.failedText"));
  assert.notEqual(t("campaign.failedText"), "campaign.failedText");
  assert.equal(run.floorRun, null);
  assert.deepEqual(run.damagePlayer(5), { ok: false, reason: "run-over" });

  assert.deepEqual(run.restart(), { ok: true });
  assert.equal(run.state, "floors");
  assert.equal(run.round, 1);
  assert.equal(run.playerHp, run.playerMaxHp);
  assert.equal(run.playerMaxHp, 30);
  assert.equal(run.bossKills, 0);
  assert.equal(run.kills, 0);
  assert.equal(run.elapsed, 0);
  assert.deepEqual(run.deck, []);
  assert.equal(run.equipment.items.length, 0);
  assert.equal(run.settlement, null);
});

test("campaign: failure during boss floor discards boss state", () => {
  const run = new CampaignRun({ rng: constRng(0.9), playerHp: 20 });
  run.start();
  reachBossDoor(run);
  run.enterBossFloor();
  const res = run.damagePlayer(20);
  assert.equal(res.ok, true);
  assert.equal(run.state, "failed");
  assert.equal(run.boss, null);
  assert.equal(run.bossDrops, null);
  assert.equal(run.settlement.success, false);
});

test("zh-CN: campaign keys resolve", () => {
  const keys = [
    "campaign.victoryText",
    "campaign.failedText",
    "campaign.bossFight",
    "campaign.bossDoorOpen",
    "campaign.roundLabel",
    "campaign.elapsed",
    "campaign.kills",
    "campaign.bossKills",
    "campaign.equipment",
    "campaign.deck",
    "campaign.restart",
  ];
  for (const key of keys) assert.notEqual(t(key), key);
  assert.ok(t("campaign.bossFight", { n: 2 }).length > 0);
});