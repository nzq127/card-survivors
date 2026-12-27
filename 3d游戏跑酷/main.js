const canvas = document.getElementById('game-canvas');

const GRAVITY = 30;
const JUMP_VELOCITY = 11;
const LANE_X = [-4, 0, 4];
const LANE_SMOOTHNESS = 10;
const COIN_SPIN = 2.5;
const COIN_SCORE = 10;

const SLIDE_DURATION = 0.6;
const SLIDE_COOLDOWN = 0.8;
const SLIDE_STANDUP = 0.15;
const SLIDE_ENTER = 0.1;
const SLIDE_SPEED_BONUS = 0.15;
const SLIDE_BOX_SCALE = 0.4;
const SLIDE_TILT = 1.05;
const SLIDE_CROUCH_Y = -0.02;
const SLIDE_NUDGE_STEP = 0.5;
const SLIDE_NUDGE_MAX = 1.6;
const SWIPE_THRESHOLD = 40;

const SEGMENT_LENGTH = 20;
const SEGMENT_COUNT = 6;
const GROUND_FRONT_Z = 15;
const PLATFORM_WIDTH = 12;

const BASE_FOV = 60;
const CAMERA_BASE_Y = 3.2;
const CAMERA_BASE_Z = 6.2;
const CAMERA_Y_FOLLOW = 0.4;
const CAMERA_LERP_X = 4.5;
const CAMERA_LERP_Y = 3.5;
const CAMERA_LOOK_Y = 0.9;
const CAMERA_LOOK_AHEAD_Z = -5;
const JUMP_FOV_BONUS = 8;
const LANDING_FOV_KICK = 4;
const FOV_KICK_DECAY = 8;
const FOV_LERP = 6;
const RUN_BOB_HEIGHT = 0.08;
const RUN_BOB_SPEED = 14;
const RUN_BOB_AIR_RETURN = 10;

const SKY_COLOR = 0x0d141d;
const FOG_NEAR = 6;
const AMBIENT_COLOR = 0x2c3a55;
const AMBIENT_INTENSITY = 0.85;
const MOONLIGHT_COLOR = 0xaebfd4;
const MOONLIGHT_INTENSITY = 1.0;
const LIGHT_POOL_RANGE = 5;

const CHASE_LERP = 1.5;
const CHASE_DRIFT = 0.25;
const CHASE_RECOVER_RATE = 0.15;
const BLADE_FLASH_SPEED = 2.2;

const GRAZE_DEPTH_THRESHOLD = 0.45;
const GRAZE_INVULN = 0.8;
const STUMBLE_TIME = 0.5;
const FLASH_TIME = 0.45;
const SHAKE_TIME = 0.4;
const SHAKE_AMPLITUDE = 0.3;
const CLEAN_RUN_RESET = 500;
const DEATH_SLOW_RAMP = 0.6;
const DEATH_SLOW_MIN = 0.25;
const DEATH_LUNGE_TIME = 0.9;
const DEATH_FALL_DELAY = 0.7;
const DEATH_FALL_TIME = 0.8;
const DEATH_FADE_START = 1.8;
const DEATH_FADE_TIME = 0.7;

const BREATHING_TIME = 2.5;
const TAKING_LETTER_TIME = 2.0;
const WALKING_TIME = 2.5;
const INSERTING_TIME = 1.5;
const FREEZE_TIME = 2.2;
const FOG_CLEAR_BONUS = 18;

const LEVEL_CONFIG = {
  targetBase: 800,
  targetStep: 400,
  targetMaxLevel: 8,
  speedStartBase: 10.5,
  speedStartStep: 0.8,
  speedCapBase: 12.5,
  speedCapStep: 1.0,
  doubleChanceBase: 0.35,
  doubleChanceStep: 0.08,
  doubleChanceMax: 0.85,
  jackBaseStart: 4.6,
  jackBaseStep: 0.6,
  jackBaseMin: 1.6,
  chaseCloseOffset: 1.0,
  chaseFarOffset: 1.0,
  fogFarBase: 42,
  fogFarStep: 3,
  fogFarMin: 26,
  fogNightEvery: 3,
  fogNightReduction: 12,
  fogNightFarMin: 18,
  fogNightLampOffRatio: 0.5,
  lampOffBase: 0,
  lampOffStep: 1,
  drunkSwayAmplitude: 1.4,
  drunkSwaySpeed: 1.8,
  catTriggerDistance: 14,
  catDashLerp: 12,
  catSideX: 5.8,
  obstacleUnlocks: [
    { level: 1, types: ['barrel', 'coal'] },
    { level: 3, types: ['cart', 'barrier'] },
    { level: 5, types: ['drunk'] },
    { level: 7, types: ['cat'] }
  ],
  boardUnlockLevel: 2,
  boardChanceLow: 0.2,
  boardChanceStep: 0.15,
  boardChanceHigh: 0.65,
  boardChanceHighFrom: 4,
  chaseCloseMin: 1.2
};

const PARTICLE_GRAVITY = 12;
const COIN_BURST_COUNT = 8;
const COIN_BURST_LIFE = 0.45;
const COIN_BURST_SPREAD = 5;
const DUST_BURST_COUNT = 6;
const DUST_BURST_LIFE = 0.4;
const DUST_BURST_SPREAD = 3.5;

const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY_COLOR);
scene.fog = new THREE.Fog(SKY_COLOR, FOG_NEAR, LEVEL_CONFIG.fogFarBase);

const camera = new THREE.PerspectiveCamera(
  BASE_FOV,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);
camera.position.set(0, CAMERA_BASE_Y, CAMERA_BASE_Z);
camera.lookAt(0, CAMERA_LOOK_Y, CAMERA_LOOK_AHEAD_Z);

const renderer = new THREE.WebGLRenderer({
  canvas: canvas,
  antialias: true
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

let velocityY = 0;
let onGround = true;
let laneIndex = 1;
let scrollDistance = 0;
let bonusScore = 0;
let failing = false;
let caught = false;
let deathTimer = 0;
let deathJackStartZ = LEVEL_CONFIG.jackBaseStart;
let timeScale = 1;
let failureReason = '';
let grazeCount = 0;
let grazeInvulnTimer = 0;
let stumbleTimer = 0;
let flashTimer = 0;
let shakeTimer = 0;
let cleanRunDistance = 0;
let fovKick = 0;
let runBobPhase = 0;
let toastTimer = 0;
let chaseDistance = LEVEL_CONFIG.jackBaseStart;
let chaseTarget = LEVEL_CONFIG.jackBaseStart;
let chasePhase = 0;
let sliding = false;
let slideTimer = 0;
let slideCooldown = 0;
let slideStandupTimer = 0;
let slideEnterTimer = 0;
let slideExitTilt = 0;
let slideExitY = 0;
let slideKeyHeld = false;
let slideReleaseOnKeyup = false;
let slideNudge = 0;
let pointerStartY = 0;
let swipeConsumed = true;
let gameState = 'HOME';
let cutsceneState = 'NONE';
let cutsceneTimer = 0;
let clickPlayed = false;
let walkStartX = 0;
let walkPhase = 0;
let levelNumber = 1;
let levelTarget = LEVEL_CONFIG.targetBase;
let levelStartScroll = 0;
let levelTime = 0;
let lettersCollected = 0;
let levelSpeedStart = LEVEL_CONFIG.speedStartBase;
let levelSpeedCap = LEVEL_CONFIG.speedCapBase;
let jackBaseDistance = LEVEL_CONFIG.jackBaseStart;
let chaseCloseDistance = LEVEL_CONFIG.jackBaseStart - LEVEL_CONFIG.chaseCloseOffset;
let chaseFarDistance = LEVEL_CONFIG.jackBaseStart + LEVEL_CONFIG.chaseFarOffset;
let levelFogFar = LEVEL_CONFIG.fogFarBase;
let audioCtx = null;
let audioStarted = false;
let bgmOscA = null;
let bgmOscB = null;
let bgmGain = null;
let bgmFilter = null;
let masterGain = null;
let droneGain = null;
let heartGain = null;
let ostGain = null;
let ostFilterNode = null;
let tremGain = null;
let chaseBpm = 60;
let nextBeatTime = 0;
let nextNoteTime = 0;
let ostStep = 0;
let heartActive = false;
let ostActive = false;
let warningGain = null;
let warningBase = 659.25;
let warningNextTime = 0;
let noiseBuffer = null;
let nextCueTime = 0;
let sfxMuted = false;
let rainGain = null;
let nextStepTime = 0;
let nextHoofTime = 0;
const liveSfx = [];
const MASTER_BASE_LEVEL = 0.3;
const chaseBusTargets = { drone: -1, heart: -1, ost: -1, trem: -1, warn: -1, rain: -1 };
const OSTINATO_PATTERN = [220.0, 233.08, 220.0, 233.08, 277.18, 233.08, 220.0, 311.13];

const player = new THREE.Group();
const playerBody = new THREE.Group();
player.add(playerBody);
scene.add(player);

const coatMaterial = new THREE.MeshLambertMaterial({ color: 0x1f3a5f });
const skinMaterial = new THREE.MeshLambertMaterial({ color: 0xe8c39e });
const capMaterial = new THREE.MeshLambertMaterial({ color: 0x14243d });
const eyeMaterial = new THREE.MeshLambertMaterial({ color: 0x101826 });
const leatherMaterial = new THREE.MeshLambertMaterial({ color: 0x8a5c33 });
const strapMaterial = new THREE.MeshLambertMaterial({ color: 0x5d4037 });

const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.38, 0.72, 12), coatMaterial);
coat.position.y = -0.14;
coat.castShadow = true;
playerBody.add(coat);

const coatHemGeometry = new THREE.CylinderGeometry(0.4, 0.45, 0.16, 12);
const coatHemMaterial = new THREE.MeshLambertMaterial({ color: 0x182f4d });
const coatHem = new THREE.Mesh(coatHemGeometry, coatHemMaterial);
coatHem.position.y = -0.44;
playerBody.add(coatHem);

const bootGeometry = new THREE.BoxGeometry(0.15, 0.14, 0.26);
const bootMaterial = new THREE.MeshLambertMaterial({ color: 0x14100c });
const bootLeft = new THREE.Mesh(bootGeometry, bootMaterial);
bootLeft.position.set(-0.13, -0.53, 0.04);
playerBody.add(bootLeft);
const bootRight = new THREE.Mesh(bootGeometry, bootMaterial);
bootRight.position.set(0.13, -0.53, 0.04);
playerBody.add(bootRight);

const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 14), skinMaterial);
head.position.y = 0.4;
head.castShadow = true;
playerBody.add(head);

const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.13, 12), capMaterial);
capCrown.position.y = 0.63;
capCrown.castShadow = true;
playerBody.add(capCrown);

const capBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.035, 12), capMaterial);
capBrim.position.set(0, 0.565, 0.04);
playerBody.add(capBrim);

const capBadgeGeometry = new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10);
const capBadgeMaterial = new THREE.MeshLambertMaterial({
  color: 0xd4af37,
  emissive: 0x6b5210,
  emissiveIntensity: 0.35
});
const capBadge = new THREE.Mesh(capBadgeGeometry, capBadgeMaterial);
capBadge.rotation.x = Math.PI / 2;
capBadge.position.set(0, 0.63, 0.225);
playerBody.add(capBadge);

const eyeGeometry = new THREE.SphereGeometry(0.045, 8, 8);
const leftEye = new THREE.Mesh(eyeGeometry, eyeMaterial);
leftEye.position.set(-0.085, 0.42, 0.185);
playerBody.add(leftEye);
const rightEye = new THREE.Mesh(eyeGeometry, eyeMaterial);
rightEye.position.set(0.085, 0.42, 0.185);
playerBody.add(rightEye);

const satchel = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.3, 0.15), leatherMaterial);
satchel.position.set(0.34, -0.3, 0.16);
satchel.rotation.set(0.08, -0.35, 0.12);
satchel.castShadow = true;
playerBody.add(satchel);

const satchelFlapPivot = new THREE.Group();
satchelFlapPivot.position.set(0, 0.13, -0.06);
const satchelFlap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.15), strapMaterial);
satchelFlap.position.set(0, 0.015, 0.07);
satchelFlapPivot.add(satchelFlap);
satchel.add(satchelFlapPivot);

const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.85, 0.035), strapMaterial);
strap.position.set(0.02, 0, 0.34);
strap.rotation.z = 0.69;
playerBody.add(strap);

const ambientLight = new THREE.AmbientLight(AMBIENT_COLOR, AMBIENT_INTENSITY);
scene.add(ambientLight);

const moonLight = new THREE.DirectionalLight(MOONLIGHT_COLOR, MOONLIGHT_INTENSITY);
moonLight.position.set(6, 12, -4);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(1024, 1024);
moonLight.shadow.camera.near = 0.5;
moonLight.shadow.camera.far = 30;
moonLight.shadow.camera.left = -10;
moonLight.shadow.camera.right = 10;
moonLight.shadow.camera.top = 10;
moonLight.shadow.camera.bottom = -10;
scene.add(moonLight);

const lampGlowLight = new THREE.PointLight(0xffb347, 0.9, 9, 2);
lampGlowLight.position.set(0, 2.6, 0.5);
scene.add(lampGlowLight);

const jack = new THREE.Group();
const jackBody = new THREE.Group();
jack.add(jackBody);
jack.position.set(0, 0, LEVEL_CONFIG.jackBaseStart);
scene.add(jack);

const jackCoatMaterial = new THREE.MeshLambertMaterial({ color: 0x0d0d12 });
const jackSkinMaterial = new THREE.MeshLambertMaterial({ color: 0xd9d2c7 });
const jackHatMaterial = new THREE.MeshLambertMaterial({ color: 0x08080c });
const jackEyeMaterial = new THREE.MeshBasicMaterial({ color: 0xff3333 });
const bladeMaterial = new THREE.MeshPhongMaterial({
  color: 0xb0bec5,
  specular: 0xffffff,
  shininess: 200,
  emissive: 0xffffff,
  emissiveIntensity: 0
});

const jackCoat = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.46, 1.5, 12), jackCoatMaterial);
jackCoat.position.y = 0.25;
jackCoat.castShadow = true;
jackBody.add(jackCoat);

const jackHead = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), jackSkinMaterial);
jackHead.position.y = 1.15;
jackBody.add(jackHead);

const jackHatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.18, 12), jackHatMaterial);
jackHatCrown.position.y = 1.38;
jackBody.add(jackHatCrown);

const jackHatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 12), jackHatMaterial);
jackHatBrim.position.y = 1.3;
jackBody.add(jackHatBrim);

const jackEyeGeometry = new THREE.SphereGeometry(0.025, 6, 6);
const jackLeftEye = new THREE.Mesh(jackEyeGeometry, jackEyeMaterial);
jackLeftEye.position.set(-0.07, 1.17, 0.175);
jackBody.add(jackLeftEye);
const jackRightEye = new THREE.Mesh(jackEyeGeometry, jackEyeMaterial);
jackRightEye.position.set(0.07, 1.17, 0.175);
jackBody.add(jackRightEye);

const jackArm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.55, 8), jackCoatMaterial);
jackArm.position.set(0.36, 0.78, 0.08);
jackArm.rotation.z = -0.6;
jackBody.add(jackArm);

const jackBlade = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.42, 0.07), bladeMaterial);
jackBlade.position.set(0.52, 0.45, 0.18);
jackBlade.rotation.set(0.3, 0, 0.25);
jackBody.add(jackBlade);

function createCobbleTexture() {
  const size = 256;
  const cobbleCanvas = document.createElement('canvas');
  cobbleCanvas.width = size;
  cobbleCanvas.height = size;
  const ctx = cobbleCanvas.getContext('2d');
  ctx.fillStyle = '#0a0d11';
  ctx.fillRect(0, 0, size, size);
  const rows = 11;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rowH * Math.random();
    const yBase = r * rowH;
    while (x < size) {
      const w = rowH * (0.75 + Math.random() * 1.0);
      const h = rowH * (0.72 + Math.random() * 0.24);
      const shade = 0.7 + Math.random() * 0.55;
      const base = 34 + Math.random() * 16;
      const rr = Math.round(base * shade);
      const gg = Math.round(base * shade * 1.02);
      const bb = Math.round(base * shade * 1.14);
      ctx.fillStyle = 'rgb(' + rr + ',' + gg + ',' + bb + ')';
      ctx.beginPath();
      ctx.ellipse(
        x + w / 2,
        yBase + rowH / 2 + (Math.random() - 0.5) * rowH * 0.2,
        w / 2 - 1.2,
        h / 2 - 1.2,
        0, 0, Math.PI * 2
      );
      ctx.fill();
      x += w + 1 + Math.random() * 2.5;
    }
  }
  const texture = new THREE.CanvasTexture(cobbleCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(PLATFORM_WIDTH / 2, SEGMENT_LENGTH / 2);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createBrickTexture(baseR, baseG, baseB) {
  const size = 128;
  const brickCanvas = document.createElement('canvas');
  brickCanvas.width = size;
  brickCanvas.height = size;
  const ctx = brickCanvas.getContext('2d');
  ctx.fillStyle = '#171310';
  ctx.fillRect(0, 0, size, size);
  const rows = 4;
  const rowH = size / rows;
  const brickW = size / 3;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (brickW / 2);
    for (let col = -1; col <= 3; col++) {
      const bx = col * brickW + offset;
      const shade = 0.78 + Math.random() * 0.44;
      ctx.fillStyle = 'rgb(' +
        Math.round(baseR * shade) + ',' +
        Math.round(baseG * shade) + ',' +
        Math.round(baseB * shade) + ')';
      ctx.fillRect(bx + 1.5, r * rowH + 1.5, brickW - 3, rowH - 3);
    }
  }
  const texture = new THREE.CanvasTexture(brickCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createRailTexture() {
  const railCanvas = document.createElement('canvas');
  railCanvas.width = 64;
  railCanvas.height = 64;
  const ctx = railCanvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);
  ctx.fillStyle = '#12161b';
  ctx.fillRect(0, 0, 64, 7);
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(6 + i * 16, 7, 4, 57);
  }
  const texture = new THREE.CanvasTexture(railCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(SEGMENT_LENGTH, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createStaveTexture() {
  const staveCanvas = document.createElement('canvas');
  staveCanvas.width = 128;
  staveCanvas.height = 64;
  const ctx = staveCanvas.getContext('2d');
  ctx.fillStyle = '#7a5a3a';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#4a3520';
  for (let i = 0; i < 8; i++) {
    ctx.fillRect(i * 16, 0, 2, 64);
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
  for (let i = 0; i < 24; i++) {
    ctx.fillRect(Math.random() * 128, Math.random() * 64, 3, 2);
  }
  const texture = new THREE.CanvasTexture(staveCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSignTexture(text) {
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 256;
  signCanvas.height = 64;
  const ctx = signCanvas.getContext('2d');
  ctx.fillStyle = '#101a16';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#3a4a42';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = '#e8e0c8';
  ctx.font = 'bold 30px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 34);
  const texture = new THREE.CanvasTexture(signCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createPosterTexture() {
  const posterCanvas = document.createElement('canvas');
  posterCanvas.width = 64;
  posterCanvas.height = 96;
  const ctx = posterCanvas.getContext('2d');
  ctx.fillStyle = '#cfc4a6';
  ctx.fillRect(0, 0, 64, 96);
  ctx.fillStyle = '#2a2118';
  ctx.fillRect(8, 8, 48, 12);
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(8, 28 + i * 10, 30 + Math.random() * 18, 3);
  }
  ctx.strokeStyle = '#8a7f66';
  ctx.strokeRect(1, 1, 62, 94);
  const texture = new THREE.CanvasTexture(posterCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const platformGeometry = new THREE.BoxGeometry(PLATFORM_WIDTH, 0.5, SEGMENT_LENGTH);
const platformMaterial = new THREE.MeshPhongMaterial({
  map: createCobbleTexture(),
  specular: 0x7d8fa5,
  shininess: 85
});
const curbGeometry = new THREE.BoxGeometry(0.16, 0.07, SEGMENT_LENGTH);
const curbMaterial = new THREE.MeshPhongMaterial({
  color: 0x3a4149,
  specular: 0x55606c,
  shininess: 30
});
const curbOffsets = [-2, 2];
const sidewalkGeometry = new THREE.BoxGeometry(2.8, 0.12, SEGMENT_LENGTH);
const sidewalkMaterial = new THREE.MeshLambertMaterial({ color: 0x262b33 });
const railingGeometry = new THREE.PlaneGeometry(SEGMENT_LENGTH, 0.75);
const railingMaterial = new THREE.MeshLambertMaterial({
  map: createRailTexture(),
  alphaTest: 0.5,
  side: THREE.DoubleSide
});
const puddleGeometry = new THREE.CircleGeometry(1, 14);
const puddleMaterial = new THREE.MeshPhongMaterial({
  color: 0x0a0e15,
  specular: 0xa8c8e0,
  shininess: 150
});

const lampBaseGeometry = new THREE.CylinderGeometry(0.13, 0.19, 0.45, 8);
const lampPoleGeometry = new THREE.CylinderGeometry(0.05, 0.085, 3.1, 8);
const lampCapGeometry = new THREE.ConeGeometry(0.24, 0.24, 6);
const lampCapMaterial = new THREE.MeshLambertMaterial({ color: 0x1c232b });
const lampPoleMaterial = new THREE.MeshLambertMaterial({ color: 0x1c232b });
const lampGlassGeometry = new THREE.CylinderGeometry(0.13, 0.18, 0.4, 6);
const lampBulbMaterial = new THREE.MeshBasicMaterial({ color: 0xffc978 });
const lampHaloGeometry = new THREE.SphereGeometry(0.5, 12, 12);
const lampHaloMaterial = new THREE.MeshBasicMaterial({
  color: 0xffb347,
  transparent: true,
  opacity: 0.3,
  blending: THREE.AdditiveBlending,
  depthWrite: false
});

const houseFoundationGeometry = new THREE.BoxGeometry(4.7, 0.3, 20.2);
const houseFoundationMaterial = new THREE.MeshLambertMaterial({ color: 0x1c1a17 });
const houseBodyGeometry = new THREE.BoxGeometry(4.5, 7, SEGMENT_LENGTH);
const brickTextureA = createBrickTexture(62, 47, 38);
const brickTextureB = createBrickTexture(70, 54, 43);
brickTextureA.repeat.set(10, 3.5);
brickTextureB.repeat.set(10, 3.5);
const houseBodyMaterialA = new THREE.MeshLambertMaterial({ map: brickTextureA });
const houseBodyMaterialB = new THREE.MeshLambertMaterial({ map: brickTextureB });
const corniceGeometry = new THREE.BoxGeometry(4.8, 0.16, 20.3);
const corniceMaterial = new THREE.MeshLambertMaterial({ color: 0x241a12 });
const parapetGeometry = new THREE.BoxGeometry(4.9, 0.5, SEGMENT_LENGTH);
const parapetMaterial = new THREE.MeshLambertMaterial({ color: 0x2c211a });
const chimneyGeometry = new THREE.BoxGeometry(0.5, 1.3, 0.5);
const chimneyMaterial = new THREE.MeshLambertMaterial({ color: 0x3a2c22 });
const chimneyCapGeometry = new THREE.BoxGeometry(0.64, 0.14, 0.64);
const doorGeometry = new THREE.BoxGeometry(0.1, 1.9, 1.0);
const doorMaterial = new THREE.MeshLambertMaterial({ color: 0x1a120c });
const stepGeometry = new THREE.BoxGeometry(0.5, 0.1, 1.3);
const stepWideGeometry = new THREE.BoxGeometry(0.72, 0.1, 1.5);
const stepMaterial = new THREE.MeshLambertMaterial({ color: 0x33383f });
const windowFrameGeometry = new THREE.BoxGeometry(0.08, 1.02, 0.72);
const windowFrameMaterial = new THREE.MeshLambertMaterial({ color: 0x171310 });
const windowGeometry = new THREE.BoxGeometry(0.1, 0.88, 0.58);
const windowBarGeometry = new THREE.BoxGeometry(0.11, 0.88, 0.05);
const windowLitMaterial = new THREE.MeshLambertMaterial({
  color: 0x2a1f14,
  emissive: 0xffa726,
  emissiveIntensity: 0.9
});
const windowDarkMaterial = new THREE.MeshLambertMaterial({ color: 0x141a22 });
const windowSpots = [
  { y: 2.2, z: -5 },
  { y: 4.6, z: 0 },
  { y: 2.2, z: 5 }
];

function createLamp() {
  const lamp = new THREE.Group();
  const base = new THREE.Mesh(lampBaseGeometry, lampPoleMaterial);
  base.position.y = -0.275;
  lamp.add(base);
  const pole = new THREE.Mesh(lampPoleGeometry, lampPoleMaterial);
  pole.position.y = 1.5;
  lamp.add(pole);
  const bulb = new THREE.Mesh(lampGlassGeometry, lampBulbMaterial.clone());
  bulb.position.y = 3.32;
  lamp.add(bulb);
  const cap = new THREE.Mesh(lampCapGeometry, lampCapMaterial);
  cap.position.y = 3.62;
  lamp.add(cap);
  const halo = new THREE.Mesh(lampHaloGeometry, lampHaloMaterial.clone());
  halo.position.y = 3.32;
  lamp.add(halo);
  return { group: lamp, bulb: bulb, halo: halo };
}

function createHouse(side, bodyMaterial) {
  const house = new THREE.Group();
  const foundation = new THREE.Mesh(houseFoundationGeometry, houseFoundationMaterial);
  foundation.position.y = -0.52;
  house.add(foundation);
  const body = new THREE.Mesh(houseBodyGeometry, bodyMaterial);
  body.position.y = 3.05;
  house.add(body);
  const cornice = new THREE.Mesh(corniceGeometry, corniceMaterial);
  cornice.position.y = 6.45;
  house.add(cornice);
  const parapet = new THREE.Mesh(parapetGeometry, parapetMaterial);
  parapet.position.y = 6.85;
  house.add(parapet);
  const chimney = new THREE.Mesh(chimneyGeometry, chimneyMaterial);
  chimney.position.set(-side * 0.8, 7.6, 5);
  house.add(chimney);
  const chimneyCap = new THREE.Mesh(chimneyCapGeometry, chimneyMaterial);
  chimneyCap.position.set(-side * 0.8, 8.3, 5);
  house.add(chimneyCap);
  const door = new THREE.Mesh(doorGeometry, doorMaterial);
  door.position.set(-side * 2.27, 0.5, 7.2);
  house.add(door);
  const posterNear = new THREE.Mesh(posterGeometry, posterMaterial);
  posterNear.position.set(-side * 2.27, 1.7, -8.3);
  posterNear.rotation.y = -side * Math.PI / 2;
  house.add(posterNear);
  const posterFar = new THREE.Mesh(posterGeometry, posterMaterial);
  posterFar.position.set(-side * 2.27, 1.5, 9.0);
  posterFar.rotation.y = -side * Math.PI / 2;
  house.add(posterFar);
  const step1 = new THREE.Mesh(stepGeometry, stepMaterial);
  step1.position.set(-side * 2.55, -0.45, 7.2);
  house.add(step1);
  const step2 = new THREE.Mesh(stepWideGeometry, stepMaterial);
  step2.position.set(-side * 2.78, -0.55, 7.2);
  house.add(step2);
  for (let w = 0; w < windowSpots.length; w++) {
    const frame = new THREE.Mesh(windowFrameGeometry, windowFrameMaterial);
    frame.position.set(-side * 2.27, windowSpots[w].y, windowSpots[w].z);
    house.add(frame);
    const glass = new THREE.Mesh(
      windowGeometry,
      Math.random() < 0.6 ? windowLitMaterial : windowDarkMaterial
    );
    glass.position.set(-side * 2.29, windowSpots[w].y, windowSpots[w].z);
    house.add(glass);
    const bar = new THREE.Mesh(windowBarGeometry, windowFrameMaterial);
    bar.position.set(-side * 2.31, windowSpots[w].y, windowSpots[w].z);
    house.add(bar);
  }
  house.position.x = side * 9.2;
  return house;
}

function createStreetSign(textMaterial) {
  const sign = new THREE.Group();
  const pole = new THREE.Mesh(signPoleGeometry, signPostMaterial);
  pole.position.y = 0.55;
  sign.add(pole);
  const plate = new THREE.Mesh(
    signPlateGeometry,
    [
      signPlateMaterial, signPlateMaterial,
      signPlateMaterial, signPlateMaterial,
      textMaterial, textMaterial
    ]
  );
  plate.position.y = 1.55;
  sign.add(plate);
  return sign;
}

const postboxRedMaterial = new THREE.MeshLambertMaterial({
  color: 0xc1272d,
  emissive: 0xff5533,
  emissiveIntensity: 0
});
const postboxBlackMaterial = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });

const postboxBaseGeometry = new THREE.CylinderGeometry(0.52, 0.58, 0.3, 14);
const postboxBodyGeometry = new THREE.CylinderGeometry(0.42, 0.46, 1.6, 14);
const postboxDomeGeometry = new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2);
const postboxFinialGeometry = new THREE.SphereGeometry(0.07, 8, 8);
const postboxSlotGeometry = new THREE.BoxGeometry(0.06, 0.09, 0.45);

function createPostbox() {
  const box = new THREE.Group();
  const base = new THREE.Mesh(postboxBaseGeometry, postboxBlackMaterial);
  base.position.y = -0.35;
  box.add(base);
  const body = new THREE.Mesh(postboxBodyGeometry, postboxRedMaterial);
  body.position.y = 0.6;
  body.castShadow = true;
  box.add(body);
  const dome = new THREE.Mesh(postboxDomeGeometry, postboxRedMaterial);
  dome.position.y = 1.4;
  box.add(dome);
  const finial = new THREE.Mesh(postboxFinialGeometry, postboxBlackMaterial);
  finial.position.y = 1.86;
  box.add(finial);
  const slot = new THREE.Mesh(postboxSlotGeometry, postboxBlackMaterial);
  slot.position.set(-0.43, 1.05, 0);
  box.add(slot);
  return box;
}

const postbox = createPostbox();
postbox.position.set(5.3, 0, -2);
postbox.visible = false;
scene.add(postbox);

const barrelWoodMaterial = new THREE.MeshLambertMaterial({ map: createStaveTexture() });
const barrelEndMaterial = new THREE.MeshLambertMaterial({ color: 0x5d4327 });
const ironMaterial = new THREE.MeshLambertMaterial({ color: 0x37474f });
const coalMaterial = new THREE.MeshLambertMaterial({ color: 0x15181c });
const coalLumpMaterial = new THREE.MeshLambertMaterial({ color: 0x1f242a });
const sackMaterial = new THREE.MeshLambertMaterial({ color: 0x574a3a });
const cartWoodMaterial = new THREE.MeshLambertMaterial({ color: 0x7a5a3a });
const plankMaterial = new THREE.MeshLambertMaterial({ color: 0x9c7b52 });
const barrierWoodMaterial = new THREE.MeshLambertMaterial({ color: 0x8d6e63 });
const barrierWarnMaterial = new THREE.MeshLambertMaterial({ color: 0x8a2b2b });
const drunkCoatMaterial = new THREE.MeshLambertMaterial({ color: 0x4e342e });
const drunkSkinMaterial = new THREE.MeshLambertMaterial({ color: 0xd9a066 });
const drunkCapMaterial = new THREE.MeshLambertMaterial({ color: 0x263238 });
const catMaterial = new THREE.MeshLambertMaterial({ color: 0x2f3b47 });
const boardFrameMaterial = new THREE.MeshLambertMaterial({ color: 0x14181f });
const boardPanelMaterial = new THREE.MeshLambertMaterial({ color: 0x3a2c1e });
const boardWarnMaterial = new THREE.MeshBasicMaterial({ color: 0xffd27d });
const boardShadowMaterial = new THREE.MeshBasicMaterial({ color: 0x0a0d12 });
const signPostMaterial = new THREE.MeshLambertMaterial({ color: 0x101a16 });
const signPlateMaterial = new THREE.MeshLambertMaterial({ color: 0x101a16 });
const signWhitechapelMaterial = new THREE.MeshLambertMaterial({
  map: createSignTexture('WHITECHAPEL')
});
const signBakerMaterial = new THREE.MeshLambertMaterial({
  map: createSignTexture('BAKER STREET')
});
const posterMaterial = new THREE.MeshLambertMaterial({ map: createPosterTexture() });
const silhouetteMaterial = new THREE.MeshBasicMaterial({
  color: 0x060809,
  fog: false,
  transparent: true,
  opacity: 0.85
});

const barrelBodyGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1.1, 12);
const barrelHoopGeometry = new THREE.CylinderGeometry(0.52, 0.52, 0.08, 12);
const barrelCapGeometry = new THREE.CylinderGeometry(0.48, 0.48, 0.05, 12);
const sackGeometry = new THREE.SphereGeometry(0.45, 9, 8);
const sackNeckGeometry = new THREE.CylinderGeometry(0.11, 0.18, 0.2, 8);
const sackKnotGeometry = new THREE.SphereGeometry(0.09, 7, 7);
const coalConeGeometry = new THREE.ConeGeometry(0.7, 1.3, 8);
const coalLumpGeometry = new THREE.IcosahedronGeometry(0.18, 0);
const cartBedGeometry = new THREE.BoxGeometry(1.15, 0.12, 0.85);
const cartSideGeometry = new THREE.BoxGeometry(1.15, 0.3, 0.06);
const cartPlankGeometry = new THREE.BoxGeometry(0.9, 0.1, 0.14);
const cartWheelGeometry = new THREE.CylinderGeometry(0.32, 0.32, 0.09, 12);
const cartHandleGeometry = new THREE.BoxGeometry(0.06, 0.06, 0.75);
const barrierPostGeometry = new THREE.BoxGeometry(0.09, 1.0, 0.09);
const barrierBarGeometry = new THREE.BoxGeometry(1.15, 0.16, 0.1);
const barrierBraceGeometry = new THREE.BoxGeometry(0.07, 1.0, 0.06);
const barrierWarnPlankGeometry = new THREE.BoxGeometry(0.5, 0.12, 0.04);
const drunkTorsoGeometry = new THREE.CylinderGeometry(0.28, 0.36, 0.75, 10);
const drunkHeadGeometry = new THREE.SphereGeometry(0.21, 12, 12);
const drunkCapGeometry = new THREE.CylinderGeometry(0.19, 0.23, 0.12, 10);
const drunkArmGeometry = new THREE.CylinderGeometry(0.07, 0.07, 0.55, 8);
const catBodyGeometry = new THREE.BoxGeometry(0.6, 0.35, 0.28);
const catHeadGeometry = new THREE.SphereGeometry(0.2, 10, 10);
const catEarGeometry = new THREE.ConeGeometry(0.07, 0.14, 6);
const catTailGeometry = new THREE.CylinderGeometry(0.045, 0.045, 0.45, 6);
const boardPostGeometry = new THREE.BoxGeometry(0.12, 2.9, 0.12);
const boardBeamGeometry = new THREE.BoxGeometry(2.3, 0.12, 0.12);
const boardPanelGeometry = new THREE.BoxGeometry(2.2, 2.55, 0.12);
const boardWarnGeometry = new THREE.BoxGeometry(2.2, 0.06, 0.16);
const boardShadowGeometry = new THREE.BoxGeometry(2.2, 0.02, 0.6);
const signPoleGeometry = new THREE.CylinderGeometry(0.045, 0.06, 2.1, 8);
const signPlateGeometry = new THREE.BoxGeometry(1.5, 0.38, 0.06);
const posterGeometry = new THREE.PlaneGeometry(0.42, 0.6);

const lamps = [];
const segments = [];
for (let i = 0; i < SEGMENT_COUNT; i++) {
  const segment = new THREE.Group();

  const platform = new THREE.Mesh(platformGeometry, platformMaterial);
  platform.position.y = -0.75;
  platform.receiveShadow = true;
  segment.add(platform);

  for (let s = 0; s < curbOffsets.length; s++) {
    const curb = new THREE.Mesh(curbGeometry, curbMaterial);
    curb.position.set(curbOffsets[s], -0.465, 0);
    curb.receiveShadow = true;
    segment.add(curb);
  }

  for (let s = 0; s < 2; s++) {
    const side = s === 0 ? -1 : 1;
    const sidewalk = new THREE.Mesh(sidewalkGeometry, sidewalkMaterial);
    sidewalk.position.set(side * 7.4, -0.56, 0);
    sidewalk.receiveShadow = true;
    segment.add(sidewalk);
    const railing = new THREE.Mesh(railingGeometry, railingMaterial);
    railing.position.set(side * 6.05, -0.125, 0);
    railing.rotation.y = Math.PI / 2;
    segment.add(railing);
  }

  for (let p = 0; p < 2; p++) {
    const puddle = new THREE.Mesh(puddleGeometry, puddleMaterial);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(
      (Math.random() - 0.5) * 10,
      -0.49,
      (Math.random() - 0.5) * 16
    );
    puddle.scale.set(0.9 + Math.random() * 1.1, 0.55 + Math.random() * 0.6, 1);
    segment.add(puddle);
  }

  const streetSide = i % 2 === 0 ? -1 : 1;
  const streetPostbox = createPostbox();
  streetPostbox.position.set(streetSide * 6.75, 0, -streetSide * 9);
  segment.add(streetPostbox);
  const streetSign = createStreetSign(
    i % 2 === 0 ? signWhitechapelMaterial : signBakerMaterial
  );
  streetSign.position.set(-streetSide * 6.3, 0, streetSide * 8.5);
  segment.add(streetSign);

  for (let s = 0; s < 2; s++) {
    const side = s === 0 ? -1 : 1;
    const looseWheel = new THREE.Mesh(cartWheelGeometry, cartWoodMaterial);
    looseWheel.position.set(side * 6.8, -0.3, (Math.random() - 0.5) * 14);
    looseWheel.rotation.set(1.25, Math.random() * Math.PI, 0);
    segment.add(looseWheel);
    const streetCoal = new THREE.Mesh(coalConeGeometry, coalMaterial);
    streetCoal.scale.setScalar(0.4);
    streetCoal.position.set(side * 6.75, -0.24, (Math.random() - 0.5) * 14);
    segment.add(streetCoal);
  }

  const flip = i % 2 === 0;
  const lampLeft = createLamp();
  lampLeft.group.position.set(
    -6.55, 0, (flip ? -6 : 6) + (Math.random() - 0.5) * 3
  );
  segment.add(lampLeft.group);
  lamps.push({
    group: lampLeft.group,
    bulb: lampLeft.bulb,
    halo: lampLeft.halo,
    segment: segment,
    on: true
  });
  const lampRight = createLamp();
  lampRight.group.position.set(
    6.55, 0, (flip ? 6 : -6) + (Math.random() - 0.5) * 3
  );
  segment.add(lampRight.group);
  lamps.push({
    group: lampRight.group,
    bulb: lampRight.bulb,
    halo: lampRight.halo,
    segment: segment,
    on: true
  });

  const houseLeft = createHouse(-1, i % 2 === 0 ? houseBodyMaterialA : houseBodyMaterialB);
  segment.add(houseLeft);
  const houseRight = createHouse(1, i % 2 === 0 ? houseBodyMaterialB : houseBodyMaterialA);
  segment.add(houseRight);

  segment.position.z = GROUND_FRONT_Z - SEGMENT_LENGTH / 2 - i * SEGMENT_LENGTH;
  scene.add(segment);
  segments.push(segment);
}

const groundGeometry = new THREE.PlaneGeometry(60, 240);
const groundMaterial = new THREE.MeshLambertMaterial({ color: 0x0e1218 });
const ground = new THREE.Mesh(groundGeometry, groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.position.set(0, -0.6, -70);
ground.receiveShadow = true;
scene.add(ground);

const moonGeometry = new THREE.CircleGeometry(1.7, 24);
const moonMaterial = new THREE.MeshBasicMaterial({
  color: 0x8f8461,
  fog: false,
  transparent: true,
  opacity: 0.85
});
const moonMesh = new THREE.Mesh(moonGeometry, moonMaterial);
moonMesh.position.set(26, 34, -95);
scene.add(moonMesh);
const moonHaloGeometry = new THREE.CircleGeometry(5.5, 24);
const moonHaloMaterial = new THREE.MeshBasicMaterial({
  color: 0x8a7f5c,
  fog: false,
  transparent: true,
  opacity: 0.07,
  blending: THREE.AdditiveBlending,
  depthWrite: false
});
const moonHaloMesh = new THREE.Mesh(moonHaloGeometry, moonHaloMaterial);
moonHaloMesh.position.set(26, 34, -94.5);
scene.add(moonHaloMesh);

const jackSilhouette = new THREE.Group();
const silhouetteBodyGeometry = new THREE.BoxGeometry(1.7, 2.4, 0.5);
const silhouetteHeadGeometry = new THREE.SphereGeometry(0.42, 10, 10);
const silhouetteHatCrownGeometry = new THREE.CylinderGeometry(0.34, 0.38, 0.34, 12);
const silhouetteHatBrimGeometry = new THREE.CylinderGeometry(0.55, 0.55, 0.06, 14);
const silBody = new THREE.Mesh(silhouetteBodyGeometry, silhouetteMaterial);
jackSilhouette.add(silBody);
const silHead = new THREE.Mesh(silhouetteHeadGeometry, silhouetteMaterial);
silHead.position.y = 1.55;
jackSilhouette.add(silHead);
const silHatCrown = new THREE.Mesh(silhouetteHatCrownGeometry, silhouetteMaterial);
silHatCrown.position.y = 1.95;
jackSilhouette.add(silHatCrown);
const silHatBrim = new THREE.Mesh(silhouetteHatBrimGeometry, silhouetteMaterial);
silHatBrim.position.y = 1.8;
jackSilhouette.add(silHatBrim);
jackSilhouette.position.set(-15, 0.6, -72);
scene.add(jackSilhouette);

const lightPoolGeometry = new THREE.CircleGeometry(2.2, 20);
const lightPoolMaterial = new THREE.MeshBasicMaterial({
  color: 0xffc46b,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false
});
const lightPool = new THREE.Mesh(lightPoolGeometry, lightPoolMaterial);
lightPool.rotation.x = -Math.PI / 2;
lightPool.scale.set(1.05, 1.8, 1);
lightPool.position.set(0, -0.44, 0);
lightPool.visible = false;
scene.add(lightPool);

const RAIN_COUNT = 420;
const rainGeometry = new THREE.BufferGeometry();
const rainPositions = new Float32Array(RAIN_COUNT * 3);
const rainSpeeds = new Float32Array(RAIN_COUNT);
for (let i = 0; i < RAIN_COUNT; i++) {
  rainPositions[i * 3] = (Math.random() - 0.5) * 32;
  rainPositions[i * 3 + 1] = Math.random() * 13;
  rainPositions[i * 3 + 2] = -38 + Math.random() * 46;
  rainSpeeds[i] = 7 + Math.random() * 5;
}
rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
const rainMaterial = new THREE.PointsMaterial({
  color: 0x9fb2c4,
  size: 0.08,
  transparent: true,
  opacity: 0.4,
  depthWrite: false,
  sizeAttenuation: true
});
const rainMesh = new THREE.Points(rainGeometry, rainMaterial);
scene.add(rainMesh);

function updateRain(delta) {
  const pos = rainGeometry.attributes.position;
  const arr = pos.array;
  for (let i = 0; i < RAIN_COUNT; i++) {
    arr[i * 3 + 1] -= rainSpeeds[i] * delta;
    arr[i * 3] += 0.6 * delta;
    arr[i * 3 + 2] += 6 * delta;
    if (arr[i * 3 + 1] < 0 || arr[i * 3 + 2] > 8) {
      arr[i * 3 + 1] = 13;
      arr[i * 3] = (Math.random() - 0.5) * 32;
      arr[i * 3 + 2] = -38 + Math.random() * 46;
    }
  }
  pos.needsUpdate = true;
}

function createBarrel() {
  const barrel = new THREE.Group();
  const body = new THREE.Mesh(barrelBodyGeometry, barrelWoodMaterial);
  body.rotation.z = Math.PI / 2;
  body.position.y = -0.3;
  barrel.add(body);
  const hoopPositions = [-0.35, 0, 0.35];
  for (let i = 0; i < hoopPositions.length; i++) {
    const hoop = new THREE.Mesh(barrelHoopGeometry, ironMaterial);
    hoop.rotation.z = Math.PI / 2;
    hoop.position.set(hoopPositions[i], -0.3, 0);
    barrel.add(hoop);
  }
  const capLeft = new THREE.Mesh(barrelCapGeometry, barrelEndMaterial);
  capLeft.rotation.z = Math.PI / 2;
  capLeft.position.set(-0.56, -0.3, 0);
  barrel.add(capLeft);
  const capRight = new THREE.Mesh(barrelCapGeometry, barrelEndMaterial);
  capRight.rotation.z = Math.PI / 2;
  capRight.position.set(0.56, -0.3, 0);
  barrel.add(capRight);
  return barrel;
}

function createCoalPile() {
  const pile = new THREE.Group();
  const sack = new THREE.Mesh(sackGeometry, sackMaterial);
  sack.scale.set(0.95, 1.15, 0.85);
  sack.position.y = -0.25;
  pile.add(sack);
  const neck = new THREE.Mesh(sackNeckGeometry, sackMaterial);
  neck.position.y = 0.32;
  pile.add(neck);
  const knot = new THREE.Mesh(sackKnotGeometry, sackMaterial);
  knot.position.y = 0.46;
  pile.add(knot);
  const smallSack = new THREE.Mesh(sackGeometry, sackMaterial);
  smallSack.scale.set(0.6, 0.55, 0.55);
  smallSack.position.set(0.45, -0.55, 0.15);
  smallSack.rotation.z = 0.3;
  pile.add(smallSack);
  const lumpLeft = new THREE.Mesh(coalLumpGeometry, coalLumpMaterial);
  lumpLeft.position.set(-0.42, -0.65, 0.15);
  pile.add(lumpLeft);
  const lumpRight = new THREE.Mesh(coalLumpGeometry, coalLumpMaterial);
  lumpRight.position.set(0.3, -0.7, -0.25);
  pile.add(lumpRight);
  return pile;
}

function createPlankCart() {
  const cart = new THREE.Group();
  cart.rotation.z = 0.2;
  const bed = new THREE.Mesh(cartBedGeometry, cartWoodMaterial);
  bed.position.y = 0;
  cart.add(bed);
  const sideLeft = new THREE.Mesh(cartSideGeometry, cartWoodMaterial);
  sideLeft.position.set(0, 0.2, -0.42);
  cart.add(sideLeft);
  const sideRight = new THREE.Mesh(cartSideGeometry, cartWoodMaterial);
  sideRight.position.set(0, 0.2, 0.42);
  cart.add(sideRight);
  const plankBottom = new THREE.Mesh(cartPlankGeometry, plankMaterial);
  plankBottom.position.set(0, 0.12, 0);
  plankBottom.rotation.y = 0.15;
  cart.add(plankBottom);
  const plankTop = new THREE.Mesh(cartPlankGeometry, plankMaterial);
  plankTop.position.set(0.05, 0.26, 0.05);
  plankTop.rotation.y = -0.2;
  cart.add(plankTop);
  const wheelLeft = new THREE.Mesh(cartWheelGeometry, cartWoodMaterial);
  wheelLeft.rotation.z = Math.PI / 2;
  wheelLeft.position.set(-0.5, -0.48, 0);
  cart.add(wheelLeft);
  const handle = new THREE.Mesh(cartHandleGeometry, cartWoodMaterial);
  handle.position.set(0, 0.28, 0.68);
  handle.rotation.x = -0.5;
  cart.add(handle);
  const looseWheel = new THREE.Mesh(cartWheelGeometry, cartWoodMaterial);
  looseWheel.position.set(0.85, -0.85, 0.4);
  looseWheel.rotation.y = 0.5;
  cart.add(looseWheel);
  const loosePlank = new THREE.Mesh(cartPlankGeometry, plankMaterial);
  loosePlank.position.set(-0.2, -0.83, 0.55);
  loosePlank.rotation.set(0, 0.7, 0.06);
  cart.add(loosePlank);
  return cart;
}

function createBarrier() {
  const barrier = new THREE.Group();
  const postLeft = new THREE.Mesh(barrierPostGeometry, barrierWoodMaterial);
  postLeft.position.set(-0.55, -0.3, 0);
  barrier.add(postLeft);
  const postRight = new THREE.Mesh(barrierPostGeometry, barrierWoodMaterial);
  postRight.position.set(0.55, -0.3, 0);
  barrier.add(postRight);
  const bar = new THREE.Mesh(barrierBarGeometry, barrierWoodMaterial);
  bar.position.set(0, 0.12, 0);
  barrier.add(bar);
  const barLower = new THREE.Mesh(barrierBarGeometry, barrierWoodMaterial);
  barLower.scale.set(0.88, 0.75, 1);
  barLower.position.set(0, -0.24, 0);
  barrier.add(barLower);
  const braceLeft = new THREE.Mesh(barrierBraceGeometry, barrierWoodMaterial);
  braceLeft.position.set(-0.27, -0.06, 0);
  braceLeft.rotation.z = 0.62;
  barrier.add(braceLeft);
  const braceRight = new THREE.Mesh(barrierBraceGeometry, barrierWoodMaterial);
  braceRight.position.set(0.27, -0.06, 0);
  braceRight.rotation.z = -0.62;
  barrier.add(braceRight);
  const warnPlank = new THREE.Mesh(barrierWarnPlankGeometry, barrierWarnMaterial);
  warnPlank.position.set(0, 0.12, 0.07);
  barrier.add(warnPlank);
  return barrier;
}

function createDrunk() {
  const drunk = new THREE.Group();
  const torso = new THREE.Mesh(drunkTorsoGeometry, drunkCoatMaterial);
  torso.position.y = -0.42;
  torso.rotation.z = 0.12;
  drunk.add(torso);
  const headMesh = new THREE.Mesh(drunkHeadGeometry, drunkSkinMaterial);
  headMesh.position.set(0.08, 0.12, 0);
  headMesh.rotation.z = 0.35;
  drunk.add(headMesh);
  const cap = new THREE.Mesh(drunkCapGeometry, drunkCapMaterial);
  cap.position.set(0.14, 0.3, 0);
  cap.rotation.z = 0.35;
  drunk.add(cap);
  const arm = new THREE.Mesh(drunkArmGeometry, drunkCoatMaterial);
  arm.position.set(0.3, -0.25, 0.1);
  arm.rotation.z = 1.1;
  drunk.add(arm);
  return drunk;
}

function createCat() {
  const cat = new THREE.Group();
  const body = new THREE.Mesh(catBodyGeometry, catMaterial);
  body.position.y = -0.62;
  cat.add(body);
  const headMesh = new THREE.Mesh(catHeadGeometry, catMaterial);
  headMesh.position.set(0.38, -0.35, 0);
  cat.add(headMesh);
  const earLeft = new THREE.Mesh(catEarGeometry, catMaterial);
  earLeft.position.set(0.4, -0.16, 0.09);
  cat.add(earLeft);
  const earRight = new THREE.Mesh(catEarGeometry, catMaterial);
  earRight.position.set(0.4, -0.16, -0.09);
  cat.add(earRight);
  const tail = new THREE.Mesh(catTailGeometry, catMaterial);
  tail.position.set(-0.35, -0.45, 0);
  tail.rotation.z = -0.9;
  cat.add(tail);
  return cat;
}

function createBoard() {
  const board = new THREE.Group();
  const postLeft = new THREE.Mesh(boardPostGeometry, boardFrameMaterial);
  postLeft.position.set(-1.1, 0.65, 0);
  board.add(postLeft);
  const postRight = new THREE.Mesh(boardPostGeometry, boardFrameMaterial);
  postRight.position.set(1.1, 0.65, 0);
  board.add(postRight);
  const beam = new THREE.Mesh(boardBeamGeometry, boardFrameMaterial);
  beam.position.set(0, 2.1, 0);
  board.add(beam);
  const panel = new THREE.Mesh(boardPanelGeometry, boardPanelMaterial);
  panel.position.set(0, 0.825, 0);
  board.add(panel);
  const warn = new THREE.Mesh(boardWarnGeometry, boardWarnMaterial);
  warn.position.set(0, -0.42, 0.02);
  board.add(warn);
  const shadow = new THREE.Mesh(boardShadowGeometry, boardShadowMaterial);
  shadow.position.set(0, -0.79, 0);
  board.add(shadow);
  return board;
}

const obstacleBuildersByType = {
  barrel: createBarrel,
  coal: createCoalPile,
  cart: createPlankCart,
  barrier: createBarrier,
  drunk: createDrunk,
  cat: createCat,
  board: createBoard
};

const OBSTACLE_COL = {
  barrel: { centerY: 0.2, halfY: 0.3 },
  coal: { centerY: 0.35, halfY: 0.45 },
  cart: { centerY: 0.3, halfY: 0.8 },
  barrier: { centerY: 0.42, halfY: 0.09 },
  drunk: { centerY: 0.3, halfY: 0.8 },
  cat: { centerY: 0.3, halfY: 0.8 },
  board: { centerY: 1.125, halfY: 1.275 }
};

function pickObstacleType() {
  const available = [];
  for (let u = 0; u < LEVEL_CONFIG.obstacleUnlocks.length; u++) {
    const unlock = LEVEL_CONFIG.obstacleUnlocks[u];
    if (unlock.level <= levelNumber) {
      for (let t = 0; t < unlock.types.length; t++) available.push(unlock.types[t]);
    }
  }
  return available[Math.floor(Math.random() * available.length)];
}

function createObstacleMeshOfType(type) {
  const obstacle = obstacleBuildersByType[type]();
  obstacle.userData.type = type;
  obstacle.userData.baseX = 0;
  obstacle.userData.phase = Math.random() * Math.PI * 2;
  obstacle.userData.catState = 'waiting';
  obstacle.userData.colCenterY = OBSTACLE_COL[type].centerY;
  obstacle.userData.colHalfY = OBSTACLE_COL[type].halfY;
  obstacle.traverse((object) => {
    if (object.isMesh) object.castShadow = true;
  });
  return obstacle;
}

function acquireObstacleMesh(type) {
  for (let i = obstaclePool.length - 1; i >= 0; i--) {
    if (obstaclePool[i].userData.type === type) {
      return obstaclePool.splice(i, 1)[0];
    }
  }
  return createObstacleMeshOfType(type);
}

function createObstacleMesh() {
  return createObstacleMeshOfType(pickObstacleType());
}

const letterPaperGeometry = new THREE.BoxGeometry(0.55, 0.08, 0.42);
const letterPaperMaterial = new THREE.MeshLambertMaterial({ color: 0xf5f5f0 });
const letterFlapGeometry = new THREE.BoxGeometry(0.55, 0.03, 0.24);
const letterFlapMaterial = new THREE.MeshLambertMaterial({ color: 0xe8e2d0 });
const letterFoldGeometry = new THREE.BoxGeometry(0.16, 0.035, 0.16);
const letterFoldMaterial = new THREE.MeshLambertMaterial({ color: 0xddd6c2 });
const letterSealGeometry = new THREE.SphereGeometry(0.05, 8, 8);
const letterSealMaterial = new THREE.MeshLambertMaterial({ color: 0xc62828 });

function createLetter() {
  const letter = new THREE.Group();
  const paper = new THREE.Mesh(letterPaperGeometry, letterPaperMaterial);
  letter.add(paper);
  const flap = new THREE.Mesh(letterFlapGeometry, letterFlapMaterial);
  flap.position.y = 0.055;
  letter.add(flap);
  const foldCorner = new THREE.Mesh(letterFoldGeometry, letterFoldMaterial);
  foldCorner.position.set(0.2, 0.055, 0.14);
  foldCorner.rotation.y = Math.PI / 4;
  letter.add(foldCorner);
  const seal = new THREE.Mesh(letterSealGeometry, letterSealMaterial);
  seal.scale.set(1, 0.6, 1);
  seal.position.y = 0.08;
  letter.add(seal);
  return letter;
}

const heldLetter = createLetter();
heldLetter.visible = false;
heldLetter.position.set(0.3, -0.22, -0.28);
playerBody.add(heldLetter);

const obstaclePool = [];
const coinPool = [];
const activeObstacles = [];
const activeCoins = [];

const PLAYER_HALF = { x: 0.4, y: 0.45, z: 0.4 };
const OBSTACLE_VISUAL_HALF = { x: 0.6, y: 0.8, z: 0.6 };
const GRAZE_BOX_HALF = {
  x: OBSTACLE_VISUAL_HALF.x * 0.6,
  y: OBSTACLE_VISUAL_HALF.y * 0.6,
  z: OBSTACLE_VISUAL_HALF.z * 0.6
};
const FRONTAL_BOX_HALF = {
  x: OBSTACLE_VISUAL_HALF.x * 0.95,
  y: OBSTACLE_VISUAL_HALF.y * 0.95,
  z: OBSTACLE_VISUAL_HALF.z * 0.95
};
const COIN_HALF = { x: 0.45, y: 0.45, z: 0.45 };

const particleGeometry = new THREE.BoxGeometry(0.09, 0.09, 0.09);
const coinParticleMaterial = new THREE.MeshBasicMaterial({ color: 0xffd54f });
const dustParticleMaterial = new THREE.MeshBasicMaterial({ color: 0xcfd8dc });
const coinParticlePool = [];
const dustParticlePool = [];
const activeParticles = [];

function spawnBurst(pool, material, x, y, z, count, life, spread, up) {
  for (let i = 0; i < count; i++) {
    let particle = pool.pop();
    if (!particle) {
      particle = {
        mesh: new THREE.Mesh(particleGeometry, material),
        pool: pool,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1
      };
    }
    particle.mesh.position.set(x, y, z);
    particle.mesh.scale.setScalar(1);
    particle.vx = (Math.random() - 0.5) * spread;
    particle.vy = up + Math.random() * spread * 0.5;
    particle.vz = (Math.random() - 0.5) * spread;
    particle.maxLife = life;
    particle.life = life * (0.7 + Math.random() * 0.3);
    scene.add(particle.mesh);
    activeParticles.push(particle);
  }
}

function updateParticles(delta) {
  for (let i = activeParticles.length - 1; i >= 0; i--) {
    const particle = activeParticles[i];
    particle.life -= delta;
    if (particle.life <= 0) {
      scene.remove(particle.mesh);
      particle.pool.push(particle);
      activeParticles.splice(i, 1);
      continue;
    }
    particle.vy -= PARTICLE_GRAVITY * delta;
    particle.mesh.position.x += particle.vx * delta;
    particle.mesh.position.y += particle.vy * delta;
    particle.mesh.position.z += particle.vz * delta;
    particle.mesh.scale.setScalar(Math.max(particle.life / particle.maxLife, 0.01));
  }
}

function clearParticles() {
  for (let i = activeParticles.length - 1; i >= 0; i--) {
    const particle = activeParticles[i];
    scene.remove(particle.mesh);
    particle.pool.push(particle);
  }
  activeParticles.length = 0;
}

function releaseToPool(mesh, pool) {
  mesh.parent.remove(mesh);
  pool.push(mesh);
}

function populateSegment(segment, allowObstacles) {
  for (let i = activeObstacles.length - 1; i >= 0; i--) {
    if (activeObstacles[i].parent === segment) {
      releaseToPool(activeObstacles[i], obstaclePool);
      activeObstacles.splice(i, 1);
    }
  }
  for (let i = activeCoins.length - 1; i >= 0; i--) {
    if (activeCoins[i].parent === segment) {
      releaseToPool(activeCoins[i], coinPool);
      activeCoins.splice(i, 1);
    }
  }

  const obstacleSlots = [];

  if (allowObstacles) {
    const laneOrder = [0, 1, 2];
    for (let i = laneOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = laneOrder[i];
      laneOrder[i] = laneOrder[j];
      laneOrder[j] = tmp;
    }

    let nextLaneIndex = 0;
    let hasBoard = false;
    const boardChance =
      levelNumber < LEVEL_CONFIG.boardUnlockLevel ? 0
      : levelNumber < LEVEL_CONFIG.boardChanceHighFrom
        ? LEVEL_CONFIG.boardChanceLow +
          (levelNumber - LEVEL_CONFIG.boardUnlockLevel) * LEVEL_CONFIG.boardChanceStep
        : LEVEL_CONFIG.boardChanceHigh;
    if (Math.random() < boardChance) {
      hasBoard = true;
      const boardLane = LANE_X[laneOrder[nextLaneIndex]];
      const boardZ = -8 + Math.random() * 16;
      const boardMesh = acquireObstacleMesh('board');
      boardMesh.userData.baseX = boardLane;
      boardMesh.position.set(boardLane, 0.3, boardZ);
      segment.add(boardMesh);
      activeObstacles.push(boardMesh);
      playBoardCue();
      nextLaneIndex++;
    }

    const doubleChance = Math.min(
      LEVEL_CONFIG.doubleChanceMax,
      LEVEL_CONFIG.doubleChanceBase + (levelNumber - 1) * LEVEL_CONFIG.doubleChanceStep
    );
    let obstacleCount = Math.random() < doubleChance ? 2 : 1;
    if (hasBoard) obstacleCount = Math.min(obstacleCount, 1);
    for (let i = 0; i < obstacleCount; i++) {
      const lane = LANE_X[laneOrder[nextLaneIndex + i]];
      const z = -8 + Math.random() * 16;
      const mesh = acquireObstacleMesh(pickObstacleType());
      mesh.userData.baseX = lane;
      if (mesh.userData.type === 'cat') {
        const side = Math.random() < 0.5 ? -1 : 1;
        mesh.position.set(side * LEVEL_CONFIG.catSideX, 0.3, z);
        mesh.userData.catState = 'waiting';
      } else {
        mesh.position.set(lane, 0.3, z);
      }
      segment.add(mesh);
      activeObstacles.push(mesh);
      obstacleSlots.push({ x: lane, z: z });
    }
  }

  const coinCount = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < coinCount; i++) {
    const lane = LANE_X[Math.floor(Math.random() * LANE_X.length)];
    const z = -8 + Math.random() * 16;
    let blocked = false;
    for (let s = 0; s < obstacleSlots.length; s++) {
      const slot = obstacleSlots[s];
      if (slot.x === lane && Math.abs(slot.z - z) < 2.5) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    const mesh = coinPool.pop() || createLetter();
    mesh.position.set(lane, 0.2, z);
    segment.add(mesh);
    activeCoins.push(mesh);
  }
}

function trySlide() {
  if (failing || caught || cutsceneState !== 'NONE') return;
  if (!onGround || sliding) return;
  if (slideCooldown > 0 || slideStandupTimer > 0) return;
  sliding = true;
  slideTimer = SLIDE_DURATION;
  slideEnterTimer = SLIDE_ENTER;
}

function endSlide() {
  sliding = false;
  slideEnterTimer = 0;
  slideExitTilt = playerBody.rotation.x;
  slideExitY = playerBody.position.y;
  slideCooldown = SLIDE_COOLDOWN;
  slideStandupTimer = SLIDE_STANDUP;
  slideKeyHeld = false;
  slideReleaseOnKeyup = false;
  slideNudge = 0;
}

function jump() {
  if (failing || caught || !onGround || sliding) return;
  onGround = false;
  velocityY = JUMP_VELOCITY;
}

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyM') {
    event.preventDefault();
    toggleMute();
    return;
  }
  if (gameState === 'HOME') {
    if (event.code === 'Enter' || event.code === 'Space') {
      event.preventDefault();
      startGame();
    }
    return;
  }
  if (gameState === 'PAUSED') {
    if (event.code === 'Escape' || event.code === 'Enter') {
      resumeGame();
    }
    return;
  }
  if (gameState === 'GAMEOVER') {
    if (event.code === 'KeyR') {
      event.preventDefault();
      startGame();
    }
    return;
  }
  if (gameState === 'CLEARING') {
    if (cutsceneState === 'RESULT') {
      nextLevel();
    }
    return;
  }
  if (event.code === 'Escape') {
    pauseGame();
    return;
  }
  if (event.code === 'KeyR') {
    if (failing || caught) restart();
    return;
  }
  if (failing || caught || cutsceneState !== 'NONE') return;
  if (event.code === 'Space') {
    event.preventDefault();
    jump();
  } else if (event.code === 'ArrowDown' || event.code === 'KeyS') {
    event.preventDefault();
    trySlide();
    slideKeyHeld = true;
    slideReleaseOnKeyup = true;
  } else if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
    event.preventDefault();
    if (sliding) {
      slideNudge = Math.max(-SLIDE_NUDGE_MAX, slideNudge - SLIDE_NUDGE_STEP);
    } else if (laneIndex > 0) laneIndex--;
  } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
    event.preventDefault();
    if (sliding) {
      slideNudge = Math.min(SLIDE_NUDGE_MAX, slideNudge + SLIDE_NUDGE_STEP);
    } else if (laneIndex < LANE_X.length - 1) laneIndex++;
  }
});

window.addEventListener('keyup', (event) => {
  if (event.code === 'ArrowDown' || event.code === 'KeyS') {
    slideKeyHeld = false;
  }
});

window.addEventListener('pointerdown', (event) => {
  if (gameState === 'CLEARING') {
    if (cutsceneState === 'RESULT') {
      nextLevel();
    }
    return;
  }
  if (gameState !== 'RUNNING') return;
  pointerStartY = event.clientY;
  swipeConsumed = false;
});

window.addEventListener('pointermove', (event) => {
  if (gameState !== 'RUNNING') return;
  if (!swipeConsumed && event.clientY - pointerStartY > SWIPE_THRESHOLD) {
    swipeConsumed = true;
    slideReleaseOnKeyup = false;
    trySlide();
  }
});

window.addEventListener('pointerup', () => {
  if (gameState !== 'RUNNING') return;
  if (swipeConsumed) return;
  if (cutsceneState !== 'NONE' || failing || caught) return;
  jump();
});

const scoreElement = document.getElementById('hud-score');
const letterToast = document.getElementById('hud-letter-toast');
const dangerFill = document.getElementById('hud-danger-fill');
const grazeSlotElements = [
  document.getElementById('hud-graze-slot-0'),
  document.getElementById('hud-graze-slot-1')
];
const flashElement = document.getElementById('hud-flash');
const fadeElement = document.getElementById('hud-fade');
const levelLabelElement = document.getElementById('hud-level-label');
const progressFill = document.getElementById('hud-progress-fill');
const whiteFadeElement = document.getElementById('hud-white-fade');

const resultElement = document.createElement('div');
resultElement.style.position = 'fixed';
resultElement.style.top = '0';
resultElement.style.left = '0';
resultElement.style.width = '100%';
resultElement.style.height = '100%';
resultElement.style.display = 'none';
resultElement.style.flexDirection = 'column';
resultElement.style.alignItems = 'center';
resultElement.style.justifyContent = 'center';
resultElement.style.fontFamily = 'monospace';
resultElement.style.color = '#2a2118';
resultElement.style.userSelect = 'none';
resultElement.style.pointerEvents = 'none';

const resultTitle = document.createElement('div');
resultTitle.style.fontSize = '42px';
resultTitle.textContent = '信件已送达';

const resultStatsElement = document.createElement('div');
resultStatsElement.style.fontSize = '20px';
resultStatsElement.style.marginTop = '14px';

const resultHint = document.createElement('div');
resultHint.style.fontSize = '16px';
resultHint.style.marginTop = '18px';
resultHint.textContent = '按任意键进入下一关';

resultElement.appendChild(resultTitle);
resultElement.appendChild(resultStatsElement);
resultElement.appendChild(resultHint);
document.body.appendChild(resultElement);

const gameOverElement = document.createElement('div');
gameOverElement.style.position = 'fixed';
gameOverElement.style.top = '0';
gameOverElement.style.left = '0';
gameOverElement.style.width = '100%';
gameOverElement.style.height = '100%';
gameOverElement.style.display = 'none';
gameOverElement.style.flexDirection = 'column';
gameOverElement.style.alignItems = 'center';
gameOverElement.style.justifyContent = 'center';
gameOverElement.style.background = 'rgba(0, 0, 0, 0.55)';
gameOverElement.style.color = '#ffffff';
gameOverElement.style.fontFamily = 'monospace';
gameOverElement.style.userSelect = 'none';

const gameOverTitle = document.createElement('div');
gameOverTitle.style.fontSize = '48px';
gameOverTitle.textContent = '你被抓住了';

const failureReasonElement = document.createElement('div');
failureReasonElement.style.fontSize = '20px';
failureReasonElement.style.marginTop = '10px';
failureReasonElement.style.color = '#ff8a8a';

const finalScoreElement = document.createElement('div');
finalScoreElement.style.fontSize = '28px';
finalScoreElement.style.marginTop = '16px';

const restartHint = document.createElement('div');
restartHint.style.fontSize = '18px';
restartHint.style.marginTop = '16px';
restartHint.textContent = '按 R 键重开';

gameOverElement.appendChild(gameOverTitle);
gameOverElement.appendChild(failureReasonElement);
gameOverElement.appendChild(finalScoreElement);
gameOverElement.appendChild(restartHint);
document.body.appendChild(gameOverElement);

const slideBarLabel = document.getElementById('hud-slide-label');
const slideBarFill = document.getElementById('hud-slide-fill');

const BEST_SCORE_KEY = 'wuyePostmanBestScore';
let bestScore = 0;
try {
  bestScore = parseInt(localStorage.getItem(BEST_SCORE_KEY), 10) || 0;
} catch (e) {
  bestScore = 0;
}

const MUTE_KEY = 'wuyePostmanMuted';
try {
  sfxMuted = localStorage.getItem(MUTE_KEY) === '1';
} catch (e) {}

function createPanelButton(text, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = text;
  btn.style.fontFamily = 'monospace';
  btn.style.fontSize = '20px';
  btn.style.padding = '12px 36px';
  btn.style.margin = '8px';
  btn.style.color = '#e8d9b0';
  btn.style.background = '#1c2b45';
  btn.style.border = '1px solid #8a7a55';
  btn.style.borderRadius = '6px';
  btn.style.cursor = 'pointer';
  btn.addEventListener('mouseenter', () => {
    btn.style.background = '#2e4a75';
    btn.style.color = '#ffffff';
  });
  btn.addEventListener('mouseleave', () => {
    btn.style.background = '#1c2b45';
    btn.style.color = '#e8d9b0';
  });
  btn.addEventListener('click', () => {
    btn.blur();
    onClick();
  });
  return btn;
}

const homeOverlay = document.getElementById('home-overlay');
const homeStats = document.getElementById('home-stats');
const homeStartButton = document.getElementById('home-start-btn');
homeStartButton.addEventListener('click', () => {
  homeStartButton.blur();
  startGame();
});
const homeMuteButton = document.getElementById('home-mute-btn');
homeMuteButton.addEventListener('click', () => {
  homeMuteButton.blur();
  toggleMute();
});

const pauseOverlay = document.createElement('div');
pauseOverlay.style.position = 'fixed';
pauseOverlay.style.top = '0';
pauseOverlay.style.left = '0';
pauseOverlay.style.width = '100%';
pauseOverlay.style.height = '100%';
pauseOverlay.style.display = 'none';
pauseOverlay.style.flexDirection = 'column';
pauseOverlay.style.alignItems = 'center';
pauseOverlay.style.justifyContent = 'center';
pauseOverlay.style.background = 'rgba(0, 0, 0, 0.55)';
pauseOverlay.style.fontFamily = 'monospace';
pauseOverlay.style.userSelect = 'none';
pauseOverlay.style.zIndex = '20';

const pausePanel = document.createElement('div');
pausePanel.style.display = 'flex';
pausePanel.style.flexDirection = 'column';
pausePanel.style.alignItems = 'center';
pausePanel.style.background = 'rgba(16, 20, 32, 0.92)';
pausePanel.style.border = '1px solid #8a7a55';
pausePanel.style.borderRadius = '8px';
pausePanel.style.padding = '36px 56px';

const pauseTitle = document.createElement('div');
pauseTitle.style.fontSize = '30px';
pauseTitle.style.color = '#e8d9b0';
pauseTitle.style.marginBottom = '20px';
pauseTitle.textContent = '游戏暂停';

const pauseResumeButton = createPanelButton('继续游戏', resumeGame);
const pauseHomeButton = createPanelButton('回到主页', goHome);

pausePanel.appendChild(pauseTitle);
pausePanel.appendChild(pauseResumeButton);
pausePanel.appendChild(pauseHomeButton);
pauseOverlay.appendChild(pausePanel);
document.body.appendChild(pauseOverlay);

function updateHomeStats() {
  homeStats.textContent =
    '当前关卡：第 ' + levelNumber + ' 关 · 历史最高分：' + bestScore;
}

function recordBestScore() {
  const score = currentScore();
  if (score > bestScore) {
    bestScore = score;
    try {
      localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
    } catch (e) {}
  }
}

function clearFieldObjects() {
  for (let i = activeObstacles.length - 1; i >= 0; i--) {
    const mesh = activeObstacles[i];
    if (mesh.parent) mesh.parent.remove(mesh);
    obstaclePool.push(mesh);
    activeObstacles.splice(i, 1);
  }
  for (let i = activeCoins.length - 1; i >= 0; i--) {
    const mesh = activeCoins[i];
    if (mesh.parent) mesh.parent.remove(mesh);
    coinPool.push(mesh);
    activeCoins.splice(i, 1);
  }
}

function startGame() {
  startAudio();
  homeOverlay.style.display = 'none';
  pauseOverlay.style.display = 'none';
  restart();
}

function pauseGame() {
  if (gameState !== 'RUNNING') return;
  gameState = 'PAUSED';
  pauseOverlay.style.display = 'flex';
  suspendAudio();
}

function resumeGame() {
  if (gameState !== 'PAUSED') return;
  pauseOverlay.style.display = 'none';
  gameState = 'RUNNING';
  clock.getDelta();
  resumeAudio();
}

function goHome() {
  recordBestScore();
  fadeOutChaseAudio();
  suspendAudio();
  pauseOverlay.style.display = 'none';
  restart();
  clearFieldObjects();
  gameState = 'HOME';
  updateHomeStats();
  homeOverlay.style.display = 'flex';
}

const clock = new THREE.Clock();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function currentScore() {
  return Math.floor(scrollDistance) + bonusScore;
}

function updateGrazeHud() {
  for (let i = 0; i < grazeSlotElements.length; i++) {
    grazeSlotElements[i].classList.toggle('lit', i < grazeCount);
  }
}

function updateGrazeRecovery(move) {
  cleanRunDistance += move;
  if (grazeCount > 0 && cleanRunDistance >= CLEAN_RUN_RESET) {
    grazeCount--;
    cleanRunDistance = 0;
    updateGrazeHud();
  }
}

function triggerFailure(reason) {
  if (failing || caught) return;
  failing = true;
  sliding = false;
  failureReason = reason;
  deathTimer = 0;
  timeScale = 1;
  deathJackStartZ = jack.position.z;
  hardCutChaseAudio();
  playDeathSting();
  canvas.style.transition = 'filter 1.2s ease-out';
  canvas.style.filter = 'saturate(0.15)';
}

function handleGraze() {
  grazeCount++;
  grazeInvulnTimer = GRAZE_INVULN;
  stumbleTimer = STUMBLE_TIME;
  flashTimer = FLASH_TIME;
  shakeTimer = SHAKE_TIME;
  cleanRunDistance = 0;
  updateGrazeHud();
  if (grazeCount === 1) {
    playGrazeCrack();
    duckMaster(0.25);
  }
  if (grazeCount >= 2) triggerFailure('graze');
}

function easeOut(t) {
  return 1 - (1 - t) * (1 - t);
}

function easeInOut(t) {
  return t * t * (3 - 2 * t);
}

function clamp01(t) {
  return Math.max(0, Math.min(1, t));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function resumeAudio() {
  if (!audioCtx || audioCtx.state !== 'suspended') return;
  const p = audioCtx.resume();
  if (p && typeof p.catch === 'function') p.catch(() => {});
}

function suspendAudio() {
  if (!audioCtx || audioCtx.state !== 'running') return;
  const p = audioCtx.suspend();
  if (p && typeof p.catch === 'function') p.catch(() => {});
}

window.addEventListener('pagehide', () => {
  if (audioCtx && audioCtx.state !== 'closed') {
    try {
      audioCtx.close();
    } catch (e) {}
  }
});

function startAudio() {
  if (audioStarted) {
    resumeAudio();
    return;
  }
  const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
  audioStarted = true;
  if (!AudioCtxClass) return;
  audioCtx = new AudioCtxClass();
  masterGain = audioCtx.createGain();
  masterGain.gain.value = sfxMuted ? 0 : MASTER_BASE_LEVEL;
  masterGain.connect(audioCtx.destination);
  bgmGain = audioCtx.createGain();
  bgmGain.gain.value = 0;
  bgmFilter = audioCtx.createBiquadFilter();
  bgmFilter.type = 'lowpass';
  bgmFilter.frequency.value = 500;
  bgmOscA = audioCtx.createOscillator();
  bgmOscA.type = 'triangle';
  bgmOscA.frequency.value = 146.83;
  bgmOscB = audioCtx.createOscillator();
  bgmOscB.type = 'sine';
  bgmOscB.frequency.value = 220;
  bgmOscA.connect(bgmFilter);
  bgmOscB.connect(bgmFilter);
  bgmFilter.connect(bgmGain);
  bgmGain.connect(masterGain);
  bgmOscA.start();
  bgmOscB.start();
  bgmGain.gain.linearRampToValueAtTime(0.16, audioCtx.currentTime + 2);
  initChaseAudio();
  initAmbientAudio();
}

function initChaseAudio() {
  droneGain = audioCtx.createGain();
  droneGain.gain.value = 0;
  droneGain.connect(masterGain);
  const droneFilter = audioCtx.createBiquadFilter();
  droneFilter.type = 'lowpass';
  droneFilter.frequency.value = 260;
  droneFilter.Q.value = 0.8;
  droneFilter.connect(droneGain);
  const droneOscA = audioCtx.createOscillator();
  droneOscA.type = 'sawtooth';
  droneOscA.frequency.value = 55;
  droneOscA.detune.value = -6;
  const droneOscAGain = audioCtx.createGain();
  droneOscAGain.gain.value = 0.5;
  droneOscA.connect(droneOscAGain);
  droneOscAGain.connect(droneFilter);
  const droneOscB = audioCtx.createOscillator();
  droneOscB.type = 'sawtooth';
  droneOscB.frequency.value = 77.78;
  droneOscB.detune.value = 7;
  const droneOscBGain = audioCtx.createGain();
  droneOscBGain.gain.value = 0.4;
  droneOscB.connect(droneOscBGain);
  droneOscBGain.connect(droneFilter);
  const droneLfo = audioCtx.createOscillator();
  droneLfo.type = 'sine';
  droneLfo.frequency.value = 0.08;
  const droneLfoDepth = audioCtx.createGain();
  droneLfoDepth.gain.value = 120;
  droneLfo.connect(droneLfoDepth);
  droneLfoDepth.connect(droneFilter.frequency);
  droneOscA.start();
  droneOscB.start();
  droneLfo.start();

  heartGain = audioCtx.createGain();
  heartGain.gain.value = 0;
  heartGain.connect(masterGain);

  ostGain = audioCtx.createGain();
  ostGain.gain.value = 0;
  ostGain.connect(masterGain);
  ostFilterNode = audioCtx.createBiquadFilter();
  ostFilterNode.type = 'lowpass';
  ostFilterNode.frequency.value = 1400;
  ostFilterNode.connect(ostGain);

  tremGain = audioCtx.createGain();
  tremGain.gain.value = 0;
  tremGain.connect(masterGain);
  const tremLowpass = audioCtx.createBiquadFilter();
  tremLowpass.type = 'lowpass';
  tremLowpass.frequency.value = 2400;
  tremLowpass.connect(tremGain);
  const tremMod = audioCtx.createGain();
  tremMod.gain.value = 0.5;
  tremMod.connect(tremLowpass);
  const tremOsc = audioCtx.createOscillator();
  tremOsc.type = 'triangle';
  tremOsc.frequency.value = 1244.5;
  tremOsc.connect(tremMod);
  tremOsc.start();
  const tremLfo = audioCtx.createOscillator();
  tremLfo.type = 'sine';
  tremLfo.frequency.value = 7;
  const tremLfoDepth = audioCtx.createGain();
  tremLfoDepth.gain.value = 0.4;
  tremLfo.connect(tremLfoDepth);
  tremLfoDepth.connect(tremMod.gain);
  tremLfo.start();

  warningGain = audioCtx.createGain();
  warningGain.gain.value = 0;
  warningGain.connect(masterGain);
}

function setChaseBus(key, node, target, timeConstant) {
  if (chaseBusTargets[key] === target) return;
  chaseBusTargets[key] = target;
  node.gain.setTargetAtTime(target, audioCtx.currentTime, timeConstant);
}

function sfxCanPlay() {
  return !!audioCtx && !sfxMuted;
}

function getNoiseBuffer() {
  if (!noiseBuffer) {
    const len = Math.floor(audioCtx.sampleRate * 0.6);
    noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }
  return noiseBuffer;
}

function registerOneShot(source, nodes) {
  liveSfx.push(nodes);
  source.onended = () => {
    const idx = liveSfx.indexOf(nodes);
    if (idx >= 0) liveSfx.splice(idx, 1);
    for (let i = 0; i < nodes.length; i++) {
      try {
        nodes[i].disconnect();
      } catch (e) {}
    }
  };
}

function killAllSfx() {
  if (!audioCtx) {
    liveSfx.length = 0;
    return;
  }
  const t = audioCtx.currentTime;
  for (let i = liveSfx.length - 1; i >= 0; i--) {
    const nodes = liveSfx[i];
    for (let j = 0; j < nodes.length; j++) {
      const n = nodes[j];
      try {
        if (typeof n.stop === 'function') n.stop(t);
      } catch (e) {}
      try {
        n.disconnect();
      } catch (e) {}
    }
  }
  liveSfx.length = 0;
}

function scheduleThump(time, freq, peak) {
  const osc = audioCtx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, time);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.55, time + 0.12);
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(peak, time + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
  osc.connect(g);
  g.connect(heartGain);
  osc.start(time);
  osc.stop(time + 0.2);
  registerOneShot(osc, [osc, g]);
}

function scheduleHeartbeat(time) {
  const gap = Math.min(0.24, Math.max(0.12, (60 / chaseBpm) * 0.3));
  scheduleThump(time, 95, 0.9);
  scheduleThump(time + gap, 70, 0.5);
}

function scheduleOstinatoNote(time, step) {
  const freq = OSTINATO_PATTERN[step % OSTINATO_PATTERN.length];
  const osc = audioCtx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(freq, time);
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(0.85, time + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
  osc.connect(g);
  g.connect(ostFilterNode);
  osc.start(time);
  osc.stop(time + 0.12);
  registerOneShot(osc, [osc, g]);
}

function updateChaseAudio(delta) {
  if (!audioCtx || audioCtx.state !== 'running') return;
  const now = audioCtx.currentTime;
  const dangerRatio =
    1 - (chaseDistance - chaseCloseDistance) /
        (chaseFarDistance + CHASE_DRIFT - chaseCloseDistance);
  const threat = Math.max(0, Math.min(1,
    dangerRatio + grazeCount * 0.18 + (levelNumber - 1) * 0.06));

  if (!heartActive && threat > 0.5) heartActive = true;
  else if (heartActive && threat < 0.45) heartActive = false;
  if (!ostActive && threat > 0.8) ostActive = true;
  else if (ostActive && threat < 0.75) ostActive = false;

  setChaseBus('drone', droneGain, 0.05, 0.5);
  setChaseBus('heart', heartGain, heartActive ? 0.45 : 0, 0.4);
  setChaseBus('ost', ostGain, ostActive ? 0.4 : 0, 0.3);
  setChaseBus('trem', tremGain, ostActive ? 0.07 : 0, 0.3);

  const targetBpm = 60 + 80 * Math.max(0, Math.min(1, (threat - 0.5) / 0.5));
  chaseBpm += (targetBpm - chaseBpm) * (1 - Math.exp(-1.5 * delta));

  if (heartActive) {
    if (nextBeatTime < now - 0.25) nextBeatTime = now + 0.05;
    while (nextBeatTime < now + 0.25) {
      scheduleHeartbeat(nextBeatTime);
      nextBeatTime += 60 / chaseBpm;
    }
  } else {
    nextBeatTime = now + 0.05;
  }

  if (ostActive) {
    const speedRatio = Math.max(1, currentSpeed() / LEVEL_CONFIG.speedStartBase);
    const interval = 0.2 / speedRatio;
    if (nextNoteTime < now - 0.25) nextNoteTime = now + 0.03;
    while (nextNoteTime < now + 0.2) {
      scheduleOstinatoNote(nextNoteTime, ostStep);
      ostStep++;
      nextNoteTime += interval;
    }
  } else {
    nextNoteTime = now + 0.05;
  }
}

function fadeOutChaseAudio() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  if (droneGain) droneGain.gain.setTargetAtTime(0, t, 0.35);
  if (heartGain) heartGain.gain.setTargetAtTime(0, t, 0.35);
  if (ostGain) ostGain.gain.setTargetAtTime(0, t, 0.35);
  if (tremGain) tremGain.gain.setTargetAtTime(0, t, 0.35);
  if (warningGain) warningGain.gain.setTargetAtTime(0, t, 0.4);
  if (rainGain) rainGain.gain.setTargetAtTime(0, t, 0.5);
  chaseBusTargets.drone = -1;
  chaseBusTargets.heart = -1;
  chaseBusTargets.ost = -1;
  chaseBusTargets.trem = -1;
  chaseBusTargets.warn = -1;
  chaseBusTargets.rain = -1;
  heartActive = false;
  ostActive = false;
  chaseBpm = 60;
  ostStep = 0;
  nextBeatTime = 0;
  nextNoteTime = 0;
  warningBase = 659.25;
  warningNextTime = 0;
  nextStepTime = 0;
  nextHoofTime = 0;
}

function hardCutChaseAudio() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  const buses = [droneGain, heartGain, ostGain, tremGain, warningGain, bgmGain, rainGain];
  for (let i = 0; i < buses.length; i++) {
    const bus = buses[i];
    if (!bus) continue;
    bus.gain.cancelScheduledValues(t);
    bus.gain.setValueAtTime(0, t);
  }
  chaseBusTargets.drone = -1;
  chaseBusTargets.heart = -1;
  chaseBusTargets.ost = -1;
  chaseBusTargets.trem = -1;
  chaseBusTargets.warn = -1;
  chaseBusTargets.rain = -1;
  heartActive = false;
  ostActive = false;
  chaseBpm = 60;
  ostStep = 0;
  nextBeatTime = 0;
  nextNoteTime = 0;
  warningBase = 659.25;
  warningNextTime = 0;
  nextStepTime = 0;
  nextHoofTime = 0;
}

function restoreBgmAudio() {
  if (!audioCtx || !bgmGain) return;
  const t = audioCtx.currentTime;
  bgmGain.gain.cancelScheduledValues(t);
  bgmGain.gain.linearRampToValueAtTime(0.16, t + 1.5);
}

function duckMaster(duration) {
  if (!audioCtx || !masterGain || sfxMuted) return;
  const t = audioCtx.currentTime;
  const g = masterGain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(MASTER_BASE_LEVEL * 0.3, t);
  g.linearRampToValueAtTime(MASTER_BASE_LEVEL, t + duration);
}

function playGrazeCrack() {
  if (!sfxCanPlay()) return;
  const t = audioCtx.currentTime;
  const src = audioCtx.createBufferSource();
  src.buffer = getNoiseBuffer();
  const hp = audioCtx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 3200;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.55, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  src.connect(hp);
  hp.connect(g);
  g.connect(masterGain);
  src.start(t);
  src.stop(t + 0.12);
  registerOneShot(src, [src, hp, g]);
  const ringFreqs = [2093, 2217];
  for (let i = 0; i < ringFreqs.length; i++) {
    const ring = audioCtx.createOscillator();
    ring.type = 'triangle';
    ring.frequency.value = ringFreqs[i];
    const rg = audioCtx.createGain();
    rg.gain.setValueAtTime(0.0001, t);
    rg.gain.exponentialRampToValueAtTime(i === 0 ? 0.18 : 0.14, t + 0.008);
    rg.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    ring.connect(rg);
    rg.connect(masterGain);
    ring.start(t);
    ring.stop(t + 0.16);
    registerOneShot(ring, [ring, rg]);
  }
  const hit = audioCtx.createOscillator();
  hit.type = 'square';
  hit.frequency.setValueAtTime(150, t);
  hit.frequency.exponentialRampToValueAtTime(65, t + 0.1);
  const hit2 = audioCtx.createOscillator();
  hit2.type = 'square';
  hit2.frequency.setValueAtTime(153, t);
  hit2.frequency.exponentialRampToValueAtTime(66, t + 0.1);
  const hg = audioCtx.createGain();
  hg.gain.setValueAtTime(0.0001, t);
  hg.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
  hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  hit.connect(hg);
  hit2.connect(hg);
  hg.connect(masterGain);
  hit.start(t);
  hit.stop(t + 0.16);
  hit2.start(t);
  hit2.stop(t + 0.16);
  registerOneShot(hit, [hit, hit2, hg]);
}

function warningBlip(time, freq, peak) {
  const osc = audioCtx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = freq;
  const osc2 = audioCtx.createOscillator();
  osc2.type = 'triangle';
  osc2.frequency.value = freq * 1.008;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(peak, time + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.15);
  osc.connect(g);
  osc2.connect(g);
  g.connect(warningGain);
  osc.start(time);
  osc.stop(time + 0.18);
  osc2.start(time);
  osc2.stop(time + 0.18);
  registerOneShot(osc, [osc, osc2, g]);
}

function scheduleWarningFigure(time) {
  warningBlip(time, warningBase, 0.3);
  warningBlip(time + 0.17, warningBase * 1.0595, 0.26);
}

function updateGrazeWarningAudio(delta) {
  if (!audioCtx || audioCtx.state !== 'running') return;
  const now = audioCtx.currentTime;
  const active = grazeCount === 1;
  setChaseBus('warn', warningGain, active ? 0.1 : 0, active ? 0.3 : 0.4);
  if (!active) {
    warningBase = 659.25;
    warningNextTime = 0;
    return;
  }
  if (warningNextTime < now - 0.3) warningNextTime = now + 0.05;
  while (warningNextTime < now + 0.3) {
    scheduleWarningFigure(warningNextTime);
    warningBase = Math.min(warningBase * 1.0595, 880);
    warningNextTime += 0.85;
  }
}

function playDeathSting() {
  if (!sfxCanPlay()) return;
  const t = audioCtx.currentTime;
  const dive = audioCtx.createOscillator();
  dive.type = 'sine';
  dive.frequency.setValueAtTime(160, t);
  dive.frequency.exponentialRampToValueAtTime(30, t + 0.7);
  const dg = audioCtx.createGain();
  dg.gain.setValueAtTime(0.0001, t);
  dg.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
  dg.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
  dive.connect(dg);
  dg.connect(masterGain);
  dive.start(t);
  dive.stop(t + 1.0);
  registerOneShot(dive, [dive, dg]);
  const scrape = audioCtx.createBufferSource();
  scrape.buffer = getNoiseBuffer();
  const bp = audioCtx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(4500, t + 0.05);
  bp.frequency.exponentialRampToValueAtTime(850, t + 0.5);
  bp.Q.value = 9;
  const sg = audioCtx.createGain();
  sg.gain.setValueAtTime(0.0001, t + 0.05);
  sg.gain.exponentialRampToValueAtTime(0.3, t + 0.07);
  sg.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
  scrape.connect(bp);
  bp.connect(sg);
  sg.connect(masterGain);
  scrape.start(t + 0.05);
  scrape.stop(t + 0.65);
  registerOneShot(scrape, [scrape, bp, sg]);
  const tings = [2980, 4470, 6120];
  for (let i = 0; i < tings.length; i++) {
    const ting = audioCtx.createOscillator();
    ting.type = 'triangle';
    ting.frequency.value = tings[i];
    const tg = audioCtx.createGain();
    tg.gain.setValueAtTime(0.0001, t + 0.05);
    tg.gain.exponentialRampToValueAtTime(0.05, t + 0.06);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    ting.connect(tg);
    tg.connect(masterGain);
    ting.start(t + 0.05);
    ting.stop(t + 0.35);
    registerOneShot(ting, [ting, tg]);
  }
}

function playBoardCue() {
  if (!sfxCanPlay()) return;
  const t = Math.max(audioCtx.currentTime, nextCueTime);
  nextCueTime = t + 0.12;
  const tok = audioCtx.createOscillator();
  tok.type = 'triangle';
  tok.frequency.setValueAtTime(196, t);
  tok.frequency.exponentialRampToValueAtTime(180, t + 0.1);
  const harmonic = audioCtx.createOscillator();
  harmonic.type = 'sine';
  harmonic.frequency.value = 392;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.3, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  const hg = audioCtx.createGain();
  hg.gain.setValueAtTime(0.0001, t);
  hg.gain.exponentialRampToValueAtTime(0.1, t + 0.008);
  hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  tok.connect(g);
  g.connect(masterGain);
  harmonic.connect(hg);
  hg.connect(masterGain);
  tok.start(t);
  tok.stop(t + 0.16);
  harmonic.start(t);
  harmonic.stop(t + 0.12);
  registerOneShot(tok, [tok, g, harmonic, hg]);
}

function playCatCue() {
  if (!sfxCanPlay()) return;
  const t = audioCtx.currentTime;
  const chirpFreqs = [1568, 1175];
  for (let i = 0; i < chirpFreqs.length; i++) {
    const ct = t + i * 0.09;
    const chirp = audioCtx.createOscillator();
    chirp.type = 'sine';
    chirp.frequency.setValueAtTime(chirpFreqs[i], ct);
    chirp.frequency.exponentialRampToValueAtTime(chirpFreqs[i] * 0.82, ct + 0.06);
    const cg = audioCtx.createGain();
    cg.gain.setValueAtTime(0.0001, ct);
    cg.gain.exponentialRampToValueAtTime(i === 0 ? 0.22 : 0.18, ct + 0.008);
    cg.gain.exponentialRampToValueAtTime(0.0001, ct + 0.07);
    chirp.connect(cg);
    cg.connect(masterGain);
    chirp.start(ct);
    chirp.stop(ct + 0.09);
    registerOneShot(chirp, [chirp, cg]);
  }
}

function initAmbientAudio() {
  rainGain = audioCtx.createGain();
  rainGain.gain.value = 0;
  rainGain.connect(masterGain);
  const rainLowpass = audioCtx.createBiquadFilter();
  rainLowpass.type = 'lowpass';
  rainLowpass.frequency.value = 950;
  rainLowpass.connect(rainGain);
  const rainHighpass = audioCtx.createBiquadFilter();
  rainHighpass.type = 'highpass';
  rainHighpass.frequency.value = 160;
  rainHighpass.connect(rainLowpass);
  const rainSource = audioCtx.createBufferSource();
  rainSource.buffer = getNoiseBuffer();
  rainSource.loop = true;
  rainSource.connect(rainHighpass);
  rainSource.start();
  const rainLfo = audioCtx.createOscillator();
  rainLfo.type = 'sine';
  rainLfo.frequency.value = 0.06;
  const rainLfoDepth = audioCtx.createGain();
  rainLfoDepth.gain.value = 260;
  rainLfo.connect(rainLfoDepth);
  rainLfoDepth.connect(rainLowpass.frequency);
  rainLfo.start();
}

function scheduleFootstep(time) {
  const src = audioCtx.createBufferSource();
  src.buffer = getNoiseBuffer();
  const lp = audioCtx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 430;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(0.055, time + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.075);
  src.connect(lp);
  lp.connect(g);
  g.connect(masterGain);
  src.start(time);
  src.stop(time + 0.09);
  registerOneShot(src, [src, lp, g]);
  const thud = audioCtx.createOscillator();
  thud.type = 'sine';
  thud.frequency.setValueAtTime(78, time);
  thud.frequency.exponentialRampToValueAtTime(52, time + 0.05);
  const tg = audioCtx.createGain();
  tg.gain.setValueAtTime(0.0001, time);
  tg.gain.exponentialRampToValueAtTime(0.045, time + 0.008);
  tg.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);
  thud.connect(tg);
  tg.connect(masterGain);
  thud.start(time);
  thud.stop(time + 0.08);
  registerOneShot(thud, [thud, tg]);
}

function scheduleHoofClip(time) {
  const src = audioCtx.createBufferSource();
  src.buffer = getNoiseBuffer();
  const lp = audioCtx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 300;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(0.03, time + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
  src.connect(lp);
  lp.connect(g);
  g.connect(masterGain);
  src.start(time);
  src.stop(time + 0.06);
  registerOneShot(src, [src, lp, g]);
  const thud = audioCtx.createOscillator();
  thud.type = 'sine';
  thud.frequency.value = 88;
  const tg = audioCtx.createGain();
  tg.gain.setValueAtTime(0.0001, time);
  tg.gain.exponentialRampToValueAtTime(0.022, time + 0.006);
  tg.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
  thud.connect(tg);
  tg.connect(masterGain);
  thud.start(time);
  thud.stop(time + 0.06);
  registerOneShot(thud, [thud, tg]);
}

function scheduleHoofPattern(time) {
  const count = 3 + Math.floor(Math.random() * 3);
  let t = time;
  for (let i = 0; i < count; i++) {
    scheduleHoofClip(t);
    t += 0.1 + Math.random() * 0.035;
  }
}

function updateAmbientAudio(delta) {
  if (!audioCtx || audioCtx.state !== 'running') return;
  const now = audioCtx.currentTime;
  setChaseBus('rain', rainGain, 0.05, 0.6);
  const stepInterval = Math.min(0.4, Math.max(0.16, 3.4 / currentSpeed()));
  if (nextStepTime < now - 0.3) nextStepTime = now + 0.05;
  while (nextStepTime < now + 0.15) {
    scheduleFootstep(nextStepTime);
    nextStepTime += stepInterval;
  }
  if (nextHoofTime < now - 2) nextHoofTime = now + 3 + Math.random() * 5;
  if (now >= nextHoofTime) {
    scheduleHoofPattern(now + 0.1);
    nextHoofTime = now + 6 + Math.random() * 8;
  }
}

function playReliefBell() {
  if (!sfxCanPlay()) return;
  const t = audioCtx.currentTime + 0.05;
  const notes = [523.25, 659.25, 783.99];
  for (let i = 0; i < notes.length; i++) {
    const nt = t + i * 0.24;
    const f = notes[i];
    const fund = audioCtx.createOscillator();
    fund.type = 'sine';
    fund.frequency.value = f;
    const partial = audioCtx.createOscillator();
    partial.type = 'sine';
    partial.frequency.value = f * 2.003;
    const bellPartial = audioCtx.createOscillator();
    bellPartial.type = 'sine';
    bellPartial.frequency.value = f * 2.98;
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, nt);
    g.gain.exponentialRampToValueAtTime(0.2 - i * 0.025, nt + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, nt + 1.5);
    const pg = audioCtx.createGain();
    pg.gain.value = 0.35;
    const bg = audioCtx.createGain();
    bg.gain.value = 0.12;
    fund.connect(g);
    partial.connect(pg);
    pg.connect(g);
    bellPartial.connect(bg);
    bg.connect(g);
    g.connect(masterGain);
    fund.start(nt);
    fund.stop(nt + 1.6);
    partial.start(nt);
    partial.stop(nt + 1.6);
    bellPartial.start(nt);
    bellPartial.stop(nt + 1.6);
    registerOneShot(fund, [fund, partial, bellPartial, g, pg, bg]);
  }
}

function playClearRelief() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  const staggered = [
    ['warn', warningGain, 0.15],
    ['ost', ostGain, 0.2],
    ['trem', tremGain, 0.2],
    ['heart', heartGain, 0.3],
    ['drone', droneGain, 0.45],
    ['rain', rainGain, 0.5]
  ];
  for (let i = 0; i < staggered.length; i++) {
    const entry = staggered[i];
    if (entry[1]) entry[1].gain.setTargetAtTime(0, t, entry[2]);
    chaseBusTargets[entry[0]] = -1;
  }
  heartActive = false;
  ostActive = false;
  chaseBpm = 60;
  ostStep = 0;
  nextBeatTime = 0;
  nextNoteTime = 0;
  warningBase = 659.25;
  warningNextTime = 0;
  nextStepTime = 0;
  nextHoofTime = 0;
  playReliefBell();
}

function applyMuteAudio() {
  if (!audioCtx || !masterGain) return;
  const t = audioCtx.currentTime;
  const g = masterGain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(sfxMuted ? 0 : MASTER_BASE_LEVEL, t + 0.04);
}

function toggleMute() {
  sfxMuted = !sfxMuted;
  try {
    localStorage.setItem(MUTE_KEY, sfxMuted ? '1' : '0');
  } catch (e) {}
  applyMuteAudio();
  updateMuteButton();
}

function updateMuteButton() {
  homeMuteButton.textContent = sfxMuted ? '取消静音' : '静音';
  homeMuteButton.setAttribute('aria-pressed', sfxMuted ? 'true' : 'false');
}

function setBgmMood(calm) {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  if (calm) {
    bgmOscA.frequency.linearRampToValueAtTime(174.61, t + 2);
    bgmOscB.frequency.linearRampToValueAtTime(261.63, t + 2);
    bgmFilter.frequency.linearRampToValueAtTime(900, t + 2);
  } else {
    bgmOscA.frequency.linearRampToValueAtTime(146.83, t + 1);
    bgmOscB.frequency.linearRampToValueAtTime(220, t + 1);
    bgmFilter.frequency.linearRampToValueAtTime(500, t + 1);
  }
}

function playClick() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(2200, t);
  osc.frequency.exponentialRampToValueAtTime(900, t + 0.06);
  gain.gain.setValueAtTime(0.75, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(t);
  osc.stop(t + 0.1);
  const bufferSize = Math.floor(audioCtx.sampleRate * 0.03);
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
  }
  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;
  const noiseFilter = audioCtx.createBiquadFilter();
  noiseFilter.type = 'highpass';
  noiseFilter.frequency.value = 3000;
  const noiseGain = audioCtx.createGain();
  noiseGain.gain.setValueAtTime(0.45, t);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
  noise.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(masterGain);
  noise.start(t);
}

function applyLevelLampLayout() {
  let offCount = Math.min(
    lamps.length,
    LEVEL_CONFIG.lampOffBase + (levelNumber - 1) * LEVEL_CONFIG.lampOffStep
  );
  if (levelNumber % LEVEL_CONFIG.fogNightEvery === 0) {
    offCount = Math.max(
      offCount,
      Math.floor(lamps.length * LEVEL_CONFIG.fogNightLampOffRatio)
    );
  }
  for (let i = 0; i < lamps.length; i++) {
    const lamp = lamps[i];
    const off = ((i * 5 + levelNumber * 3) % lamps.length) < offCount;
    lamp.on = !off;
    if (off) {
      lamp.bulb.material.color.setHex(0x3a3f47);
      lamp.halo.visible = false;
    } else {
      lamp.bulb.material.color.setHex(0xffd27d);
      lamp.halo.visible = true;
      lamp.halo.material.opacity = 0.3;
    }
  }
}

function computeLevelTarget(level) {
  const capped = Math.min(level, LEVEL_CONFIG.targetMaxLevel);
  return LEVEL_CONFIG.targetBase + (capped - 1) * LEVEL_CONFIG.targetStep;
}

function currentSpeed() {
  const progress = Math.max(0, scrollDistance - levelStartScroll);
  const ratio = Math.min(1, progress / levelTarget);
  return levelSpeedStart + (levelSpeedCap - levelSpeedStart) * ratio;
}

function applyLevelSettings() {
  levelTarget = computeLevelTarget(levelNumber);
  levelSpeedStart =
    LEVEL_CONFIG.speedStartBase + (levelNumber - 1) * LEVEL_CONFIG.speedStartStep;
  levelSpeedCap =
    LEVEL_CONFIG.speedCapBase + (levelNumber - 1) * LEVEL_CONFIG.speedCapStep;
  let far = Math.max(
    LEVEL_CONFIG.fogFarMin,
    LEVEL_CONFIG.fogFarBase - (levelNumber - 1) * LEVEL_CONFIG.fogFarStep
  );
  if (levelNumber % LEVEL_CONFIG.fogNightEvery === 0) {
    far = Math.max(LEVEL_CONFIG.fogNightFarMin, far - LEVEL_CONFIG.fogNightReduction);
  }
  levelFogFar = far;
  scene.fog.far = far;
  jackBaseDistance = Math.max(
    LEVEL_CONFIG.jackBaseMin,
    LEVEL_CONFIG.jackBaseStart - (levelNumber - 1) * LEVEL_CONFIG.jackBaseStep
  );
  chaseCloseDistance = Math.max(
    LEVEL_CONFIG.chaseCloseMin,
    jackBaseDistance - LEVEL_CONFIG.chaseCloseOffset
  );
  chaseFarDistance = jackBaseDistance + LEVEL_CONFIG.chaseFarOffset;
  for (let i = activeObstacles.length - 1; i >= 0; i--) {
    const mesh = activeObstacles[i];
    if (mesh.parent) mesh.parent.remove(mesh);
    activeObstacles.splice(i, 1);
  }
  obstaclePool.length = 0;
  applyLevelLampLayout();
}

function updateDeath(delta) {
  deathTimer += delta;
  timeScale = deathTimer < DEATH_SLOW_RAMP
    ? 1 - (deathTimer / DEATH_SLOW_RAMP) * (1 - DEATH_SLOW_MIN)
    : DEATH_SLOW_MIN;

  const move = currentSpeed() * delta * timeScale;
  scrollDistance += move;
  for (let i = 0; i < segments.length; i++) {
    segments[i].position.z += move;
  }

  const lunge = easeOut(Math.min(1, deathTimer / DEATH_LUNGE_TIME));
  jack.position.set(
    player.position.x,
    0,
    deathJackStartZ + (0.55 - deathJackStartZ) * lunge
  );
  jackBody.rotation.x = -0.5 * lunge;
  jackArm.rotation.x = -1.3 * lunge;

  const fall = easeOut(
    Math.min(1, Math.max(0, (deathTimer - DEATH_FALL_DELAY) / DEATH_FALL_TIME))
  );
  playerBody.rotation.x = -1.45 * fall;

  if (deathTimer >= DEATH_FADE_START) {
    fadeElement.style.opacity = String(
      Math.min(1, (deathTimer - DEATH_FADE_START) / DEATH_FADE_TIME)
    );
  }
  if (deathTimer >= DEATH_FADE_START + DEATH_FADE_TIME) {
    failing = false;
    caught = true;
    gameState = 'GAMEOVER';
    recordBestScore();
    failureReasonElement.textContent =
      failureReason === 'graze' ? '他第二次追上了你' : '你正面撞了上去';
    finalScoreElement.textContent = '最终分数: ' + currentScore();
    gameOverElement.style.display = 'flex';
  }
}

function startClearCutscene() {
  gameState = 'CLEARING';
  cutsceneState = 'BREATHING';
  cutsceneTimer = 0;
  clickPlayed = false;
  stumbleTimer = 0;
  playerBody.rotation.z = 0;
  sliding = false;
  slideEnterTimer = 0;
  slideExitTilt = 0;
  slideExitY = 0;
  slideKeyHeld = false;
  slideReleaseOnKeyup = false;
  slideNudge = 0;
  playerBody.rotation.x = 0;
  slideBarLabel.textContent = '滑铲可用';
  slideBarFill.style.width = '100%';
  slideBarFill.className = 'hud-slide-fill hud-slide-ready';
  heldLetter.visible = false;
  postbox.visible = false;
  progressFill.style.width = '100%';
  setBgmMood(true);
  for (let i = 0; i < lamps.length; i++) {
    const lamp = lamps[i];
    lamp.on = true;
    lamp.bulb.material.color.setHex(0xffe9b0);
    lamp.halo.visible = true;
    lamp.halo.material.opacity = 0.45;
  }
}

function updateCutscene(delta) {
  cutsceneTimer += delta;
  updateRain(delta);

  if (cutsceneState === 'BREATHING') {
    const t = clamp01(cutsceneTimer / BREATHING_TIME);
    const move = currentSpeed() * delta * (1 - easeOut(t));
    scrollDistance += move;
    for (let i = 0; i < segments.length; i++) {
      segments[i].position.z += move;
    }
    scene.fog.far = levelFogFar + FOG_CLEAR_BONUS * easeOut(t);
    playerBody.position.y += (0 - playerBody.position.y) * (1 - Math.exp(-8 * delta));
    if (cutsceneTimer >= BREATHING_TIME) {
      cutsceneState = 'TAKING_LETTER';
      cutsceneTimer = 0;
      walkStartX = player.position.x;
      heldLetter.visible = true;
    }
  } else if (cutsceneState === 'TAKING_LETTER') {
    const flapT = clamp01(cutsceneTimer / 0.6);
    satchelFlapPivot.rotation.x = -2.2 * easeOut(flapT);
    const lt = easeInOut(clamp01((cutsceneTimer - 0.4) / 1.2));
    heldLetter.position.set(
      lerp(0.3, 0, lt),
      lerp(-0.22, 0.15, lt),
      lerp(-0.28, 0.42, lt)
    );
    heldLetter.rotation.set(lerp(0.4, -0.15, lt), lerp(-0.4, 0, lt), 0);
    if (cutsceneTimer >= TAKING_LETTER_TIME) {
      cutsceneState = 'WALKING_TO_POSTBOX';
      cutsceneTimer = 0;
      postbox.visible = true;
    }
  } else if (cutsceneState === 'WALKING_TO_POSTBOX') {
    const t = easeInOut(clamp01(cutsceneTimer / WALKING_TIME));
    player.position.x = lerp(walkStartX, 4.4, t);
    player.position.z = lerp(0, -2, t);
    player.rotation.y = (Math.PI / 2) * clamp01(cutsceneTimer / 0.8);
    walkPhase += delta * 11;
    playerBody.position.y = Math.abs(Math.sin(walkPhase)) * 0.06;
    if (cutsceneTimer >= WALKING_TIME) {
      cutsceneState = 'INSERTING';
      cutsceneTimer = 0;
      playerBody.remove(heldLetter);
      scene.add(heldLetter);
      heldLetter.position.set(4.7, 0.5, -2);
      heldLetter.rotation.set(-0.3, Math.PI / 2, 0);
    }
  } else if (cutsceneState === 'INSERTING') {
    const t = clamp01(cutsceneTimer / INSERTING_TIME);
    const moveT = easeInOut(clamp01(t / 0.65));
    heldLetter.position.set(lerp(4.7, 4.95, moveT), lerp(0.5, 1.05, moveT), -2);
    heldLetter.scale.setScalar(Math.max(0.001, 1 - clamp01((t - 0.65) / 0.3)));
    if (cutsceneTimer >= 0.95 && !clickPlayed) {
      playClick();
      clickPlayed = true;
      playClearRelief();
    }
    if (cutsceneTimer >= INSERTING_TIME) {
      cutsceneState = 'FREEZE';
      cutsceneTimer = 0;
    }
  } else if (cutsceneState === 'FREEZE') {
    const glowT = clamp01(cutsceneTimer / 0.8);
    postboxRedMaterial.emissiveIntensity = Math.sin(glowT * Math.PI) * 0.9;
    if (cutsceneTimer >= 0.8) {
      whiteFadeElement.style.opacity = String(clamp01((cutsceneTimer - 0.8) / 1.0));
    }
    if (cutsceneTimer >= FREEZE_TIME) {
      cutsceneState = 'RESULT';
      resultStatsElement.textContent =
        '用时 ' + levelTime.toFixed(1) + ' 秒 · 擦撞 ' + grazeCount +
        ' 次 · 信件 ' + lettersCollected + ' 封';
      resultElement.style.display = 'flex';
    }
  }

  const frameX = postbox.visible
    ? (player.position.x + postbox.position.x) / 2
    : player.position.x;
  const frameZ = postbox.visible
    ? (player.position.z + postbox.position.z) / 2
    : player.position.z;
  camera.position.x +=
    (frameX * 0.55 - camera.position.x) * (1 - Math.exp(-2.5 * delta));
  camera.position.y += (4.3 - camera.position.y) * (1 - Math.exp(-2.5 * delta));
  camera.position.z +=
    (frameZ + 8.6 - camera.position.z) * (1 - Math.exp(-2.5 * delta));
  camera.lookAt(frameX, 1.0, frameZ);
  camera.fov += (BASE_FOV - camera.fov) * (1 - Math.exp(-3 * delta));
  camera.updateProjectionMatrix();
}

function updateProgressHud() {
  const progress = Math.max(0, scrollDistance - levelStartScroll);
  progressFill.style.width =
    (Math.min(1, progress / levelTarget) * 100).toFixed(1) + '%';
}

function resetRunState() {
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    segment.position.z = GROUND_FRONT_Z - SEGMENT_LENGTH / 2 - i * SEGMENT_LENGTH;
    populateSegment(segment, i !== 0);
  }
  clearParticles();
  player.position.set(0, 0, 0);
  player.rotation.set(0, 0, 0);
  playerBody.position.y = 0;
  playerBody.rotation.set(0, 0, 0);
  velocityY = 0;
  onGround = true;
  laneIndex = 1;
  failing = false;
  caught = false;
  deathTimer = 0;
  deathJackStartZ = jackBaseDistance;
  timeScale = 1;
  failureReason = '';
  grazeCount = 0;
  grazeInvulnTimer = 0;
  stumbleTimer = 0;
  flashTimer = 0;
  shakeTimer = 0;
  cleanRunDistance = 0;
  cutsceneState = 'NONE';
  cutsceneTimer = 0;
  clickPlayed = false;
  walkPhase = 0;
  fovKick = 0;
  runBobPhase = 0;
  sliding = false;
  slideTimer = 0;
  slideCooldown = 0;
  slideStandupTimer = 0;
  slideEnterTimer = 0;
  slideExitTilt = 0;
  slideExitY = 0;
  slideKeyHeld = false;
  slideReleaseOnKeyup = false;
  slideNudge = 0;
  slideBarLabel.textContent = '滑铲可用';
  slideBarFill.style.width = '100%';
  slideBarFill.className = 'hud-slide-fill hud-slide-ready';
  toastTimer = 0;
  letterToast.style.opacity = '0';
  lightPoolMaterial.opacity = 0;
  lightPool.visible = false;
  chaseDistance = jackBaseDistance;
  chaseTarget = jackBaseDistance;
  chasePhase = 0;
  jack.position.set(0, 0, jackBaseDistance);
  jackBody.position.y = 0;
  jackBody.rotation.set(0, 0, 0);
  jackArm.rotation.set(0, 0, -0.6);
  bladeMaterial.emissiveIntensity = 0;
  dangerFill.style.width = '0%';
  heldLetter.visible = false;
  if (heldLetter.parent !== playerBody) {
    scene.remove(heldLetter);
    playerBody.add(heldLetter);
  }
  heldLetter.position.set(0.3, -0.22, -0.28);
  heldLetter.rotation.set(0, 0, 0);
  heldLetter.scale.setScalar(1);
  satchelFlapPivot.rotation.x = 0;
  postbox.visible = false;
  postboxRedMaterial.emissiveIntensity = 0;
  whiteFadeElement.style.opacity = '0';
  resultElement.style.display = 'none';
  camera.position.set(0, CAMERA_BASE_Y, CAMERA_BASE_Z);
  camera.lookAt(0, CAMERA_LOOK_Y, CAMERA_LOOK_AHEAD_Z);
  camera.fov = BASE_FOV;
  camera.updateProjectionMatrix();
  updateGrazeHud();
  updateProgressHud();
}

function restart() {
  gameState = 'RUNNING';
  killAllSfx();
  restoreBgmAudio();
  scrollDistance = 0;
  bonusScore = 0;
  levelNumber = 1;
  levelStartScroll = 0;
  levelTime = 0;
  lettersCollected = 0;
  applyLevelSettings();
  setBgmMood(false);
  canvas.style.transition = 'none';
  canvas.style.filter = '';
  fadeElement.style.opacity = '0';
  flashElement.style.opacity = '0';
  gameOverElement.style.display = 'none';
  levelLabelElement.textContent = '第 1 关';
  resetRunState();
}

function nextLevel() {
  gameState = 'RUNNING';
  killAllSfx();
  levelNumber++;
  levelStartScroll = scrollDistance;
  levelTime = 0;
  lettersCollected = 0;
  applyLevelSettings();
  setBgmMood(false);
  levelLabelElement.textContent = '第 ' + levelNumber + ' 关';
  resetRunState();
}

function aabbOverlap(ax, ay, az, ahx, ahy, ahz, bx, by, bz, bhx, bhy, bhz) {
  return (
    Math.abs(ax - bx) < ahx + bhx &&
    Math.abs(ay - by) < ahy + bhy &&
    Math.abs(az - bz) < ahz + bhz
  );
}

function checkCollisions() {
  const px = player.position.x;
  const pyHalf = sliding ? PLAYER_HALF.y * SLIDE_BOX_SCALE : PLAYER_HALF.y;
  const py = sliding
    ? player.position.y - 0.5 + pyHalf
    : player.position.y;

  if (grazeInvulnTimer <= 0) {
    for (let i = 0; i < activeObstacles.length; i++) {
      const obstacle = activeObstacles[i];
      const oz = obstacle.position.z + obstacle.parent.position.z;
      const dx = Math.abs(px - obstacle.position.x);
      const dy = Math.abs(py - obstacle.userData.colCenterY);
      const dz = Math.abs(oz);

      const obstacleFrontalHalfY = obstacle.userData.colHalfY * 0.95;
      const obstacleGrazeHalfY = obstacle.userData.colHalfY * 0.6;

      const frontalX = (PLAYER_HALF.x + FRONTAL_BOX_HALF.x) - dx;
      const frontalY = (pyHalf + obstacleFrontalHalfY) - dy;
      const frontalZ = (PLAYER_HALF.z + FRONTAL_BOX_HALF.z) - dz;
      if (frontalX <= 0 || frontalY <= 0 || frontalZ <= 0) continue;

      const coreX = (PLAYER_HALF.x + GRAZE_BOX_HALF.x) - dx;
      const coreY = (pyHalf + obstacleGrazeHalfY) - dy;
      const depth = Math.min(frontalX, frontalY);

      if (coreX > 0 && coreY > 0 && depth >= GRAZE_DEPTH_THRESHOLD) {
        triggerFailure('frontal');
      } else {
        handleGraze();
      }
      return;
    }
  }

  for (let i = activeCoins.length - 1; i >= 0; i--) {
    const coin = activeCoins[i];
    const cz = coin.position.z + coin.parent.position.z;
    if (
      aabbOverlap(
        px, py, 0, PLAYER_HALF.x, pyHalf, PLAYER_HALF.z,
        coin.position.x, coin.position.y, cz,
        COIN_HALF.x, COIN_HALF.y, COIN_HALF.z
      )
    ) {
      bonusScore += COIN_SCORE;
      lettersCollected++;
      toastTimer = 0.9;
      spawnBurst(
        coinParticlePool, coinParticleMaterial,
        coin.position.x, coin.position.y, cz,
        COIN_BURST_COUNT, COIN_BURST_LIFE, COIN_BURST_SPREAD, 2.5
      );
      releaseToPool(coin, coinPool);
      activeCoins.splice(i, 1);
    }
  }
}

function updateJack(delta) {
  if (!failing && !caught) {
    chaseTarget += (chaseFarDistance - chaseTarget) * (1 - Math.exp(-CHASE_RECOVER_RATE * delta));
  }
  chaseDistance += (chaseTarget - chaseDistance) * (1 - Math.exp(-CHASE_LERP * delta));
  chasePhase += delta;

  const jackZ = chaseDistance + Math.sin(chasePhase * 1.4) * CHASE_DRIFT;
  jack.position.set(player.position.x, 0, jackZ);
  jackBody.position.y = Math.abs(Math.sin(chasePhase * 3.2)) * 0.06;
  jackBody.rotation.z = Math.sin(chasePhase * 1.6) * 0.05;
  bladeMaterial.emissiveIntensity =
    Math.pow(Math.max(0, Math.sin(chasePhase * BLADE_FLASH_SPEED)), 10) * 0.9;

  const dangerRatio =
    1 - (chaseDistance - chaseCloseDistance) /
        (chaseFarDistance + CHASE_DRIFT - chaseCloseDistance);
  dangerFill.style.width =
    (Math.max(0, Math.min(1, dangerRatio)) * 100).toFixed(1) + '%';
}

function update(delta) {
  if (cutsceneState !== 'NONE') {
    updateCutscene(delta);
    return;
  }

  updateRain(delta);

  levelTime += delta;

  const move = currentSpeed() * (sliding ? 1 + SLIDE_SPEED_BONUS : 1) * delta;
  scrollDistance += move;
  updateGrazeRecovery(move);

  if (scrollDistance - levelStartScroll >= levelTarget) {
    startClearCutscene();
    return;
  }

  if (sliding) {
    if (slideReleaseOnKeyup && !slideKeyHeld) {
      endSlide();
    } else {
      slideTimer -= delta;
      if (slideTimer <= 0) endSlide();
    }
  }
  if (slideCooldown > 0) slideCooldown -= delta;
  if (slideStandupTimer > 0) slideStandupTimer -= delta;
  if (slideEnterTimer > 0) slideEnterTimer -= delta;

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    segment.position.z += move;
    if (segment.position.z - SEGMENT_LENGTH / 2 > GROUND_FRONT_Z) {
      segment.position.z -= SEGMENT_COUNT * SEGMENT_LENGTH;
      populateSegment(segment, true);
    }
  }

  velocityY -= GRAVITY * delta;
  player.position.y += velocityY * delta;
  if (player.position.y <= 0) {
    if (!onGround) {
      fovKick = LANDING_FOV_KICK;
      spawnBurst(
        dustParticlePool, dustParticleMaterial,
        player.position.x, -0.42, 0,
        DUST_BURST_COUNT, DUST_BURST_LIFE, DUST_BURST_SPREAD, 1.2
      );
    }
    player.position.y = 0;
    velocityY = 0;
    onGround = true;
  }

  const targetX = LANE_X[laneIndex] + (sliding ? slideNudge : 0);
  player.position.x +=
    (targetX - player.position.x) * (1 - Math.exp(-LANE_SMOOTHNESS * delta));

  if (sliding) {
    const e = slideEnterTimer > 0 ? 1 - slideEnterTimer / SLIDE_ENTER : 1;
    const eased = 1 - (1 - e) * (1 - e);
    playerBody.rotation.x = SLIDE_TILT * eased;
    playerBody.position.y = SLIDE_CROUCH_Y * eased;
  } else if (slideStandupTimer > 0) {
    const k = 1 - slideStandupTimer / SLIDE_STANDUP;
    playerBody.rotation.x = slideExitTilt * (1 - k);
    playerBody.position.y = slideExitY * (1 - k);
  } else if (onGround) {
    runBobPhase += RUN_BOB_SPEED * delta;
    playerBody.position.y = RUN_BOB_HEIGHT * (Math.sin(runBobPhase) * 0.5 + 0.5);
  } else {
    playerBody.position.y +=
      (0 - playerBody.position.y) * (1 - Math.exp(-RUN_BOB_AIR_RETURN * delta));
  }

  for (let i = 0; i < activeObstacles.length; i++) {
    const obstacle = activeObstacles[i];
    const type = obstacle.userData.type;
    if (type === 'drunk') {
      obstacle.position.x = obstacle.userData.baseX +
        Math.sin(chasePhase * LEVEL_CONFIG.drunkSwaySpeed + obstacle.userData.phase) *
        LEVEL_CONFIG.drunkSwayAmplitude;
    } else if (type === 'cat') {
      if (obstacle.userData.catState === 'waiting') {
        const wz = obstacle.position.z + obstacle.parent.position.z;
        if (wz > -LEVEL_CONFIG.catTriggerDistance) {
          obstacle.userData.catState = 'dashing';
          playCatCue();
        }
      } else {
        obstacle.position.x += (obstacle.userData.baseX - obstacle.position.x) *
          (1 - Math.exp(-LEVEL_CONFIG.catDashLerp * delta));
      }
    }
  }

  updateJack(delta);
  updateChaseAudio(delta);
  updateGrazeWarningAudio(delta);
  updateAmbientAudio(delta);

  let poolTarget = 0;
  for (let i = 0; i < lamps.length; i++) {
    const lamp = lamps[i];
    if (!lamp.on) continue;
    const lampWorldZ = lamp.group.position.z + lamp.segment.position.z;
    if (Math.abs(lampWorldZ) < LIGHT_POOL_RANGE) {
      lightPool.position.set(lamp.group.position.x * 0.72, -0.44, lampWorldZ);
      poolTarget = 1 - Math.abs(lampWorldZ) / LIGHT_POOL_RANGE;
      break;
    }
  }
  lightPoolMaterial.opacity +=
    (poolTarget - lightPoolMaterial.opacity) * (1 - Math.exp(-10 * delta));
  lightPool.visible = lightPoolMaterial.opacity > 0.02;

  camera.position.x +=
    (player.position.x - camera.position.x) * (1 - Math.exp(-CAMERA_LERP_X * delta));
  const desiredCamY = CAMERA_BASE_Y + player.position.y * CAMERA_Y_FOLLOW;
  camera.position.y +=
    (desiredCamY - camera.position.y) * (1 - Math.exp(-CAMERA_LERP_Y * delta));

  if (shakeTimer > 0) {
    shakeTimer -= delta;
    const amp = SHAKE_AMPLITUDE * Math.max(0, shakeTimer / SHAKE_TIME);
    camera.position.x += (Math.random() - 0.5) * amp;
    camera.position.y += (Math.random() - 0.5) * amp * 0.7;
  }

  camera.lookAt(player.position.x, CAMERA_LOOK_Y, CAMERA_LOOK_AHEAD_Z);

  lampGlowLight.position.set(player.position.x, 2.6, player.position.z + 0.5);

  fovKick *= Math.exp(-FOV_KICK_DECAY * delta);
  const targetFov = BASE_FOV + (onGround ? 0 : JUMP_FOV_BONUS) + fovKick;
  camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-FOV_LERP * delta));
  camera.updateProjectionMatrix();

  for (let i = 0; i < activeCoins.length; i++) {
    activeCoins[i].rotation.y += COIN_SPIN * delta;
  }

  checkCollisions();

  updateParticles(delta);

  if (grazeInvulnTimer > 0) grazeInvulnTimer -= delta;
  if (stumbleTimer > 0) {
    stumbleTimer -= delta;
    playerBody.rotation.z =
      Math.sin(stumbleTimer * 26) * 0.3 * Math.max(0, stumbleTimer / STUMBLE_TIME);
  } else if (playerBody.rotation.z !== 0) {
    playerBody.rotation.z = 0;
  }
  if (flashTimer > 0) {
    flashTimer -= delta;
    flashElement.style.opacity = String(Math.max(0, (flashTimer / FLASH_TIME) * 0.9));
  } else if (flashElement.style.opacity !== '0') {
    flashElement.style.opacity = '0';
  }

  if (toastTimer > 0) {
    toastTimer -= delta;
    letterToast.style.opacity = String(Math.max(0, Math.min(1, toastTimer / 0.3)));
  }

  scoreElement.textContent = '得分: ' + currentScore();
  updateProgressHud();

  if (sliding) {
    slideBarLabel.textContent = '滑铲中';
    slideBarFill.style.width =
      (clamp01(slideTimer / SLIDE_DURATION) * 100).toFixed(1) + '%';
    slideBarFill.className = 'hud-slide-fill hud-slide-sliding';
  } else if (slideCooldown > 0) {
    slideBarLabel.textContent = '滑铲冷却';
    slideBarFill.style.width =
      ((1 - slideCooldown / SLIDE_COOLDOWN) * 100).toFixed(1) + '%';
    slideBarFill.className = 'hud-slide-fill hud-slide-cooling';
  } else {
    slideBarLabel.textContent = '滑铲可用';
    slideBarFill.style.width = '100%';
    slideBarFill.className = 'hud-slide-fill hud-slide-ready';
  }
}

function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.1);
  if (gameState === 'RUNNING') {
    if (failing) {
      updateDeath(delta);
    } else if (!caught) {
      update(delta);
    }
  } else if (gameState === 'CLEARING') {
    updateCutscene(delta);
  }

  renderer.render(scene, camera);
}

applyLevelSettings();

resetRunState();
clearFieldObjects();
updateHomeStats();
updateMuteButton();
homeOverlay.style.display = 'flex';
animate();