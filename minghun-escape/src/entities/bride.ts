import * as THREE from 'three';
import type { MatLib } from '../scene/materials';

export class Bride {
  readonly group = new THREE.Group();
  private veilGroup = new THREE.Group();
  private veilTail: THREE.Mesh;
  private headGroup = new THREE.Group();
  private lift = 0;
  private liftTarget = 0;
  private twitchTimer = 2;
  private twitch = 0;

  constructor(m: MatLib) {
    const dress = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.52, 1.05, 14), m.redCloth);
    dress.position.y = 0.525;
    this.group.add(dress);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.5, 12), m.redCloth);
    torso.position.y = 1.28;
    this.group.add(torso);

    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.6, 8), m.redCloth);
      arm.position.set(s * 0.22, 1.2, 0);
      arm.rotation.z = s * 0.08;
      this.group.add(arm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), m.paleFace);
      hand.position.set(s * 0.245, 0.9, 0);
      this.group.add(hand);
    }

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), m.paleFace);
    head.scale.y = 1.15;
    this.headGroup.add(head);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.012, 0.01), m.blackLine);
      eye.position.set(s * 0.05, 0.03, 0.125);
      this.headGroup.add(eye);
    }
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.015, 0.01), m.redWax);
    lip.position.set(0, -0.05, 0.125);
    this.headGroup.add(lip);
    this.headGroup.position.y = 1.66;
    this.group.add(this.headGroup);

    this.veilGroup.position.set(0, 1.66, 0);
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      m.redCloth,
    );
    this.veilGroup.add(hood);
    const tailGeo = new THREE.PlaneGeometry(0.34, 0.55, 6, 8);
    this.veilTail = new THREE.Mesh(tailGeo, m.redCloth);
    this.veilTail.position.set(0, -0.28, -0.15);
    this.veilTail.rotation.x = 0.22;
    this.veilGroup.add(this.veilTail);
    this.group.add(this.veilGroup);

    for (const s of [-1, 1]) {
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.18), m.redWax);
      shoe.position.set(s * 0.09, 0.025, 0.03);
      this.group.add(shoe);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), m.redWax);
      tip.position.set(s * 0.09, 0.05, 0.12);
      this.group.add(tip);
    }
  }

  liftVeil(): void {
    this.liftTarget = 1;
  }

  resetVeil(): void {
    this.liftTarget = 0;
    this.lift = 0;
    this.veilGroup.rotation.x = 0;
  }

  update(dt: number, elapsed: number, moving: boolean): void {
    this.lift += (this.liftTarget - this.lift) * Math.min(1, dt * 6);
    this.veilGroup.rotation.x = -this.lift * 1.9;

    const pos = this.veilTail.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      pos.setZ(i, Math.sin(elapsed * 3 + x * 5 + y * 3) * 0.03);
    }
    pos.needsUpdate = true;

    if (moving) {
      this.group.rotation.z = Math.sin(elapsed * 2.4) * 0.05;
      this.group.position.y = Math.abs(Math.sin(elapsed * 4.8)) * 0.02;
    } else {
      this.group.rotation.z *= 0.9;
      this.group.position.y *= 0.9;
    }

    this.twitchTimer -= dt;
    if (this.twitchTimer <= 0) {
      this.twitchTimer = 1.5 + Math.random() * 3;
      this.twitch = (Math.random() - 0.5) * 0.6;
      window.setTimeout(() => {
        this.twitch = 0;
      }, 180);
    }
    this.headGroup.rotation.y += (this.twitch - this.headGroup.rotation.y) * Math.min(1, dt * 12);
  }
}