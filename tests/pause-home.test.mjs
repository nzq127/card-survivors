import test from "node:test";
import assert from "node:assert/strict";
import { CHARACTERS } from "../src/config.js";
import { Game } from "../src/game.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { triggerCharacterSkill } from "../src/systems/character.js";
import { dungeonRects, hitPause } from "../src/ui/dungeon-ui.js";
import { pauseHomeConfirmRects, drawPauseHomeConfirm } from "../src/ui/overlays.js";
import { t } from "../src/data/zh-CN.js";
import { Input } from "../src/core/input.js";

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  return store;
}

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

function makeGame(characterId = "mage") {
  stubStore();
  const game = new Game();
  game.characterId = characterId;
  game.resetRun();
  game.skills.setCharacter(characterId);
  return game;
}

test("pause panel exposes a home button and returnToHome fully cleans the run", () => {
  const game = makeGame("mage");
  game.startDungeon();
  const fr = game.scene.campaign.floorRun;
  assert.ok(fr.enemies.length > 0);
  assert.equal(game.state, "dungeon");
  game.state = "paused";
  assert.equal(hitPause({ x: dungeonRects.pauseHome.x + 10, y: dungeonRects.pauseHome.y + 10 }), "home");
  game.returnToHome();
  assert.equal(game.state, "menu");
  assert.equal(game.scene, null);
  assert.equal(game.dungeonMode, false);
  assert.equal(game.skills.talentId, CHARACTERS.mage.exclusiveSkill);
  assert.equal(game.skills.exclusiveLevel(), 1);
  assert.equal(game.enemies.length, 0);
  assert.equal(game.projectiles.length, 0);
  assert.equal(game.summons.length, 0);
  assert.equal(game.elapsed, 0);
  assert.equal(game.player.hp, game.player.stats.maxHp);
});

test("home confirm dialog renders and exposes rects", () => {
  const rects = pauseHomeConfirmRects();
  assert.ok(rects.dialog && rects.yes && rects.no);
  drawPauseHomeConfirm(stubCtx());
  assert.notEqual(t("pause.homeConfirm"), "pause.homeConfirm");
  assert.notEqual(t("pause.home"), "pause.home");
});

test("talent is active from run start without unlock or slot", () => {
  const game = makeGame("mage");
  game.startDungeon();
  const skills = game.skills;
  assert.equal(skills.talentId, CHARACTERS.mage.exclusiveSkill);
  assert.equal(skills.exclusiveLevel(), 1);
  assert.ok(!skills.slots.includes(skills.talentId));
  assert.ok(skills.player.weapons.some((w) => w.def.id === skills.talentId));
  const warrior = makeGame("warrior");
  warrior.startDungeon();
  assert.ok(!warrior.skills.player.weapons.some((w) => w.def.behavior === "projectile"));
  assert.ok(warrior.skills.player.weapons.some((w) => w.def.behavior === "arc"));
  const elf = makeGame("elf");
  elf.startDungeon();
  assert.ok(!elf.skills.player.weapons.some((w) => w.def.behavior === "projectile" || w.def.behavior === "arc"));
});

test("attackType dispatch maps to distinct talent behaviors", () => {
  assert.equal(CHARACTERS.mage.attackType, "projectile");
  assert.equal(CHARACTERS.warrior.attackType, "melee");
  assert.equal(CHARACTERS.elf.attackType, "summon");
});

test("right-click active skill fires and enters cooldown; second press rejected", () => {
  const game = makeGame("mage");
  game.startDungeon();
  const fr = game.scene.campaign.floorRun;
  fr.enemies.length = 0;
  fr.enemies.push({
    id: 800,
    x: game.player.x + 60,
    y: game.player.y,
    hp: 300,
    maxHp: 300,
    speed: 0,
    dmg: 5,
    kind: "bug",
    affix: null,
    alive: true,
    radius: 14,
  });
  game.triggerCharSkill();
  assert.ok(game.player.charSkillCd > 0);
  const ctx = game.characterContext();
  assert.equal(triggerCharacterSkill(ctx).status, "cooldown");
});

test("talent max-level hint text exists", () => {
  assert.notEqual(t("skill.maxLevelHint"), "skill.maxLevelHint");
  assert.notEqual(t("skill.talentLine"), "skill.talentLine");
});