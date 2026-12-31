import * as THREE from 'three';
import { config } from '../config';
import { DOOR_ANCHORS, type DoorAnchor } from '../scene/layout';
import type { PropCtx, GateRef } from '../scene/props';
import type { Box } from '../scene/collision';
import type { BarrierSnap, PuzzleSnap } from '../net/protocol';

export interface PuzzleState {
  ritualDone: boolean;
  lockRevealed: boolean;
  cabinetOpen: boolean;
  contractBurned: boolean;
}

interface DoorBarrier {
  until: number;
  kind: 'talisman' | 'inkline';
  mesh: THREE.Object3D;
  id: string;
  x: number;
  z: number;
}

export class Puzzles {
  state: PuzzleState = {
    ritualDone: false,
    lockRevealed: false,
    cabinetOpen: false,
    contractBurned: false,
  };
  doorBarriers: DoorBarrier[] = [];
  bannerPoint: { x: number; z: number; until: number } | null = null;
  veilUntil = 0;
  onCabinetOpen?: () => void;

  private lockMesh: THREE.Object3D | null = null;
  private barrierMeshes = new Map<string, THREE.Object3D>();
  private bannerMesh: THREE.Object3D | null = null;
  private bannerUntil = 0;

  constructor(
    private ctx: PropCtx,
    private gate: GateRef,
    private cabinetDoor: { mesh: THREE.Mesh; collider: Box },
  ) {}

  get goal(): string {
    const s = this.state;
    if (s.contractBurned) return '阴婚契已焚。直奔大门，逃出深宅';
    if (s.cabinetOpen) return '把阴婚契投入灵堂火盆焚化';
    if (s.lockRevealed) return '寻找钥匙，开启祠堂东壁的木柜';
    if (s.ritualDone) return '按日记所示，去纸扎铺的纸扎堆中寻找钥匙';
    return '探索深宅，寻找破局之法';
  }

  interact(id: string, has: (id: string) => boolean): string {
    switch (id) {
      case 'table': {
        if (this.state.ritualDone) return '供桌上供品齐整，红烛安稳。';
        if (has('joy_cake') && has('paper_money')) {
          this.state.ritualDone = true;
          this.state.lockRevealed = true;
          this.revealLock();
          return '你把喜饼与纸钱摆上供桌。烛火一晃——祠堂东壁的木柜上，似乎浮出一把铜锁。';
        }
        return '供桌空荡。丫鬟日记说：喜饼与纸钱，缺一不可。';
      }
      case 'basin': {
        if (this.state.contractBurned) return '火盆燃过，只剩灰烬。';
        if (has('yin_contract')) {
          this.burnContract();
          return '阴婚契在火盆里蜷曲成灰。大门方向传来一声闷响——封印松了。';
        }
        return '火盆火势正旺。还没有要烧的东西。';
      }
      case 'cabinet': {
        if (!this.state.lockRevealed) return '一座旧木柜靠墙而立，柜门紧闭，看不出名堂。';
        if (this.state.cabinetOpen) return '木柜已空。';
        if (has('paper_key')) {
          this.openCabinet();
          return '铜锁咔哒一声开了。柜里放着一纸红封的阴婚契，和一份婚书。';
        }
        return '铜锁锁得紧。需要一把钥匙。';
      }
      case 'gate': {
        if (this.state.contractBurned) return '大门已开。走。';
        if (has('hun_shu')) {
          return '大门封着朱砂符与麻绳。婚书写明：阴婚契未焚，不得解封。';
        }
        return '大门封着朱砂符与麻绳，推不开。';
      }
      default:
        return '';
    }
  }

  useItem(
    itemId: string,
    px: number,
    pz: number,
    now: number,
  ): string | null {
    switch (itemId) {
      case 'copper_bell': {
        return '你把铜铃掷向远处。铃声在别处响起。';
      }
      case 'soul_banner': {
        this.bannerPoint = { x: px, z: pz, until: now + config.items.bannerDuration };
        this.plantBanner(px, pz);
        return '你把引魂幡插在此处。宅中那东西，会被它引顾片刻。';
      }
      case 'red_veil': {
        this.veilUntil = now + config.items.veilDuration;
        return '你披上红盖头。步履迟缓——此刻无法奔跑。';
      }
      case 'cinnabar_talisman': {
        const door = this.nearestDoor(px, pz);
        if (!door) return '此处没有可封的门洞。';
        this.addBarrier(door, 'talisman', config.items.talismanDuration, now);
        return '朱砂符封住门洞。那东西一时过不去。';
      }
      case 'ink_line': {
        const door = this.nearestDoor(px, pz);
        if (!door) return '此处没有可架线的门洞。';
        this.addBarrier(door, 'inkline', config.items.inklineDuration, now);
        return '墨斗线横于门洞。经过者会被短暂缠住。';
      }
      default:
        return null;
    }
  }

  update(now: number): void {
    for (let i = this.doorBarriers.length - 1; i >= 0; i--) {
      if (now >= this.doorBarriers[i].until) {
        this.ctx.scene.remove(this.doorBarriers[i].mesh);
        this.doorBarriers.splice(i, 1);
      }
    }
  }

  private nearestDoor(px: number, pz: number): DoorAnchor | null {
    let best: DoorAnchor | null = null;
    let bestD = config.items.doorwayReach;
    for (const d of DOOR_ANCHORS) {
      const dist = Math.hypot(d.x - px, d.z - pz);
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    return best;
  }

  private addBarrier(door: DoorAnchor, kind: 'talisman' | 'inkline', duration: number, now: number): void {
    let mesh: THREE.Object3D;
    if (kind === 'talisman') {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.2), this.ctx.m.sealGlow);
      plane.position.set(door.x, 1.1, door.z);
      if (door.dir === 'z') plane.rotation.y = Math.PI / 2;
      this.ctx.scene.add(plane);
      mesh = plane;
    } else {
      const group = new THREE.Group();
      const line = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.02, 0.02), this.ctx.m.blackLine);
      line.position.y = 0.06;
      group.add(line);
      group.position.set(door.x, 0, door.z);
      if (door.dir === 'z') group.rotation.y = Math.PI / 2;
      this.ctx.scene.add(group);
      mesh = group;
    }
    this.doorBarriers.push({ until: now + duration, kind, mesh, id: door.id, x: door.x, z: door.z });
  }

  blockedDoorIds(): Set<string> {
    const s = new Set<string>();
    for (const b of this.doorBarriers) {
      if (b.kind === 'talisman') s.add(b.id);
    }
    return s;
  }

  trapDoorList(now: number): { id: string; x: number; z: number; until: number }[] {
    return this.doorBarriers
      .filter((b) => b.kind === 'inkline' && now < b.until)
      .map((b) => ({ id: b.id, x: b.x, z: b.z, until: b.until }));
  }

  revealLock(): void {
    const lock = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.09), this.ctx.m.bronze);
    lock.add(body);
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 8, 14, Math.PI), this.ctx.m.bronze);
    shackle.position.y = 0.05;
    lock.add(shackle);
    lock.position.set(7.22, 1.0, 14);
    lock.rotation.y = Math.PI / 2;
    this.ctx.scene.add(lock);
    this.lockMesh = lock;
  }

  openCabinet(): void {
    this.state.cabinetOpen = true;
    this.cabinetDoor.mesh.visible = false;
    const idx = this.ctx.boxes.indexOf(this.cabinetDoor.collider);
    if (idx >= 0) this.ctx.boxes.splice(idx, 1);
    if (this.lockMesh) {
      this.ctx.scene.remove(this.lockMesh);
      this.lockMesh = null;
    }
    this.onCabinetOpen?.();
  }

  burnContract(): void {
    this.state.contractBurned = true;
    this.ctx.scene.remove(this.gate.rope);
    for (const t of this.gate.talismans) t.visible = false;
    this.gate.panelL.rotation.y = -1.9;
    this.gate.panelR.rotation.y = 1.9;
    const idx = this.ctx.boxes.indexOf(this.gate.collider);
    if (idx >= 0) this.ctx.boxes.splice(idx, 1);
  }

  private plantBanner(px: number, pz: number): void {
    const group = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 6), this.ctx.m.woodDark);
    pole.position.y = 0.75;
    group.add(pole);
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.55, 0.008), this.ctx.m.paperWhite);
    banner.position.set(0.16, 1.15, 0);
    group.add(banner);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.01), this.ctx.m.redCloth);
    tip.position.set(0.16, 0.85, 0);
    group.add(tip);
    group.position.set(px, 0, pz);
    this.ctx.scene.add(group);
    this.bannerMesh = group;
  }

  private createBarrierMesh(b: BarrierSnap): THREE.Object3D {
    const anchor = DOOR_ANCHORS.find((d) => d.id === b.id);
    const dir = anchor?.dir ?? 'x';
    if (b.kind === 'talisman') {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.2), this.ctx.m.sealGlow);
      plane.position.set(b.x, 1.1, b.z);
      if (dir === 'z') plane.rotation.y = Math.PI / 2;
      return plane;
    }
    const group = new THREE.Group();
    const line = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.02, 0.02), this.ctx.m.blackLine);
    line.position.y = 0.06;
    group.add(line);
    group.position.set(b.x, 0, b.z);
    if (dir === 'z') group.rotation.y = Math.PI / 2;
    return group;
  }

  syncBarriers(list: BarrierSnap[]): void {
    const seen = new Set<string>();
    for (const b of list) {
      seen.add(b.key);
      if (!this.barrierMeshes.has(b.key)) {
        const mesh = this.createBarrierMesh(b);
        this.ctx.scene.add(mesh);
        this.barrierMeshes.set(b.key, mesh);
      }
    }
    for (const [key, mesh] of this.barrierMeshes) {
      if (!seen.has(key)) {
        this.ctx.scene.remove(mesh);
        this.barrierMeshes.delete(key);
      }
    }
  }

  reconcile(snap: PuzzleSnap): void {
    if (snap.lockRevealed && !this.state.lockRevealed) {
      this.state.lockRevealed = true;
      this.revealLock();
    }
    if (snap.cabinetOpen && !this.state.cabinetOpen) this.openCabinet();
    if (snap.contractBurned && !this.state.contractBurned) this.burnContract();
    if (snap.ritualDone) this.state.ritualDone = true;
    if (snap.banner && snap.banner.until !== this.bannerUntil) {
      if (this.bannerMesh) this.ctx.scene.remove(this.bannerMesh);
      this.bannerUntil = snap.banner.until;
      this.plantBanner(snap.banner.x, snap.banner.z);
    }
    this.syncBarriers(snap.barriers);
  }
}