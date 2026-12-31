import { config } from '../config';

export type PeerRole = 'host' | 'client';
export type ConnState = 'new' | 'connecting' | 'connected' | 'disconnected' | 'failed' | 'closed';

export interface PeerCallbacks {
  onState: (state: ConnState) => void;
  onOpen: (dc: RTCDataChannel) => void;
  onIceCandidate: (candidate: RTCIceCandidateInit) => void;
}

function mapState(s: RTCPeerConnectionState): ConnState {
  if (s === 'connected') return 'connected';
  if (s === 'connecting') return 'connecting';
  if (s === 'disconnected') return 'disconnected';
  if (s === 'failed') return 'failed';
  if (s === 'closed') return 'closed';
  return 'new';
}

export class PeerLink {
  private pc: RTCPeerConnection;
  private dc: RTCDataChannel | null = null;
  private cb: PeerCallbacks;
  private role: PeerRole;
  private timeoutTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(role: PeerRole, cb: PeerCallbacks) {
    this.role = role;
    this.cb = cb;
    this.pc = new RTCPeerConnection({ iceServers: config.net.peer.iceServers });
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      this.cb.onState(mapState(s));
      if (s === 'connected') this.clearTimeout();
    };
    this.pc.onicecandidate = (e) => {
      if (e.candidate) this.cb.onIceCandidate(e.candidate.toJSON());
    };
    this.pc.ondatachannel = (e) => this.setupChannel(e.channel);
  }

  private setupChannel(dc: RTCDataChannel): void {
    this.dc = dc;
    dc.binaryType = 'arraybuffer';
    dc.onopen = () => {
      this.clearTimeout();
      this.cb.onState('connected');
      this.cb.onOpen(dc);
    };
    dc.onclose = () => {
      this.cb.onState('disconnected');
    };
  }

  private startTimeout(): void {
    this.clearTimeout();
    this.timeoutTimer = setTimeout(() => {
      if (this.pc.connectionState !== 'connected') this.cb.onState('failed');
    }, config.net.peer.connectionTimeoutMs);
  }

  private clearTimeout(): void {
    if (this.timeoutTimer) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    if (this.role === 'host') {
      const dc = this.pc.createDataChannel(config.net.peer.dataChannelLabel, { ordered: true });
      this.setupChannel(dc);
    }
    this.startTimeout();
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    return offer;
  }

  async createAnswerFromOffer(offer: RTCSessionDescriptionInit): Promise<RTCSessionDescriptionInit> {
    await this.pc.setRemoteDescription(offer);
    this.startTimeout();
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    return answer;
  }

  async acceptAnswer(answer: RTCSessionDescriptionInit): Promise<void> {
    await this.pc.setRemoteDescription(answer);
  }

  async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    try {
      await this.pc.addIceCandidate(candidate);
    } catch {
      /* ignore stale/invalid candidates */
    }
  }

  async setRemoteSdpText(type: 'offer' | 'answer', sdp: string): Promise<void> {
    await this.pc.setRemoteDescription({ type, sdp });
  }

  async waitForIceGathering(timeoutMs = 6000): Promise<void> {
    if (this.pc.iceGatheringState === 'complete') return;
    await new Promise<void>((resolve) => {
      const onChange = (): void => {
        if (this.pc.iceGatheringState === 'complete') {
          clearTimeout(timer);
          this.pc.removeEventListener('icegatheringstatechange', onChange);
          resolve();
        }
      };
      const timer = setTimeout(() => {
        this.pc.removeEventListener('icegatheringstatechange', onChange);
        resolve();
      }, timeoutMs);
      this.pc.addEventListener('icegatheringstatechange', onChange);
    });
  }

  getLocalSdpText(): string | null {
    return this.pc.localDescription ? this.pc.localDescription.sdp : null;
  }

  get dataChannel(): RTCDataChannel | null {
    return this.dc;
  }

  get connectionState(): RTCPeerConnectionState {
    return this.pc.connectionState;
  }

  close(): void {
    this.clearTimeout();
    try {
      this.dc?.close();
    } catch {
      /* ignore */
    }
    try {
      this.pc.close();
    } catch {
      /* ignore */
    }
  }
}