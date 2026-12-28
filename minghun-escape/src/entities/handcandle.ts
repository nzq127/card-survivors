import * as THREE from 'three';
import { config } from '../config';
import type { MatLib } from '../scene/materials';

export class HandCandle {
  readonly group = new THREE.Group();
  private flame: THREE.Mesh;
  private flameMat: THREE.MeshBasicMaterial;
  private light: THREE.PointLight;
  threatLevel = 0;
  private readonly warmFlame = new THREE.Color(0xffb347);
  private readonly coldFlame = new THREE.Color(0x74c8d8);
  private readonly warmLight = new THREE.Color(0xffb066);
  private readonly coldLight = new THREE.Color(0x9fc4d4);

  constructor(m: MatLib) {
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.03, 12), m.bronze);
    this.group.add(dish);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.12, 8), m.bronze);
    stem.position.y = 0.07;
    this.group.add(stem);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.22, 10), m.redWax);
    body.position.y = 0.24;
    this.group.add(body);
    this.flameMat = m.flame.clone();
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 8), this.flameMat);
    this.flame.position.y = 0.4;
    this.group.add(this.flame);

    this.light = new THREE.PointLight(0xffb066, config.candle.intensity, config.candle.radius, 2);
    this.light.position.set(0, 0.42, 0);
    this.light.castShadow = false;
    this.group.add(this.light);

    const off = config.candle.offset;
    this.group.position.set(off.x, off.y, off.z);
  }

  setThreat(level: number): void {
    this.threatLevel = level;
  }

  update(elapsed: number, running: boolean, day: number): void {
    const amp = config.candle.flickerAmplitude * (running ? 1.8 : 1);
    const t = THREE.MathUtils.clamp(this.threatLevel, 0, 1);
    const n1 =
      Math.sin(elapsed * 11.3) * 0.5 + Math.sin(elapsed * 23.7) * 0.3 + Math.sin(elapsed * 41.1) * 0.2;
    const n2 = Math.sin(elapsed * 17.9 + 1.7) * 0.5 + Math.sin(elapsed * 29.3 + 0.6) * 0.5;
    const shrink = 1 - t * 0.35;
    this.flame.scale.set(
      (1 + n1 * amp * 0.6) * shrink,
      (1 + n2 * amp) * shrink,
      (1 + n1 * amp * 0.6) * shrink,
    );
    this.flame.rotation.x = n2 * amp * 0.35;
    this.flame.rotation.z = n1 * amp * 0.35;
    this.flame.position.x = n1 * amp * 0.02;
    const dim = 1 - t * (1 - config.audio.threatDim);
    this.light.distance = config.candle.radius * Math.pow(config.candle.dayDecay, day - 1);
    this.light.intensity = config.candle.intensity * (1 + n1 * amp * 0.5) * dim;
    this.light.position.x = n1 * amp * 0.03;
    this.light.position.y = 0.42 + n2 * amp * 0.02;
    this.flameMat.color.copy(this.warmFlame).lerp(this.coldFlame, t * 0.85);
    this.light.color.copy(this.warmLight).lerp(this.coldLight, t * 0.75);
  }
}