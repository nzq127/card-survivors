import test from "node:test";
import assert from "node:assert/strict";
import { BOSS_STATE, DRAGON_CONFIG, DRAGON_ORDER, OBSTACLE_CONFIG } from "../src/config.js";
import { SkillSystem } from "../src/systems/skills.js";
import { Player } from "../src/entities/player.js";
import { DropField } from "../src/dungeon/drops.js";
import { CampaignRun, CAMPAIGN_EVENTS } from "../src/dungeon/campaign.js";
import { DungeonScene } from "../src/dungeon/scene.js";
import { computeBondState } from "../src/dungeon/bonds.js";
import { generateRoom } from "../src/dungeon/room.js";
import { generateObstacles, drawObstacleShape } from "../src/dungeon/obstacles.js";
import { drawDragon, DRAGON_POSES, dragonAnatomy } from "../src/entities/dragon.js";
import { skillGainFloaterSpec, skillEquipPromptBtns } from "../src/ui/skill-ui.js";
import { Input } from "../src/core/input.js";
import { t } from "../src/data/zh-CN.js";

function resetInput() {
  Input.flushFrame();
  Input.pointer.x = 0;
  Input.pointer.y = 0;
  Input.pointer.down = false;
  Input.pointer.clicked = false;
  Input.pointer.rightClicked = false;
}

function makeScene(combatRng = () => 0.5) {
  const player = new Player();
  const skills = new SkillSystem(player);
  const game = { player, kills: 0, skills, shake: 0, shakeMag: 0, hitGlow: 0, hitStop: 0, fxHitStopCd: 0, elapsed: 0, fxUltCd: {} };
  const campaign = new CampaignRun({ rng: () => 0.1, playerHp: 1000000 });
  const scene = new DungeonScene(game, { campaign, combatRng });
  return { scene, game, campaign, player, skills };
}

function makeBossScene() {
  const { scene, game, campaign, player } = makeScene();
  campaign.floorRun = null;
  campaign.state = "boss";
  campaign.round = 1;
  campaign.bossDrops = new DropField();
  const hp = 400;
  campaign.boss = {
    hp,
    maxHp: hp,
    alive: true,
    phase: 1,
    state: "active",
    stunTime: 0,
    stunElapsed: 0,
    dragonId: "ember",
    dmgMul: 1,
    attackCdMul: 1,
    cdMul: 1,
    telegraphMul: 1,
    phase2Hp: hp * 1.1,
  };
  scene.bossEntity = {
    x: player.x + 200,
    y: player.y,
    hp,
    maxHp: hp,
    alive: true,
    radius: 42,
    isBoss: true,
    dragonId: "ember",
    windup: 0,
    windupMax: 0,
    wakeT: 0,
    hitCd: 0,
    speed: 20,
    dmg: 10,
    skillCd: 2.5,
    altSkill: 0,
    dmgMul: 1,
    attackCdMul: 1,
    cdMul: 1,
    telegraphMul: 1,
  };
  player.weapons.length = 0;
  campaign._bossTransition(null, "active");
  return { scene, game, campaign, player };
}

function recordingCtx() {
  const calls = [];
  const ctx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop === "string") {
          return (...args) => {
            calls.push({ prop, args });
          };
        }
        return () => {};
      },
      set(_target, prop, value) {
        calls.push({ prop, args: [value] });
        return true;
      },
    }
  );
  return { ctx, calls };
}

function makeObstacle(type, hp) {
  const def = OBSTACLE_CONFIG.types[type];
  return {
    id: 1,
    type,
    def,
    kind: def.kind,
    x: 100,
    y: 100,
    w: def.w,
    h: def.h,
    hp: hp ?? (def.hp || 0),
    maxHp: def.hp || 0,
    alive: true,
  };
}

test("bug1: library skill upgrades on same-name pickup without being equipped", () => {
  const skills = new SkillSystem(new Player());
  skills.unlock("magnet");
  assert.equal(skills.isEquipped("magnet"), false);
  const res = skills.gainSkill("magnet");
  assert.equal(res.status, "upgradedUnequipped");
  assert.equal(res.level, 2);
  assert.equal(skills.levelOf("magnet"), 2);
  assert.equal(skills.isEquipped("magnet"), false);
  const spec = skillGainFloaterSpec(res);
  assert.equal(spec.text, t("skill.upgradedUnequipped", { name: t("skill.magnet.name"), level: 2 }));
});

test("bug1: scene pickup of library skill opens equip prompt; confirm equips first empty slot", () => {
  resetInput();
  const { scene, skills, player, campaign } = makeScene();
  for (const id of ["knife", "whip", "guardAura", "boots", "vigor"]) skills.gainSkill(id);
  skills.unlock("magnet");
  const fr = campaign.floorRun;
  fr.drops.add({ kind: "skillCard", skillId: "magnet", x: player.x, y: player.y });
  scene.update(1 / 60);
  assert.ok(scene.skillEquipPrompt);
  assert.equal(scene.skillEquipPrompt.skillId, "magnet");
  assert.equal(scene.skillEquipPrompt.slotIndex, 5);
  const btns = skillEquipPromptBtns();
  Input.pointer.x = btns.yes.x + 10;
  Input.pointer.y = btns.yes.y + 10;
  Input.pointer.clicked = true;
  scene.update(1 / 60);
  assert.equal(scene.skillEquipPrompt, null);
  assert.equal(skills.isEquipped("magnet"), true);
  assert.equal(skills.levelOf("magnet"), 2);
  assert.equal(skills.slotIndexOf("magnet"), 5);
});

test("bug1: prompt cancel keeps the upgraded skill in the library only", () => {
  resetInput();
  const { scene, skills, player, campaign } = makeScene();
  for (const id of ["knife", "whip", "guardAura", "boots", "vigor"]) skills.gainSkill(id);
  skills.unlock("magnet");
  const fr = campaign.floorRun;
  fr.drops.add({ kind: "skillCard", skillId: "magnet", x: player.x, y: player.y });
  scene.update(1 / 60);
  assert.ok(scene.skillEquipPrompt);
  const btns = skillEquipPromptBtns();
  Input.pointer.x = btns.no.x + 10;
  Input.pointer.y = btns.no.y + 10;
  Input.pointer.clicked = true;
  scene.update(1 / 60);
  assert.equal(scene.skillEquipPrompt, null);
  assert.equal(skills.isEquipped("magnet"), false);
  assert.equal(skills.isUnlocked("magnet"), true);
  assert.equal(skills.levelOf("magnet"), 2);
});

test("bug2: boss downed for 6s wakes with full second-life hp and synced bar", () => {
  const { scene, game, campaign } = makeBossScene();
  campaign.hitBoss(1e9);
  assert.equal(campaign.boss.state, "stunned");
  assert.equal(campaign.boss.stunTime, BOSS_STATE.stunDuration);
  assert.equal(BOSS_STATE.stunDuration, 6);
  for (let i = 0; i < 354; i++) {
    game.hitStop = 0;
    scene.update(1 / 60);
  }
  assert.equal(campaign.boss.state, "stunned");
  for (let i = 0; i < 10; i++) {
    game.hitStop = 0;
    scene.update(1 / 60);
  }
  assert.equal(campaign.boss.state, "active");
  assert.equal(campaign.boss.hp, campaign.boss.phase2Hp);
  assert.equal(scene.bossEntity.hp, campaign.boss.phase2Hp);
  assert.equal(scene.bossEntity.maxHp, campaign.boss.phase2Hp);
  assert.ok(scene.bossEntity.hp / scene.bossEntity.maxHp > 0.99);
  assert.equal(scene.bossDowned(), false);
  assert.ok(scene.combatTargets().includes(scene.bossEntity));
  campaign.hitBoss(10);
  assert.ok(campaign.boss.hp < campaign.boss.phase2Hp);
});

test("bug2: downed timer keeps running while announcements freeze the world", () => {
  const { scene, game, campaign } = makeBossScene();
  campaign.hitBoss(1e9);
  scene.bossIntro = {
    dragon: DRAGON_CONFIG.ember,
    lines: ["a", "b", "c"],
    index: 0,
    t: 0,
    sweep: 0,
    done: false,
  };
  for (let i = 0; i < 120; i++) {
    game.hitStop = 0;
    scene.update(1 / 60);
  }
  assert.equal(campaign.boss.state, "stunned");
  assert.ok(campaign.boss.stunTime < BOSS_STATE.stunDuration - 1.5);
  scene.bossIntro = null;
  scene.replacePanel = { dropId: 1, equipmentId: "ironSword", field: campaign.bossDrops };
  for (let i = 0; i < 60; i++) {
    game.hitStop = 0;
    scene.update(1 / 60);
  }
  assert.ok(campaign.boss.stunTime < BOSS_STATE.stunDuration - 2.5);
  scene.replacePanel = null;
  for (let i = 0; i < 300; i++) {
    game.hitStop = 0;
    scene.update(1 / 60);
  }
  assert.equal(campaign.boss.state, "active");
  assert.equal(campaign.boss.hp, campaign.boss.phase2Hp);
});

test("bug2: force-wake fallback fires past 1.5x duration with a warning", () => {
  const { campaign } = makeBossScene();
  let forcedWake = null;
  campaign.on(CAMPAIGN_EVENTS.BOSS_WAKE, (p) => {
    if (p && p.forced !== undefined) forcedWake = p;
  });
  const origWarn = console.warn;
  console.warn = () => {};
  try {
    campaign.hitBoss(1e9);
    campaign.boss.stunTime = 5;
    campaign.boss.stunElapsed = BOSS_STATE.stunDuration * BOSS_STATE.forceWakeMul + 0.5;
    const woke = campaign.tickStun(0.1);
    assert.equal(woke, true);
    assert.equal(campaign.boss.state, "active");
    assert.equal(campaign.boss.hp, campaign.boss.phase2Hp);
  } finally {
    console.warn = origWarn;
  }
  assert.ok(forcedWake);
  assert.equal(forcedWake.forced, true);
});

test("bug2: every boss state transition is logged and valid", () => {
  const { campaign } = makeBossScene();
  campaign.hitBoss(1e9);
  campaign.tickStun(999);
  campaign.hitBoss(1e9);
  const seq = campaign.bossStateLog.map((e) => `${e.from}>${e.to}`);
  assert.deepEqual(seq, ["null>active", "active>stunned", "stunned>active", "active>dead"]);
  assert.ok(campaign.bossStateLog.every((e) => e.valid));
});

test("bug3: same-name pieces never trigger tiers while distinct individuals do", () => {
  const two = computeBondState(["dragonHeart", "dragonHeart"]);
  assert.equal(two.dragonkin.count, 1);
  assert.deepEqual(two.dragonkin.activeThresholds, []);
  const diff = computeBondState(["dragonHeart", "dragonScaleArmor"]);
  assert.equal(diff.dragonkin.count, 2);
  assert.equal(diff.dragonkin.activeThresholds.length, 1);
  assert.equal(diff.dragonkin.activeThresholds[0].count, 2);
  const four = computeBondState(["dragonHeart", "dragonHeart", "dragonHeart", "dragonHeart"]);
  assert.equal(four.dragonkin.count, 1);
  assert.deepEqual(four.dragonkin.activeThresholds, []);
});

test("obstacles: themes generate only their listed types with required landmarks", () => {
  const required = {
    grassland: ["deadTree", "rock"],
    skeletonCorridor: ["bonePile", "brokenPillar", "cage"],
    alchemyChamber: ["barrel", "experimentTable", "stonePillar"],
  };
  for (const theme of Object.keys(OBSTACLE_CONFIG.themes)) {
    const cfg = OBSTACLE_CONFIG.themes[theme];
    const allowed = Object.keys(cfg.weights);
    for (const type of allowed) assert.ok(OBSTACLE_CONFIG.types[type], `${theme}:${type}`);
    if (required[theme]) {
      for (const r of required[theme]) assert.ok(cfg.weights[r], `${theme}:${r}`);
    }
    const room = generateRoom({ width: 1600, height: 1200 });
    room.theme = theme;
    const obs = generateObstacles(room, theme, [{ x: room.floor.x + room.floor.w / 2, y: room.floor.y + room.floor.h / 2 }], 4242);
    assert.ok(obs.length > 0, theme);
    for (const o of obs) assert.ok(allowed.includes(o.type), `${theme}:${o.type}`);
  }
});

test("obstacles: every type draws a ground shadow and an outline stroke", () => {
  for (const type of Object.keys(OBSTACLE_CONFIG.types)) {
    const o = makeObstacle(type);
    const { ctx, calls } = recordingCtx();
    drawObstacleShape(ctx, o, 200, 200, 0);
    const props = calls.map((c) => c.prop);
    assert.ok(props.includes("stroke") || props.includes("strokeRect"), `${type}: outline`);
    assert.equal(calls[0].prop, "fillStyle", `${type}: shadow first`);
    assert.equal(calls[0].args[0], "rgba(0,0,0,0.28)", `${type}: shadow color`);
    assert.ok(props.includes("ellipse") || props.includes("fillRect"), `${type}: body shape`);
  }
});

test("obstacles: semi blockers use dashed outlines, blockers stay solid", () => {
  for (const type of Object.keys(OBSTACLE_CONFIG.types)) {
    const def = OBSTACLE_CONFIG.types[type];
    const o = makeObstacle(type);
    const { ctx, calls } = recordingCtx();
    drawObstacleShape(ctx, o, 200, 200, 0);
    const dashed = calls.some((c) => c.prop === "setLineDash" && Array.isArray(c.args[0]) && c.args[0].length === 2);
    if (def.kind === "semi") assert.ok(dashed, `${type}: dashed`);
    else assert.ok(!dashed, `${type}: solid`);
  }
});

test("obstacles: damaged destructibles show cracks and an hp bar", () => {
  const full = makeObstacle("barrel");
  const hurt = makeObstacle("barrel", 1);
  const a = recordingCtx();
  drawObstacleShape(a.ctx, full, 200, 200, 0);
  const b = recordingCtx();
  drawObstacleShape(b.ctx, hurt, 200, 200, 0);
  const barY = 200 - (OBSTACLE_CONFIG.types.barrel.height || 36) - 12;
  const fullBar = a.calls.some((c) => c.prop === "fillRect" && c.args[1] === barY);
  const hurtBar = b.calls.some((c) => c.prop === "fillRect" && c.args[1] === barY);
  assert.ok(!fullBar);
  assert.ok(hurtBar);
  const hurtStrokes = b.calls.filter((c) => c.prop === "stroke").length;
  const fullStrokes = a.calls.filter((c) => c.prop === "stroke").length;
  assert.ok(hurtStrokes > fullStrokes);
});

test("dragons: three distinct western dragons declare wing/head/tail/claw parts", () => {
  for (const id of DRAGON_ORDER) {
    const v = dragonAnatomy(id).visual;
    for (const part of ["torso", "neck", "head", "wings", "tail", "legs", "claws", "spikes"]) {
      assert.ok(v.parts.includes(part), `${id} missing ${part}`);
    }
    assert.ok(["wide", "slender", "torn"].includes(v.wingShape), id);
  }
  const sigs = new Set();
  for (const id of DRAGON_ORDER) {
    const { ctx, calls } = recordingCtx();
    drawDragon(ctx, { dragonId: id, x: 100, y: 100, facing: 0, time: 1, pose: "hover" });
    sigs.add(JSON.stringify(calls));
  }
  assert.equal(sigs.size, 3);
});

test("dragons: every animation pose has a distinct silhouette", () => {
  const sigs = new Set();
  for (const pose of DRAGON_POSES) {
    const { ctx, calls } = recordingCtx();
    drawDragon(ctx, { dragonId: "ember", x: 0, y: 0, facing: 0, time: 1, pose, wakeK: 0.5 });
    sigs.add(JSON.stringify(calls));
  }
  assert.equal(sigs.size, DRAGON_POSES.length);
});