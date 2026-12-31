import * as THREE from 'three';
import { config } from '../config';
import type { Box } from '../scene/collision';
import { SPAWN } from '../scene/layout';
import type { Input } from '../core/input';
import { stepMove, type MoveIntent, type MoveState } from '../net/movement';

export class Player implements MoveState {
  position = new THREE.Vector3(SPAWN.x, 0, SPAWN.z);
  yaw = SPAWN.yaw;
  pitch = 0;
  stamina = config.player.staminaMax;
  crouching = false;
  exhausted = false;
  regenDelay = 0;
  private eyeY = config.player.eyeHeight;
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

    const intent: MoveIntent = {
      fwd: (input.keys.has('KeyW') ? 1 : 0) - (input.keys.has('KeyS') ? 1 : 0),
      strafe: (input.keys.has('KeyD') ? 1 : 0) - (input.keys.has('KeyA') ? 1 : 0),
      yaw: this.yaw,
      pitch: this.pitch,
      run: input.keys.has('ShiftLeft') || input.keys.has('ShiftRight'),
      crouch: this.crouching,
      speedFactor: opts?.speedFactor ?? 1,
      noRun: opts?.noRun ?? false,
    };
    const res = stepMove(this, intent, dt, this.boxes);
    this.moving = res.moving;
    this.running = res.running;

    if (this.moving) {
      this.bobPhase += dt * config.player.headBobFrequency * (this.running ? 1.4 : 1);
    } else {
      this.bobPhase = 0;
    }
    const bob = this.moving
      ? Math.sin(this.bobPhase) * config.player.headBobAmount * (this.running ? 1.6 : 1)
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