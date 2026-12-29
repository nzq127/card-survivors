import * as THREE from 'three';
import { config } from '../config';
import { Input } from './input';
import { startLoop } from './loop';
import { Player } from '../entities/player';
import { buildMansion, type MansionBuild } from '../scene/mansion';
import { Lighting } from '../scene/lighting';
import type { PropCtx } from '../scene/props';
import { Screens } from '../ui/screens';
import { HUD } from '../ui/hud';
import { CluesPanel } from '../ui/clues';
import { Interact } from '../systems/interact';
import { Inventory } from '../systems/inventory';
import { DaySystem } from '../systems/days';
import { Puzzles } from '../systems/puzzles';
import { ITEM_DEFS, CLUE_TEXTS } from '../entities/items';
import { HandCandle } from '../entities/handcandle';
import { Minimap } from '../ui/minimap';
import {
  SPAWN, roomAt, roomLabel, ITEM_PLACEMENTS, NICHE_PLACEMENTS,
  HIDE_SPOTS, DOOR_ANCHORS,
} from '../scene/layout';
import { selfCheck, type CheckResult } from '../scene/wallgen';
import { Bride } from '../entities/bride';
import { BrideAI, type BrideState, type BrideWorld } from '../ai/brideAI';
import { NavGraph } from '../ai/waypoints';
import { Perception } from '../ai/perception';
import { Hiding } from '../systems/hiding';
import { Barring } from '../systems/barring';
import { AudioEngine } from '../audio/engine';
import type { Box } from '../scene/collision';

export type GameState = 'menu' | 'playing' | 'paused' | 'won' | 'lost';

export class Game {
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private input!: Input;
  private player!: Player;
  private screens!: Screens;
  private hud!: HUD;
  private clues!: CluesPanel;
  private lighting!: Lighting;
  private interact!: Interact;
  private inventory = new Inventory();
  private days!: DaySystem;
  private puzzles!: Puzzles;
  private ctx!: PropCtx;
  private checkResult!: CheckResult;
  private handCandle!: HandCandle;
  private minimap!: Minimap;
  private minimapEnabled = true;
  private discoveredRooms = new Set<string>();
  private discoveredPoints = new Set<string>();
  private mapTimer = 0;
  private lastRoomId = '';
  private boxes!: Box[];
  private bride!: Bride;
  private brideAI!: BrideAI;
  private nav!: NavGraph;
  private perception!: Perception;
  private hiding = new Hiding();
  private barring!: Barring;
  private audio!: AudioEngine;
  private humAudio: THREE.PositionalAudio | null = null;
  private brideState: BrideState = 'patrol';
  private emitTimer = 0;
  private creakTimer = 12;
  private shakeTimer = 0;
  private caughtSequence = 0;
  private heartTimer = 0;
  private basinRef!: THREE.Object3D;
  private fireAudio: THREE.PositionalAudio | null = null;
  private ambientAudio: THREE.PositionalAudio | null = null;
  private state: GameState = 'menu';
  private elapsed = 0;
  private clueTexts: string[] = [];
  private itemMeshes = new Map<string, THREE.Object3D>();

  init(): void {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    document.getElementById('app')!.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(config.world.background);
    this.scene.fog = new THREE.FogExp2(config.world.fogColor, config.world.fogDensity);

    this.camera = new THREE.PerspectiveCamera(
      config.player.fov,
      window.innerWidth / window.innerHeight,
      0.05,
      150,
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    const mansion: MansionBuild = buildMansion(this.scene);
    this.ctx = mansion.ctx;
    this.basinRef = mansion.refs.basin;
    this.player = new Player(this.camera, mansion.boxes);
    this.lighting = new Lighting(this.scene, mansion.lightAnchors);
    this.handCandle = new HandCandle(mansion.ctx.m);
    this.camera.add(this.handCandle.group);

    this.puzzles = new Puzzles(mansion.ctx, mansion.refs.gate, mansion.refs.cabinetDoor);
    this.puzzles.onCabinetOpen = () => {
      this.interact.unregister(mansion.refs.cabinetDoor.mesh);
      this.spawnNicheItems();
    };
    this.days = new DaySystem(config.days.total);

    this.boxes = mansion.boxes;
    this.nav = new NavGraph();
    this.perception = new Perception();
    this.audio = new AudioEngine();
    this.audio.attach(this.camera, this.scene);
    this.barring = new Barring(mansion.ctx);
    this.bride = new Bride(mansion.ctx.m);
    this.scene.add(this.bride.group);
    this.brideAI = new BrideAI(this.bride, this.nav, this.perception, {
      onCapture: () => this.caught(),
      onFootstep: (pos) => this.audio.playOnce('footstep', pos, 0.85),
      onState: (s) => {
        this.brideState = s;
        if (s === 'trapped') this.audio.playOnce('rustle', this.brideAI.position, 0.5);
      },
    });

    this.interact = new Interact(this.camera);
    this.interact.register(mansion.refs.ritualTable, 'table', '摆放供品');
    this.interact.register(mansion.refs.basin, 'basin', '焚契');
    this.interact.register(mansion.refs.cabinetDoor.mesh, 'cabinet', '查看 祠堂木柜');
    this.interact.register(mansion.refs.gate.panelL, 'gate', '查看 大门');
    this.interact.register(mansion.refs.gate.panelR, 'gate', '查看 大门');
    this.spawnWorldItems(mansion);

    for (const anchor of DOOR_ANCHORS) {
      if (anchor.id === 'd_gate') continue;
      const w = anchor.width ?? config.doors.width;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.2), mansion.ctx.m.invisible);
      mesh.position.set(anchor.x, 1.1, anchor.z);
      if (anchor.dir === 'z') mesh.rotation.y = Math.PI / 2;
      this.ctx.scene.add(mesh);
      this.interact.register(mesh, `door:${anchor.id}`, '闩门');
    }
    for (const target of mansion.refs.hideTargets) {
      const spot = HIDE_SPOTS.find((s) => s.id === target.spotId);
      if (!spot) continue;
      for (const mesh of target.meshes) {
        this.interact.register(mesh, `hide:${spot.id}`, `躲入${spot.label}`);
      }
    }

    this.input = new Input(this.renderer.domElement);
    this.input.onLockChange = (locked) => {
      if (!locked && this.state === 'playing') this.pause();
    };
    this.input.onEscape = () => {
      if (this.state === 'paused') this.resume();
    };
    this.input.onInteract = () => this.handleInteract();
    this.input.onTab = () => this.toggleClues();
    this.input.onDebugDay = () => this.debugNextDay();
    this.input.onDebugWalls = () => this.debugWalls();
    this.input.onMap = () => this.toggleMinimap();
    this.input.onUseSlot = (n) => this.useSlot(n);

    const uiRoot = document.getElementById('ui-root')!;
    this.hud = new HUD(uiRoot);
    this.clues = new CluesPanel(uiRoot);
    this.minimap = new Minimap(uiRoot, mansion.walls);
    this.screens = new Screens(uiRoot, {
      onStart: () => this.start(),
      onResume: () => this.resume(),
    });
    this.hud.setStamina(1);
    this.hud.setDay(this.days.day, config.days.total);
    this.refreshCluePanel();

    this.checkResult = selfCheck();
    console.log('【墙体封闭自检】');
    for (const line of this.checkResult.lines) console.log(line);
    console.log(this.checkResult.ok ? '自检结论：全部通过' : '自检结论：存在失败项（F10 可查看）');

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    startLoop((dt) => {
      if (this.state === 'playing') {
        this.elapsed += dt;
        this.lighting.update(this.elapsed);

        if (this.caughtSequence > 0) {
          this.caughtSequence -= dt;
          this.shakeTimer = Math.max(0, this.shakeTimer - dt);
          this.bride.update(dt, this.elapsed, false);
          this.hud.setFade(Math.min(1, (1.4 - this.caughtSequence) / 0.5));
          this.applyShake();
          if (this.caughtSequence <= 0) {
            this.hud.setFade(0);
            this.advanceDay();
          }
        } else {
        const veiled = this.elapsed < this.puzzles.veilUntil;
        this.player.update(
          dt,
          this.input,
          veiled ? { speedFactor: config.items.veilSpeedFactor, noRun: true } : undefined,
        );
        this.puzzles.update(this.elapsed);
        this.hud.setStamina(this.player.stamina / config.player.staminaMax);
        const room = roomAt(this.player.position.x, this.player.position.z);
        this.hud.setZone(room ? roomLabel(room) : '深宅');
        if (room && room.id !== this.lastRoomId) {
          this.lastRoomId = room.id;
          this.discoveredRooms.add(room.id);
        }
        this.handCandle.update(this.elapsed, this.player.running, this.days.day);

        const hidden = this.hiding.active !== null;
        if (hidden) {
          const spot = this.hiding.active!;
          this.player.position.set(spot.x, 0, spot.z);
          const holdBreath = this.input.keys.has('Space');
          const discovered = this.hiding.update(
            dt,
            this.brideAI.position,
            this.brideState,
            holdBreath,
          );
          this.hud.setHeart(this.hiding.meter);
          this.hud.setHideHint('[Space] 屏息 · [E] 离开躲藏处');
          this.hud.setPrompt('[E] 离开躲藏处');
          if (this.hiding.meter > 0.15) {
            this.heartTimer -= dt;
            if (this.heartTimer <= 0) {
              this.heartTimer = THREE.MathUtils.lerp(
                config.audio.heartbeatMin,
                config.audio.heartbeatMax,
                this.hiding.meter,
              );
              this.audio.playOnce(
                'heartbeat',
                this.player.position,
                0.5 + this.hiding.meter * 0.5,
              );
            }
          } else {
            this.heartTimer = 0;
          }
          if (discovered) this.caught();
        } else {
          this.hud.setHeart(null);
          this.hud.setHideHint(null);
          this.heartTimer = 0;
          if (this.player.moving) {
            const mode = this.player.running ? 'run' : this.player.crouching ? 'crouch' : 'walk';
            this.emitTimer += dt;
            if (this.emitTimer >= config.bride.emitInterval[mode]) {
              this.emitTimer = 0;
              this.perception.emit(
                this.player.position.x,
                this.player.position.z,
                config.bride.hearing[mode],
                mode,
                this.elapsed,
              );
            }
          } else {
            this.emitTimer = 0;
          }
          const hit = this.interact.update();
          this.hud.setPrompt(hit ? `[E] ${hit.prompt}` : null);
        }

        const broken = this.barring.update(dt, this.brideAI.position);
        if (broken) {
          const anchor = DOOR_ANCHORS.find((a) => a.id === broken);
          if (anchor) {
            this.audio.playOnce('creak', new THREE.Vector3(anchor.x, 1, anchor.z), 1);
            this.hud.toast('门闩被撞开了！', config.items.toastMs);
          }
        }

        const world: BrideWorld = {
          playerPos: this.player.position,
          playerHidden: hidden,
          playerVeiled: veiled,
          boxes: this.boxes,
          blockedDoors: this.puzzles.blockedDoorIds(),
          trapDoors: this.puzzles.trapDoorList(this.elapsed),
          barredDoors: this.barring.list(),
          bannerPoint: this.puzzles.bannerPoint,
          now: this.elapsed,
          day: this.days.day,
        };
        this.brideAI.update(dt, world);
        this.bride.group.position.set(this.brideAI.position.x, 0, this.brideAI.position.z);
        this.bride.group.rotation.y = Math.atan2(this.brideAI.facing.x, this.brideAI.facing.z);
        this.bride.update(dt, this.elapsed, this.brideAI.moving);
        if (this.humAudio) this.humAudio.setVolume(config.bride.hum[this.brideState]);

        const dist = this.brideAI.position.distanceTo(this.player.position);
        let threat = THREE.MathUtils.clamp(1 - dist / config.audio.threatRange, 0, 1);
        if (this.brideState === 'chase') threat = Math.max(threat, 0.65);
        if (hidden) threat *= 0.7;
        this.handCandle.setThreat(threat);
        this.hud.setThreat(threat);

        this.creakTimer -= dt;
        if (this.creakTimer <= 0) {
          this.creakTimer =
            config.audio.creakMin + Math.random() * (config.audio.creakMax - config.audio.creakMin);
          const anchor = DOOR_ANCHORS[Math.floor(Math.random() * DOOR_ANCHORS.length)];
          this.audio.playOnce('creak', new THREE.Vector3(anchor.x, 1.2, anchor.z), 0.4);
        }

        this.mapTimer += dt;
        if (this.mapTimer >= 1 / config.minimap.throttleHz) {
          this.mapTimer = 0;
          if (this.minimap.isVisible) {
            this.minimap.draw(
              this.player.position.x,
              this.player.position.z,
              this.player.yaw,
              this.discoveredRooms,
              this.discoveredPoints,
            );
          }
        }
        if (this.puzzles.state.contractBurned && this.player.position.z > config.items.winZ) {
          this.win();
        }
        }
      }
      this.renderer.render(this.scene, this.camera);
    });
  }

  private spawnWorldItems(mansion: MansionBuild): void {
    const byId = new Map(ITEM_DEFS.map((d) => [d.id, d]));
    for (const spot of ITEM_PLACEMENTS) {
      const def = byId.get(spot.itemId);
      if (!def) continue;
      const holder = new THREE.Group();
      holder.position.set(spot.x, spot.y, spot.z);
      holder.rotation.y = spot.rotY ?? 0;
      holder.add(def.build(mansion.ctx.m));
      this.ctx.scene.add(holder);
      this.interact.register(holder, `item:${def.id}`, `拾取 ${def.name}`);
      this.itemMeshes.set(def.id, holder);
    }
  }

  private spawnNicheItems(): void {
    const byId = new Map(ITEM_DEFS.map((d) => [d.id, d]));
    for (const spot of NICHE_PLACEMENTS) {
      const def = byId.get(spot.itemId);
      if (!def) continue;
      const holder = new THREE.Group();
      holder.position.set(spot.x, spot.y, spot.z);
      holder.add(def.build(this.ctx.m));
      this.ctx.scene.add(holder);
      this.interact.register(holder, `item:${def.id}`, `拾取 ${def.name}`);
      this.itemMeshes.set(def.id, holder);
    }
  }

  private handleInteract(): void {
    if (this.state !== 'playing') return;
    if (this.hiding.active) {
      this.hiding.exit();
      this.player.clearHidden();
      this.hud.setHeart(null);
      this.hud.setHideHint(null);
      this.hud.toast('你离开了躲藏处。', config.items.toastMs);
      return;
    }
    const hit = this.interact.target;
    if (!hit) return;
    if (hit.id.startsWith('item:')) {
      this.pickupItem(hit.id.slice(5));
      return;
    }
    if (hit.id.startsWith('hide:')) {
      const spot = HIDE_SPOTS.find((s) => `hide:${s.id}` === hit.id);
      if (!spot) return;
      if (spot.requireCrouch && !this.player.crouching) {
        this.hud.toast('需要蹲伏才能钻入。', config.items.toastMs);
        return;
      }
      this.hiding.enter(spot);
      this.player.setHidden(spot.eyeHeight);
      this.hud.toast(`你躲进了${spot.label}。按住 Space 屏息。`, config.items.toastMs);
      return;
    }
    if (hit.id.startsWith('door:')) {
      const anchor = DOOR_ANCHORS.find((a) => `door:${a.id}` === hit.id);
      if (!anchor) return;
      if (this.barring.canBar(anchor)) {
        this.barring.bar(anchor);
        this.hud.toast('门闩闩上了，新娘需数秒破门。', config.items.toastMs);
      } else {
        this.hud.toast('这扇门今天已经闩过了。', config.items.toastMs);
      }
      return;
    }
    const pointMap: Record<string, string> = {
      table: 'p_table',
      basin: 'p_basin',
      cabinet: 'p_cabinet',
      gate: 'p_gate',
    };
    const pid = pointMap[hit.id];
    if (pid) this.discoveredPoints.add(pid);
    const msg = this.puzzles.interact(hit.id, (id) => this.inventory.has(id));
    if (msg) this.hud.toast(msg, config.items.toastMs);
    this.refreshCluePanel();
  }

  private pickupItem(id: string): void {
    const def = ITEM_DEFS.find((d) => d.id === id);
    if (!def) return;
    const mesh = this.itemMeshes.get(id);
    if (mesh) {
      this.interact.unregister(mesh);
      this.ctx.scene.remove(mesh);
      this.itemMeshes.delete(id);
    }
    if (def.kind === 'clue') {
      this.clueTexts.push(CLUE_TEXTS[id] ?? def.desc);
      this.hud.toast(`获得线索：${def.name}`, config.items.toastMs);
    } else {
      this.inventory.add(def.id, def.name, def.usable);
      this.hud.toast(`获得：${def.name}`, config.items.toastMs);
    }
    this.refreshCluePanel();
  }

  private useSlot(n: number): void {
    if (this.state !== 'playing') return;
    const slot = this.inventory.slots[n - 1];
    if (!slot) return;
    if (!slot.usable) {
      this.hud.toast(`${slot.name}无法这样使用。`, config.items.toastMs);
      return;
    }
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const msg = this.puzzles.useItem(
      slot.id,
      this.player.position.x,
      this.player.position.z,
      this.elapsed,
    );
    if (msg === null) return;
    if (slot.id === 'copper_bell') {
      const d = config.items.bellThrowDistance;
      const lx = this.player.position.x + dir.x * d;
      const lz = this.player.position.z + dir.z * d;
      this.audio.playOnce('bell', new THREE.Vector3(lx, 0.3, lz), 1);
      this.perception.emit(lx, lz, config.bride.hearing.bell, 'bell', this.elapsed);
    } else if (
      slot.id === 'soul_banner' ||
      slot.id === 'cinnabar_talisman' ||
      slot.id === 'ink_line'
    ) {
      this.perception.emit(
        this.player.position.x,
        this.player.position.z,
        config.bride.hearing.drop,
        'drop',
        this.elapsed,
      );
    }
    this.hud.toast(msg, config.items.toastMs);
    this.inventory.remove(slot.id);
    this.refreshCluePanel();
  }

  private toggleClues(): void {
    if (this.state !== 'playing') return;
    if (this.clues.visible) {
      this.clues.hide();
    } else {
      this.refreshCluePanel();
      this.clues.show();
    }
  }

  private refreshCluePanel(): void {
    this.clues.setGoal(this.puzzles.goal);
    this.clues.setClues(this.clueTexts);
    this.clues.setInventory(this.inventory.slots);
  }

  private debugNextDay(): void {
    if (this.state !== 'playing') return;
    this.caught();
  }

  private caught(): void {
    if (this.state !== 'playing' || this.caughtSequence > 0) return;
    this.caughtSequence = 1.4;
    this.shakeTimer = 0.7;
    this.bride.liftVeil();
    this.audio.playOnce('wail', this.brideAI.position, 1);
    this.hud.setPrompt(null);
    this.hud.setHeart(null);
    this.hud.setHideHint(null);
  }

  private advanceDay(): void {
    if (!this.days.nextDay()) {
      this.lose();
      return;
    }
    this.hiding.exit();
    this.player.clearHidden();
    this.player.position.set(SPAWN.x, 0, SPAWN.z);
    this.player.yaw = SPAWN.yaw;
    this.barring.resetDay();
    this.brideAI.reset();
    this.hud.setDay(this.days.day, config.days.total);
    this.hud.toast(`第 ${this.days.day} 天——你在厢房中醒来。`, config.items.toastMs);
  }

  private applyShake(): void {
    if (this.shakeTimer <= 0) return;
    const s = this.shakeTimer;
    this.camera.position.x += (Math.random() - 0.5) * 0.06 * s;
    this.camera.position.y += (Math.random() - 0.5) * 0.06 * s;
    this.camera.rotation.z = (Math.random() - 0.5) * 0.03 * s;
  }

  private debugWalls(): void {
    const result = selfCheck();
    console.log('【墙体封闭自检（F10）】');
    for (const line of result.lines) console.log(line);
    console.log(result.ok ? '自检结论：全部通过' : '自检结论：存在失败项');
    const failed = result.lines.filter((l) => l.startsWith('✗')).length;
    this.hud.toast(
      result.ok
        ? `墙体自检：全部通过（墙段 ${result.spans.length}，过梁 ${result.lintels.length}）`
        : `墙体自检：${failed} 项失败（详见控制台 F12）`,
      config.items.toastMs,
    );
  }

  private toggleMinimap(): void {
    if (this.state !== 'playing') return;
    this.minimapEnabled = !this.minimapEnabled;
    if (this.minimapEnabled) this.minimap.show();
    else this.minimap.hide();
  }

  private start(): void {
    this.state = 'playing';
    this.screens.hideAll();
    this.hud.show();
    if (this.minimapEnabled) this.minimap.show();
    this.audio.init();
    if (!this.humAudio) {
      this.humAudio = this.audio.attachLoop('hum', this.bride.group, config.bride.hum.patrol);
      this.humAudio?.play();
    }
    if (!this.fireAudio) {
      this.fireAudio = this.audio.attachLoop('fire', this.basinRef, 0.55);
      this.fireAudio?.play();
    }
    if (!this.ambientAudio) {
      this.ambientAudio = this.audio.attachLoop('ambient', this.camera, 0.4);
      this.ambientAudio?.play();
    }
    this.input.lock();
  }

  private pause(): void {
    this.state = 'paused';
    this.input.unlock();
    this.audio.suspend();
    this.hud.hide();
    this.clues.hide();
    this.minimap.hide();
    this.screens.showPause();
  }

  private resume(): void {
    this.state = 'playing';
    this.screens.hideAll();
    this.hud.show();
    if (this.minimapEnabled) this.minimap.show();
    this.audio.resumeCtx();
    this.input.lock();
  }

  private win(): void {
    this.state = 'won';
    this.input.unlock();
    this.audio.suspend();
    this.hud.hide();
    this.clues.hide();
    this.minimap.hide();
    this.screens.hideAll();
    this.screens.showWin();
  }

  private lose(): void {
    this.state = 'lost';
    this.input.unlock();
    this.audio.suspend();
    this.hud.hide();
    this.clues.hide();
    this.minimap.hide();
    this.screens.hideAll();
    this.screens.showLose();
  }
}