import test from "node:test";
import assert from "node:assert/strict";
import { CHARACTERS, SKILL_CONFIG } from "../src/config.js";
import { SKILLS } from "../src/data/skills.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Player } from "../src/entities/player.js";
import { triggerCharacterSkill } from "../src/systems/character.js";
import { updateWeapons } from "../src/systems/combat.js";
import { skillPanelLayout, routeSkillPanelAction } from "../src/ui/skill-ui.js";
import { Input } from "../src/core/input.js";

function makeSkills(charId) {
  const player = new Player();
  const skills = new SkillSystem(player);
  if (charId) skills.setCharacter(charId);
  return { player, skills };
}

const NORMAL_IDS = SKILLS.filter((s) => !s.exclusive).map((s) => s.id);

test("talent zone is separate from the six normal slots and cannot be unequipped", () => {
  const { skills } = makeSkills("mage");
  assert.equal(skills.talentId, CHARACTERS.mage.exclusiveSkill);
  assert.equal(skills.activeId, CHARACTERS.mage.activeSkill);
  assert.equal(skills.slots.length, SKILL_CONFIG.slotCount);
  assert.ok(skills.slots.every((id) => id === null));
  assert.ok(!skills.slots.includes(skills.talentId));
  assert.equal(playerWeaponsHasTalent(skills), true);
});

function playerWeaponsHasTalent(skills) {
  return skills.player.weapons.some((w) => w.def.id === skills.talentId);
}

test("six full normal slots store new skills into the library without equipping", () => {
  const { skills } = makeSkills("mage");
  for (let i = 0; i < SKILL_CONFIG.slotCount; i++) skills.gainSkill(NORMAL_IDS[i]);
  assert.equal(skills.equippedCount(), SKILL_CONFIG.slotCount);
  const res = skills.gainSkill(NORMAL_IDS[SKILL_CONFIG.slotCount]);
  assert.equal(res.status, "stored");
  assert.ok(skills.isUnlocked(NORMAL_IDS[SKILL_CONFIG.slotCount]));
  assert.equal(skills.equippedCount(), SKILL_CONFIG.slotCount);
});

test("same-name skill refuses upgrades past level 3", () => {
  const { skills } = makeSkills("mage");
  skills.gainSkill(NORMAL_IDS[0]);
  skills.gainSkill(NORMAL_IDS[0]);
  skills.gainSkill(NORMAL_IDS[0]);
  assert.equal(skills.levelOf(NORMAL_IDS[0]), SKILL_CONFIG.maxLevel);
  const res = skills.gainSkill(NORMAL_IDS[0]);
  assert.equal(res.status, "maxed");
});

test("right-click unequip only targets normal slots; active zone releases the skill", () => {
  const { skills } = makeSkills("mage");
  skills.gainSkill(NORMAL_IDS[0]);
  const layout = skillPanelLayout(skills);
  Input.pointer.rightClicked = true;
  Input.pointer.x = layout.slots[0].x + 10;
  Input.pointer.y = layout.slots[0].y + 10;
  assert.deepEqual(routeSkillPanelAction(Input, skills), { type: "unequip", slotIndex: 0 });
  Input.pointer.rightClicked = true;
  Input.pointer.x = layout.activeRect.x + 10;
  Input.pointer.y = layout.activeRect.y + 10;
  assert.deepEqual(routeSkillPanelAction(Input, skills), { type: "active" });
  Input.pointer.rightClicked = true;
  Input.pointer.x = layout.talentRect.x + 10;
  Input.pointer.y = layout.talentRect.y + 10;
  assert.equal(routeSkillPanelAction(Input, skills), null);
  Input.pointer.rightClicked = false;
});

test("active skill rejected while cooling down", () => {
  const { player } = makeSkills("mage");
  player.charSkillCd = 3;
  const ctx = {
    player,
    enemies: [],
    projectiles: [],
    particles: [],
    floaters: [],
    effects: [],
    summons: [],
    makeSummon: () => null,
    fxLevel: 1,
    orbDamage: 10,
    rollAttack: (base) => ({ dmg: base, crit: false }),
    damage: () => {},
  };
  assert.equal(triggerCharacterSkill(ctx).status, "cooldown");
  player.charSkillCd = 0;
  assert.notEqual(triggerCharacterSkill(ctx).status, "cooldown");
});

test("warrior talent generates no projectiles", () => {
  const { player, skills } = makeSkills("warrior");
  const enemy = {
    id: 1,
    x: player.x + 40,
    y: player.y,
    hp: 100,
    maxHp: 100,
    alive: true,
    radius: 14,
    dmg: 5,
    speed: 0,
    kind: "bug",
    affix: null,
  };
  const game = {
    player,
    skills,
    enemies: [enemy],
    projectiles: [],
    particles: [],
    floaters: [],
    effects: [],
    shake: 0,
    shakeMag: 0,
    hitGlow: 0,
    hitStop: 0,
    fxHitStopCd: 0,
    kills: 0,
  };
  for (let i = 0; i < 30; i++) updateWeapons(game, 1 / 60);
  assert.equal(game.projectiles.length, 0);
});

test("character model part sets are mutually different", () => {
  const sets = ["mage", "warrior", "elf"].map((id) => CHARACTERS[id].model.parts);
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      assert.notDeepEqual(sets[i], sets[j]);
      const overlap = sets[i].filter((p) => sets[j].includes(p));
      assert.ok(overlap.length <= 2, `mage/warrior/elf part overlap too large: ${overlap}`);
    }
  }
  for (const set of sets) assert.equal(new Set(set).size, set.length);
});

test("legacy basic-attack-in-slot migrates to talent keeping level", () => {
  const player = new Player();
  const skills = new SkillSystem(player);
  skills.slots[0] = "mageOrb";
  skills.levels["mageOrb"] = 2;
  assert.equal(skills.migrateLegacy(), true);
  assert.equal(skills.talentId, "mageOrb");
  assert.equal(skills.levels["mageOrb"], 2);
  assert.equal(skills.slots[0], null);
  skills.setCharacter("mage");
  assert.equal(skills.talentId, "mageOrb");
  assert.equal(skills.exclusiveLevel(), 2);
  assert.ok(!skills.slots.includes("mageOrb"));
  assert.equal(player.weapons[0].def.id, "mageOrb");
});