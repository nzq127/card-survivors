import * as THREE from 'three';
import { config } from '../config';
import { collideCircle, type Box } from '../scene/collision';

export interface MoveState {
  position: THREE.Vector3;
  yaw: number;
  pitch: number;
  stamina: number;
  crouching: boolean;
  exhausted: boolean;
  regenDelay: number;
}

export interface MoveIntent {
  fwd: number;
  strafe: number;
  yaw: number;
  pitch: number;
  run: boolean;
  crouch: boolean;
  speedFactor: number;
  noRun: boolean;
}

export interface MoveResult {
  moving: boolean;
  running: boolean;
}

export function stepMove(state: MoveState, intent: MoveIntent, dt: number, boxes: Box[]): MoveResult {
  state.yaw = intent.yaw;
  state.pitch = intent.pitch;
  state.crouching = intent.crouch;

  const fwd = intent.fwd;
  const strafe = intent.strafe;
  const moving = fwd !== 0 || strafe !== 0;
  const wantRun = intent.run && !state.crouching;
  const running = wantRun && !intent.noRun && moving && state.stamina > 0 && !state.exhausted;

  if (running) {
    state.stamina = Math.max(0, state.stamina - config.player.staminaDrain * dt);
    state.regenDelay = config.player.staminaRecoverDelay;
    if (state.stamina <= 0) state.exhausted = true;
  } else {
    state.regenDelay -= dt;
    if (state.regenDelay <= 0) {
      state.stamina = Math.min(
        config.player.staminaMax,
        state.stamina + config.player.staminaRegen * dt,
      );
    }
    if (state.stamina >= config.player.staminaRecoverAt) state.exhausted = false;
  }

  const speed =
    (state.crouching
      ? config.player.crouchSpeed
      : running
        ? config.player.runSpeed
        : config.player.walkSpeed) * intent.speedFactor;

  let dx = 0;
  let dz = 0;
  if (moving) {
    const sin = Math.sin(state.yaw);
    const cos = Math.cos(state.yaw);
    const fx = -sin * fwd + cos * strafe;
    const fz = -cos * fwd - sin * strafe;
    const len = Math.hypot(fx, fz) || 1;
    dx = (fx / len) * speed * dt;
    dz = (fz / len) * speed * dt;
  }

  const r = config.player.radius;
  const nx = state.position.x + dx;
  if (!collideCircle(nx, state.position.z, r, boxes)) state.position.x = nx;
  const nz = state.position.z + dz;
  if (!collideCircle(state.position.x, nz, r, boxes)) state.position.z = nz;

  return { moving, running };
}