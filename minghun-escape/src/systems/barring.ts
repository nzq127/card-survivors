import * as THREE from 'three';
import { config } from '../config';
import { DOOR_ANCHORS, type DoorAnchor } from '../scene/layout';
import type { PropCtx } from '../scene/props';

interface Bar {
  mesh: THREE.Object3D;
  timer: number;
}

export class Barring {
  private bars = new Map<string, Bar>();
  private barredToday = new Set<string>();

  constructor(private ctx: PropCtx) {}

  canBar(anchor: DoorAnchor): boolean {
    return anchor.id !== 'd_gate' && !this.barredToday.has(anchor.id) && !this.bars.has(anchor.id);
  }

  bar(anchor: DoorAnchor): void {
    if (!this.canBar(anchor)) return;
    const group = new THREE.Group();
    const along = anchor.dir === 'x';
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(along ? 2.0 : 0.14, 0.16, along ? 0.14 : 2.0),
      this.ctx.m.woodDark,
    );
    plank.position.y = 1.05;
    group.add(plank);
    for (const s of [-1, 1]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), this.ctx.m.rope);
      bracket.position.set(along ? s * 0.9 : 0, 0.95, along ? 0 : s * 0.9);
      group.add(bracket);
    }
    group.position.set(anchor.x, 0, anchor.z);
    this.ctx.scene.add(group);
    this.bars.set(anchor.id, { mesh: group, timer: 0 });
    this.barredToday.add(anchor.id);
  }

  unbar(id: string): void {
    const b = this.bars.get(id);
    if (!b) return;
    this.ctx.scene.remove(b.mesh);
    this.bars.delete(id);
  }

  resetDay(): void {
    for (const id of [...this.bars.keys()]) this.unbar(id);
    this.barredToday.clear();
  }

  list(): { id: string; x: number; z: number }[] {
    const out: { id: string; x: number; z: number }[] = [];
    for (const id of this.bars.keys()) {
      const a = DOOR_ANCHORS.find((d) => d.id === id);
      if (a) out.push({ id, x: a.x, z: a.z });
    }
    return out;
  }

  update(dt: number, bridePos: THREE.Vector3): string | null {
    for (const [id, b] of this.bars) {
      const a = DOOR_ANCHORS.find((d) => d.id === id);
      if (!a) continue;
      const d = Math.hypot(a.x - bridePos.x, a.z - bridePos.z);
      if (d < config.barring.breakRadius) {
        b.timer += dt;
        if (b.timer >= config.barring.breakTime) {
          this.unbar(id);
          return id;
        }
      } else {
        b.timer = Math.max(0, b.timer - dt * 0.5);
      }
    }
    return null;
  }
}