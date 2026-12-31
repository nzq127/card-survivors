export const PROTOCOL_VERSION = 1;

export interface RoomAnnounce {
  v: number;
  roomId: string;
  createdAt: number;
  capacity: number;
  current: number;
  status: 'open' | 'closed';
  hostLabel: string;
}

export type SigType =
  | 'join'
  | 'joinAck'
  | 'full'
  | 'offer'
  | 'answer'
  | 'ice'
  | 'leave'
  | 'ready';

export interface SigMessage {
  v: number;
  from: string;
  to: string;
  type: SigType;
  data?: unknown;
}

export function encode(obj: unknown): string {
  return JSON.stringify(obj);
}

export function decode<T>(text: string): T | null {
  try {
    const obj = JSON.parse(text) as { v?: number };
    if (!obj || obj.v !== PROTOCOL_VERSION) return null;
    return obj as T;
  } catch {
    return null;
  }
}

// ================= 游戏数据通道消息（M2） =================

export interface PlayerSnap {
  id: string;
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  crouch: boolean;
  hidden: boolean;
  veiled: boolean;
  moving: boolean;
  running: boolean;
  stamina: number;
  inv: string[];
}

export interface BarrierSnap {
  key: string;
  id: string;
  x: number;
  z: number;
  until: number;
  kind: 'talisman' | 'inkline';
}

export interface PuzzleSnap {
  ritualDone: boolean;
  lockRevealed: boolean;
  cabinetOpen: boolean;
  contractBurned: boolean;
  banner: { x: number; z: number; until: number } | null;
  barriers: BarrierSnap[];
}

export interface BrideSnap {
  x: number;
  z: number;
  state: string;
  fx: number;
  fz: number;
  moving: boolean;
}

export interface Snapshot {
  v: number;
  t: 'snap';
  elapsed: number;
  day: number;
  players: PlayerSnap[];
  bride: BrideSnap;
  taken: string[];
  clues: string[];
  puzzle: PuzzleSnap;
  barred: string[];
  escaped: string[];
  goal: string;
}

export interface IntentMsg {
  v: number;
  t: 'intent';
  fwd: number;
  strafe: number;
  yaw: number;
  pitch: number;
  run: boolean;
  crouch: boolean;
  speedFactor: number;
  noRun: boolean;
  holdBreath: boolean;
}

export type ActionKind = 'interact' | 'use' | 'hide' | 'unhide' | 'bar';

export interface ActionMsg {
  v: number;
  t: 'act';
  act: ActionKind;
  target?: string;
  item?: string;
  x?: number;
  z?: number;
  spot?: string;
  door?: string;
}

export type EventKind = 'toast' | 'captured' | 'day' | 'sfx' | 'win' | 'lose' | 'victory';

export interface EventMsg {
  v: number;
  t: 'evt';
  evt: EventKind;
  msg?: string;
  x?: number;
  z?: number;
  sfx?: string;
  day?: number;
  escaped?: number;
  total?: number;
  tier?: string;
  desc?: string;
}

export type GameMsg = Snapshot | IntentMsg | ActionMsg | EventMsg;

export function isSnapshot(m: GameMsg): m is Snapshot {
  return m.t === 'snap';
}
export function isIntent(m: GameMsg): m is IntentMsg {
  return m.t === 'intent';
}
export function isAction(m: GameMsg): m is ActionMsg {
  return m.t === 'act';
}
export function isEvent(m: GameMsg): m is EventMsg {
  return m.t === 'evt';
}