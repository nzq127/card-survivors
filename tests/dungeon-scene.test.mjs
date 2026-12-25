import test from "node:test";
import assert from "node:assert/strict";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Input } from "../src/core/input.js";
import { FLOOR_CONFIG, FLOOR_ENEMY_CONFIG, BOSS_CONFIG, monsterDef, roundDifficulty, xpNeed, STORAGE_CHARACTER_KEY } from "../src/config.js";
import { t } from "../src/data/zh-CN.js";
import { dungeonRects } from "../src/ui/dungeon-ui.js";

function stubCtx() {
  return new Proxy(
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
}

function makeGame() {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.unlock("knife");
  skills.equip("knife");
  return { player, kills: 0, skills };
}

function makeScene() {
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  return new DungeonScene(makeGame(), { campaign });
}

function assistClearFloor(scene) {
  const fr = scene.campaign.floorRun;
  let guard = 0;
  while (fr && fr.state === "fighting" && guard++ < 500) {
    const alive = fr.enemies.find((e) => e.alive);
    if (!alive) break;
    scene.damageEnemyRecord(alive, 999999, false);
  }
  return fr && fr.state === "cleared";
}

function confirmAt(scene, x, y) {
  scene.player.x = x;
  scene.player.y = y;
  Input.handleKeyDown("KeyE");
  scene.update(1 / 60);
}

test("scene: gem pickup feeds xp and pendingLevels; weapons kill enemies", () => {
  const scene = makeScene();
  const ctx = stubCtx();
  assert.equal(scene.campaign.state, "floors");
  assert.equal(scene.campaign.floorRun.floor, 1);

  const gem = scene.campaign.floorRun.drops.add({
    kind: "gem",
    value: xpNeed(1),
    x: scene.player.x + 10,
    y: scene.player.y,
  });
  scene.update(1 / 60);
  assert.equal(scene.pendingLevels, 1);
  assert.equal(scene.player.level, 2);
  assert.equal(scene.consumePendingLevels(), 1);
  assert.equal(scene.campaign.floorRun.drops.find(gem.id), null);

  let frames = 0;
  while (scene.campaign.kills === 0 && frames < 20000) {
    scene.update(1 / 60);
    frames++;
    if (frames % 600 === 0) scene.render(ctx);
  }
  assert.ok(scene.campaign.kills > 0);
  scene.render(ctx);
});

test("scene: equipment pickup fills slots", () => {
  const scene = makeScene();
  const fr = scene.campaign.floorRun;
  const drop = fr.drops.add({
    kind: "equipment",
    equipmentId: "ironSword",
    x: scene.player.x + 5,
    y: scene.player.y,
  });
  scene.update(1 / 60);
  assert.ok(scene.pickupConfirm);
  Input.handleKeyDown("Enter");
  scene.update(1 / 60);
  assert.equal(scene.campaign.equipment.items.length, 1);
  assert.equal(fr.drops.find(drop.id), null);
});

test("scene: full three-round campaign to victory", () => {
  const scene = makeScene();
  const ctx = stubCtx();
  for (let round = 1; round <= 3; round++) {
    assert.equal(scene.campaign.round, round);
    for (let f = 1; f <= 5; f++) {
      assert.equal(scene.campaign.floorRun.floor, f);
      assert.ok(assistClearFloor(scene));
      if (f < 5) {
        const brs = scene.campaign.floorRun.branches;
        assert.ok(brs && brs.length >= 2);
        const b = brs[0];
        confirmAt(scene, b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2);
      }
    }
    assert.equal(scene.campaign.state, "bossDoor");
    scene.render(ctx);
    const door = scene.campaign.floorRun.room.door;
    confirmAt(scene, door.x + door.w / 2, door.y + door.h / 2);
    assert.equal(scene.campaign.state, "boss");
    assert.ok(scene.bossEntity);
    assert.equal(
      scene.bossEntity.hp,
      BOSS_CONFIG.baseHp * (1 + BOSS_CONFIG.hpMulPerRound * (round - 1))
    );
    scene.render(ctx);
    for (let i = 0; i < 400 && scene.introActive; i++) {
      scene.game.hitStop = 0;
      scene.update(1 / 60);
    }
    assert.equal(scene.introActive, false);
    scene.campaign.hitBoss(1000000);
    assert.equal(scene.campaign.boss.state, "stunned");
    for (let i = 0; i < 320; i++) {
      scene.game.hitStop = 0;
      scene.update(1 / 60);
    }
    assert.equal(scene.campaign.boss.state, "active");
    scene.campaign.hitBoss(1000000);
    assert.equal(scene.bossEntity.alive, false);
    assert.equal(scene.campaign.bossKills, round);
    assert.equal(scene.lastFightLabel, t("campaign.bossFight", { n: round }));
    if (round < 3) {
      assert.equal(scene.campaign.state, "roundEnd");
      scene.render(ctx);
      Input.handleKeyDown("KeyE");
      scene.update(1 / 60);
      assert.equal(scene.campaign.round, round + 1);
      assert.equal(scene.campaign.floorRun.floor, 1);
      const e0 = scene.campaign.floorRun.enemies.find((e) => e.alive);
      const diff = roundDifficulty(round + 1);
      const base = monsterDef(e0.kind);
      assert.ok(
        Math.abs(e0.hp - base.hp * FLOOR_ENEMY_CONFIG.floors[1].hpMul * diff.hpMul) < 1e-9
      );
    }
  }
  assert.equal(scene.result, "victory");
  assert.equal(scene.campaign.state, "victory");
  assert.equal(scene.campaign.settlement.success, true);
  assert.equal(scene.campaign.settlement.text, t("campaign.victoryText"));
  scene.render(ctx);
});

test("scene: player death sets failed result", () => {
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 20 });
  const scene = new DungeonScene(makeGame(), { campaign });
  const ctx = stubCtx();
  const res = campaign.damagePlayer(20);
  assert.equal(res.ok, true);
  assert.equal(scene.result, "failed");
  assert.equal(campaign.settlement.success, false);
  assert.equal(campaign.settlement.text, t("campaign.failedText"));
  scene.update(1 / 60);
  scene.render(ctx);
});

test("game: dungeon mode wiring (start, pause, resume)", async () => {
  if (!globalThis.localStorage) {
    globalThis.localStorage = {
      store: new Map(),
      getItem(k) {
        return this.store.has(k) ? this.store.get(k) : null;
      },
      setItem(k, v) {
        this.store.set(k, String(v));
      },
    };
  }
  globalThis.localStorage.setItem(STORAGE_CHARACTER_KEY, "mage");
  const { Game } = await import("../src/game.js");
  const game = new Game();
  assert.equal(game.state, "menu");
  game.startDungeon();
  assert.equal(game.state, "dungeon");
  assert.ok(game.scene);
  for (let i = 0; i < 30; i++) game.update(1 / 60);
  assert.equal(game.state, "dungeon");
  Input.handleKeyDown("Escape");
  game.update(1 / 60);
  assert.equal(game.state, "paused");
  Input.handleKeyDown("Escape");
  game.update(1 / 60);
  assert.equal(game.state, "dungeon");
  Input.handleKeyDown("Escape");
  game.update(1 / 60);
  assert.equal(game.state, "paused");
  Input.pointer.x = dungeonRects.pauseResume.x + 5;
  Input.pointer.y = dungeonRects.pauseResume.y + 5;
  Input.pointer.clicked = true;
  game.update(1 / 60);
  assert.equal(game.state, "dungeon");
});