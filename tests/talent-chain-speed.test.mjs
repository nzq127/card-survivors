import test from "node:test";
import assert from "node:assert/strict";
import { SKILL_CONFIG, CHARACTER_SKILL_CONFIG, talentTierFor } from "../src/config.js";
import { skillById } from "../src/data/skills.js";
import { Player } from "../src/entities/player.js";
import { SkillSystem } from "../src/systems/skills.js";
import { triggerCharacterSkill, updateChainQueue, summonContext } from "../src/systems/character.js";
import { updateWeapons } from "../src/systems/combat.js";
import { Game } from "../src/game.js";
import { t } from "../src/data/zh-CN.js";

function mkGame(player, skills, enemies) {
  return {
    player,
    enemies,
    projectiles: [],
    skills,
    effects: [],
    floaters: [],
    particles: [],
    elapsed: 0,
    shake: 0,
    shakeMag: 0,
    hitGlow: 0,
    hitStop: 0,
    fxHitStopCd: 0,
  };
}

test("talent tier thresholds: 1-4 Lv.1, 5-14 Lv.2, 15+ Lv.3", () => {
  assert.equal(talentTierFor(1), 1);
  assert.equal(talentTierFor(4), 1);
  assert.equal(talentTierFor(5), 2);
  assert.equal(talentTierFor(14), 2);
  assert.equal(talentTierFor(15), 3);
  assert.equal(talentTierFor(30), 3);
});

test("mage talent advances at level 5 and 15 with real damage/frequency/count changes", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.setCharacter("mage");
  assert.equal(skills.exclusiveLevel(), 1);
  assert.equal(player.weapons[0].def.params.damage, 12);
  assert.equal(player.weapons[0].def.params.cooldown, 1.0);
  assert.equal(player.weapons[0].def.params.count, 1);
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
});

test("all three characters tier with character level", () => {
  const cases = [
    ["mage", "mageOrb", 12, 17, 24],
    ["warrior", "warriorSlash", 14, 19, 26],
    ["elf", "elfBow", 10, 14, 19],
  ];
  for (const [cid, talentId, d1, d2, d3] of cases) {
    const player = new Player();
    const skills = new SkillSystem(player);
    skills.setCharacter(cid);
    assert.equal(skills.exclusiveLevel(), 1);
    assert.equal(skillById(talentId).levels[0].damage, d1);
    player.level = 5;
    skills.syncTalentLevel();
    assert.equal(skills.exclusiveLevel(), 2);
    assert.equal(skillById(talentId).levels[1].damage, d2);
    player.level = 15;
    skills.syncTalentLevel();
    assert.equal(skills.exclusiveLevel(), 3);
    assert.equal(skillById(talentId).levels[2].damage, d3);
  }
});

test("elf talent tier raises summon bow damage and frequency; mirror level stays 1", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.setCharacter("elf");
  const c1 = summonContext(player, skills);
  assert.equal(c1.dmgBase, 10);
  assert.equal(c1.cooldown, 0.95);
  player.level = 5;
  skills.syncTalentLevel();
  const c2 = summonContext(player, skills);
  assert.ok(c2.dmgBase > c1.dmgBase);
  assert.ok(c2.cooldown < c1.cooldown);
  player.level = 15;
  skills.syncTalentLevel();
  const c3 = summonContext(player, skills);
  assert.equal(c3.dmgBase, 19);
  assert.equal(c3.cooldown, 0.75);
  const mirror = skills.summonMirror([]);
  assert.equal(mirror.talent.level, 1);
});

test("chain lightning generates one effect entity per jump, staggered not instant", () => {
  const player = new Player();
  player.characterId = "mage";
  const skills = new SkillSystem(player);
  skills.setCharacter("mage");
  const mkEnemy = (dx) => ({ alive: true, x: player.x + dx, y: player.y, hp: 300, radius: 14 });
  const enemies = [mkEnemy(60), mkEnemy(90), mkEnemy(120), mkEnemy(150)];
  const effects = [];
  const floaters = [];
  const particles = [];
  const dmgLog = [];
  const ctx = {
    player,
    enemies,
    projectiles: [],
    particles,
    floaters,
    effects,
    summons: [],
    fxLevel: 1,
    orbDamage: 12,
    chainExtra: 0,
    chainCap: 5,
    rollAttack: (base) => ({ dmg: base, crit: false }),
    damage: (e, dmg) => {
      e.hp -= dmg;
      dmgLog.push(e);
    },
  };
  const res = triggerCharacterSkill(ctx);
  assert.equal(res.status, "ok");
  assert.equal(res.targets, 3);
  assert.ok(player.chainQueue);
  const host = { player, enemies, particles, floaters, effects };
  updateChainQueue(host, 0.016);
  assert.equal(player.chainQueue.idx, 1);
  assert.equal(effects.filter((e) => e.kind === "chainSeg").length, 1);
  assert.equal(dmgLog.length, 1);
  for (let i = 0; i < 60; i++) updateChainQueue(host, 0.016);
  assert.equal(player.chainQueue, null);
  assert.equal(effects.filter((e) => e.kind === "chainSeg").length, 3);
  assert.equal(dmgLog.length, 3);
  const segs = effects.filter((e) => e.kind === "chainSeg");
  assert.ok(segs[0].width > segs[1].width && segs[1].width > segs[2].width);
  assert.ok(segs.every((s) => s.kind === "chainSeg" && s.segments > 0));
});

test("rapidCombo levels to 3, raises attack speed, and shortens weapon interval", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.gainSkill("rapidCombo");
  assert.equal(skills.levelOf("rapidCombo"), 1);
  assert.equal(player.skillStats.attackSpeedPct, 12);
  skills.gainSkill("rapidCombo");
  skills.gainSkill("rapidCombo");
  assert.equal(skills.levelOf("rapidCombo"), 3);
  assert.equal(player.skillStats.attackSpeedPct, 36);
  assert.ok(Math.abs(player.stats.atkSpeedMul - 1.36) < 1e-9);

  const enemy = { alive: true, x: 80, y: 0, hp: 500, radius: 14, type: "bug" };
  const baseWeapon = () => ({
    def: { id: "basic", behavior: "projectile", params: { damage: 10, cooldown: 1.0, speed: 500, count: 1, pierce: 1 }, level: 1 },
    timer: 0,
  });

  const p1 = new Player();
  const s1 = new SkillSystem(p1);
  p1.weapons = [baseWeapon()];
  updateWeapons(mkGame(p1, s1, [{ ...enemy, x: p1.x + 80, y: p1.y }]), 0.016);
  const tNoSpeed = p1.weapons[0].timer;

  player.weapons = [baseWeapon()];
  updateWeapons(mkGame(player, skills, [{ ...enemy, x: player.x + 80, y: player.y }]), 0.016);
  const tWithSpeed = player.weapons[0].timer;

  assert.ok(tWithSpeed < tNoSpeed);
  assert.ok(Math.abs(tWithSpeed - tNoSpeed / 1.36) < 1e-6);
});

test("rapidCombo does not change character skill cooldown", () => {
  const mage = new Player();
  const skills = new SkillSystem(mage);
  skills.setCharacter("mage");
  skills.gainSkill("rapidCombo");
  skills.gainSkill("rapidCombo");
  skills.gainSkill("rapidCombo");
  mage.characterId = "mage";
  const enemy = { alive: true, x: mage.x + 50, y: mage.y, hp: 100, radius: 14 };
  const ctx = {
    player: mage,
    enemies: [enemy],
    projectiles: [],
    particles: [],
    floaters: [],
    effects: [],
    summons: [],
    fxLevel: 1,
    orbDamage: 12,
    chainExtra: 0,
    chainCap: 5,
    rollAttack: (base) => ({ dmg: base, crit: false }),
    damage: () => {},
  };
  const res = triggerCharacterSkill(ctx);
  assert.equal(res.status, "ok");
  const cfg = CHARACTER_SKILL_CONFIG.chainLightning;
  assert.ok(Math.abs(mage.charSkillCd - cfg.cooldown * cfg.levelCdMul[0]) < 1e-9);
});

test("rapidCombo is offered in all three role pools", () => {
  for (const cid of ["mage", "warrior", "elf"]) {
    const player = new Player();
    const skills = new SkillSystem(player);
    skills.setCharacter(cid);
    let seen = false;
    for (let i = 0; i < 60; i++) {
      const opts = skills.drawOptions();
      if (opts.includes("rapidCombo")) seen = true;
    }
    assert.ok(seen, cid);
  }
});

test("old save residual talent level clamps to tier with sync notice", () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  try {
    store.set("cs.character", "mage");
    store.set(
      "cs.skillMirror",
      JSON.stringify({ charId: "mage", slots: new Array(SKILL_CONFIG.slotCount).fill(null), levels: { mageOrb: 3 } })
    );
    const game = new Game();
    assert.equal(game.talentSyncNotice, true);
    assert.equal(game.skills.exclusiveLevel(), 1);
    assert.equal(game.skills.levels.mageOrb, 1);
    game.startRun();
    assert.ok(game.floaters.some((f) => f.text === t("skill.talentSynced")));
    assert.equal(game.talentSyncNotice, false);
  } finally {
    delete globalThis.localStorage;
  }
});