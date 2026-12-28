import * as THREE from 'three';
import {
  makeAmbient,
  makeBell,
  makeCreak,
  makeFire,
  makeFootstep,
  makeHeartbeat,
  makeHum,
  makeRustle,
  makeWail,
} from './sfx';

export type SfxKind =
  | 'footstep'
  | 'bell'
  | 'rustle'
  | 'creak'
  | 'hum'
  | 'fire'
  | 'wail'
  | 'heartbeat'
  | 'ambient';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private listener: THREE.AudioListener | null = null;
  private scene: THREE.Scene | null = null;
  private buffers = new Map<SfxKind, AudioBuffer>();

  attach(camera: THREE.Camera, scene: THREE.Scene): void {
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.scene = scene;
  }

  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctor();
    this.buffers.set('footstep', makeFootstep(this.ctx));
    this.buffers.set('bell', makeBell(this.ctx));
    this.buffers.set('rustle', makeRustle(this.ctx));
    this.buffers.set('creak', makeCreak(this.ctx));
    this.buffers.set('hum', makeHum(this.ctx));
    this.buffers.set('fire', makeFire(this.ctx));
    this.buffers.set('wail', makeWail(this.ctx));
    this.buffers.set('heartbeat', makeHeartbeat(this.ctx));
    this.buffers.set('ambient', makeAmbient(this.ctx));
  }

  get ready(): boolean {
    return this.ctx !== null;
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  resumeCtx(): void {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  playOnce(kind: SfxKind, pos: THREE.Vector3, volume = 1): void {
    if (!this.ctx || !this.listener || !this.scene) return;
    const buf = this.buffers.get(kind);
    if (!buf) return;
    const holder = new THREE.Object3D();
    holder.position.copy(pos);
    const pa = new THREE.PositionalAudio(this.listener);
    pa.setBuffer(buf);
    pa.setVolume(volume);
    pa.setRefDistance(2);
    pa.setMaxDistance(30);
    holder.add(pa);
    this.scene.add(holder);
    pa.play();
    window.setTimeout(() => {
      this.scene?.remove(holder);
    }, buf.duration * 1000 + 300);
  }

  attachLoop(kind: SfxKind, target: THREE.Object3D, volume = 0): THREE.PositionalAudio | null {
    if (!this.ctx || !this.listener) return null;
    const buf = this.buffers.get(kind);
    if (!buf) return null;
    const pa = new THREE.PositionalAudio(this.listener);
    pa.setBuffer(buf);
    pa.setLoop(true);
    pa.setVolume(volume);
    pa.setRefDistance(2);
    pa.setMaxDistance(30);
    target.add(pa);
    return pa;
  }
}