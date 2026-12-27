import test from "node:test";
import assert from "node:assert/strict";
import { BRANCH_CONFIG, ELITE_AFFIXES, FLOOR_CONFIG, THEME_MONSTERS, FLOOR_ENEMY_CONFIG, GIANT_CONFIG, MONSTER_AFFIX_POOL } from "../src/config.js";
import {
  generateBranches,
  BranchSelector,
  rollComposition,
  applyDropBias,
  isNearBranch,
} from "../src/dungeon/branches.js";
import { FloorRun, LEVEL_EVENTS } from "../src/dungeon/floors.js";
import { generateRoom } from "../src/dungeon/room.js";
import { t } from "../src/data/zh-CN.js";
import { EQUIPMENT } from "../src/data/equipment.js";

function constRng(v) {
  return () => v;
}

function funSpeedMul(e) {
  const def = e.funAffix ? MONSTER_AFFIX_POOL.pool[e.funAffix] : null;
  return def && def.speedMul ? def.speedMul : 1;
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

test("branch config: templates differ by composition, affixes, drop bias", () => {
  assert.equal(BRANCH_CONFIG.minCount, 2);
  assert.equal(BRANCH_CONFIG.maxCount, 3);
  const comps = new Set();
  const biases = new Set();
  for (const tpl of BRANCH_CONFIG.templates) {
    comps.add(JSON.stringify(tpl.composition));
    biases.add(JSON.stringify(tpl.dropBias));
    for (const id of tpl.eliteAffixes) assert.ok(ELITE_AFFIXES[id]);
    assert.notEqual(t(`branch.${tpl.id}.name`), `branch.${tpl.id}.name`);
    assert.notEqual(t(`branch.${tpl.id}.desc`), `branch.${tpl.id}.desc`);
  }
  assert.ok(comps.size >= 2);
  assert.ok(biases.size >= 2);
});

test("generateBranches: count 2-3, Chinese info, deterministic, non-overlapping rects", () => {
  const room = generateRoom();
  const two = generateBranches(1, { rng: constRng(0.1), room });
  const three = generateBranches(1, { rng: constRng(0.9), room });
  assert.equal(two.length, 2);
  assert.equal(three.length, 3);
  const again = generateBranches(1, { rng: constRng(0.9), room });
  assert.deepEqual(
    three.map((b) => b.templateId),
    again.map((b) => b.templateId)
  );
  const ids = new Set(three.map((b) => b.id));
  assert.equal(ids.size, 3);
  for (const b of three) {
    assert.equal(b.info, t("branch.infoFormat", { name: b.name, desc: b.desc }));
    assert.notEqual(b.info, "branch.infoFormat");
    assert.ok(b.name.length > 0 && b.desc.length > 0);
    assert.ok(b.rect.x >= room.floor.x);
    assert.ok(b.rect.x + b.rect.w <= room.floor.x + room.floor.w);
    assert.ok(b.rect.y >= room.floor.y);
    assert.ok(b.rect.y + b.rect.h <= room.floor.y + room.floor.h);
    assert.ok(b.effects && b.effects.composition && b.effects.dropBias);
  }
  for (let i = 0; i < three.length; i++) {
    for (let j = i + 1; j < three.length; j++) {
      const r1 = three[i].rect;
      const r2 = three[j].rect;
      const overlap =
        r1.x < r2.x + r2.w && r2.x < r1.x + r1.w && r1.y < r2.y + r2.h && r2.y < r1.y + r1.h;
      assert.ok(!overlap);
    }
  }
});

test("BranchSelector: select pauses world, locks siblings, no backtracking", () => {
  const room = generateRoom();
  const branches = generateBranches(1, { rng: constRng(0.9), room });
  const sel = new BranchSelector(branches);
  assert.equal(sel.paused, false);
  const res = sel.select(branches[0].id);
  assert.equal(res.ok, true);
  assert.equal(sel.paused, true);
  assert.equal(sel.chosen.id, branches[0].id);
  for (let i = 1; i < branches.length; i++) {
    assert.equal(branches[i].locked, true);
    assert.deepEqual(sel.select(branches[i].id), { ok: false, reason: "locked" });
  }
  assert.deepEqual(sel.select(branches[0].id), { ok: false, reason: "already-selected" });
  assert.deepEqual(sel.select("nope"), { ok: false, reason: "unknown" });
});

test("rollComposition: weighted pick driven by config composition", () => {
  const comp = { melee: 0.8, ranged: 0.2 };
  assert.equal(rollComposition(comp, () => 0.0), "melee");
  assert.equal(rollComposition(comp, () => 0.5), "melee");
  assert.equal(rollComposition(comp, () => 0.99), "ranged");
});

test("applyDropBias: gem becomes equipment when bias roll succeeds", () => {
  const gem = { kind: "gem", value: 1 };
  assert.deepEqual(applyDropBias(gem, null, () => 0.0), gem);
  assert.deepEqual(applyDropBias(gem, { dropBias: { equipment: 0 } }, () => 0.0), gem);
  assert.deepEqual(applyDropBias(gem, { dropBias: { equipment: 0.3 } }, () => 0.9), gem);
  const conv = applyDropBias(gem, { dropBias: { equipment: 0.3 } }, () => 0.1);
  assert.equal(conv.kind, "equipment");
  assert.ok(EQUIPMENT.some((e) => e.id === conv.equipmentId));
  const eq = { kind: "equipment", equipmentId: "ironSword" };
  assert.deepEqual(applyDropBias(eq, { dropBias: { equipment: 1 } }, () => 0.0), eq);
  assert.equal(applyDropBias(null, { dropBias: { equipment: 1 } }, () => 0.0), null);
});

test("isNearBranch: proximity check against entrance rect", () => {
  const room = generateRoom();
  const [br] = generateBranches(1, { rng: constRng(0.1), room });
  const cx = br.rect.x + br.rect.w / 2;
  const cy = br.rect.y + br.rect.h / 2;
  assert.ok(isNearBranch(br, cx, cy, 40));
  assert.ok(isNearBranch(br, br.rect.x, br.rect.y, 5));
  assert.ok(!isNearBranch(br, cx, cy + 300, 40));
  assert.ok(!isNearBranch(br, room.floor.x + 10, room.floor.y + 10, 40));
});

test("FloorRun: clearing generates branches; selection pauses world, room intact", () => {
  const events = [];
  const run = new FloorRun({
    rng: constRng(0.9),
    templateIds: ["treasureVault", "skeletonCorridor"],
  });
  for (const ev of [LEVEL_EVENTS.BRANCH_READY, LEVEL_EVENTS.BRANCH_SELECTED]) {
    run.on(ev, (p) => events.push({ ev, p }));
  }
  run.start();
  assert.equal(run.isWorldPaused(), false);
  clearFloor(run);
  assert.equal(run.state, "cleared");
  assert.equal(run.branches.length, 2);
  assert.equal(run.branches[0].templateId, "treasureVault");
  assert.equal(
    run.branches[0].info,
    t("branch.infoFormat", {
      name: t("branch.treasureVault.name"),
      desc: t("branch.treasureVault.desc"),
    })
  );
  assert.equal(events[0].ev, LEVEL_EVENTS.BRANCH_READY);
  assert.equal(events[0].p.branches.length, 2);
  assert.ok(events[0].p.branches[0].info.length > 0);
  assert.equal(run.isWorldPaused(), true);

  const sel = run.selectBranch(run.branches[0].id);
  assert.equal(sel.ok, true);
  assert.equal(events[1].ev, LEVEL_EVENTS.BRANCH_SELECTED);
  assert.equal(events[1].p.templateId, "treasureVault");
  assert.ok(run.room !== null);
  assert.ok(run.drops !== null);
  assert.equal(run.door.isOpen(), true);
  assert.deepEqual(run.selectBranch(run.branches[1].id), { ok: false, reason: "locked" });
  assert.equal(run.isWorldPaused(), true);
});

test("FloorRun: selected branch applies composition, elite gate, stat multipliers, drop bias", () => {
  const run = new FloorRun({
    rng: constRng(0.1),
    skillRng: () => 0.99,
    templateIds: ["treasureVault", "skeletonCorridor"],
  });
  run.start();
  clearFloor(run);
  const sel = run.selectBranch(run.branches[0].id);
  assert.equal(sel.ok, true);
  run.confirmNextFloor();
  assert.equal(run.floor, 2);

  const f2 = FLOOR_ENEMY_CONFIG.floors[2];
  const gargoyle = THEME_MONSTERS.treasureVault.gargoyle;
  assert.ok(run.enemies.length > 0);
  for (const e of run.enemies) {
    assert.equal(e.kind, "gargoyle");
    assert.equal(e.affix, null);
    assert.ok(Math.abs(e.hp - gargoyle.hp * f2.hpMul * 1.3) < 1e-9);
    assert.ok(Math.abs(e.speed - gargoyle.speed * f2.speedMul * funSpeedMul(e)) < 1e-9);
    assert.ok(Math.abs(e.dmg - gargoyle.dmg * f2.dmgMul) < 1e-9);
  }

  clearFloor(run);
  const total = FLOOR_CONFIG.wavesPerFloor * FLOOR_CONFIG.enemyCountPerWave(2) + GIANT_CONFIG.count;
  assert.equal(run.drops.count(), total);
  assert.equal(run.drops.gems().length, 0);
  assert.equal(run.drops.equipment().length, total);
  for (const d of run.drops.equipment()) {
    assert.equal(d.equipmentId, EQUIPMENT[0].id);
  }

  run.selectBranch(run.branches[0].id);
  run.confirmNextFloor();
  assert.equal(run.floor, 3);
  const f3 = FLOOR_ENEMY_CONFIG.floors[3];
  for (const e of run.enemies) {
    assert.equal(e.kind, "gargoyle");
    assert.equal(e.affix, "tank");
    assert.ok(Math.abs(e.hp - gargoyle.hp * f3.hpMul * 1.3 * ELITE_AFFIXES.tank.hpMul) < 1e-9);
    assert.ok(Math.abs(e.speed - gargoyle.speed * f3.speedMul * funSpeedMul(e)) < 1e-9);
    assert.ok(Math.abs(e.dmg - gargoyle.dmg * f3.dmgMul) < 1e-9);
  }
});

test("FloorRun: final floor creates boss door and finishes with no branch", () => {
  const payloads = [];
  const run = new FloorRun({
    rng: constRng(0.9),
    totalFloors: 2,
    templateIds: ["alchemyChamber"],
  });
  run.on(LEVEL_EVENTS.RUN_FINISHED, (p) => payloads.push(p));
  run.start();
  clearFloor(run);
  assert.ok(run.branches.length >= 1);
  run.selectBranch(run.branches[0].id);
  run.confirmNextFloor();
  assert.equal(run.floor, 2);
  clearFloor(run);
  assert.equal(run.branches, null);
  assert.equal(run.selector, null);
  assert.ok(run.bossDoor && run.bossDoor.mounted);
  const res = run.confirmNextFloor();
  assert.deepEqual(res, { ok: true, finished: true });
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].selectedBranch, null);
  assert.equal(payloads[0].floorsCleared, 2);
});