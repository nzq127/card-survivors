import { config } from '../config';
import { Signaling } from './signaling';
import { RoomManager, inviteLink, type RoomInfo } from './room';
import { PeerLink, type ConnState } from './peer';
import { PROTOCOL_VERSION, encode, type RoomAnnounce, type SigMessage, type SigType } from './protocol';

export type NetMode = 'host' | 'client';

export type SessionPhase =
  | 'idle'
  | 'connecting-signaling'
  | 'signaling-failed'
  | 'hosting'
  | 'discovering'
  | 'joining'
  | 'manual-host'
  | 'manual-client'
  | 'connected'
  | 'failed'
  | 'closed';

export interface SessionState {
  phase: SessionPhase;
  mode: NetMode;
  providerName: string | null;
  roomId: string | null;
  shortCode: string | null;
  link: string | null;
  players: number;
  maxPlayers: number;
  error: string | null;
  manualOfferText: string | null;
  manualAnswerText: string | null;
  discoveredRooms: RoomAnnounce[];
}

const HOST_ID = 'host';

function randomClientId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export class Session {
  private signaling: Signaling | null = null;
  private room: RoomManager | null = null;
  private peerLinks = new Map<string, PeerLink>();
  private clientLink: PeerLink | null = null;
  private myClientId = randomClientId();
  private dc: RTCDataChannel | null = null;
  private peerChannels = new Map<string, RTCDataChannel>();
  private gameHandler: ((msg: unknown, from: string | null) => void) | null = null;
  onPeerChange: ((clientId: string, open: boolean) => void) | null = null;
  private hostLabel = '房主';
  private roomInfo: RoomInfo | null = null;
  private onChange: (state: SessionState) => void;

  state: SessionState = {
    phase: 'idle',
    mode: 'client',
    providerName: null,
    roomId: null,
    shortCode: null,
    link: null,
    players: 0,
    maxPlayers: config.net.room.maxPlayers,
    error: null,
    manualOfferText: null,
    manualAnswerText: null,
    discoveredRooms: [],
  };

  constructor(onChange: (state: SessionState) => void) {
    this.onChange = onChange;
  }

  private set(patch: Partial<SessionState>): void {
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }

  getDataChannel(): RTCDataChannel | null {
    return this.dc;
  }

  getMyClientId(): string {
    return this.myClientId;
  }

  setGameHandler(fn: (msg: unknown, from: string | null) => void): void {
    this.gameHandler = fn;
  }

  sendGame(obj: unknown): void {
    const text = encode(obj);
    if (this.state.mode === 'host') {
      for (const ch of this.peerChannels.values()) {
        if (ch.readyState === 'open') ch.send(text);
      }
    } else if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(text);
    }
  }

  private wireChannel(clientId: string | null, dc: RTCDataChannel): void {
    dc.onmessage = (ev) => {
      if (this.gameHandler) this.gameHandler(ev.data, clientId);
    };
  }

  private async ensureSignaling(): Promise<boolean> {
    if (this.signaling && this.signaling.currentState === 'connected') return true;
    this.set({ phase: 'connecting-signaling', error: null });
    this.signaling = new Signaling({
      onState: (s, name) => {
        this.set({ providerName: name });
        if (s === 'failed') this.set({ phase: 'signaling-failed', error: '信令服务连接失败，可改用手动房间码握手' });
      },
      onMessage: () => {
        /* room-specific handlers subscribe via RoomManager */
      },
    });
    try {
      await this.signaling.connect();
      this.room = new RoomManager(this.signaling);
      return true;
    } catch {
      this.set({ phase: 'signaling-failed', error: '全部信令服务不可用，可改用手动房间码握手' });
      return false;
    }
  }

  // ================= HOST =================

  async startHost(): Promise<void> {
    this.state.mode = 'host';
    const ok = await this.ensureSignaling();
    if (!ok) return;
    this.roomInfo = this.room!.hostRoom(config.net.room.maxPlayers, this.hostLabel);
    this.set({
      roomId: this.roomInfo.roomId,
      shortCode: this.roomInfo.shortCode,
      link: inviteLink(this.roomInfo.roomId),
      players: 0,
      phase: 'hosting',
      error: null,
    });
    this.room!.joinSig(this.roomInfo.roomId, (payload) => this.onHostSig(payload));
  }

  private onHostSig(payload: unknown): void {
    const msg = payload as SigMessage;
    if (!msg || msg.v !== PROTOCOL_VERSION || msg.to !== HOST_ID) return;
    const from = msg.from;
    switch (msg.type as SigType) {
      case 'join':
        this.handleJoin(from);
        break;
      case 'answer': {
        const link = this.peerLinks.get(from);
        if (link && msg.data) void link.acceptAnswer(msg.data as RTCSessionDescriptionInit);
        break;
      }
      case 'ice': {
        const link = this.peerLinks.get(from);
        if (link && msg.data) void link.addIceCandidate(msg.data as RTCIceCandidateInit);
        break;
      }
      case 'leave':
        this.removePeer(from);
        break;
      default:
        break;
    }
  }

  private async handleJoin(from: string): Promise<void> {
    if (this.peerLinks.size >= config.net.room.maxPlayers - 1) {
      this.sendSig(from, 'full', null);
      return;
    }
    if (this.peerLinks.has(from)) return;
    const link = this.createHostPeerLink(from);
    this.peerLinks.set(from, link);
    try {
      const offer = await link.createOffer();
      this.sendSig(from, 'offer', offer);
    } catch {
      this.removePeer(from);
    }
  }

  private createHostPeerLink(clientId: string): PeerLink {
    const link = new PeerLink('host', {
      onState: (s: ConnState) => {
        if (s === 'failed' || s === 'disconnected' || s === 'closed') this.removePeer(clientId);
      },
      onOpen: (dc) => {
        this.dc = dc;
        this.peerChannels.set(clientId, dc);
        this.wireChannel(clientId, dc);
        this.set({ players: this.peerLinks.size });
        this.room?.setPlayerCount(this.peerLinks.size + 1, this.hostLabel, config.net.room.maxPlayers);
        this.onPeerChange?.(clientId, true);
      },
      onIceCandidate: (c) => this.sendSig(clientId, 'ice', c),
    });
    return link;
  }

  private removePeer(clientId: string): void {
    const link = this.peerLinks.get(clientId);
    if (!link) return;
    const ch = this.peerChannels.get(clientId);
    if (ch) {
      try { ch.close(); } catch { /* ignore */ }
      this.peerChannels.delete(clientId);
    }
    link.close();
    this.peerLinks.delete(clientId);
    this.set({ players: this.peerLinks.size });
    this.room?.setPlayerCount(this.peerLinks.size + 1, this.hostLabel, config.net.room.maxPlayers);
    this.onPeerChange?.(clientId, false);
  }

  private sendSig(to: string, type: SigType, data: unknown): void {
    if (!this.room || !this.state.roomId) return;
    const msg: SigMessage = { v: PROTOCOL_VERSION, from: HOST_ID, to, type, data };
    this.room.sendSig(this.state.roomId, msg);
  }

  // ================= CLIENT =================

  async startClient(roomId?: string | null): Promise<void> {
    this.state.mode = 'client';
    const ok = await this.ensureSignaling();
    if (!ok) return;
    if (roomId) {
      await this.joinRoom(roomId);
    } else {
      this.set({ phase: 'discovering', error: null });
      this.room!.discover((rooms) => {
        this.set({ discoveredRooms: rooms, phase: 'discovering' });
        if (rooms.length === 1) void this.joinRoom(rooms[0].roomId);
      });
    }
  }

  async joinRoom(roomId: string): Promise<void> {
    this.set({ phase: 'joining', roomId, error: null });
    this.room!.joinSig(roomId, (payload) => this.onClientSig(payload, roomId));
    const msg: SigMessage = { v: PROTOCOL_VERSION, from: this.myClientId, to: HOST_ID, type: 'join', data: null };
    this.room!.sendSig(roomId, msg);
  }

  private onClientSig(payload: unknown, roomId: string): void {
    const msg = payload as SigMessage;
    if (!msg || msg.v !== PROTOCOL_VERSION || msg.to !== this.myClientId) return;
    switch (msg.type as SigType) {
      case 'offer':
        void this.handleOffer(roomId, msg.data as RTCSessionDescriptionInit);
        break;
      case 'ice':
        if (this.clientLink && msg.data) void this.clientLink.addIceCandidate(msg.data as RTCIceCandidateInit);
        break;
      case 'full':
        this.set({ phase: 'failed', error: '房间已满员' });
        break;
      default:
        break;
    }
  }

  private async handleOffer(roomId: string, offer: RTCSessionDescriptionInit): Promise<void> {
    this.clientLink = new PeerLink('client', {
      onState: (s) => {
        if (s === 'failed') this.set({ phase: 'failed', error: '连接失败（可能是 NAT 限制），建议换网络或改用单机模式' });
        if (s === 'connected') this.set({ phase: 'connected', players: 1 });
      },
      onOpen: (dc) => {
        this.dc = dc;
        this.wireChannel(null, dc);
        this.set({ phase: 'connected', players: 1 });
      },
      onIceCandidate: (c) => {
        const m: SigMessage = { v: PROTOCOL_VERSION, from: this.myClientId, to: HOST_ID, type: 'ice', data: c };
        this.room?.sendSig(roomId, m);
      },
    });
    try {
      const answer = await this.clientLink.createAnswerFromOffer(offer);
      const m: SigMessage = { v: PROTOCOL_VERSION, from: this.myClientId, to: HOST_ID, type: 'answer', data: answer };
      this.room?.sendSig(roomId, m);
    } catch {
      this.set({ phase: 'failed', error: '握手失败' });
    }
  }

  // ================= MANUAL FALLBACK =================

  async startManualHost(): Promise<void> {
    this.state.mode = 'host';
    const link = new PeerLink('host', {
      onState: (s) => {
        if (s === 'connected') this.set({ phase: 'connected', players: 1 });
      },
      onOpen: (dc) => {
        this.dc = dc;
        this.wireChannel(null, dc);
        this.set({ phase: 'connected', players: 1 });
      },
      onIceCandidate: () => {
        /* manual mode: ICE embedded in SDP exchange */
      },
    });
    this.clientLink = link;
    try {
      await link.createOffer();
      await link.waitForIceGathering();
      this.set({ phase: 'manual-host', manualOfferText: link.getLocalSdpText(), error: null });
    } catch {
      this.set({ phase: 'failed', error: '无法生成邀请码' });
    }
  }

  async submitManualAnswerHost(text: string): Promise<void> {
    if (!this.clientLink) return;
    try {
      await this.clientLink.setRemoteSdpText('answer', text.trim());
      this.set({ error: null });
    } catch {
      this.set({ error: '应答码无效，请重新复制完整文本' });
    }
  }

  startManualClient(): void {
    this.state.mode = 'client';
    this.set({ phase: 'manual-client', manualAnswerText: null, error: null });
  }

  async submitManualOfferClient(text: string): Promise<void> {
    const link = new PeerLink('client', {
      onState: () => {
        /* connected via onOpen */
      },
      onOpen: (dc) => {
        this.dc = dc;
        this.wireChannel(null, dc);
        this.set({ phase: 'connected', players: 1 });
      },
      onIceCandidate: () => {
        /* manual mode */
      },
    });
    this.clientLink = link;
    try {
      await link.createAnswerFromOffer({ type: 'offer', sdp: text.trim() });
      await link.waitForIceGathering();
      this.set({ manualAnswerText: link.getLocalSdpText(), error: null });
    } catch {
      this.set({ error: '邀请码无效，请重新复制完整文本' });
    }
  }

  // ================= LIFECYCLE =================

  cancel(): void {
    for (const link of this.peerLinks.values()) link.close();
    this.peerLinks.clear();
    for (const ch of this.peerChannels.values()) {
      try { ch.close(); } catch { /* ignore */ }
    }
    this.peerChannels.clear();
    this.clientLink?.close();
    this.clientLink = null;
    if (this.room && this.state.mode === 'host' && this.state.roomId) {
      this.room.closeRoom(this.hostLabel, config.net.room.maxPlayers);
    }
    this.room?.dispose();
    this.signaling?.close();
    this.signaling = null;
    this.room = null;
    this.dc = null;
    this.set({
      phase: 'idle',
      roomId: null,
      shortCode: null,
      link: null,
      players: 0,
      error: null,
      manualOfferText: null,
      manualAnswerText: null,
      discoveredRooms: [],
    });
  }
}