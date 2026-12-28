import * as THREE from 'three';
import { config } from '../config';
import { collideCircle, type Box } from '../scene/collision';
import { SPAWN } from '../scene/layout';
import type { Input } from '../core/input';

export class Player {
  position = new THREE.Vector3(SPAWN.x, 0, SPAWN.z);
  yaw = SPAWN.yaw;
  stamina = config.player.staminaMax;
  crouching = false;
  private pitch = 0;
  private eyeY = config.player.eyeHeight;
  private regenDelay = 0;
  private exhausted = false;
  private bobPhase = 0;
  moving = false;
  running = false;
  hidden = false;
  private hiddenEye = 0;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private boxes: Box[],
  ) {}

  setHidden(eye: number): void {
    this.hidden = true;
    this.hiddenEye = eye;
  }

  clearHidden(): void {
    this.hidden = false;
  }

  update(dt: number, input: Input, opts?: { speedFactor?: number; noRun?: boolean }): void {
    const [mx, my] = input.consumeMouse();
    this.yaw -= mx * config.player.mouseSensitivity;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - my * config.player.mouseSensitivity,
      -config.player.pitchLimit,
      config.player.pitchLimit,
    );

    this.crouching = input.keys.has('ControlLeft') || input.keys.has('ControlRight');

    if (this.hidden) {
      this.eyeY += (this.hiddenEye - this.eyeY) * Math.min(1, dt * 10);
      this.applyToCamera(0);
      return;
    }

    const fwd = (input.keys.has('KeyW') ? 1 : 0) - (input.keys.has('KeyS') ? 1 : 0);
    const strafe = (input.keys.has('KeyD') ? 1 : 0) - (input.keys.has('KeyA') ? 1 : 0);
    this.moving = fwd !== 0 || strafe !== 0;

    const wantRun =
      (input.keys.has('ShiftLeft') || input.keys.has('ShiftRight')) && !this.crouching;
    const running =
      wantRun && !opts?.noRun && this.moving && this.stamina > 0 && !this.exhausted;
    this.running = running;

    if (running) {
      this.stamina = Math.max(0, this.stamina - config.player.staminaDrain * dt);
      this.regenDelay = config.player.staminaRecoverDelay;
      if (this.stamina <= 0) this.exhausted = true;
    } else {
      this.regenDelay -= dt;
      if (this.regenDelay <= 0) {
        this.stamina = Math.min(
          config.player.staminaMax,
          this.stamina + config.player.staminaRegen * dt,
        );
      }
      if (this.stamina >= config.player.staminaRecoverAt) this.exhausted = false;
    }

    const speedFactor = opts?.speedFactor ?? 1;
    const speed =
      (this.crouching
        ? config.player.crouchSpeed
        : running
          ? config.player.runSpeed
          : config.player.walkSpeed) * speedFactor;

    let dx = 0;
    let dz = 0;
    if (this.moving) {
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const fx = -sin * fwd + cos * strafe;
      const fz = -cos * fwd - sin * strafe;
      const len = Math.hypot(fx, fz) || 1;
      dx = (fx / len) * speed * dt;
      dz = (fz / len) * speed * dt;
    }

    const r = config.player.radius;
    const nx = this.position.x + dx;
    if (!collideCircle(nx, this.position.z, r, this.boxes)) this.position.x = nx;
    const nz = this.position.z + dz;
    if (!collideCircle(this.position.x, nz, r, this.boxes)) this.position.z = nz;

    if (this.moving) {
      this.bobPhase += dt * config.player.headBobFrequency * (running ? 1.4 : 1);
    } else {
      this.bobPhase = 0;
    }
    const bob = this.moving
      ? Math.sin(this.bobPhase) * config.player.headBobAmount * (running ? 1.6 : 1)
      : 0;

    const targetEye = this.crouching
      ? config.player.crouchEyeHeight
      : config.player.eyeHeight;
    this.eyeY += (targetEye - this.eyeY) * Math.min(1, dt * 10);

    this.applyToCamera(bob);
  }

  private applyToCamera(bob: number): void {
    this.camera.position.set(this.position.x, this.eyeY + bob, this.position.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }
}