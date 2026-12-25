import { pointBlockedByObstacle } from "./obstacles.js";

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class WaveController {
  constructor(room, opts = {}) {
    this.room = room;
    this.totalWaves = opts.waveCount ?? 3;
    this.enemiesPerWave = opts.enemiesPerWave ?? ((wave) => 4 + wave * 2);
    this.rng = mulberry32(opts.seed ?? 20261224);
    this.margin = opts.margin ?? 60;
    this.floor = 1;
    this.wave = 0;
    this.remaining = 0;
    this.spawnedTotal = 0;
    this.phase = "idle";
    this.spawnPoints = [];
  }

  start() {
    this.wave = 0;
    this.remaining = 0;
    this.spawnedTotal = 0;
    this.spawnPoints = [];
    this.phase = "fighting";
    this._spawnNextWave();
  }

  _waveSize(wave) {
    return typeof this.enemiesPerWave === "function"
      ? this.enemiesPerWave(wave)
      : this.enemiesPerWave;
  }

  _spawnNextWave() {
    this.wave += 1;
    const count = this._waveSize(this.wave);
    this.remaining = count;
    this.spawnedTotal += count;
    this.spawnPoints = this._planPoints(count);
  }

  _planPoints(count) {
    const f = this.room.floor;
    const m = this.margin;
    const pts = [];
    const obstacles = this.room.obstacles || [];
    for (let i = 0; i < count; i++) {
      let px = f.x + m;
      let py = f.y + m;
      for (let tries = 0; tries < 24; tries++) {
        px = f.x + m + this.rng() * Math.max(0, f.w - 2 * m);
        py = f.y + m + this.rng() * Math.max(0, f.h - 2 * m);
        if (!pointBlockedByObstacle(obstacles, px, py, 16)) break;
      }
      pts.push({ x: px, y: py });
    }
    return pts;
  }

  onEnemyKilled() {
    if (this.phase !== "fighting" || this.remaining <= 0) return;
    this.remaining -= 1;
    if (this.remaining <= 0) {
      if (this.wave >= this.totalWaves) this.phase = "cleared";
      else this._spawnNextWave();
    }
  }

  planPoints(count) {
    return this._planPoints(count);
  }

  addExtra(count) {
    if (count <= 0) return;
    this.remaining += count;
    if (this.phase === "cleared" && this.remaining > 0) this.phase = "fighting";
  }

  isCleared() {
    return this.phase === "cleared";
  }

  tick() {}
}