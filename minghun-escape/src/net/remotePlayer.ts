import * as THREE from 'three';
import { config } from '../config';
import { SPAWN } from '../scene/layout';
import type { Box } from '../scene/collision';
import { stepMove, type MoveIntent, type MoveState } from './movement';

export class RemotePlayerSim implements MoveState {
  position = new THREE.Vector3(SPAWN.x, 0, SPAWN.z);
  yaw = SPAWN.yaw;
  pitch = 0;
  stamina = config.player.staminaMax;
  crouching = false;
  exhausted = false;
  regenDelay = 0;
  moving = false;
  running = false;
  hidden = false;
  veiled = false;
  holdBreath = false;
  hideSpotId: string | null = null;
  hideMeter = 0;

  private intent: MoveIntent | null = null;

  setIntent(intent: MoveIntent, holdBreath: boolean): void {
    this.intent = intent;
    this.holdBreath = holdBreath;
  }

  clearIntent(): void {
    this.intent = null;
  }

  reset(): void {
    this.position.set(SPAWN.x, 0, SPAWN.z);
    this.yaw = SPAWN.yaw;
    this.pitch = 0;
    this.stamina = config.player.staminaMax;
    this.crouching = false;
    this.exhausted = false;
    this.regenDelay = 0;
    this.moving = false;
    this.running = false;
    this.hidden = false;
    this.veiled = false;
    this.holdBreath = false;
    this.hideSpotId = null;
    this.hideMeter = 0;
    this.intent = null;
  }

  enterHide(spotId: string, x: number, z: number): void {
    this.hidden = true;
    this.hideSpotId = spotId;
    this.hideMeter = 0;
    this.position.set(x, 0, z);
  }

  exitHide(): void {
    this.hidden = false;
    this.hideSpotId = null;
    this.hideMeter = 0;
  }

  step(dt: number, boxes: Box[]): void {
    if (this.hidden || !this.intent) {
      this.moving = false;
      this.running = false;
      return;
    }
    const res = stepMove(this, this.intent, dt, boxes);
    this.moving = res.moving;
    this.running = res.running;
  }
}

export function playerColor(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const hue = (h % 360) / 360;
  return new THREE.Color().setHSL(hue, 0.65, 0.55).getHex();
}

function makeGlowSprite(color: number): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const col = new THREE.Color(color);
  const rgb = `${Math.floor(col.r * 255)},${Math.floor(col.g * 255)},${Math.floor(col.b * 255)}`;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${rgb},0.5)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Sprite(mat);
}

export function makeLantern(id: string): THREE.Group {
  const accent = playerColor(id);
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x8a1f1f,
    emissive: 0xff3a2a,
    emissiveIntensity: 0.85,
    roughness: 0.6,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), bodyMat);
  body.scale.set(1, 1.25, 1);
  body.position.y = 1.35;
  g.add(body);

  const capMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.85 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.05, 8), capMat);
  top.position.y = 1.56;
  g.add(top);
  const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.07, 0.05, 8), capMat);
  bot.position.y = 1.14;
  g.add(bot);

  const tassel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.18, 6),
    new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.6 }),
  );
  tassel.position.y = 1.02;
  g.add(tassel);

  const glow = makeGlowSprite(accent);
  glow.position.y = 1.35;
  glow.scale.set(0.9, 0.9, 0.9);
  g.add(glow);

  return g;
}