import { SPAWN, BOSS_TIMES } from "../config.js";
import { Enemy } from "../entities/enemy.js";
import { makeFloater } from "../entities/floater.js";
import { t } from "../data/zh-CN.js";
import { sfx } from "./audio.js";

export class Spawner {
  constructor() {
    this.elapsed = 0;
    this.acc = 0;
    this.bossIndex = 0;
  }

  update(dt, game) {
    this.elapsed += dt;
    const interval = Math.max(SPAWN.minInterval, SPAWN.baseInterval - this.elapsed * SPAWN.intervalDecay);
    this.acc += dt;
    while (this.acc >= interval) {
      this.acc -= interval;
      if (game.enemies.length < SPAWN.maxEnemies) this.spawnGroup(game);
    }
    if (this.bossIndex < BOSS_TIMES.length && this.elapsed >= BOSS_TIMES[this.bossIndex]) {
      this.bossIndex++;
      makeFloater(game.floaters, game.player.x, game.player.y - 60, t("floater.bossIncoming"), {
        color: "#ff5252",
        size: 34,
        life: 2.2,
        vy: -10,
      });
      sfx("boss");
      const pos = this.ringPos(game.player);
      game.enemies.push(new Enemy("boss", pos.x, pos.y, 1 + this.elapsed / 300));
    }
  }

  ringPos(player) {
    const a = Math.random() * Math.PI * 2;
    const r = SPAWN.ringRadius + Math.random() * 120;
    return { x: player.x + Math.cos(a) * r, y: player.y + Math.sin(a) * r };
  }

  spawnGroup(game) {
    const count = 1 + Math.floor(this.elapsed / 60);
    const hpMul = 1 + (this.elapsed / 60) * 0.22;
    for (let i = 0; i < count; i++) {
      const pos = this.ringPos(game.player);
      game.enemies.push(new Enemy(this.pickType(), pos.x, pos.y, hpMul));
    }
  }

  pickType() {
    const r = Math.random();
    const e = this.elapsed;
    if (e > 120 && r < 0.18) return "brute";
    if (e > 60 && r < 0.45) return "runner";
    return "crawler";
  }
}