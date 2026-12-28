import * as THREE from 'three';
import { config } from '../config';
import { HIDE_SPOTS, type HideSpot } from '../scene/layout';

export class Hiding {
  active: HideSpot | null = null;
  meter = 0;

  nearest(x: number, z: number, reach: number): HideSpot | null {
    let best: HideSpot | null = null;
    let bd = reach;
    for (const s of HIDE_SPOTS) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  enter(spot: HideSpot): void {
    this.active = spot;
    this.meter = 0;
  }

  exit(): void {
    this.active = null;
    this.meter = 0;
  }

  update(dt: number, bridePos: THREE.Vector3, brideState: string, holdBreath: boolean): boolean {
    if (!this.active) {
      this.meter = Math.max(0, this.meter - config.hiding.meterFall * dt);
      return false;
    }
    const s = this.active;
    const d = Math.hypot(bridePos.x - s.x, bridePos.z - s.z);
    if (d < config.hiding.directSenseRadius) return true;
    let rise = 0;
    if (d < config.hiding.heartbeatRadius) {
      const proximity = 1 - d / config.hiding.heartbeatRadius;
      rise = config.hiding.meterRise * proximity;
      if (brideState === 'chase' || brideState === 'search') rise *= 1.6;
      if (holdBreath) rise *= config.hiding.holdBreathFactor;
    }
    if ((brideState === 'search' || brideState === 'alert') && d < config.hiding.searchSenseRadius) {
      rise += 0.22;
    }
    if (rise > 0) this.meter = Math.min(1, this.meter + rise * dt);
    else this.meter = Math.max(0, this.meter - config.hiding.meterFall * dt);
    return this.meter >= 1;
  }
}