import * as THREE from 'three';
import { config } from '../config';
import type { Bride } from '../entities/bride';
import type { Box } from '../scene/collision';
import { NavGraph, PATROL_ROUTES } from './waypoints';
import type { Perception } from './perception';

export type BrideState = 'patrol' | 'alert' | 'chase' | 'search' | 'trapped';

export interface BrideWorld {
  playerPos: THREE.Vector3;
  playerHidden: boolean;
  playerVeiled: boolean;
  boxes: Box[];
  blockedDoors: Set<string>;
  trapDoors: { id: string; x: number; z: number; until: number }[];
  barredDoors: { id: string; x: number; z: number }[];
  bannerPoint: { x: number; z: number; until: number } | null;
  now: number;
  day: number;
}

export interface BrideHooks {
  onCapture: () => void;
  onFootstep: (pos: THREE.Vector3) => void;
  onState: (state: BrideState) => void;
}

export class BrideAI {
  state: BrideState = 'patrol';
  position = new THREE.Vector3(0, 0, 0);
  facing = new THREE.Vector3(0, 0, 1);
  moving = false;

  private bride: Bride;
  private nav: NavGraph;
  private perception: Perception;
  private hooks: BrideHooks;

  private routeIndex = 0;
  private routeStep = 0;
  private path: THREE.Vector3[] = [];
  private pathIdx = 0;
  private goal: THREE.Vector3 | null = null;
  private alertTarget = new THREE.Vector3();
  private lastSeenPos = new THREE.Vector3();
  private lastHeardTime = -1;
  private loseTimer = 0;
  private stateTimer = 0;
  private stepTimer = 0;
  private repathTimer = 0;
  private searchPoints: THREE.Vector3[] = [];
  private searchIdx = 0;

  constructor(bride: Bride, nav: NavGraph, perception: Perception, hooks: BrideHooks) {
    this.bride = bride;
    this.nav = nav;
    this.perception = perception;
    this.hooks = hooks;
    this.reset();
  }

  reset(): void {
    this.state = 'patrol';
    this.position.set(0, 0, 0);
    this.facing.set(0, 0, 1);
    this.moving = false;
    this.routeIndex = 0;
    this.routeStep = 0;
    this.path = [];
    this.pathIdx = 0;
    this.goal = null;
    this.alertTarget.set(0, 0, 0);
    this.lastSeenPos.set(0, 0, 0);
    this.lastHeardTime = -1;
    this.loseTimer = 0;
    this.stateTimer = 0;
    this.stepTimer = 0;
    this.repathTimer = 0;
    this.searchPoints = [];
    this.searchIdx = 0;
    this.bride.resetVeil();
    this.hooks.onState(this.state);
  }

  private setState(s: BrideState): void {
    if (this.state === s) return;
    this.state = s;
    this.hooks.onState(s);
  }

  private speedMul(day: number): number {
    return 1 + config.bride.dayScaling.speed * (day - 1);
  }

  private goTo(pos: THREE.Vector3, blocked: Set<string>): void {
    const from = this.nav.nearestNode(this.position.x, this.position.z);
    const to = this.nav.nearestNode(pos.x, pos.z);
    if (from === to) {
      this.path = [];
      this.pathIdx = 0;
      this.goal = pos.clone();
      return;
    }
    this.goal = null;
    this.path = this.nav.path(from, to, blocked);
    this.pathIdx = 0;
  }

  private goToRoom(roomId: string, blocked: Set<string>): boolean {
    const from = this.nav.nearestNode(this.position.x, this.position.z);
    const target = `room:${roomId}`;
    if (from === target) {
      this.path = [];
      this.pathIdx = 0;
      this.goal = this.nav.nodePos(target);
      return true;
    }
    this.goal = null;
    this.path = this.nav.path(from, target, blocked);
    this.pathIdx = 0;
    return this.path.length > 0;
  }

  private advance(dt: number, speed: number): boolean {
    let target: THREE.Vector3 | null = this.goal;
    if (!target && this.pathIdx < this.path.length) target = this.path[this.pathIdx];
    if (!target) return true;
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= config.bride.arriveRadius) {
      if (this.goal) {
        this.goal = null;
        return true;
      }
      this.pathIdx++;
      return this.pathIdx >= this.path.length;
    }
    const inv = 1 / dist;
    const step = Math.min(speed * dt, dist);
    this.position.x += dx * inv * step;
    this.position.z += dz * inv * step;
    this.facing.set(dx * inv, 0, dz * inv);
    this.moving = true;
    return false;
  }

  private enterChase(): void {
    this.setState('chase');
    this.loseTimer = 0;
    this.repathTimer = 0;
    this.goal = null;
    this.path = [];
    this.pathIdx = 0;
  }

  private enterAlert(pos: THREE.Vector3, world: BrideWorld): void {
    this.setState('alert');
    this.alertTarget.copy(pos);
    this.stateTimer = 0;
    this.goTo(pos, world.blockedDoors);
  }

  private beginSearch(pos: THREE.Vector3, world: BrideWorld): void {
    this.setState('search');
    this.stateTimer = config.bride.searchDuration;
    this.searchPoints = this.makeSearchPoints(pos);
    this.searchIdx = 0;
    this.goal = null;
    this.path = [];
    this.pathIdx = 0;
    if (this.searchPoints.length) this.goTo(this.searchPoints[0], world.blockedDoors);
  }

  private makeSearchPoints(pos: THREE.Vector3): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    const room = this.nav.roomAt(pos.x, pos.z);
    if (room) {
      const cx = (room.x1 + room.x2) / 2;
      const cz = (room.z1 + room.z2) / 2;
      const hw = Math.max(0.5, (room.x2 - room.x1) / 2 - 0.8);
      const hd = Math.max(0.5, (room.z2 - room.z1) / 2 - 0.8);
      for (let i = 0; i < 3; i++) {
        pts.push(new THREE.Vector3(cx + (Math.random() * 2 - 1) * hw, 0, cz + (Math.random() * 2 - 1) * hd));
      }
    } else {
      for (let i = 0; i < 3; i++) {
        pts.push(new THREE.Vector3(pos.x + (Math.random() * 2 - 1) * 3, 0, pos.z + (Math.random() * 2 - 1) * 3));
      }
    }
    pts.push(pos.clone());
    return pts;
  }

  private updatePatrol(dt: number, world: BrideWorld): void {
    const bp = world.bannerPoint;
    if (bp && world.now < bp.until) {
      const d = Math.hypot(bp.x - this.position.x, bp.z - this.position.z);
      if (d > config.bride.arriveRadius) {
        this.goTo(new THREE.Vector3(bp.x, 0, bp.z), world.blockedDoors);
        this.advance(dt, config.bride.patrolSpeed * this.speedMul(world.day));
        return;
      }
      this.moving = false;
      return;
    }
    const arrived = this.advance(dt, config.bride.patrolSpeed * this.speedMul(world.day));
    if (!arrived) return;
    const route = PATROL_ROUTES[this.routeIndex];
    this.routeStep++;
    if (this.routeStep >= route.length) {
      this.routeIndex = (this.routeIndex + 1) % PATROL_ROUTES.length;
      this.routeStep = 0;
    }
    const room = PATROL_ROUTES[this.routeIndex][this.routeStep];
    if (!this.goToRoom(room, world.blockedDoors)) {
      const r2 = PATROL_ROUTES[this.routeIndex];
      this.routeStep = (this.routeStep + 1) % r2.length;
      this.goToRoom(r2[this.routeStep], world.blockedDoors);
    }
  }

  private updateAlert(dt: number, world: BrideWorld): void {
    const arrived = this.advance(dt, config.bride.alertSpeed * this.speedMul(world.day));
    if (arrived) {
      this.stateTimer += dt;
      if (this.stateTimer >= config.bride.alertPause) {
        this.beginSearch(this.alertTarget, world);
      }
    }
  }

  private updateChase(dt: number, world: BrideWorld, seen: boolean): void {
    if (!seen) {
      this.loseTimer += dt;
      if (this.loseTimer >= config.bride.loseSightTime) {
        this.beginSearch(this.lastSeenPos, world);
        return;
      }
    }
    const brideRoom = this.nav.roomAt(this.position.x, this.position.z);
    const playerRoom = this.nav.roomAt(world.playerPos.x, world.playerPos.z);
    if (brideRoom && playerRoom && brideRoom.id === playerRoom.id) {
      this.goal = world.playerPos.clone();
      this.path = [];
      this.pathIdx = 0;
    } else {
      this.repathTimer -= dt;
      if (this.repathTimer <= 0) {
        this.repathTimer = config.bride.repathInterval;
        this.goTo(world.playerPos, world.blockedDoors);
      }
    }
    this.advance(dt, config.bride.chaseSpeed * this.speedMul(world.day));
  }

  private updateSearch(dt: number, world: BrideWorld): void {
    this.stateTimer -= dt;
    const arrived = this.advance(dt, config.bride.searchSpeed * this.speedMul(world.day));
    if (!arrived) return;
    this.searchIdx++;
    if (this.searchIdx >= this.searchPoints.length || this.stateTimer <= 0) {
      this.setState('patrol');
      this.path = [];
      this.pathIdx = 0;
      this.goal = null;
    } else {
      this.goTo(this.searchPoints[this.searchIdx], world.blockedDoors);
    }
  }

  update(dt: number, world: BrideWorld): void {
    if (this.state === 'trapped') {
      const still = world.trapDoors.some(
        (t) => world.now < t.until && Math.hypot(t.x - this.position.x, t.z - this.position.z) < 1.1,
      );
      if (still) {
        this.moving = false;
        return;
      }
      this.beginSearch(this.position, world);
    } else {
      for (const t of world.trapDoors) {
        if (world.now < t.until && Math.hypot(t.x - this.position.x, t.z - this.position.z) < 0.9) {
          this.setState('trapped');
          this.moving = false;
          return;
        }
      }
    }

    const seen =
      !world.playerHidden &&
      !world.playerVeiled &&
      this.perception.canSee(this.position, this.facing, world.playerPos, world.boxes, world.day);
    if (seen) {
      this.lastSeenPos.copy(world.playerPos);
      this.loseTimer = 0;
      if (this.state !== 'chase') this.enterChase();
    } else if (this.state === 'chase') {
      this.loseTimer += dt;
      if (this.loseTimer >= config.bride.loseSightTime) {
        this.beginSearch(this.lastSeenPos, world);
      }
    }

    if (this.state !== 'chase' && this.state !== 'trapped') {
      const heard = this.perception.hear(this.position, world.day, this.lastHeardTime, world.now);
      if (heard) {
        this.lastHeardTime = heard.time;
        this.enterAlert(new THREE.Vector3(heard.x, 0, heard.z), world);
      }
    }

    const distP = Math.hypot(
      world.playerPos.x - this.position.x,
      world.playerPos.z - this.position.z,
    );
    if (!world.playerHidden && distP <= config.bride.captureDist) {
      this.bride.liftVeil();
      this.hooks.onCapture();
      this.moving = false;
      return;
    }

    const nearBar = world.barredDoors.some(
      (b) => Math.hypot(b.x - this.position.x, b.z - this.position.z) < config.barring.breakRadius,
    );
    if (nearBar) {
      this.moving = false;
      this.stepTimer = 0;
      return;
    }

    switch (this.state) {
      case 'patrol':
        this.updatePatrol(dt, world);
        break;
      case 'alert':
        this.updateAlert(dt, world);
        break;
      case 'chase':
        this.updateChase(dt, world, seen);
        break;
      case 'search':
        this.updateSearch(dt, world);
        break;
    }

    if (this.moving) {
      this.stepTimer += dt;
      if (this.stepTimer >= config.bride.stepInterval) {
        this.stepTimer = 0;
        this.hooks.onFootstep(this.position.clone());
      }
    } else {
      this.stepTimer = 0;
    }
  }
}