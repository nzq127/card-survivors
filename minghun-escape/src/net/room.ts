import { config } from '../config';
import { PROTOCOL_VERSION, type RoomAnnounce } from './protocol';
import type { Signaling } from './signaling';

const PREFIX = () => config.net.signaling.topicPrefix;

export function generateRoomId(): string {
  const bytes = new Uint8Array(config.net.room.idBytes);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateShortCode(len = config.net.room.shortCodeLen): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

export function topicAnnounce(roomId: string): string {
  return `${PREFIX()}/rooms/${roomId}`;
}

export function topicSig(roomId: string): string {
  return `${PREFIX()}/rooms/${roomId}/sig`;
}

export function topicDiscovery(): string {
  return `${PREFIX()}/rooms/+`;
}

export function inviteLink(roomId: string): string {
  return `${location.origin}${location.pathname}#room=${roomId}`;
}

export function parseInviteLink(url: string): string | null {
  try {
    const u = new URL(url, location.href);
    const hash = u.hash.startsWith('#') ? u.hash.slice(1) : u.hash;
    const params = new URLSearchParams(hash);
    const room = params.get('room');
    return room && room.length > 0 ? room : null;
  } catch {
    return null;
  }
}

export function isRoomJoinable(announce: RoomAnnounce, nowMs: number): boolean {
  if (announce.status !== 'open') return false;
  if (announce.current >= announce.capacity) return false;
  const ageSec = (nowMs - announce.createdAt) / 1000;
  if (ageSec > config.net.room.ttlSec) return false;
  return true;
}

export interface RoomInfo {
  roomId: string;
  shortCode: string;
}

export class RoomManager {
  private signaling: Signaling;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private roomId: string | null = null;
  private shortCode = '';
  private current = 0;
  private discovered = new Map<string, RoomAnnounce>();
  private discoverTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(signaling: Signaling) {
    this.signaling = signaling;
  }

  get currentRoomId(): string | null {
    return this.roomId;
  }

  get currentShortCode(): string {
    return this.shortCode;
  }

  private buildAnnounce(hostLabel: string, capacity: number, status: 'open' | 'closed'): RoomAnnounce {
    return {
      v: PROTOCOL_VERSION,
      roomId: this.roomId ?? '',
      createdAt: Date.now(),
      capacity,
      current: this.current,
      status,
      hostLabel,
    };
  }

  hostRoom(capacity: number, hostLabel: string): RoomInfo {
    this.roomId = generateRoomId();
    this.shortCode = generateShortCode();
    this.current = 1;
    this.publishAnnounce(hostLabel, capacity, 'open');
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      this.publishAnnounce(hostLabel, capacity, 'open');
    }, config.net.room.heartbeatSec * 1000);
    return { roomId: this.roomId, shortCode: this.shortCode };
  }

  private publishAnnounce(hostLabel: string, capacity: number, status: 'open' | 'closed'): void {
    if (!this.roomId) return;
    this.signaling.publish(topicAnnounce(this.roomId), this.buildAnnounce(hostLabel, capacity, status), true);
  }

  setPlayerCount(current: number, hostLabel: string, capacity: number): void {
    this.current = current;
    this.publishAnnounce(hostLabel, capacity, 'open');
  }

  closeRoom(hostLabel: string, capacity: number): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.roomId) {
      this.publishAnnounce(hostLabel, capacity, 'closed');
    }
  }

  discover(handler: (rooms: RoomAnnounce[]) => void, timeoutMs = config.net.room.discoveryTimeoutMs): void {
    this.discovered.clear();
    this.signaling.subscribe(topicDiscovery(), (payload) => {
      const a = payload as RoomAnnounce;
      if (!a || typeof a !== 'object' || a.v !== PROTOCOL_VERSION || !a.roomId) return;
      this.discovered.set(a.roomId, a);
    });
    if (this.discoverTimer) clearTimeout(this.discoverTimer);
    this.discoverTimer = setTimeout(() => {
      const now = Date.now();
      const rooms = Array.from(this.discovered.values())
        .filter((a) => isRoomJoinable(a, now))
        .sort((p, q) => q.createdAt - p.createdAt);
      handler(rooms);
    }, timeoutMs);
  }

  stopDiscover(): void {
    this.signaling.unsubscribe(topicDiscovery());
    if (this.discoverTimer) {
      clearTimeout(this.discoverTimer);
      this.discoverTimer = null;
    }
  }

  joinSig(roomId: string, handler: (payload: unknown) => void): void {
    this.signaling.subscribe(topicSig(roomId), handler);
  }

  leaveSig(roomId: string): void {
    this.signaling.unsubscribe(topicSig(roomId));
  }

  sendSig(roomId: string, msg: unknown): void {
    this.signaling.publish(topicSig(roomId), msg, false);
  }

  dispose(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.discoverTimer) clearTimeout(this.discoverTimer);
    this.heartbeatTimer = null;
    this.discoverTimer = null;
  }
}