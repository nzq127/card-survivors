import * as THREE from 'three';
import { config } from '../config';
import { LIGHT_ANCHORS } from '../scene/layout';
import type { Box } from '../scene/collision';

export interface SoundEvent {
  x: number;
  z: number;
  radius: number;
  kind: string;
  time: number;
}

function segIntersectsAABB(x1: number, z1: number, x2: number, z2: number, b: Box): boolean {
  const dx = x2 - x1;
  const dz = z2 - z1;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dz, dz];
  const q = [x1 - b.minX, b.maxX - x1, z1 - b.minZ, b.maxZ - z1];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return true;
}

export class Perception {
  private events: SoundEvent[] = [];

  emit(x: number, z: number, radius: number, kind: string, time: number): void {
    this.events.push({ x, z, radius, kind, time });
    if (this.events.length > 24) this.events.shift();
  }

  hear(pos: THREE.Vector3, day: number, afterTime: number, now: number): SoundEvent | null {
    const mul = 1 + config.bride.dayScaling.hearing * (day - 1);
    this.events = this.events.filter((e) => now - e.time < 8);
    let best: SoundEvent | null = null;
    for (const e of this.events) {
      if (e.time <= afterTime) continue;
      const d = Math.hypot(e.x - pos.x, e.z - pos.z);
      if (d <= e.radius * mul) {
        if (!best || e.time > best.time) best = e;
      }
    }
    return best;
  }

  canSee(
    bridePos: THREE.Vector3,
    facing: THREE.Vector3,
    playerPos: THREE.Vector3,
    boxes: Box[],
    day: number,
  ): boolean {
    const v = config.bride.vision;
    const rangeMul = Math.max(0.5, 1 - config.bride.dayScaling.vision * (day - 1));
    const dx = playerPos.x - bridePos.x;
    const dz = playerPos.z - bridePos.z;
    const dist = Math.hypot(dx, dz);

    let exposure = v.candleExposure;
    for (const a of LIGHT_ANCHORS) {
      const d = Math.hypot(a.x - playerPos.x, a.z - playerPos.z);
      const r = a.kind === 'fire' ? 9 : a.kind === 'candle' ? 7 : 10;
      exposure = Math.max(exposure, 1 - d / r);
    }
    exposure = Math.min(1, exposure);

    const range = v.range * rangeMul * (v.lightBase + v.lightBonus * exposure);
    if (dist > range) return false;

    const inv = 1 / (dist || 1);
    const dot = dx * inv * facing.x + dz * inv * facing.z;
    const cosFov = Math.cos((v.fovDeg / 2) * (Math.PI / 180));
    if (dot < cosFov) return false;

    for (const b of boxes) {
      if (segIntersectsAABB(bridePos.x, bridePos.z, playerPos.x, playerPos.z, b)) return false;
    }
    return true;
  }
}