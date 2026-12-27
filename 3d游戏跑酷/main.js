const canvas = document.getElementById('game-canvas');

const GRAVITY = 30;
const JUMP_VELOCITY = 11;
const LANE_X = [-4, 0, 4];
const LANE_SMOOTHNESS = 10;
const COIN_SPIN = 2.5;
const COIN_SCORE = 10;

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

const SKY_COLOR = 0x0b1020;
const FOG_NEAR = 8;
const AMBIENT_COLOR = 0x3a4a6e;
const AMBIENT_INTENSITY = 1.3;
const MOONLIGHT_COLOR = 0xcfe0ff;
const MOONLIGHT_INTENSITY = 1.8;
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
  fogFarBase: 55,
  fogFarStep: 4,
  fogFarMin: 34,
  fogNightEvery: 3,
  fogNightReduction: 16,
  fogNightFarMin: 26,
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

const player = new THREE.Group();
const playerBody = new THREE.Group();
player.add(playerBody);
scene.add(player);

const coatMaterial = new THREE.MeshLambertMaterial({ color: 0x1f3a5f });
const skinMaterial = new THREE.MeshLambertMaterial({ color: 0xe8c39e });
const capMaterial = new THREE.MeshLambertMaterial({ color: 0x14243d });
const eyeMaterial = new THREE.MeshLambertMaterial({ color: 0x101826 });
const leatherMaterial = new THREE.MeshLambertMaterial({ color: 0x77502f });
const strapMaterial = new THREE.MeshLambertMaterial({ color: 0x5d4037 });

const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.38, 0.72, 12), coatMaterial);
coat.position.y = -0.14;
coat.castShadow = true;
playerBody.add(coat);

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

const eyeGeometry = new THREE.SphereGeometry(0.045, 8, 8);
const leftEye = new THREE.Mesh(eyeGeometry, eyeMaterial);
leftEye.position.set(-0.085, 0.42, 0.185);
playerBody.add(leftEye);
const rightEye = new THREE.Mesh(eyeGeometry, eyeMaterial);
rightEye.position.set(0.085, 0.42, 0.185);
playerBody.add(rightEye);

const satchel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.13), leatherMaterial);
satchel.position.set(0.3, -0.25, -0.28);
satchel.rotation.set(0, -0.4, 0.15);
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
  ctx.fillStyle = '#10141b';
  ctx.fillRect(0, 0, size, size);
  const cells = 4;
  const cell = size / cells;
  for (let row = 0; row < cells; row++) {
    const offset = (row % 2) * (cell / 2);
    for (let col = -1; col <= cells; col++) {
      const shade = 0.8 + Math.random() * 0.45;
      const r = Math.round(52 * shade);
      const g = Math.round(60 * shade);
      const b = Math.round(72 * shade);
      ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      ctx.fillRect(col * cell + offset + 2, row * cell + 2, cell - 4, cell - 4);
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

const platformGeometry = new THREE.BoxGeometry(PLATFORM_WIDTH, 0.5, SEGMENT_LENGTH);
const platformMaterial = new THREE.MeshPhongMaterial({
  map: createCobbleTexture(),
  specular: 0x8fa3bf,
  shininess: 70
});
const railGeometry = new THREE.BoxGeometry(0.1, 0.05, SEGMENT_LENGTH - 2);
const railMaterial = new THREE.MeshPhongMaterial({
  color: 0x3d4650,
  specular: 0x77808c,
  shininess: 40
});
const railOffsets = [-2, 2];

const wallGeometry = new THREE.BoxGeometry(0.5, 1.5, SEGMENT_LENGTH);
const wallMaterial = new THREE.MeshLambertMaterial({ color: 0x4a3428 });
const copingGeometry = new THREE.BoxGeometry(0.65, 0.12, SEGMENT_LENGTH);
const copingMaterial = new THREE.MeshLambertMaterial({ color: 0x35251c });

const lampPoleGeometry = new THREE.CylinderGeometry(0.07, 0.1, 3.6, 8);
const lampPoleMaterial = new THREE.MeshLambertMaterial({ color: 0x1c232b });
const lampCapGeometry = new THREE.ConeGeometry(0.2, 0.16, 8);
const lampCapMaterial = new THREE.MeshLambertMaterial({ color: 0x1c232b });
const lampBulbGeometry = new THREE.SphereGeometry(0.16, 10, 10);
const lampBulbMaterial = new THREE.MeshBasicMaterial({ color: 0xffd27d });
const lampHaloGeometry = new THREE.SphereGeometry(0.5, 12, 12);
const lampHaloMaterial = new THREE.MeshBasicMaterial({
  color: 0xffb347,
  transparent: true,
  opacity: 0.25,
  blending: THREE.AdditiveBlending,
  depthWrite: false
});

function createLamp() {
  const lamp = new THREE.Group();
  const pole = new THREE.Mesh(lampPoleGeometry, lampPoleMaterial);
  pole.position.y = 1.3;
  lamp.add(pole);
  const cap = new THREE.Mesh(lampCapGeometry, lampCapMaterial);
  cap.position.y = 3.45;
  lamp.add(cap);
  const bulb = new THREE.Mesh(lampBulbGeometry, lampBulbMaterial.clone());
  bulb.position.y = 3.25;
  lamp.add(bulb);
  const halo = new THREE.Mesh(lampHaloGeometry, lampHaloMaterial.clone());
  halo.position.y = 3.25;
  lamp.add(halo);
  return { group: lamp, bulb: bulb, halo: halo };
}

const houseBodyGeometry = new THREE.BoxGeometry(4.5, 7, SEGMENT_LENGTH);
const houseBodyMaterialA = new THREE.MeshLambertMaterial({ color: 0x3e2f26 });
const houseBodyMaterialB = new THREE.MeshLambertMaterial({ color: 0x46362b });
const parapetGeometry = new THREE.BoxGeometry(4.9, 0.5, SEGMENT_LENGTH);
const parapetMaterial = new THREE.MeshLambertMaterial({ color: 0x2c211a });
const chimneyGeometry = new THREE.BoxGeometry(0.5, 1.3, 0.5);
const chimneyMaterial = new THREE.MeshLambertMaterial({ color: 0x3a2c22 });
const windowGeometry = new THREE.BoxGeometry(0.08, 0.9, 0.6);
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

function createHouse(side, bodyMaterial) {
  const house = new THREE.Group();
  const body = new THREE.Mesh(houseBodyGeometry, bodyMaterial);
  body.position.y = 3.0;
  house.add(body);
  const parapet = new THREE.Mesh(parapetGeometry, parapetMaterial);
  parapet.position.y = 6.75;
  house.add(parapet);
  const chimney = new THREE.Mesh(chimneyGeometry, chimneyMaterial);
  chimney.position.set(-side * 0.8, 7.6, 5);
  house.add(chimney);
  for (let w = 0; w < windowSpots.length; w++) {
    const windowMesh = new THREE.Mesh(
      windowGeometry,
      Math.random() < 0.6 ? windowLitMaterial : windowDarkMaterial
    );
    windowMesh.position.set(-side * 2.28, windowSpots[w].y, windowSpots[w].z);
    house.add(windowMesh);
  }
  house.position.x = side * 10.5;
  return house;
}

const lamps = [];
const segments = [];
for (let i = 0; i < SEGMENT_COUNT; i++) {
  const segment = new THREE.Group();

  const platform = new THREE.Mesh(platformGeometry, platformMaterial);
  platform.position.y = -0.75;
  platform.receiveShadow = true;
  segment.add(platform);

  for (let s = 0; s < railOffsets.length; s++) {
    const rail = new THREE.Mesh(railGeometry, railMaterial);
    rail.position.set(railOffsets[s], -0.475, 0);
    segment.add(rail);
  }

  const wallLeft = new THREE.Mesh(wallGeometry, wallMaterial);
  wallLeft.position.set(-7, 0.25, 0);
  segment.add(wallLeft);
  const copingLeft = new THREE.Mesh(copingGeometry, copingMaterial);
  copingLeft.position.set(-7, 1.06, 0);
  segment.add(copingLeft);
  const wallRight = new THREE.Mesh(wallGeometry, wallMaterial);
  wallRight.position.set(7, 0.25, 0);
  segment.add(wallRight);
  const copingRight = new THREE.Mesh(copingGeometry, copingMaterial);
  copingRight.position.set(7, 1.06, 0);
  segment.add(copingRight);

  const flip = i % 2 === 0;
  const lampLeft = createLamp();
  lampLeft.group.position.set(-6.5, 0, flip ? -6 : 6);
  segment.add(lampLeft.group);
  lamps.push({
    group: lampLeft.group,
    bulb: lampLeft.bulb,
    halo: lampLeft.halo,
    segment: segment,
    on: true
  });
  const lampRight = createLamp();
  lampRight.group.position.set(6.5, 0, flip ? 6 : -6);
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

const moonGeometry = new THREE.CircleGeometry(2.6, 24);
const moonMaterial = new THREE.MeshBasicMaterial({ color: 0xdde6ff, fog: false });
const moonMesh = new THREE.Mesh(moonGeometry, moonMaterial);
moonMesh.position.set(26, 34, -95);
scene.add(moonMesh);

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
lightPool.position.set(0, -0.44, 0);
lightPool.visible = false;
scene.add(lightPool);

const postboxRedMaterial = new THREE.MeshLambertMaterial({
  color: 0xc1272d,
  emissive: 0xff5533,
  emissiveIntensity: 0
});
const postboxBlackMaterial = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });

const postbox = new THREE.Group();
const postboxBase = new THREE.Mesh(
  new THREE.CylinderGeometry(0.52, 0.58, 0.3, 14),
  postboxBlackMaterial
);
postboxBase.position.y = -0.35;
postbox.add(postboxBase);
const postboxBody = new THREE.Mesh(
  new THREE.CylinderGeometry(0.42, 0.46, 1.6, 14),
  postboxRedMaterial
);
postboxBody.position.y = 0.6;
postboxBody.castShadow = true;
postbox.add(postboxBody);
const postboxDome = new THREE.Mesh(
  new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  postboxRedMaterial
);
postboxDome.position.y = 1.4;
postbox.add(postboxDome);
const postboxFinial = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), postboxBlackMaterial);
postboxFinial.position.y = 1.86;
postbox.add(postboxFinial);
const postboxSlot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.45), postboxBlackMaterial);
postboxSlot.position.set(-0.43, 1.05, 0);
postbox.add(postboxSlot);
postbox.position.set(5.3, 0, -2);
postbox.visible = false;
scene.add(postbox);

const barrelWoodMaterial = new THREE.MeshLambertMaterial({ color: 0x8d6e63 });
const ironMaterial = new THREE.MeshLambertMaterial({ color: 0x37474f });
const coalMaterial = new THREE.MeshLambertMaterial({ color: 0x15181c });
const coalLumpMaterial = new THREE.MeshLambertMaterial({ color: 0x1f242a });
const cartWoodMaterial = new THREE.MeshLambertMaterial({ color: 0x7a5a3a });
const plankMaterial = new THREE.MeshLambertMaterial({ color: 0x9c7b52 });
const barrierWoodMaterial = new THREE.MeshLambertMaterial({ color: 0x8d6e63 });
const drunkCoatMaterial = new THREE.MeshLambertMaterial({ color: 0x4e342e });
const drunkSkinMaterial = new THREE.MeshLambertMaterial({ color: 0xd9a066 });
const drunkCapMaterial = new THREE.MeshLambertMaterial({ color: 0x263238 });
const catMaterial = new THREE.MeshLambertMaterial({ color: 0x2f3b47 });

const barrelBodyGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1.1, 12);
const barrelHoopGeometry = new THREE.CylinderGeometry(0.52, 0.52, 0.08, 12);
const coalConeGeometry = new THREE.ConeGeometry(0.7, 1.3, 8);
const coalLumpGeometry = new THREE.IcosahedronGeometry(0.18, 0);
const cartBedGeometry = new THREE.BoxGeometry(1.15, 0.12, 0.85);
const cartSideGeometry = new THREE.BoxGeometry(1.15, 0.3, 0.06);
const cartPlankGeometry = new THREE.BoxGeometry(0.9, 0.1, 0.14);
const cartWheelGeometry = new THREE.CylinderGeometry(0.32, 0.32, 0.09, 12);
const cartHandleGeometry = new THREE.BoxGeometry(0.06, 0.06, 0.75);
const barrierLegGeometry = new THREE.BoxGeometry(0.09, 1.0, 0.09);
const barrierBoardGeometry = new THREE.BoxGeometry(1.15, 0.22, 0.07);
const drunkTorsoGeometry = new THREE.CylinderGeometry(0.28, 0.36, 0.75, 10);
const drunkHeadGeometry = new THREE.SphereGeometry(0.21, 12, 12);
const drunkCapGeometry = new THREE.CylinderGeometry(0.19, 0.23, 0.12, 10);
const drunkArmGeometry = new THREE.CylinderGeometry(0.07, 0.07, 0.55, 8);
const catBodyGeometry = new THREE.BoxGeometry(0.6, 0.35, 0.28);
const catHeadGeometry = new THREE.SphereGeometry(0.2, 10, 10);
const catEarGeometry = new THREE.ConeGeometry(0.07, 0.14, 6);
const catTailGeometry = new THREE.CylinderGeometry(0.045, 0.045, 0.45, 6);

function createBarrel() {
  const barrel = new THREE.Group();
  const body = new THREE.Mesh(barrelBodyGeometry, barrelWoodMaterial);
  body.rotation.z = Math.PI / 2;
  body.position.y = -0.3;
  barrel.add(body);
  const hoopLeft = new THREE.Mesh(barrelHoopGeometry, ironMaterial);
  hoopLeft.rotation.z = Math.PI / 2;
  hoopLeft.position.set(-0.35, -0.3, 0);
  barrel.add(hoopLeft);
  const hoopRight = new THREE.Mesh(barrelHoopGeometry, ironMaterial);
  hoopRight.rotation.z = Math.PI / 2;
  hoopRight.position.set(0.35, -0.3, 0);
  barrel.add(hoopRight);
  return barrel;
}

function createCoalPile() {
  const pile = new THREE.Group();
  const cone = new THREE.Mesh(coalConeGeometry, coalMaterial);
  cone.position.y = -0.15;
  pile.add(cone);
  const lumpLeft = new THREE.Mesh(coalLumpGeometry, coalLumpMaterial);
  lumpLeft.position.set(-0.42, -0.65, 0.15);
  pile.add(lumpLeft);
  const lumpRight = new THREE.Mesh(coalLumpGeometry, coalLumpMaterial);
  lumpRight.position.set(0.4, -0.68, -0.1);
  pile.add(lumpRight);
  return pile;
}

function createPlankCart() {
  const cart = new THREE.Group();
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
  const wheelRight = new THREE.Mesh(cartWheelGeometry, cartWoodMaterial);
  wheelRight.rotation.z = Math.PI / 2;
  wheelRight.position.set(0.5, -0.48, 0);
  cart.add(wheelRight);
  const handle = new THREE.Mesh(cartHandleGeometry, cartWoodMaterial);
  handle.position.set(0, 0.28, 0.68);
  handle.rotation.x = -0.5;
  cart.add(handle);
  return cart;
}

function createBarrier() {
  const barrier = new THREE.Group();
  const legLeft = new THREE.Mesh(barrierLegGeometry, barrierWoodMaterial);
  legLeft.position.set(-0.5, -0.3, 0);
  barrier.add(legLeft);
  const legRight = new THREE.Mesh(barrierLegGeometry, barrierWoodMaterial);
  legRight.position.set(0.5, -0.3, 0);
  barrier.add(legRight);
  const boardLower = new THREE.Mesh(barrierBoardGeometry, barrierWoodMaterial);
  boardLower.position.set(0, -0.25, 0);
  barrier.add(boardLower);
  const boardUpper = new THREE.Mesh(barrierBoardGeometry, barrierWoodMaterial);
  boardUpper.position.set(0, 0.15, 0);
  barrier.add(boardUpper);
  const boardTop = new THREE.Mesh(barrierBoardGeometry, barrierWoodMaterial);
  boardTop.position.set(0, 0.5, 0);
  boardTop.rotation.x = 0.12;
  barrier.add(boardTop);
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

const obstacleBuildersByType = {
  barrel: createBarrel,
  coal: createCoalPile,
  cart: createPlankCart,
  barrier: createBarrier,
  drunk: createDrunk,
  cat: createCat
};

function createObstacleMesh() {
  const available = [];
  for (let u = 0; u < LEVEL_CONFIG.obstacleUnlocks.length; u++) {
    const unlock = LEVEL_CONFIG.obstacleUnlocks[u];
    if (unlock.level <= levelNumber) {
      for (let t = 0; t < unlock.types.length; t++) available.push(unlock.types[t]);
    }
  }
  const type = available[Math.floor(Math.random() * available.length)];
  const obstacle = obstacleBuildersByType[type]();
  obstacle.userData.type = type;
  obstacle.userData.baseX = 0;
  obstacle.userData.phase = Math.random() * Math.PI * 2;
  obstacle.userData.catState = 'waiting';
  obstacle.traverse((object) => {
    if (object.isMesh) object.castShadow = true;
  });
  return obstacle;
}

const letterPaperGeometry = new THREE.BoxGeometry(0.55, 0.08, 0.42);
const letterPaperMaterial = new THREE.MeshLambertMaterial({ color: 0xf5f5f0 });
const letterFlapGeometry = new THREE.BoxGeometry(0.55, 0.03, 0.24);
const letterFlapMaterial = new THREE.MeshLambertMaterial({ color: 0xe8e2d0 });
const letterSealGeometry = new THREE.SphereGeometry(0.05, 8, 8);
const letterSealMaterial = new THREE.MeshLambertMaterial({ color: 0xc62828 });

function createLetter() {
  const letter = new THREE.Group();
  const paper = new THREE.Mesh(letterPaperGeometry, letterPaperMaterial);
  letter.add(paper);
  const flap = new THREE.Mesh(letterFlapGeometry, letterFlapMaterial);
  flap.position.y = 0.055;
  letter.add(flap);
  const seal = new THREE.Mesh(letterSealGeometry, letterSealMaterial);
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

    const doubleChance = Math.min(
      LEVEL_CONFIG.doubleChanceMax,
      LEVEL_CONFIG.doubleChanceBase + (levelNumber - 1) * LEVEL_CONFIG.doubleChanceStep
    );
    const obstacleCount = Math.random() < doubleChance ? 2 : 1;
    for (let i = 0; i < obstacleCount; i++) {
      const lane = LANE_X[laneOrder[i]];
      const z = -8 + Math.random() * 16;
      const mesh = obstaclePool.pop() || createObstacleMesh();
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

function jump() {
  if (failing || caught || !onGround) return;
  onGround = false;
  velocityY = JUMP_VELOCITY;
}

window.addEventListener('keydown', (event) => {
  startAudio();
  if (cutsceneState === 'RESULT') {
    nextLevel();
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
  } else if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
    event.preventDefault();
    if (laneIndex > 0) laneIndex--;
  } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
    event.preventDefault();
    if (laneIndex < LANE_X.length - 1) laneIndex++;
  }
});

window.addEventListener('pointerdown', () => {
  startAudio();
  if (cutsceneState === 'RESULT') {
    nextLevel();
    return;
  }
  jump();
});

const scoreElement = document.createElement('div');
scoreElement.style.position = 'fixed';
scoreElement.style.top = '16px';
scoreElement.style.left = '16px';
scoreElement.style.color = '#ffffff';
scoreElement.style.fontFamily = 'monospace';
scoreElement.style.fontSize = '24px';
scoreElement.style.userSelect = 'none';
scoreElement.textContent = '得分: 0';
document.body.appendChild(scoreElement);

const letterToast = document.createElement('div');
letterToast.style.position = 'fixed';
letterToast.style.top = '52px';
letterToast.style.left = '16px';
letterToast.style.color = '#ffd27d';
letterToast.style.fontFamily = 'monospace';
letterToast.style.fontSize = '20px';
letterToast.style.userSelect = 'none';
letterToast.style.opacity = '0';
letterToast.textContent = '信件 +1';
document.body.appendChild(letterToast);

const vignetteElement = document.createElement('div');
vignetteElement.style.position = 'fixed';
vignetteElement.style.top = '0';
vignetteElement.style.left = '0';
vignetteElement.style.width = '100%';
vignetteElement.style.height = '100%';
vignetteElement.style.pointerEvents = 'none';
vignetteElement.style.background =
  'radial-gradient(ellipse at center, rgba(0,0,0,0) 50%, rgba(0,0,0,0.55) 100%)';
document.body.appendChild(vignetteElement);

const dangerElement = document.createElement('div');
dangerElement.style.position = 'fixed';
dangerElement.style.top = '16px';
dangerElement.style.right = '16px';
dangerElement.style.userSelect = 'none';
dangerElement.style.fontFamily = 'monospace';
dangerElement.style.color = '#ff6b6b';
dangerElement.style.fontSize = '14px';

const dangerLabel = document.createElement('div');
dangerLabel.style.marginBottom = '4px';
dangerLabel.textContent = '危险度';

const dangerTrack = document.createElement('div');
dangerTrack.style.width = '180px';
dangerTrack.style.height = '14px';
dangerTrack.style.border = '1px solid #8a2b2b';
dangerTrack.style.background = 'rgba(0, 0, 0, 0.55)';

const dangerFill = document.createElement('div');
dangerFill.style.height = '100%';
dangerFill.style.width = '0%';
dangerFill.style.background = 'linear-gradient(90deg, #7a1010, #ff3b3b)';

dangerTrack.appendChild(dangerFill);
dangerElement.appendChild(dangerLabel);
dangerElement.appendChild(dangerTrack);
document.body.appendChild(dangerElement);

const grazeElement = document.createElement('div');
grazeElement.style.position = 'fixed';
grazeElement.style.top = '84px';
grazeElement.style.left = '16px';
grazeElement.style.fontFamily = 'monospace';
grazeElement.style.color = '#e8c39e';
grazeElement.style.fontSize = '14px';
grazeElement.style.userSelect = 'none';

const grazeLabel = document.createElement('div');
grazeLabel.style.marginBottom = '4px';
grazeLabel.textContent = '擦撞';

const grazeSlots = document.createElement('div');
grazeSlots.style.display = 'flex';
grazeSlots.style.gap = '8px';

const grazeSlotElements = [];
for (let i = 0; i < 2; i++) {
  const slot = document.createElement('div');
  slot.style.width = '26px';
  slot.style.height = '26px';
  slot.style.border = '1px solid #6b5b3a';
  slot.style.background = 'rgba(0, 0, 0, 0.5)';
  slot.style.position = 'relative';
  slot.style.overflow = 'hidden';
  const crack = document.createElement('div');
  crack.style.position = 'absolute';
  crack.style.left = '50%';
  crack.style.top = '50%';
  crack.style.width = '30px';
  crack.style.height = '3px';
  crack.style.background = '#ff5252';
  crack.style.boxShadow = '0 0 6px #ff5252';
  crack.style.transform =
    'translate(-50%, -50%) rotate(' + (i === 0 ? -35 : 35) + 'deg)';
  crack.style.display = 'none';
  slot.appendChild(crack);
  grazeSlots.appendChild(slot);
  grazeSlotElements.push({ slot: slot, crack: crack });
}

grazeElement.appendChild(grazeLabel);
grazeElement.appendChild(grazeSlots);
document.body.appendChild(grazeElement);

const flashElement = document.createElement('div');
flashElement.style.position = 'fixed';
flashElement.style.top = '0';
flashElement.style.left = '0';
flashElement.style.width = '100%';
flashElement.style.height = '100%';
flashElement.style.background = 'rgba(255, 45, 45, 0.4)';
flashElement.style.opacity = '0';
flashElement.style.pointerEvents = 'none';
document.body.appendChild(flashElement);

const fadeElement = document.createElement('div');
fadeElement.style.position = 'fixed';
fadeElement.style.top = '0';
fadeElement.style.left = '0';
fadeElement.style.width = '100%';
fadeElement.style.height = '100%';
fadeElement.style.background = '#000000';
fadeElement.style.opacity = '0';
fadeElement.style.pointerEvents = 'none';
document.body.appendChild(fadeElement);

const levelHud = document.createElement('div');
levelHud.style.position = 'fixed';
levelHud.style.top = '12px';
levelHud.style.left = '50%';
levelHud.style.transform = 'translateX(-50%)';
levelHud.style.fontFamily = 'monospace';
levelHud.style.color = '#e8d9b0';
levelHud.style.fontSize = '14px';
levelHud.style.userSelect = 'none';
levelHud.style.textAlign = 'center';

const levelLabelElement = document.createElement('div');
levelLabelElement.style.marginBottom = '4px';
levelLabelElement.textContent = '第 1 关';

const progressTrack = document.createElement('div');
progressTrack.style.width = '280px';
progressTrack.style.height = '10px';
progressTrack.style.border = '1px solid #8a7a55';
progressTrack.style.background = 'rgba(0, 0, 0, 0.55)';

const progressFill = document.createElement('div');
progressFill.style.height = '100%';
progressFill.style.width = '0%';
progressFill.style.background = 'linear-gradient(90deg, #8a6d3b, #ffd27d)';

progressTrack.appendChild(progressFill);
levelHud.appendChild(levelLabelElement);
levelHud.appendChild(progressTrack);
document.body.appendChild(levelHud);

const whiteFadeElement = document.createElement('div');
whiteFadeElement.style.position = 'fixed';
whiteFadeElement.style.top = '0';
whiteFadeElement.style.left = '0';
whiteFadeElement.style.width = '100%';
whiteFadeElement.style.height = '100%';
whiteFadeElement.style.background = '#ffffff';
whiteFadeElement.style.opacity = '0';
whiteFadeElement.style.pointerEvents = 'none';
document.body.appendChild(whiteFadeElement);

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
    const lit = i < grazeCount;
    grazeSlotElements[i].crack.style.display = lit ? 'block' : 'none';
    grazeSlotElements[i].slot.style.border = lit
      ? '1px solid #ff5252'
      : '1px solid #6b5b3a';
    grazeSlotElements[i].slot.style.boxShadow = lit
      ? '0 0 8px rgba(255, 82, 82, 0.6)'
      : 'none';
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
  failureReason = reason;
  deathTimer = 0;
  timeScale = 1;
  deathJackStartZ = jack.position.z;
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

function startAudio() {
  if (audioStarted) return;
  const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
  audioStarted = true;
  if (!AudioCtxClass) return;
  audioCtx = new AudioCtxClass();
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
  bgmGain.connect(audioCtx.destination);
  bgmOscA.start();
  bgmOscB.start();
  bgmGain.gain.linearRampToValueAtTime(0.05, audioCtx.currentTime + 2);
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
  gain.gain.setValueAtTime(0.25, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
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
  noiseGain.gain.setValueAtTime(0.15, t);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
  noise.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(audioCtx.destination);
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
      lamp.halo.material.opacity = 0.25;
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
    failureReasonElement.textContent =
      failureReason === 'graze' ? '他第二次追上了你' : '你正面撞了上去';
    finalScoreElement.textContent = '最终分数: ' + currentScore();
    gameOverElement.style.display = 'flex';
  }
}

function startClearCutscene() {
  cutsceneState = 'BREATHING';
  cutsceneTimer = 0;
  clickPlayed = false;
  stumbleTimer = 0;
  playerBody.rotation.z = 0;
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
  const py = player.position.y;

  if (grazeInvulnTimer <= 0) {
    for (let i = 0; i < activeObstacles.length; i++) {
      const obstacle = activeObstacles[i];
      const oz = obstacle.position.z + obstacle.parent.position.z;
      const dx = Math.abs(px - obstacle.position.x);
      const dy = Math.abs(py - obstacle.position.y);
      const dz = Math.abs(oz);

      const frontalX = (PLAYER_HALF.x + FRONTAL_BOX_HALF.x) - dx;
      const frontalY = (PLAYER_HALF.y + FRONTAL_BOX_HALF.y) - dy;
      const frontalZ = (PLAYER_HALF.z + FRONTAL_BOX_HALF.z) - dz;
      if (frontalX <= 0 || frontalY <= 0 || frontalZ <= 0) continue;

      const coreX = (PLAYER_HALF.x + GRAZE_BOX_HALF.x) - dx;
      const coreY = (PLAYER_HALF.y + GRAZE_BOX_HALF.y) - dy;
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
        px, py, 0, PLAYER_HALF.x, PLAYER_HALF.y, PLAYER_HALF.z,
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

  levelTime += delta;

  const move = currentSpeed() * delta;
  scrollDistance += move;
  updateGrazeRecovery(move);

  if (scrollDistance - levelStartScroll >= levelTarget) {
    startClearCutscene();
    return;
  }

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

  const targetX = LANE_X[laneIndex];
  player.position.x +=
    (targetX - player.position.x) * (1 - Math.exp(-LANE_SMOOTHNESS * delta));

  if (onGround) {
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
        }
      } else {
        obstacle.position.x += (obstacle.userData.baseX - obstacle.position.x) *
          (1 - Math.exp(-LEVEL_CONFIG.catDashLerp * delta));
      }
    }
  }

  updateJack(delta);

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
}

function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.1);
  if (failing) {
    updateDeath(delta);
  } else if (!caught) {
    update(delta);
  }

  renderer.render(scene, camera);
}

applyLevelSettings();

for (let i = 0; i < segments.length; i++) {
  populateSegment(segments[i], i !== 0);
}
animate();