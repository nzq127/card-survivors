import test from "node:test";
import assert from "node:assert/strict";
import { generateRoom, isWalkable, clampCamera } from "../src/dungeon/room.js";
import { WaveController } from "../src/dungeon/waves.js";
import { DoorController, DoorPhase, DOOR_COLORS } from "../src/dungeon/door.js";
import { t } from "../src/data/zh-CN.js";

test("room: walls, floor, single door, walkability, camera clamp", () => {
  const room = generateRoom({ width: 1600, height: 1200 });
  assert.equal(room.walls.length, 5);
  assert.equal(room.walls[3].h, room.walls[4].h);
  assert.ok(room.door.h > 0);
  assert.equal(room.door.x + room.door.w, room.width);
  assert.equal(room.door.side, "east");

  const cx = room.floor.x + room.floor.w / 2;
  const cy = room.floor.y + room.floor.h / 2;
  assert.ok(isWalkable(room, cx, cy, 16, false));
  assert.ok(!isWalkable(room, room.wallThickness / 2, cy, 4, false));
  assert.ok(!isWalkable(room, -100, cy, 16, false));
  assert.ok(!isWalkable(room, room.width + 100, cy, 16, false));

  const doorCx = room.door.x + room.door.w / 2;
  const doorCy = room.door.y + room.door.h / 2;
  assert.ok(!isWalkable(room, doorCx, doorCy, 10, false));
  assert.ok(isWalkable(room, doorCx, doorCy, 10, true));

  const c1 = clampCamera(99999, 99999, room, 1280, 720);
  assert.equal(c1.x, 1600 - 640);
  assert.equal(c1.y, 1200 - 360);
  const c2 = clampCamera(-99999, -99999, room, 1280, 720);
  assert.equal(c2.x, 640);
  assert.equal(c2.y, 360);
  const small = generateRoom({ width: 800, height: 600 });
  const c3 = clampCamera(0, 0, small, 1280, 720);
  assert.equal(c3.x, 400);
  assert.equal(c3.y, 300);
});

test("waves: sequential spawning, cleared state, no auto-advance", () => {
  const room = generateRoom();
  const wc = new WaveController(room, {
    waveCount: 3,
    enemiesPerWave: (w) => 2 + w,
    seed: 7,
  });
  wc.start();
  assert.equal(wc.wave, 1);
  assert.equal(wc.remaining, 3);
  assert.equal(wc.phase, "fighting");
  assert.equal(wc.spawnPoints.length, 3);

  wc.onEnemyKilled();
  assert.equal(wc.wave, 1);
  wc.onEnemyKilled();
  assert.equal(wc.remaining, 1);
  wc.onEnemyKilled();
  assert.equal(wc.wave, 2);
  assert.equal(wc.remaining, 4);

  for (let i = 0; i < 4; i++) wc.onEnemyKilled();
  assert.equal(wc.wave, 3);
  assert.equal(wc.remaining, 5);
  for (let i = 0; i < 5; i++) wc.onEnemyKilled();
  assert.ok(wc.isCleared());
  assert.equal(wc.remaining, 0);

  for (let i = 0; i < 100; i++) wc.tick();
  wc.onEnemyKilled();
  wc.onEnemyKilled();
  assert.equal(wc.floor, 1);
  assert.equal(wc.wave, 3);
  assert.ok(wc.isCleared());

  wc.start();
  for (const p of wc.spawnPoints) {
    assert.ok(p.x >= room.floor.x + wc.margin);
    assert.ok(p.x <= room.floor.x + room.floor.w - wc.margin);
    assert.ok(p.y >= room.floor.y + wc.margin);
    assert.ok(p.y <= room.floor.y + room.floor.h - wc.margin);
  }

  const a = new WaveController(room, { waveCount: 1, seed: 42 });
  const b = new WaveController(room, { waveCount: 1, seed: 42 });
  a.start();
  b.start();
  assert.deepEqual(a.spawnPoints, b.spawnPoints);
});

test("door: closed with enemies, opens with one-shot hint when cleared", () => {
  const room = generateRoom();
  const wc = new WaveController(room, { waveCount: 1, enemiesPerWave: 2, seed: 1 });
  const door = new DoorController();

  wc.start();
  door.sync(wc);
  assert.equal(door.phase, DoorPhase.CLOSED);
  assert.equal(door.isOpen(), false);
  assert.equal(door.isPassable(), false);
  assert.equal(door.color(), DOOR_COLORS.closed);
  assert.equal(door.hint(), null);
  assert.equal(door.statusText(), t("dungeon.doorClosed"));

  wc.onEnemyKilled();
  door.sync(wc);
  assert.equal(door.phase, DoorPhase.CLOSED);

  wc.onEnemyKilled();
  door.sync(wc);
  assert.equal(door.phase, DoorPhase.OPEN);
  assert.equal(door.isOpen(), true);
  assert.equal(door.isPassable(), true);
  assert.equal(door.color(), DOOR_COLORS.open);
  assert.equal(door.hint(), t("dungeon.cleared"));
  assert.equal(door.hint(), null);
  assert.equal(door.statusText(), t("dungeon.doorOpen"));
});