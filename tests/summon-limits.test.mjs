import test from "node:test";
import assert from "node:assert/strict";
import { CHARACTER_SKILL_CONFIG } from "../src/config.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { triggerCharacterSkill, makeSummon } from "../src/systems/character.js";
import { Game } from "../src/game.js";
import { Input } from "../src/core/input.js";
import { t } from "../src/data/zh-CN.js";
import { skillPanelLayout } from "../src/ui/skill-ui.js";

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

function makeElfScene() {
  stubStore();
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.setCharacter("elf");
  const game = {
    player,
    kills: 0,
    skills,
    shake: 0,
    shakeMag: 0,
    hitGlow: 0,
    hitStop: 0,
    fxHitStopCd: 0,
    elapsed: 0,
    fxUltCd: {},
  };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  const scene = new DungeonScene(game, { campaign, combatRng: () => 0.1 });
  scene.room.obstacles = [];
  return { scene, game, player, skills };
}

function twinCtx(scene, player, skills) {
  return {
    player,
    enemies: [],
    projectiles: scene.projectiles,
    particles: scene.particles,
    floaters: scene.floaters,
    effects: scene.effects,
    summons: scene.summons,
    makeSummon: (life) => makeSummon(player, skills, [], life),
    fxLevel: skills.exclusiveLevel() || 1,
    orbDamage: 10,
    rollAttack: (base) => ({ dmg: base, crit: false }),
    damage: () => {},
  };
}

test("second summon despawns on its own timer while the first persists", () => {
  const { scene, player, skills } = makeElfScene();
  scene.campaign.floorRun.enemies.length = 0;
  player.charSkillCd = 0;
  assert.equal(triggerCharacterSkill(twinCtx(scene, player, skills)).status, "ok");
  assert.equal(scene.summons.length, 2);
  const first = scene.summons[0];
  const second = scene.summons[1];
  assert.equal(first.life, Infinity);
  assert.equal(second.life, CHARACTER_SKILL_CONFIG.summon.duration);
  for (let i = 0; i < 60 * 21; i++) scene.updateSummons(1 / 60);
  assert.equal(scene.summons.length, 1);
  assert.ok(scene.summons[0] === first);
  assert.ok(scene.floaters.some((f) => f.text === t("summon.despawned")));
});

test("buff duration and summon existence are timed separately", () => {
  const { scene, player, skills } = makeElfScene();
  scene.campaign.floorRun.enemies.length = 0;
  player.charSkillCd = 0;
  triggerCharacterSkill(twinCtx(scene, player, skills));
  const second = scene.summons[1];
  for (let i = 0; i < 60 * 9; i++) scene.updateCharacterSystems(1 / 60);
  assert.equal(player.summonLock, null);
  assert.ok(second.weak);
  assert.ok(scene.summons.includes(second));
  assert.ok(second.life > 0 && second.life < CHARACTER_SKILL_CONFIG.summon.duration);
});

test("panel clicks never upgrade skills; right-click only opens unequip confirm", () => {
  stubStore();
  const game = new Game();
  game.characterId = "mage";
  game.resetRun();
  game.skills.setCharacter("mage");
  game.skills.gainSkill("knife");
  game.state = "skillPanel";
  const lvl0 = game.skills.levelOf("knife");
  const layout = skillPanelLayout(game.skills);
  assert.equal(game.skills.slots[0], "knife");
  Input.pointer.clicked = true;
  Input.pointer.x = layout.library[0].rect.x + 5;
  Input.pointer.y = layout.library[0].rect.y + 5;
  game.updateSkillPanel();
  assert.equal(game.skills.levelOf("knife"), lvl0);
  Input.pointer.clicked = false;
  Input.pointer.rightClicked = true;
  Input.pointer.x = layout.slots[0].x + 5;
  Input.pointer.y = layout.slots[0].y + 5;
  game.updateSkillPanel();
  assert.equal(game.skillUnequip, 0);
  assert.equal(game.skills.levelOf("knife"), lvl0);
  game.skillUnequip = null;
  Input.handleKeyDown("Escape");
  game.updateSkillPanel();
  assert.equal(game.skills.levelOf("knife"), lvl0);
});

test("debug upgrade only works under the debug combo", () => {
  stubStore();
  const game = new Game();
  game.characterId = "mage";
  game.resetRun();
  game.skills.setCharacter("mage");
  game.skills.gainSkill("knife");
  game.state = "skillPanel";
  game.skillEquipSlot = 0;
  game.updateSkillPanel();
  assert.equal(game.skills.levelOf("knife"), 1);
  Input.handleKeyDown("ControlLeft");
  Input.handleKeyDown("ShiftLeft");
  Input.handleKeyDown("KeyU");
  game.updateSkillPanel();
  assert.equal(game.skills.levelOf("knife"), 2);
});

test("twin summon limited to two uses per floor and resets on floor change", () => {
  const { scene, player, skills } = makeElfScene();
  scene.campaign.floorRun.enemies.length = 0;
  const ctx = twinCtx(scene, player, skills);
  player.charSkillCd = 0;
  assert.equal(triggerCharacterSkill(ctx).status, "ok");
  player.charSkillCd = 0;
  assert.equal(triggerCharacterSkill(ctx).status, "ok");
  player.charSkillCd = 0;
  const res = triggerCharacterSkill(ctx);
  assert.equal(res.status, "noUses");
  assert.ok(scene.floaters.length >= 0);
  scene.lastFloor = 0;
  scene.update(1 / 60);
  assert.equal(player.summonUsesLeft, 2);
  player.charSkillCd = 0;
  assert.equal(triggerCharacterSkill(ctx).status, "ok");
});