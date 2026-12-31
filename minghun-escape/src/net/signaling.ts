import { connect } from 'mqtt';
import type { MqttClient } from 'mqtt';
import { config } from '../config';

export type SignalingState = 'connecting' | 'connected' | 'failed';

export interface SignalingCallbacks {
  onState: (state: SignalingState, providerName: string | null) => void;
  onMessage: (topic: string, payload: unknown) => void;
}

export class Signaling {
  private client: MqttClient | null = null;
  private providerIndex = 0;
  private connectedProvider: string | null = null;
  private state: SignalingState = 'connecting';
  private cb: SignalingCallbacks;
  private subscriptions = new Map<string, (payload: unknown) => void>();
  private closedByUser = false;

  constructor(cb: SignalingCallbacks) {
    this.cb = cb;
  }

  get providerName(): string | null {
    return this.connectedProvider;
  }

  get currentState(): SignalingState {
    return this.state;
  }

  async connect(): Promise<void> {
    const providers = config.net.signaling.providers;
    for (let i = this.providerIndex; i < providers.length; i++) {
      this.state = 'connecting';
      const ok = await this.tryProvider(providers[i].url, providers[i].name);
      if (ok) {
        this.providerIndex = i;
        return;
      }
    }
    this.state = 'failed';
    this.cb.onState('failed', null);
    throw new Error('all-signaling-providers-failed');
  }

  private tryProvider(url: string, name: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let settled = false;
      let client: MqttClient | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const settle = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (ok && client) {
          this.client = client;
          this.connectedProvider = name;
          this.state = 'connected';
          this.cb.onState('connected', name);
          client.on('message', (topic, message) => {
            let payload: unknown;
            try {
              payload = JSON.parse(message.toString());
            } catch {
              payload = message.toString();
            }
            const handler = this.subscriptions.get(topic);
            if (handler) handler(payload);
            this.cb.onMessage(topic, payload);
          });
          resolve(true);
        } else {
          if (client) {
            try {
              client.end(true);
            } catch {
              /* ignore */
            }
          }
          resolve(false);
        }
      };

      timer = setTimeout(() => settle(false), config.net.signaling.connectTimeoutMs + 2500);

      const clientId = `minghun-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      try {
        client = connect(url, {
          clientId,
          clean: true,
          reconnectPeriod: config.net.signaling.reconnectPeriodMs,
          connectTimeout: config.net.signaling.connectTimeoutMs,
          keepalive: 30,
        });
      } catch {
        settle(false);
        return;
      }
      client.on('connect', () => settle(true));
      client.on('error', () => {
        /* timeout will settle(false) */
      });
    });
  }

  publish(topic: string, payload: unknown, retain = false): void {
    if (!this.client) return;
    try {
      this.client.publish(topic, JSON.stringify(payload), { qos: 0, retain });
    } catch {
      /* ignore */
    }
  }

  subscribe(topic: string, handler: (payload: unknown) => void): void {
    if (!this.client) return;
    this.subscriptions.set(topic, handler);
    try {
      this.client.subscribe(topic, { qos: 0 });
    } catch {
      /* ignore */
    }
  }

  unsubscribe(topic: string): void {
    this.subscriptions.delete(topic);
    if (!this.client) return;
    try {
      this.client.unsubscribe(topic);
    } catch {
      /* ignore */
    }
  }

  close(): void {
    this.closedByUser = true;
    this.subscriptions.clear();
    if (this.client) {
      try {
        this.client.end(true);
      } catch {
        /* ignore */
      }
      this.client = null;
    }
    this.state = 'failed';
  }

  get isClosedByUser(): boolean {
    return this.closedByUser;
  }
}