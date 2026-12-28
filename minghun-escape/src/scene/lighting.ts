import * as THREE from 'three';
import { config } from '../config';
import type { LightAnchor } from './layout';

interface Flicker {
  light: THREE.PointLight;
  base: number;
  amp: number;
  speed: number;
  phase: number;
}

export class Lighting {
  private flickers: Flicker[] = [];

  constructor(scene: THREE.Scene, anchors: LightAnchor[]) {
    const amb = new THREE.AmbientLight(config.lighting.ambientColor, config.lighting.ambientIntensity);
    scene.add(amb);
    for (const a of anchors) {
      const p = config.lighting[a.kind];
      const base = p.intensity * (a.scale ?? 1);
      const light = new THREE.PointLight(p.color, base, p.distance, 2);
      light.position.set(a.x, a.y, a.z);
      scene.add(light);
      this.flickers.push({
        light,
        base,
        amp: p.flickerAmp,
        speed: p.flickerSpeed,
        phase: (a.x * 3.1 + a.z * 1.7) % 6.283,
      });
    }
  }

  update(t: number): void {
    for (const f of this.flickers) {
      f.light.intensity =
        f.base * (1 + f.amp * Math.sin(t * f.speed + f.phase) + f.amp * 0.5 * Math.sin(t * f.speed * 2.7 + f.phase * 2));
    }
  }
}