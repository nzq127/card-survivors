import test from "node:test";
import assert from "node:assert/strict";
import { FLOOR_CONFIG, DROP_CONFIG, THEME_MONSTERS, monsterDef, FLOOR_ENEMY_CONFIG, GIANT_CONFIG } from "../src/config.js";
import { FloorRun, LEVEL_EVENTS } from "../src/dungeon/floors.js";
import { t } from "../src/data/zh-CN.js";
import { Player } from "../src/entities/player.js";
import { drawFloorLabel } from "../src/ui/hud.js";

function noDropRng() {
  return () => 0.9;
}

function gemRng() {
  return () => 0.1;
}

function equipmentRng() {
  const seq = [0.1, 0.99, 0.0];
  let i = 0;
  return () => seq[i++ % seq.length];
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

test("floor config: curves centralized and increase monotonically", () => {
  assert.equal(FLOOR_CONFIG.totalFloors, 5);
  assert.equal(FLOOR_CONFIG.wavesPerFloor, 3);
  assert.equal(FLOOR_CONFIG.enemyCountPerWave(1), 4);
  assert.equal(FLOOR_CONFIG.enemyCountPerWave(5), 12);
  assert.ok(Math.abs(FLOOR_CONFIG.hpMul(3) - 1.6) < 1e-9);
  assert.ok(Math.abs(FLOOR_CONFIG.speedMul(5) - 1.24) < 1e-9);
  let pc = -Infinity;
  let ph = -Infinity;
  let ps = -Infinity;
  for (let f = 1; f <= 5; f++) {
    const c = FLOOR_CONFIG.enemyCountPerWave(f);
    const h = FLOOR_CONFIG.hpMul(f);
    const s = FLOOR_CONFIG.speedMul(f);
    assert.ok(c > pc && h > ph && s > ps);
    pc = c;
    ph = h;
    ps = s;
  }
});

test("floor labels resolve from zh-CN table for floors 1-5", () => {
  const labels = new Set();
  for (let f = 1; f <= 5; f++) {
    const label = t("dungeon.floor", { n: f });
    assert.notEqual(label, "dungeon.floor");
    labels.add(label);
  }
  assert.equal(labels.size, 5);
  const run = new FloorRun({ rng: noDropRng() });
  run.start();
  assert.equal(run.floorLabel(), t("dungeon.floor", { n: 1 }));
});

test("start: run:start then floor:enter, wave 1 spawned, door closed", () => {
  const events = [];
  const run = new FloorRun({ rng: noDropRng() });
  for (const ev of Object.values(LEVEL_EVENTS)) run.on(ev, (p) => events.push({ ev, p }));
  assert.deepEqual(run.start(), { ok: true });
  assert.deepEqual(run.start(), { ok: false, reason: "already-started" });
  assert.deepEqual(events.map((e) => e.ev), [LEVEL_EVENTS.RUN_START, LEVEL_EVENTS.FLOOR_ENTER]);
  assert.equal(events[0].p.totalFloors, 5);
  assert.equal(events[1].p.floor, 1);
  assert.equal(run.state, "fighting");
  assert.equal(run.enemies.filter((e) => e.alive).length, FLOOR_CONFIG.enemyCountPerWave(1));
  assert.ok(run.room && run.waves && run.drops && run.door);
  assert.equal(run.door.isOpen(), false);
  assert.equal(run.drops.count(), 0);
});

test("waves advance sequentially; clearing opens door and emits floor:cleared", () => {
  const cleared = [];
  const run = new FloorRun({ rng: noDropRng() });
  run.on(LEVEL_EVENTS.FLOOR_CLEARED, (p) => cleared.push(p.floor));
  run.start();
  const perWave = FLOOR_CONFIG.enemyCountPerWave(1);
  for (let w = 1; w <= FLOOR_CONFIG.wavesPerFloor; w++) {
    const alive = run.enemies.filter((e) => e.alive);
    assert.equal(alive.length, w === FLOOR_CONFIG.wavesPerFloor ? perWave + GIANT_CONFIG.count : perWave);
    for (const e of alive) run.killEnemy(e.id);
  }
  assert.equal(run.state, "cleared");
  assert.deepEqual(cleared, [1]);
  assert.equal(run.waves.wave, FLOOR_CONFIG.wavesPerFloor);
  assert.equal(run.door.isOpen(), true);
});

test("confirm is gated; no auto-advance when cleared", () => {
  const run = new FloorRun({ rng: noDropRng() });
  run.start();
  assert.deepEqual(run.confirmNextFloor(), { ok: false, reason: "not-cleared" });
  clearFloor(run);
  for (let i = 0; i < 10; i++) run.waves.tick();
  assert.equal(run.state, "cleared");
  assert.equal(run.floor, 1);
  assert.equal(run.door.isOpen(), true);
});

test("transition destroys old enemies and uncollected gems, emits floor:exit", () => {
  const exits = [];
  const run = new FloorRun({ rng: gemRng(), skillRng: () => 0.99 });
  run.on(LEVEL_EVENTS.FLOOR_EXIT, (p) => exits.push(p));
  run.start();
  clearFloor(run);
  const oldEnemies = run.enemies;
  const oldDrops = run.drops;
  const enemiesBefore = oldEnemies.length;
  const dropsBefore = oldDrops.count();
  assert.equal(
    dropsBefore,
    FLOOR_CONFIG.wavesPerFloor * FLOOR_CONFIG.enemyCountPerWave(1) + GIANT_CONFIG.count
  );

  const res = run.confirmNextFloor();
  assert.deepEqual(res, { ok: true, finished: false });
  assert.equal(run.floor, 2);
  assert.equal(exits.length, 1);
  assert.equal(exits[0].floor, 1);
  assert.equal(exits[0].enemiesDestroyed, enemiesBefore);
  assert.equal(exits[0].dropsDestroyed, dropsBefore);
  assert.equal(oldDrops.count(), 0);
  assert.ok(oldEnemies.every((e) => !e.alive));
  assert.notEqual(run.enemies, oldEnemies);
  assert.notEqual(run.drops, oldDrops);
  assert.equal(run.drops.count(), 0);
  assert.equal(run.enemies.filter((e) => e.alive).length, FLOOR_CONFIG.enemyCountPerWave(2));
  assert.equal(run.state, "fighting");
  assert.equal(run.door.isOpen(), false);
});

test("collected equipment persists; ground equipment is destroyed on transition", () => {
  const run = new FloorRun({ rng: equipmentRng() });
  run.start();
  clearFloor(run);
  assert.ok(run.drops.count() > 0);
  const firstEquip = run.drops.equipment()[0];
  const taken = run.takeEquipment(firstEquip.id);
  assert.equal(taken.status, "ok");
  assert.equal(run.equipment.items.length, 1);

  run.confirmNextFloor();
  assert.equal(run.floor, 2);
  assert.equal(run.equipment.items.length, 1);
  assert.equal(run.equipment.cap, DROP_CONFIG.equipmentSlotCap);
  assert.equal(run.drops.count(), 0);
});

test("difficulty scales: floor 1 close-range only; floor 5 strictly tougher per type", () => {
  const run = new FloorRun({ rng: noDropRng() });
  run.start();
  for (const e of run.enemies) assert.equal(e.kind, "bug");
  const f1 = run.enemies.find((e) => e.alive);
  assert.ok(Math.abs(f1.hp - THEME_MONSTERS.grassland.bug.hp * FLOOR_ENEMY_CONFIG.floors[1].hpMul) < 1e-9);
  assert.ok(Math.abs(f1.speed - THEME_MONSTERS.grassland.bug.speed * FLOOR_ENEMY_CONFIG.floors[1].speedMul) < 1e-9);
  for (let f = 1; f < 5; f++) {
    clearFloor(run);
    run.confirmNextFloor();
  }
  assert.equal(run.floor, 5);
  for (const e of run.enemies) {
    const type = monsterDef(e.kind);
    assert.ok(Math.abs(e.hp - type.hp * FLOOR_ENEMY_CONFIG.floors[5].hpMul) < 1e-9);
    assert.ok(e.hp > f1.hp);
    assert.ok(e.dmg > f1.dmg);
  }
  assert.equal(run.enemies.filter((e) => e.alive).length, FLOOR_CONFIG.enemyCountPerWave(5));
  assert.equal(run.difficulty().enemyCountPerWave, 12);
});

test("final floor: confirm finishes run with cleanup, no floor beyond total", () => {
  const events = [];
  const run = new FloorRun({ rng: noDropRng(), totalFloors: 2 });
  for (const ev of Object.values(LEVEL_EVENTS)) run.on(ev, () => events.push(ev));
  run.start();
  clearFloor(run);
  run.confirmNextFloor();
  assert.equal(run.floor, 2);
  clearFloor(run);
  const res = run.confirmNextFloor();
  assert.deepEqual(res, { ok: true, finished: true });
  assert.equal(run.state, "finished");
  assert.equal(run.floor, 2);
  assert.equal(run.enemies.length, 0);
  assert.equal(run.drops, null);
  assert.equal(run.waves, null);
  assert.equal(events[events.length - 1], LEVEL_EVENTS.RUN_FINISHED);
  assert.ok(events.indexOf(LEVEL_EVENTS.FLOOR_EXIT) < events.indexOf(LEVEL_EVENTS.RUN_FINISHED));
  assert.deepEqual(run.confirmNextFloor(), { ok: false, reason: "not-cleared" });
});

test("takeGem feeds the existing xp system and levels up", () => {
  const run = new FloorRun({ rng: gemRng() });
  run.start();
  clearFloor(run);
  const gems = run.drops.gems();
  assert.equal(
    gems.length,
    FLOOR_CONFIG.wavesPerFloor * FLOOR_CONFIG.enemyCountPerWave(1) + GIANT_CONFIG.count
  );
  const player = new Player();
  let ups = 0;
  for (const g of gems.slice(0, 6)) ups += run.takeGem(g.id, player).levelUps;
  assert.equal(ups, 1);
  assert.equal(player.level, 2);
  assert.equal(run.drops.gems().length, gems.length - 6);
});

test("hud: drawFloorLabel renders the zh-CN floor label", () => {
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
  const run = new FloorRun({ rng: noDropRng() });
  run.start();
  drawFloorLabel(ctx, run);
  assert.ok(calls.some((c) => c[0] === t("dungeon.floor", { n: 1 })));
  run.floor = 3;
  drawFloorLabel(ctx, run);
  assert.ok(calls.some((c) => c[0] === t("dungeon.floor", { n: 3 })));
});