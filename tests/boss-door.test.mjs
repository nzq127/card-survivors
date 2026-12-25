import test from "node:test";
import assert from "node:assert/strict";
import { CampaignRun, CAMPAIGN_EVENTS } from "../src/dungeon/campaign.js";
import { FloorRun, LEVEL_EVENTS } from "../src/dungeon/floors.js";
import { isWalkable } from "../src/dungeon/room.js";
import { t } from "../src/data/zh-CN.js";

function constRng(v) {
  return () => v;
}

function clearFloor(run) {
  let guard = 0;
  while (run.state === "fighting" && guard++ < 500) {
    const alive = run.enemies.find((e) => e.alive);
    if (!alive) break;
    run.killEnemy(alive.id);
  }
  return run.state === "cleared";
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

function reachFinalFloor(run) {
  for (let f = 1; f < run.totalFloors; f++) {
    clearCampaignFloor(run);
    const brs = run.branches;
    assert.ok(brs && brs.length >= 2);
    assert.equal(run.selectBranch(brs[0].id).ok, true);
    assert.equal(run.confirmNextFloor().ok, true);
  }
  assert.equal(run.floorRun.floor, run.totalFloors);
}

test("floor 5 clear: exactly one boss door at the exit, zero branches", () => {
  const branchReady = [];
  const run = new FloorRun({ rng: constRng(0.9) });
  run.on(LEVEL_EVENTS.BRANCH_READY, (p) => branchReady.push(p));
  run.start();
  for (let f = 1; f < 5; f++) {
    clearFloor(run);
    assert.ok(run.branches.length >= 2);
    run.selectBranch(run.branches[0].id);
    run.confirmNextFloor();
  }
  assert.equal(run.floor, 5);
  assert.equal(run.bossDoor, null);
  assert.equal(run.door.isOpen(), false);
  const doorCx = run.room.door.x + run.room.door.w / 2;
  const doorCy = run.room.door.y + run.room.door.h / 2;
  assert.equal(isWalkable(run.room, doorCx, doorCy, 10, false), false);
  clearFloor(run);
  assert.equal(run.state, "cleared");
  assert.ok(run.bossDoor);
  assert.equal(run.bossDoor.kind, "bossDoor");
  assert.equal(run.bossDoor.mounted, true);
  assert.equal(run.bossDoor.open, true);
  assert.equal(run.bossDoor.label, t("campaign.bossFloor"));
  assert.deepEqual(run.bossDoor.rect, {
    x: run.room.door.x,
    y: run.room.door.y,
    w: run.room.door.w,
    h: run.room.door.h,
  });
  assert.equal(run.room.bossDoor, run.bossDoor);
  assert.equal(isWalkable(run.room, doorCx, doorCy, 10, true), true);
  assert.equal(run.branches, null);
  assert.equal(run.selector, null);
  assert.equal(branchReady.length, 4);
});

test("campaign: announcement fires once, only after the door exists and is mounted", () => {
  const run = new CampaignRun({ rng: constRng(0.1) });
  const announcements = [];
  let doorAtAnnounce = null;
  run.on(CAMPAIGN_EVENTS.BOSS_DOOR_OPEN, (p) => {
    announcements.push(p);
    doorAtAnnounce = run.floorRun ? run.floorRun.bossDoor : null;
  });
  run.start();
  reachFinalFloor(run);
  assert.equal(run.floorRun.bossDoor, null);
  clearCampaignFloor(run);
  assert.equal(run.state, "bossDoor");
  assert.equal(announcements.length, 1);
  assert.ok(doorAtAnnounce && doorAtAnnounce.mounted);
  assert.equal(announcements[0].door, doorAtAnnounce);
  assert.equal(run.floorRun.bossDoor.mounted, true);
  assert.equal(run.branches, null);
});

test("boss floor entry: zero branches, room run discarded", () => {
  const run = new CampaignRun({ rng: constRng(0.1) });
  run.start();
  reachFinalFloor(run);
  clearCampaignFloor(run);
  assert.equal(run.state, "bossDoor");
  assert.deepEqual(run.enterBossFloor(), { ok: true });
  assert.equal(run.state, "boss");
  assert.equal(run.floorRun, null);
  assert.equal(run.branches, null);
});

test("door creation failure: error reported, run falls back to door-not-open, no announcement", () => {
  const run = new CampaignRun({ rng: constRng(0.1) });
  const announcements = [];
  run.on(CAMPAIGN_EVENTS.BOSS_DOOR_OPEN, (p) => announcements.push(p));
  run.start();
  reachFinalFloor(run);
  run.floorRun.room = null;
  assert.throws(() => clearCampaignFloorThrowing(run), /boss-door-create-failed/);
  assert.equal(run.state, "floors");
  assert.equal(announcements.length, 0);
  assert.equal(run.floorRun.bossDoor, null);
});

function clearCampaignFloorThrowing(run) {
  const fr = run.floorRun;
  let guard = 0;
  while (fr.state === "fighting" && guard++ < 500) {
    const alive = fr.enemies.find((e) => e.alive);
    if (!alive) break;
    fr.killEnemy(alive.id);
  }
}

test("campaign guard: door missing at announcement throws and stays closed", () => {
  const run = new CampaignRun({ rng: constRng(0.1) });
  const announcements = [];
  run.on(CAMPAIGN_EVENTS.BOSS_DOOR_OPEN, (p) => announcements.push(p));
  run.start();
  reachFinalFloor(run);
  run.floorRun.createBossDoor = function () {
    this.bossDoor = null;
    return null;
  };
  assert.throws(() => clearCampaignFloorThrowing(run), /boss-door-missing-at-announcement/);
  assert.equal(run.state, "floors");
  assert.equal(announcements.length, 0);
});