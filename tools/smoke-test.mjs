globalThis.localStorage = {
  store: new Map(),
  getItem(k) {
    return this.store.has(k) ? this.store.get(k) : null;
  },
  setItem(k, v) {
    this.store.set(k, String(v));
  },
};

globalThis.window = {
  innerWidth: 1280,
  innerHeight: 720,
  addEventListener() {},
};

const ctx = new Proxy(
  {},
  {
    get(_target, prop) {
      if (prop === "measureText") return () => ({ width: 10 });
      return () => {};
    },
    set() {
      return true;
    },
  }
);

const { Game } = await import("../src/game.js");

const game = new Game();
game.render(ctx);

game.startRun();
let steps = 0;
const invulnSteps = 60 * 60 * 6;
while (steps < invulnSteps) {
  game.player.hp = game.player.stats.maxHp;
  game.update(1 / 60);
  if (game.state === "cardSelect") game.chooseSkill(steps % 3);
  if (steps % 300 === 0) game.render(ctx);
  steps++;
}

game.state = "paused";
game.render(ctx);
game.state = "menu";
game.render(ctx);
game.state = "playing";
game.openCardSelect();
game.render(ctx);
game.chooseSkill(0);

game.startRun();
let deathSteps = 0;
while (game.state !== "over" && deathSteps < 60 * 60 * 10) {
  game.update(1 / 60);
  if (game.state === "cardSelect") game.chooseSkill(0);
  deathSteps++;
}
game.render(ctx);

const report = {
  simSteps: steps + deathSteps,
  state: game.state,
  elapsed: Math.round(game.elapsed),
  kills: game.kills,
  level: game.player.level,
  enemies: game.enemies.length,
  skills: game.skills.equippedCount(),
  unlocked: game.skills.unlocked.length,
  weapons: game.player.weapons.length,
  bestTime: Math.round(game.bestTime),
  finite: Number.isFinite(game.player.x) && Number.isFinite(game.player.y),
};
console.log(JSON.stringify(report, null, 2));

if (game.state !== "over" || !report.finite || report.kills <= 0) {
  console.error("SMOKE FAIL");
  process.exit(1);
}
console.log("SMOKE OK");