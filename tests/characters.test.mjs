import test from "node:test";
import assert from "node:assert/strict";
import {
  CHARACTERS,
  CHARACTER_SKILL_CONFIG,
  STORAGE_CHARACTER_KEY,
  SKILL_CONFIG,
} from "../src/config.js";
import { skillById } from "../src/data/skills.js";
import { t } from "../src/data/zh-CN.js";
import { CampaignRun } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { triggerCharacterSkill, makeSummon, updateChainQueue } from "../src/systems/character.js";
import { computeAttack } from "../src/dungeon/equipment-effects.js";
import { fxLevelOf } from "../src/systems/fx.js";
import { charSelectRects } from "../src/ui/charSelect.js";
import { Input } from "../src/core/input.js";
import { Game } from "../src/game.js";

function stubStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  return store;
}

function makeScene(characterId) {
  const player = new Player();
  const skills = new SkillSystem(player);
  if (characterId) {
    player.characterId = characterId;
    skills.setCharacter(characterId);
  }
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
  const scene = new DungeonScene(game, { campaign });
  scene.room.obstacles = [];
  return { scene, game, campaign, player, skills };
}

function nearEnemies(scene, player, count) {
  const fr = scene.campaign.floorRun;
  const manual = [];
  for (let i = 0; i < count; i++) {
    const e = {
      id: 500 + i,
      x: player.x + 50 + i * 20,
      y: player.y,
      hp: 200,
      maxHp: 200,
      speed: 0,
      dmg: 5,
      kind: "bug",
      affix: null,
      alive: true,
      radius: 14,
    };
    fr.enemies.push(e);
    manual.push(e);
  }
  return manual;
}

test("character selection persists and skips re-pick on restart", () => {
  const store = stubStore();
  let game = new Game();
  assert.equal(game.state, "charSelect");
  assert.equal(game.characterId, null);
  const rect = charSelectRects()[0];
  Input.pointer.x = rect.x + rect.w / 2;
  Input.pointer.y = rect.y + rect.h / 2;
  Input.pointer.clicked = true;
  game.updateCharSelect();
  assert.equal(store.get(STORAGE_CHARACTER_KEY), "mage");
  assert.equal(game.state, "menu");
  assert.equal(game.characterId, "mage");
  assert.equal(game.skills.talentId, CHARACTERS.mage.exclusiveSkill);
  assert.ok(!game.skills.slots.includes(CHARACTERS.mage.exclusiveSkill));
  game = new Game();
  assert.equal(game.state, "menu");
  assert.equal(game.characterId, "mage");
});

test("character stat frame differs per config table", () => {
  const mage = new Player();
  new SkillSystem(mage).setCharacter("mage");
  const warrior = new Player();
  new SkillSystem(warrior).setCharacter("warrior");
  const elf = new Player();
  new SkillSystem(elf).setCharacter("elf");
  assert.ok(warrior.stats.maxHp > mage.stats.maxHp);
  assert.ok(elf.stats.maxHp > mage.stats.maxHp);
  assert.ok(warrior.stats.critChance > mage.stats.critChance);
  assert.ok(elf.stats.speed > warrior.stats.speed);
  for (const p of [mage, warrior, elf]) {
    assert.equal(p.stats.armorSlots, CHARACTERS[p.characterId].stats.armorSlots);
    assert.equal(p.stats.skillSlots, SKILL_CONFIG.slotCount);
  }
});

test("mage chain lightning staggers hits across up to 3 targets and uses crit roll", () => {
  const { scene, player } = makeScene("mage");
  const enemies = nearEnemies(scene, player, 5);
  const ctx = {
    player,
    enemies,
    projectiles: scene.projectiles,
    particles: scene.particles,
    floaters: scene.floaters,
    effects: scene.effects,
    summons: scene.summons,
    makeSummon: () => makeSummon(player),
    fxLevel: 1,
    orbDamage: 12,
    chainExtra: 0,
    chainCap: 5,
    rollAttack: (base) => computeAttack(player, [], base, () => 0),
    damage: (e, dmg, crit, lvl, id) => scene.damageEnemyRecord(e, dmg, crit, lvl, id),
  };
  assert.equal(ctx.rollAttack(10).crit, true);
  const res = triggerCharacterSkill(ctx);
  assert.equal(res.status, "ok");
  assert.equal(res.targets, 3);
  assert.ok(player.chainQueue);
  assert.equal(enemies.filter((e) => e.hp < 200).length, 0);
  const host = scene.skillHost();
  for (let i = 0; i < 60; i++) updateChainQueue(host, 1 / 60);
  const hurt = enemies.filter((e) => e.hp < 200);
  assert.equal(hurt.length, 3);
  assert.ok(scene.effects.some((e) => e.kind === "chainSeg"));
  const orb = skillById(CHARACTERS.mage.exclusiveSkill);
  const perHit = 200 - hurt[0].hp;
  assert.ok(perHit > orb.levels[0].damage);
  assert.ok(player.charSkillCd > 0);
  assert.equal(triggerCharacterSkill(ctx).status, "cooldown");
});

test("warrior blood battle converts damage into healing", () => {
  const { scene, player } = makeScene("warrior");
  const enemies = nearEnemies(scene, player, 1);
  player.hp = 40;
  player.bloodBattle = { time: 5 };
  scene.damageEnemyRecord(enemies[0], 40, false);
  assert.equal(player.hp, 50);
  assert.ok(player.bloodBattle.time > 0);
  player.bloodBattle = null;
  player.hp = 40;
  scene.damageEnemyRecord(enemies[0], 40, false);
  assert.equal(player.hp, 40);
});

test("elf summon downs, regenerates and returns; lock and weakness behave", () => {
  const { scene, player } = makeScene("elf");
  assert.equal(scene.summons.length, 1);
  const s = scene.summons[0];
  assert.equal(s.maxHp, player.stats.maxHp);
  const fr = scene.campaign.floorRun;
  const foe = {
    id: 700,
    x: s.x,
    y: s.y,
    hp: 500,
    maxHp: 500,
    speed: 0,
    dmg: 50,
    kind: "bug",
    affix: null,
    alive: true,
    radius: 14,
  };
  fr.enemies.push(foe);
  s.hp = 20;
  s.contactCd = 0;
  scene.updateCharacterSystems(1 / 60);
  assert.equal(s.state, "down");
  assert.equal(s.hp, 0);
  fr.enemies = fr.enemies.filter((e) => e !== foe);
  for (let i = 0; i < 600; i++) scene.updateCharacterSystems(1 / 60);
  assert.equal(s.state, "active");
  assert.equal(s.hp, s.maxHp);
  assert.ok(scene.floaters.some((f) => f.text === t("summon.back")));
  player.summonLock = { time: 3, dmgMul: 1.5 };
  s.hp = s.maxHp;
  s.contactCd = 0;
  scene.updateCharacterSystems(1 / 60);
  assert.equal(s.hp, s.maxHp);
  for (let i = 0; i < 240; i++) scene.updateCharacterSystems(1 / 60);
  assert.equal(player.summonLock, null);
  assert.ok(s.weak);
  assert.equal(s.weak.dmgMul, CHARACTER_SKILL_CONFIG.twinSummon.weakness.dmgMul);
  for (let i = 0; i < 400; i++) scene.updateCharacterSystems(1 / 60);
  assert.equal(s.weak, null);
  assert.ok(scene.floaters.some((f) => f.text === t("summon.weakEnd")));
});

test("talent skill cannot be unequipped, picked up, or overridden", () => {
  const { skills } = makeScene("mage");
  const ex = skills.talentId;
  assert.ok(!skills.slots.includes(ex));
  assert.equal(skills.gainSkill(ex).status, "locked");
  assert.equal(skills.unequip(1).status, "missing");
  for (let i = 0; i < 30; i++) {
    const opts = skills.drawOptions();
    assert.ok(!opts.includes(ex));
    for (const id of opts) assert.ok(!skillById(id).exclusive);
  }
  assert.equal(skills.talentId, ex);
  assert.ok(skills.slots.every((id) => id !== ex));
});

test("exclusive skill levels track character level tiers and stats really change", () => {
  const { player, skills } = makeScene("mage");
  assert.equal(skills.exclusiveLevel(), 1);
  assert.equal(player.weapons[0].def.params.damage, 12);
  player.level = 4;
  skills.syncTalentLevel();
  assert.equal(skills.exclusiveLevel(), 1);
  player.level = 5;
  skills.syncTalentLevel();
  assert.equal(skills.exclusiveLevel(), 2);
  assert.equal(player.weapons[0].def.params.damage, 17);
  assert.equal(player.weapons[0].def.params.cooldown, 0.9);
  player.level = 14;
  skills.syncTalentLevel();
  assert.equal(skills.exclusiveLevel(), 2);
  player.level = 15;
  skills.syncTalentLevel();
  assert.equal(skills.exclusiveLevel(), 3);
  assert.equal(player.weapons[0].def.params.damage, 24);
  assert.equal(player.weapons[0].def.params.count, 2);
  assert.equal(fxLevelOf(player.weapons[0].def), 3);
  assert.equal(skills.levelUpExclusive(1), null);
  const warrior = makeScene("warrior");
  assert.equal(warrior.player.weapons[0].def.behavior, "arc");
  assert.equal(warrior.player.weapons.some((w) => w.def.behavior === "projectile"), false);
});