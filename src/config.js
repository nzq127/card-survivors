export const VIEW_W = 1280;
export const VIEW_H = 720;

export const PLAYER = {
  radius: 16,
  speed: 220,
  maxHp: 100,
  magnet: 90,
  invulnTime: 0.6,
};

export const HP_FEEDBACK = { flashTime: 0.15, trailTime: 0.4, warnRatio: 0.3 };

export const HIT_FEEDBACK = { shakeTime: 0.18, shakeMag: 6, glowTime: 0.22 };

export const HIT_COLORS = { hurt: "#ff5252" };

export const FX_CONFIG = {
  enabled: true,
  quality: "high",
  autoDegrade: true,
  degradeFps: 30,
  particleScale: { high: 1, low: 0.5 },
  effectsCap: { high: 600, low: 300 },
  shakeEnabled: { high: true, low: false },
  shakeTime: 0.15,
  hitStopMax: 0.07,
  hitStopCooldown: 0.45,
  ultimateCooldown: 2.0,
  crit: { flashParticles: 8, flashColor: "#fff59d", floaterScale: 1.45 },
  tiers: {
    1: { particles: 5, muzzle: 3, sparkRadius: 24, life: 0.35, glow: "#ffd166", sizeScale: 1, floaterScale: 1, shake: 0, hitStop: 0, burst: 0, trail: 0, trailLen: 0, trailWidth: 0, slashWidth: 6, slashLife: 0.18, slashColor: "#ffffff", pulseLife: 0 },
    2: { particles: 12, muzzle: 6, sparkRadius: 40, life: 0.5, glow: "#ffb300", sizeScale: 1.5, floaterScale: 1.1, shake: 0, hitStop: 0, burst: 0, trail: 1, trailLen: 0.07, trailWidth: 1.2, slashWidth: 9, slashLife: 0.24, slashColor: "#ffe082", pulseLife: 0.3 },
    3: { particles: 24, muzzle: 10, sparkRadius: 64, life: 0.75, glow: "#ff7043", sizeScale: 2.2, floaterScale: 1.25, shake: 4, hitStop: 0.05, burst: 16, trail: 2, trailLen: 0.1, trailWidth: 1.6, slashWidth: 14, slashLife: 0.34, slashColor: "#ffab40", pulseLife: 0.45 },
    boss: { particles: 32, muzzle: 12, sparkRadius: 84, life: 0.9, glow: "#ce93d8", sizeScale: 2.8, floaterScale: 1.4, shake: 6, hitStop: 0.07, burst: 22, trail: 2, trailLen: 0.12, trailWidth: 1.8, slashWidth: 16, slashLife: 0.38, slashColor: "#f48fb1", pulseLife: 0.5 },
  },
};

export const SKILL_CONFIG = { slotCount: 6, maxLevel: 3 };

export const SKILL_DROP_CONFIG = { chance: 0.07 };

export const BASIC_WEAPON = { id: "basic", behavior: "projectile", params: { damage: 8, cooldown: 1.1, speed: 500, count: 1, pierce: 1 } };

export const XP = { base: 6, growth: 1.15 };
export function xpNeed(level) {
  return Math.round(XP.base * Math.pow(XP.growth, level - 1));
}

export const SPAWN = {
  ringRadius: 820,
  baseInterval: 1.5,
  minInterval: 0.28,
  intervalDecay: 0.0035,
  maxEnemies: 350,
};

export const BOSS_TIMES = [300, 600, 900];

export const ENEMY_TYPES = {
  crawler: { hp: 20, speed: 70, dmg: 8, radius: 14, color: "#8bc34a", xp: 1 },
  runner: { hp: 12, speed: 135, dmg: 6, radius: 11, color: "#ffca28", xp: 1 },
  brute: { hp: 70, speed: 45, dmg: 16, radius: 22, color: "#e53935", xp: 3 },
  boss: { hp: 650, speed: 58, dmg: 25, radius: 42, color: "#ab47bc", xp: 20 },
};

export const THEME_MONSTERS = {
  grassland: {
    bug: {
      nameKey: "enemy.bug.name", behavior: "charge", hp: 22, speed: 78, dmg: 8, radius: 13, xp: 1, sway: 1,
      charge: { triggerRange: 300, cooldown: 2.4, duration: 0.55, speedMul: 2.2 },
      art: { body: "#7cb342", belly: "#aed581", accent: "#33691e", anim: 9 },
    },
    butterfly: {
      nameKey: "enemy.butterfly.name", behavior: "ranged", hp: 14, speed: 85, dmg: 6, radius: 12, xp: 2, hover: true,
      ranged: { cooldown: 2.0, projectileSpeed: 230, damage: 5, radius: 5, color: "#f48fb1", shape: "powder", keepDistance: 200, range: 520 },
      art: { body: "#f48fb1", wing: "#ce93d8", accent: "#ffffff", anim: 14 },
    },
  },
  skeletonCorridor: {
    skeleton: {
      nameKey: "enemy.skeleton.name", behavior: "melee", hp: 24, speed: 70, dmg: 9, radius: 14, xp: 1,
      art: { body: "#eceff1", accent: "#90a4ae", anim: 6 },
    },
    archer: {
      nameKey: "enemy.archer.name", behavior: "ranged", hp: 16, speed: 60, dmg: 7, radius: 13, xp: 2,
      ranged: { cooldown: 2.2, projectileSpeed: 280, damage: 6, radius: 4, color: "#d7ccc8", shape: "arrow", keepDistance: 230, range: 560 },
      art: { body: "#eceff1", accent: "#8d6e63", anim: 6 },
    },
  },
  alchemyChamber: {
    slime: {
      nameKey: "enemy.slime.name", behavior: "melee", hp: 26, speed: 55, dmg: 8, radius: 15, xp: 1,
      art: { body: "#66bb6a", belly: "#a5d6a7", accent: "#2e7d32", anim: 5 },
    },
    alchemist: {
      nameKey: "enemy.alchemist.name", behavior: "ranged", hp: 15, speed: 58, dmg: 7, radius: 13, xp: 2,
      ranged: { cooldown: 2.4, projectileSpeed: 210, damage: 5, radius: 6, color: "#9ccc65", shape: "potion", keepDistance: 240, range: 540, poison: { radius: 42, dps: 3, life: 4 } },
      art: { body: "#7e57c2", accent: "#9ccc65", anim: 7 },
    },
  },
  treasureVault: {
    gargoyle: {
      nameKey: "enemy.gargoyle.name", behavior: "charge", hp: 40, speed: 60, dmg: 12, radius: 17, xp: 3,
      charge: { triggerRange: 320, cooldown: 2.6, duration: 0.6, speedMul: 2.4 },
      art: { body: "#78909c", accent: "#b0bec5", anim: 4 },
    },
    curseMage: {
      nameKey: "enemy.curseMage.name", behavior: "ranged", hp: 18, speed: 55, dmg: 8, radius: 13, xp: 3,
      ranged: { cooldown: 2.6, projectileSpeed: 200, damage: 7, radius: 6, color: "#ba68c8", shape: "homing", keepDistance: 260, range: 600, homing: { turn: 3.2 } },
      art: { body: "#4a148c", accent: "#ba68c8", anim: 8 },
    },
  },
};

export function monsterDef(kind) {
  for (const theme of Object.values(THEME_MONSTERS)) {
    if (theme[kind]) return theme[kind];
  }
  return null;
}

export const PLAYER_ART = {
  headR: 7, headColor: "#ffcc80", headHi: "#ffe0b2",
  bodyColor: "#42a5f5", bodyHi: "#90caf9", bodyW: 12, bodyH: 12,
  armColor: "#ffcc80", armW: 4, armH: 9,
  legColor: "#1e88e5", legW: 4, legH: 10,
  weaponColor: "#cfd8dc", weaponHi: "#ffffff", weaponLen: 14,
  shadowR: 13, walkSpeed: 11, attackTime: 0.28,
};

export const BOSS_MINION_COUNT = 4;

export const DRAGON_ORDER = ["ember", "frost", "shadow"];

export const DRAGON_CONFIG = {
  ember: {
    nameKey: "dragon.ember.name",
    mechanic: "fireRain",
    colors: { body: "#e64a19", accent: "#ff8a65", telegraph: "#ff7043" },
    visual: {
      build: "sturdy",
      bodyLen: 74,
      wingSpan: 170,
      scale: 1.5,
      extras: "sparks",
      wingShape: "wide",
      bodyWidth: 0.46,
      neckLen: 0.85,
      tailLen: 1.5,
      wingFingers: 3,
      hornLen: 0.55,
      snoutLen: 0.55,
      spikeCount: 7,
      clawLen: 0.18,
      parts: ["torso", "neck", "head", "wings", "tail", "legs", "claws", "spikes"],
    },
    stun: { duration: 6 },
    phase2: { hpMul: 1.1, dmgMul: 1.4, attackCdMul: 0.7, cdMul: 0.7, telegraphMul: 0.85 },
    skills: {
      fireRain: {
        cooldown: 7,
        telegraph: 1.4,
        marks: 5,
        markRadius: 70,
        damageMul: 1.2,
        burn: { radius: 60, dps: 5, life: 4 },
      },
    },
  },
  frost: {
    nameKey: "dragon.frost.name",
    mechanic: "iceRingLightning",
    colors: { body: "#4fc3f7", accent: "#e1f5fe", telegraph: "#81d4fa" },
    visual: {
      build: "slender",
      bodyLen: 88,
      wingSpan: 150,
      scale: 1.45,
      extras: "frost",
      wingShape: "slender",
      bodyWidth: 0.36,
      neckLen: 1.1,
      tailLen: 1.8,
      wingFingers: 4,
      hornLen: 0.4,
      snoutLen: 0.62,
      spikeCount: 6,
      clawLen: 0.15,
      parts: ["torso", "neck", "head", "wings", "tail", "legs", "claws", "spikes"],
    },
    stun: { duration: 6 },
    phase2: { hpMul: 1.1, dmgMul: 1.35, attackCdMul: 0.72, cdMul: 0.72, telegraphMul: 0.85 },
    skills: {
      iceRing: { cooldown: 8, telegraph: 2.2, startRadius: 700, safeRadius: 150, damage: 18 },
      lightning: { cooldown: 5, telegraph: 1.2, track: 2.2, radius: 60, damageMul: 1.1 },
    },
  },
  shadow: {
    nameKey: "dragon.shadow.name",
    mechanic: "shadowBurstPhantom",
    colors: { body: "#7b1fa2", accent: "#ce93d8", telegraph: "#ba68c8" },
    visual: {
      build: "giant",
      bodyLen: 100,
      wingSpan: 200,
      scale: 1.7,
      extras: "shadow",
      wingShape: "torn",
      bodyWidth: 0.5,
      neckLen: 0.9,
      tailLen: 1.7,
      wingFingers: 4,
      hornLen: 0.68,
      snoutLen: 0.5,
      spikeCount: 9,
      clawLen: 0.22,
      parts: ["torso", "neck", "head", "wings", "tail", "legs", "claws", "spikes"],
    },
    stun: { duration: 6 },
    phase2: { hpMul: 1.1, dmgMul: 1.5, attackCdMul: 0.65, cdMul: 0.7, telegraphMul: 0.8 },
    skills: {
      shadowBurst: { cooldown: 7.5, telegraph: 1.6, radius: 190, damageMul: 1.4 },
      phantoms: { cooldown: 9, count: 2, life: 6, hpMul: 0.35, dmgMul: 0.5 },
    },
  },
};

export function dragonForRound(round) {
  return DRAGON_CONFIG[DRAGON_ORDER[(Math.max(1, Math.round(round)) - 1) % DRAGON_ORDER.length]];
}

export const TELEGRAPH_FLOOR = 1.2;

export const DRAGON_ROUND_CONFIG = {
  1: { rateMul: 1.0, densityMul: 1.0, telegraphMul: 1.0 },
  2: { rateMul: 1.2, densityMul: 1.25, telegraphMul: 0.92 },
  3: { rateMul: 1.45, densityMul: 1.5, telegraphMul: 0.85 },
};

export function dragonRoundConfig(round) {
  const r = Math.min(3, Math.max(1, Math.round(round || 1)));
  return DRAGON_ROUND_CONFIG[r];
}

export const PHASE2_ROUND_CONFIG = {
  dmgBonus: [0.3, 0.45, 0.6],
  attackCdMul: [0.75, 0.62, 0.5],
  cdMul: [0.75, 0.65, 0.55],
};

export function phase2RoundConfig(round) {
  const i = Math.min(2, Math.max(0, Math.round(round || 1) - 1));
  return {
    dmgMul: 1 + PHASE2_ROUND_CONFIG.dmgBonus[i],
    attackCdMul: PHASE2_ROUND_CONFIG.attackCdMul[i],
    cdMul: PHASE2_ROUND_CONFIG.cdMul[i],
  };
}

export const PHASE_SKILL_THRESHOLDS = [0.5, 0.25];

export const DRAGON_PHASE_SKILL = {
  ember: { nameKey: "dragon.ember.phaseSkill", telegraph: 1.5, damageMul: 1.1 },
  frost: { nameKey: "dragon.frost.phaseSkill", telegraph: 1.6, damageMul: 1.0, slowFactor: 0.5, slowTime: 1.5 },
  shadow: { nameKey: "dragon.shadow.phaseSkill", telegraph: 1.5, damageMul: 1.2 },
};

export const BOSS_ASSIST_CONFIG = {
  1: { minions: 4, giants: 0, giantStatMul: null },
  2: { minions: 5, giants: 1, giantStatMul: { hp: 2.2, dmg: 1.8, speed: 1.1 } },
  3: { minions: 6, giants: 2, giantStatMul: { hp: 3.0, dmg: 2.6, speed: 1.2 } },
};

export function bossAssistConfig(round) {
  const r = Math.min(3, Math.max(1, Math.round(round || 1)));
  return BOSS_ASSIST_CONFIG[r];
}

export const BOSS_STATE = {
  stunDuration: 6,
  forceWakeMul: 1.5,
};

export const COMBAT_CONFIG = {
  combatWindow: 4,
  hintCd: 1.6,
};

export const TALENT_TIERS = [1, 5, 15];

export const ATTACK_SPEED_CONFIG = {
  stackMode: "multiplicative",
};

export function talentTierFor(level) {
  let tier = 1;
  for (let i = 0; i < TALENT_TIERS.length; i++) {
    if ((level ?? 1) >= TALENT_TIERS[i]) tier = i + 1;
  }
  return tier;
}

export const BOSS_INTRO_CONFIG = {
  perLine: 1.8,
  dimAlpha: 0.55,
  sweepSpeed: 900,
  fontSize: 34,
  y: 302,
};

export const FLOOR_ENEMY_CONFIG = {
  unlockBehavior: { melee: 1, charge: 1, ranged: 3 },
  eliteUnlockFloor: 3,
  floors: {
    1: { hpMul: 1.0, dmgMul: 1.0, speedMul: 1.0, xpMul: 1.0 },
    2: { hpMul: 1.3, dmgMul: 1.15, speedMul: 1.06, xpMul: 1.25 },
    3: { hpMul: 1.6, dmgMul: 1.3, speedMul: 1.12, xpMul: 1.5 },
    4: { hpMul: 1.9, dmgMul: 1.5, speedMul: 1.18, xpMul: 1.8 },
    5: { hpMul: 2.2, dmgMul: 1.7, speedMul: 1.24, xpMul: 2.15 },
    6: { hpMul: 2.5, dmgMul: 1.85, speedMul: 1.3, xpMul: 2.5 },
    7: { hpMul: 2.8, dmgMul: 2.05, speedMul: 1.36, xpMul: 2.85 },
    8: { hpMul: 3.1, dmgMul: 2.25, speedMul: 1.42, xpMul: 3.2 },
    9: { hpMul: 3.4, dmgMul: 2.45, speedMul: 1.48, xpMul: 3.55 },
    10: { hpMul: 3.7, dmgMul: 2.65, speedMul: 1.54, xpMul: 3.9 },
    11: { hpMul: 4.0, dmgMul: 2.85, speedMul: 1.6, xpMul: 4.25 },
    12: { hpMul: 4.3, dmgMul: 3.05, speedMul: 1.66, xpMul: 4.6 },
    13: { hpMul: 4.6, dmgMul: 3.25, speedMul: 1.72, xpMul: 4.95 },
    14: { hpMul: 4.9, dmgMul: 3.45, speedMul: 1.78, xpMul: 5.3 },
    15: { hpMul: 5.2, dmgMul: 3.65, speedMul: 1.84, xpMul: 5.65 },
    boss: { hpMul: 2.6, dmgMul: 1.9, speedMul: 1.3, xpMul: 2.5 },
  },
};

export const RARITY_COLORS = { common: "#9aa5b1", rare: "#4f8ef7", epic: "#b45cf0" };

export const DROP_CONFIG = {
  dropChance: 0.53,
  typeWeights: { gem: 45, equipment: 8 },
  maxDropsOnMap: 120,
  equipmentSlotCap: 6,
  pickupRadius: 40,
};

export const GROUND_FILTER_OPTIONS = ["all", "rare", "epic"];
export const GROUND_FILTER_DEFAULT = "all";
export const GROUND_FILTER_RANK = { common: 0, rare: 1, epic: 2, legendary: 3 };

export function groundFilterRank(threshold) {
  if (threshold === "rare") return 1;
  if (threshold === "epic") return 2;
  return 0;
}

export const ROOM_CONFIG = {
  cell: 60,
  normal: { w: 34, h: 20 },
  boss: { w: 44, h: 28 },
};

export const ENEMY_RADIUS = 14;

export const WAVE_SEGMENTS = [
  { from: 1, to: 5, waves: 3 },
  { from: 6, to: 10, waves: 5 },
  { from: 11, to: 15, waves: 5 },
];

export function wavesForFloor(floor) {
  for (const s of WAVE_SEGMENTS) {
    if (floor >= s.from && floor <= s.to) return s.waves;
  }
  return WAVE_SEGMENTS[WAVE_SEGMENTS.length - 1].waves;
}

export const GIANT_CONFIG = {
  count: 3,
  sizeMin: 2,
  sizeMax: 2.5,
  equipmentWeightMul: 3,
  dropBonus: 0.15,
  segments: [
    { from: 1, to: 5, hpMul: 2.2, dmgMul: 1.8, speedMul: 1.1, cooldownMul: 1, affixCount: 1 },
    { from: 6, to: 10, hpMul: 2.6, dmgMul: 2.2, speedMul: 1.15, cooldownMul: 0.85, affixCount: 1 },
    { from: 11, to: 15, hpMul: 3, dmgMul: 2.6, speedMul: 1.2, cooldownMul: 0.7, affixCount: 2 },
  ],
  skills: {
    chargeSmash: { windup: 0.6, cooldown: 4, knockback: 240, knockbackCap: 240, color: "#ff8a65" },
    slamJump: { windup: 0.8, cooldown: 5, radius: 130, color: "#ffb300" },
    summonMinions: { windup: 0.7, cooldown: 6, count: 2, color: "#81c784" },
    shieldBody: { windup: 0.5, cooldown: 8, duration: 3, color: "#90caf9" },
    poisonGround: { windup: 0.6, cooldown: 7, radius: 95, dps: 6, duration: 4, color: "#aed581" },
  },
  skillByKind: {
    bug: "chargeSmash",
    butterfly: "poisonGround",
    skeleton: "slamJump",
    archer: "summonMinions",
    slime: "shieldBody",
    alchemist: "poisonGround",
    gargoyle: "chargeSmash",
    curseMage: "summonMinions",
  },
};

export function giantSegmentForFloor(floor) {
  for (const s of GIANT_CONFIG.segments) {
    if (floor >= s.from && floor <= s.to) return s;
  }
  return GIANT_CONFIG.segments[GIANT_CONFIG.segments.length - 1];
}

export const FLOOR_CONFIG = {
  totalFloors: 5,
  wavesPerFloor: 3,
  enemyBaseHp: 20,
  enemyBaseSpeed: 70,
  enemyBaseDmg: 8,
  gemValue: 1,
  enemyCountPerWave: (f) => 4 + 2 * (f - 1),
  hpMul: (f) => 1 + 0.3 * (f - 1),
  speedMul: (f) => 1 + 0.06 * (f - 1),
};

export const ELITE_AFFIXES = {
  swift: { nameKey: "enemy.affix.swift.name", speedMul: 1.25 },
  tank: { nameKey: "enemy.affix.tank.name", hpMul: 1.5 },
  fierce: { nameKey: "enemy.affix.fierce.name", dmgMul: 1.4 },
  shield: { nameKey: "enemy.affix.shield.name", damageReduce: 0.35 },
  split: { nameKey: "enemy.affix.split.name", splitCount: 2, splitHpMul: 0.4, splitSpeedMul: 1.2, splitType: "bug" },
  burn: { nameKey: "enemy.affix.burn.name", burnDps: 4, burnTime: 3 },
};

export const BRANCH_CONFIG = {
  minCount: 2,
  maxCount: 3,
  entrance: { w: 90, h: 60, gap: 24 },
  templates: [
    {
      id: "skeletonCorridor",
      composition: { close: 0.7, ranged: 0.3 },
      eliteAffixes: ["swift", "fierce"],
      affixChance: 0.15,
      dropBias: { equipment: 0 },
      statMul: { hp: 1, speed: 1 },
    },
    {
      id: "alchemyChamber",
      composition: { close: 0.3, ranged: 0.7 },
      eliteAffixes: ["swift", "burn"],
      affixChance: 0.25,
      dropBias: { equipment: 0 },
      statMul: { hp: 1, speed: 1.1 },
    },
    {
      id: "treasureVault",
      composition: { close: 0.6, ranged: 0.4 },
      eliteAffixes: ["tank", "shield", "split"],
      affixChance: 0.4,
      dropBias: { equipment: 0.3 },
      statMul: { hp: 1.3, speed: 1 },
    },
  ],
};

export const BOSS_CONFIG = {
  baseHp: 400,
  hpMulPerRound: 0.5,
  dropCount: 1,
};

export const BOSS_SKILL_DROPS = {
  ember: "dragonFlame",
  frost: "dragonScale",
};

export function bossSkillDropForRound(round) {
  const dragonId = DRAGON_ORDER[(Math.max(1, Math.round(round)) - 1) % DRAGON_ORDER.length];
  return BOSS_SKILL_DROPS[dragonId] || null;
}

export const BOSS_SKILL_DROPS_ORDER = ["ember", "frost"];

export const ROUND_CONFIG = {
  hpMulPerRound: 0.25,
  dmgMulPerRound: 0.15,
  speedMulPerRound: 0.1,
  countMulPerRound: 0.15,
};

export function roundDifficulty(round) {
  return {
    hpMul: 1 + ROUND_CONFIG.hpMulPerRound * (round - 1),
    dmgMul: 1 + ROUND_CONFIG.dmgMulPerRound * (round - 1),
    speedMul: 1 + ROUND_CONFIG.speedMulPerRound * (round - 1),
    countMul: 1 + ROUND_CONFIG.countMulPerRound * (round - 1),
  };
}

export const EQUIP_QUALITY = {
  common: { color: "#9aa5b1", weight: 50 },
  rare: { color: "#4f8ef7", weight: 28 },
  epic: { color: "#b45cf0", weight: 18 },
  legendary: { color: "#ffb300", weight: 4 },
};

export const ENEMY_FX = {
  windup: {
    melee: 0.35,
    charge: 0.3,
    ranged: 0.25,
    boss: 0.5,
    reachBonus: 16,
    strikeGrace: 8,
    whiffCd: 0.45,
  },
  telegraph: {
    meleeColor: "#ff8a65",
    eliteColor: "#ffd54f",
    bossColor: "#e1bee7",
    muzzleColor: "#4fc3f7",
    arcWidth: 5,
  },
  hit: {
    sparks: 8,
    color: "#ff5252",
    eliteBurst: 14,
    eliteColor: "#ffd54f",
    bossBurst: 22,
    bossColor: "#e1bee7",
    shake: { time: 0.16, mag: 5 },
  },
  ranged: {
    muzzleTime: 0.18,
    muzzleSparks: 5,
  },
  elite: {
    telegraphMul: 1.4,
    projectileMul: 1.35,
    projectileColor: "#ffd54f",
  },
  boss: {
    telegraphMul: 1.8,
  },
};

export const OBSTACLE_CONFIG = {
  cell: 24,
  avoidRadius: 26,
  maxIsolatedCells: 30,
  genAttempts: 6,
  semiSlow: 0.55,
  themes: {
    grassland: { count: [6, 9], weights: { deadTree: 3, rock: 3, shrub: 2, pond: 1 } },
    skeletonCorridor: { count: [6, 9], weights: { bonePile: 3, brokenPillar: 3, cage: 2 } },
    alchemyChamber: { count: [6, 9], weights: { barrel: 3, experimentTable: 3, stonePillar: 2 } },
    treasureVault: { count: [6, 9], weights: { sarcophagus: 3, goldPile: 2, rock: 1, shrub: 1 } },
    boss: { count: [2, 4], weights: { stonePillar: 2 } },
  },
  types: {
    rock: { kind: "blocking", w: 58, h: 46, height: 26, color: "#78909c", hi: "#b0bec5" },
    deadTree: { kind: "blocking", w: 30, h: 30, height: 42, color: "#6d4c41", hi: "#8d6e63" },
    stonePillar: { kind: "blocking", w: 34, h: 34, height: 50, color: "#90a4ae", hi: "#cfd8dc" },
    pond: { kind: "blocking", w: 78, h: 56, height: 6, color: "#4fc3f7", hi: "#b3e5fc" },
    bonePile: { kind: "semi", w: 46, h: 34, height: 10, color: "#eceff1", hi: "#ffffff" },
    brokenPillar: { kind: "blocking", w: 30, h: 30, height: 20, color: "#78909c", hi: "#a7b6bf" },
    glassJar: { kind: "destructible", hp: 2, w: 30, h: 34, height: 28, color: "#80deea", hi: "#e0f7fa" },
    experimentTable: { kind: "destructible", hp: 3, w: 58, h: 36, height: 22, color: "#8d6e63", hi: "#a1887f" },
    sarcophagus: { kind: "blocking", w: 66, h: 40, height: 24, color: "#607d8b", hi: "#90a4ae" },
    goldPile: { kind: "destructible", hp: 2, w: 46, h: 32, height: 14, color: "#ffb300", hi: "#ffe082" },
    shrub: { kind: "semi", w: 42, h: 30, height: 12, color: "#66bb6a", hi: "#a5d6a7" },
    crate: { kind: "destructible", hp: 2, w: 34, h: 34, height: 24, color: "#a1887f", hi: "#bcaaa4" },
    cage: { kind: "blocking", w: 44, h: 40, height: 36, color: "#6d4c41", hi: "#8d6e63" },
    barrel: { kind: "destructible", hp: 3, w: 36, h: 36, height: 40, color: "#795548", hi: "#a1887f" },
  },
};

export const CHEST_CONFIG = {
  optionCount: 3,
  minRank: 1,
  bossFloor: 5,
  bossMinRank: 2,
  reach: 56,
  optionW: 132,
  optionH: 92,
  optionGap: 24,
  optionY: 78,
};

export const EQUIP_LOG = { enabled: false };

export const BOND_FX = {
  tiers: {
    common: { auraRadius: 30, color: "#9aa5b1", particles: 10, orbit: 4, ringLife: 1.1, shake: 0, flash: 0.12, edge: 0.25, edgeTime: 0.6, announceSize: 22, sfx: "bond", fullScreen: false },
    rare: { auraRadius: 42, color: "#4f8ef7", particles: 18, orbit: 6, ringLife: 1.4, shake: 2, flash: 0.2, edge: 0.4, edgeTime: 0.8, announceSize: 24, sfx: "bond", fullScreen: false },
    epic: { auraRadius: 56, color: "#b45cf0", particles: 28, orbit: 8, ringLife: 1.7, shake: 3, flash: 0.3, edge: 0.55, edgeTime: 1.0, announceSize: 26, sfx: "bondEpic", fullScreen: false },
    legendary: { auraRadius: 72, color: "#ffb300", particles: 40, orbit: 12, ringLife: 2.1, shake: 5, flash: 0.45, edge: 0.75, edgeTime: 1.2, announceSize: 28, sfx: "bondLegend", fullScreen: true },
  },
  break: { particles: 10, ringLife: 0.7, color: "#78909c", sfx: "bondBreak" },
  announceLife: 2.4,
  flashTime: 0.3,
  fullTime: 0.5,
  auraPulse: 3.0,
};

export const DROP_RARITY_BY_FLOOR = {
  1: { common: 50, rare: 28, epic: 18, legendary: 4 },
  2: { common: 47, rare: 28, epic: 20, legendary: 5 },
  3: { common: 40, rare: 32, epic: 22, legendary: 6 },
  4: { common: 34, rare: 33, epic: 26, legendary: 7 },
  5: { common: 24, rare: 30, epic: 32, legendary: 14 },
};

export const DROP_RARITY_BOSS = { common: 0, rare: 0, epic: 65, legendary: 35 };

export const SERIES_TIER_RULES = {
  common: { baseCount: 2 },
  rare: { baseCount: 2 },
  epic: { baseCount: 3 },
  legendary: { baseCount: 4 },
};

export const SERIES = {
  alchemy: {
    tier: "common",
    nameKey: "series.alchemy.name",
    members: ["woodenShield", "ironSword"],
    thresholds: [
      { count: 2, effects: [{ type: "damageReduction", value: 1 }, { type: "flatDamage", value: 1 }] },
    ],
  },
  astral: {
    tier: "rare",
    nameKey: "series.astral.name",
    members: ["swiftBoots", "luckyCharm", "dragonHeart"],
    thresholds: [
      { count: 2, effects: [{ type: "critRate", value: 0.04 }] },
      { count: 3, effects: [{ type: "damagePercent", value: 0.08 }] },
    ],
  },
  dragon: {
    tier: "epic",
    nameKey: "series.dragon.name",
    members: ["dragonShortSword", "dragonChestguard", "dragonEyeRing"],
    thresholds: [
      {
        count: 3,
        effects: [{ type: "damagePercent", value: 0.15 }, { type: "flatDamage", value: 6 }],
      },
    ],
  },
  shadow: {
    tier: "legendary",
    nameKey: "series.shadow.name",
    members: ["shadowFang", "shadowCloak", "voidEdge", "oathBlade"],
    thresholds: [
      {
        count: 4,
        effects: [
          { type: "damagePercent", value: 0.25 },
          { type: "critDamage", value: 0.5 },
          { type: "flatDamage", value: 12 },
        ],
      },
    ],
  },
  dragonkin: {
    tier: "rare",
    nameKey: "series.dragonkin.name",
    topFx: "dragon",
    members: ["dragonHeart", "dragonScaleArmor", "dragonToothBlade", "dragonWingCloak"],
    thresholds: [
      { count: 2, effects: [{ type: "fireRes", value: 0.15 }, { type: "burnReflect", value: 8 }] },
      { count: 3, effects: [{ type: "killFlame", value: 18 }] },
      { count: 4, effects: [{ type: "bossDamagePercent", value: 0.2 }, { type: "bossDamageReduction", value: 0.15 }] },
    ],
  },
  starmoon: {
    tier: "rare",
    nameKey: "series.starmoon.name",
    members: ["starmoonCrown", "starmoonRobe", "moonShadowRing"],
    thresholds: [
      { count: 2, effects: [{ type: "spellPower", value: 0.12 }, { type: "manaRegen", value: 2 }] },
      { count: 3, effects: [{ type: "starMark", value: 5 }, { type: "starBurst", value: 30 }] },
    ],
  },
  warsoul: {
    tier: "common",
    nameKey: "series.warsoul.name",
    members: ["warsoulHelm", "riftHeavyArmor", "boneCrushGauntlets"],
    thresholds: [
      { count: 2, effects: [{ type: "armor", value: 4 }, { type: "lifesteal", value: 0.06 }] },
      { count: 3, effects: [{ type: "counterWave", value: 12 }] },
    ],
  },
  forestsong: {
    tier: "rare",
    nameKey: "series.forestsong.name",
    members: ["forestsongCloak", "vineBracers", "beastBoneNecklace"],
    thresholds: [
      { count: 2, effects: [{ type: "summonDamagePercent", value: 0.15 }, { type: "summonAttackSpeed", value: 0.12 }] },
      { count: 3, effects: [{ type: "summonCount", value: 1 }, { type: "summonAuraShare", value: 1 }] },
    ],
  },
  abyss: {
    tier: "rare",
    nameKey: "series.abyss.name",
    members: ["abyssMask", "eclipseRobe", "voidRing"],
    thresholds: [
      { count: 2, effects: [{ type: "critRate", value: 0.06 }, { type: "critDamage", value: 0.3 }] },
      { count: 3, effects: [{ type: "shadowForm", value: 0.25 }] },
    ],
  },
  holylight: {
    tier: "common",
    nameKey: "series.holylight.name",
    members: ["holylightCrown", "sacredCloak", "redemptionRing"],
    thresholds: [
      { count: 2, effects: [{ type: "hpRegen", value: 2 }, { type: "healReceived", value: 0.15 }] },
      { count: 3, effects: [{ type: "lethalImmunity", value: 1 }] },
    ],
  },
};

export const STORAGE_KEY = "cs.bestTime";

export const STORAGE_CHARACTER_KEY = "cs.character";

export const CHARACTERS = {
  mage: {
    exclusiveSkill: "mageOrb",
    activeSkill: "chainLightning",
    attackType: "projectile",
    color: "#42a5f5",
    stats: { maxHp: 80, dmgMul: 1, crit: 0.1, speed: 220, armorSlots: 6, skillSlots: 6 },
    model: {
      parts: ["pointHat", "robe", "staff", "idleSway", "footShadow", "weaponHighlight"],
      palette: { main: "#5e35b1", dark: "#311b92", accent: "#b388ff", skin: "#ffcc80" },
      anim: { idle: 2.2, attack: 0.28, walk: 11 },
    },
  },
  warrior: {
    exclusiveSkill: "warriorSlash",
    activeSkill: "bloodBattle",
    attackType: "melee",
    color: "#ef5350",
    stats: { maxHp: 140, dmgMul: 1, crit: 0.15, speed: 205, armorSlots: 6, skillSlots: 6 },
    model: {
      parts: ["helm", "pauldrons", "broadTorso", "longBlade", "leanForward", "footShadow", "weaponHighlight"],
      palette: { main: "#8d3b2f", dark: "#4e241d", accent: "#d7ccc8", skin: "#ffcc80" },
      anim: { idle: 1.8, attack: 0.32, walk: 10 },
    },
  },
  elf: {
    exclusiveSkill: "elfBow",
    activeSkill: "twinSummon",
    attackType: "summon",
    color: "#66bb6a",
    stats: { maxHp: 100, dmgMul: 1, crit: 0.12, speed: 235, armorSlots: 6, skillSlots: 6 },
    model: {
      parts: ["pointEars", "cloak", "slimTorso", "bow", "drawBow", "footShadow", "weaponHighlight"],
      palette: { main: "#2e7d32", dark: "#1b5e20", accent: "#a5d6a7", skin: "#ffcc80" },
      anim: { idle: 2.6, attack: 0.26, walk: 12 },
    },
  },
};

export const CHARACTER_ORDER = ["mage", "warrior", "elf"];

export const ROLE_POOL_OF_CHARACTER = { mage: "mage", warrior: "melee", elf: "nature" };

export const ROLE_POOLS = {
  mage: ["arcaneOverload", "frostNova", "manaSiphon", "mirrorImage", "chainAmplify", "annihilationCollapse"],
  melee: ["whirlwindSlash", "shieldCounter", "warCry", "bloodRage", "leapStrike", "unbreakable"],
  nature: ["brambleBind", "vineGrowth", "beastLeader", "moonBlessing", "natureWrath", "windwalker"],
  general: ["boots", "greedy", "lucky", "hunterInstinct", "spareMagazine", "scholarNotes", "rapidCombo"],
  boss: ["dragonFlame", "dragonScale", "dragonStep"],
};

export const POOL_SYNERGY = {
  mage: {
    nameKey: "synergy.mage",
    tiers: [
      { count: 2, effects: [{ type: "dmgPct", value: 8 }] },
      { count: 4, effects: [{ type: "dmgPct", value: 15 }, { type: "critRate", value: 0.05 }] },
    ],
  },
  melee: {
    nameKey: "synergy.melee",
    tiers: [
      { count: 2, effects: [{ type: "dmgPct", value: 8 }] },
      { count: 4, effects: [{ type: "dmgPct", value: 15 }, { type: "maxHpFlat", value: 20 }] },
    ],
  },
  nature: {
    nameKey: "synergy.nature",
    tiers: [
      { count: 2, effects: [{ type: "summonDmgPct", value: 10 }] },
      { count: 4, effects: [{ type: "summonDmgPct", value: 20 }, { type: "summonSpeedPct", value: 10 }] },
    ],
  },
};

export const CHARACTER_SKILL_CONFIG = {
    chainLightning: {
      cooldown: 6,
      radius: 280,
      chainCount: 3,
      chainCap: 5,
    damageMul: 2.4,
    arcLife: 0.4,
    color: "#81d4fa",
    levelMul: [1, 1.2, 1.45],
    levelCdMul: [1, 0.9, 0.8],
    chainFx: {
      jumpDelay: 0.085,
      segments: 7,
      jitter: 13,
      decay: 0.8,
      segLife: 0.3,
      trailLife: 0.22,
      burstRadius: 26,
    },
  },
  bloodBattle: {
    cooldown: 12,
    duration: 6,
    lifesteal: 0.25,
    levelMul: [1, 1.2, 1.4],
    levelCdMul: [1, 0.9, 0.8],
  },
  twinSummon: {
    cooldown: 16,
    duration: 8,
    dmgMul: 1.5,
    levelMul: [1, 1.2, 1.45],
    levelCdMul: [1, 0.9, 0.8],
    weakness: { duration: 5, dmgMul: 0.6, speedMul: 0.65 },
  },
  summon: {
    speed: 210,
    cooldown: 0.95,
    range: 430,
    projectileSpeed: 500,
    radius: 12,
    color: "#a5d6a7",
    downRegen: 12,
    follow: 130,
    hitCd: 0.6,
    duration: 20,
  },
};

export const ROOM_EVENT_CONFIG = {
  types: {
    merchant: { weight: 1 },
    altar: { weight: 1, hpPercent: 0.1, speedMul: 1.35, duration: 6 },
    chestMonster: { weight: 1, xpBonus: 40, hp: 70, speed: 52, radius: 17 },
  },
};

export const MERCHANT_SHOP_CONFIG = {
  minItems: 3,
  maxItems: 4,
  minRank: 1,
  priceByQuality: { common: 20, rare: 35, epic: 55, legendary: 80 },
};

export const MONSTER_AFFIX_POOL = {
  chance: 0.16,
  unlockFloor: 2,
  pool: {
    swift: { nameKey: "enemy.funAffix.swift.name", color: "#ffd54f", weight: 3, speedMul: 1.3 },
    shield: { nameKey: "enemy.funAffix.shield.name", color: "#4fc3f7", weight: 2 },
    split: { nameKey: "enemy.funAffix.split.name", color: "#aed581", weight: 2, splitCount: 2, splitHpMul: 0.3, splitSpeedMul: 1.15, splitType: "bug" },
    burn: { nameKey: "enemy.funAffix.burn.name", color: "#ff7043", weight: 2, fireZone: { radius: 46, dps: 5, life: 3.5 } },
    frost: { nameKey: "enemy.funAffix.frost.name", color: "#81d4fa", weight: 3, slowFactor: 0.55, slowDuration: 1.6 },
  },
};

export const COMBO_CONFIG = {
  window: 3,
  thresholds: [
    { count: 10, reward: "speed", speedMul: 1.12, duration: 4 },
    { count: 25, reward: "gold", amount: 25 },
    { count: 50, reward: "bulletTime", duration: 3, enemySpeedMul: 0.5 },
  ],
};

export const ACHIEVEMENT_CONFIG = {
  bondFourCount: 4,
  talentLevel: 15,
};

export const TOUCH_CONFIG = {
  joystickDeadZone: 8,
  joystickRange: 60,
  dragThreshold: 12,
  joystickZone: { xMax: 0.42, yMin: 0.55 },
  hitPad: 6,
  hitMin: 56,
  vibrateMs: 10,
  touchFx: { particleScale: 0.5, effectsCap: 300, shakeScale: 0.5 },
};

export const GOLD_CONFIG = { base: 2, eliteBonus: 3, giantBonus: 8 };

export const CHEST_REROLL_CONFIG = { perFloor: 1 };

export const LIGHT_CONFIG = {
  notify: { maxVisible: 2, queueCap: 5, barLife: 2.6, barW: 360, barH: 24, barY0: 100, barGap: 6 },
  chat: { x: 16, w: 172, lineH: 18, maxLines: 5, padY: 8, iconSize: 30, ambientInterval: 9, noRepeatWindow: 6 },
};

export const DRAGON_TAUNT_CONFIG = { noRepeat: true };

export const FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
