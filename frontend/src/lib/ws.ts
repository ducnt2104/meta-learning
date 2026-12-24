import { getAuthToken } from './api';

export type RealtimeEventType =
  | 'notification:new'
  | 'mail:new'
  | 'wallet:updated'
  | 'quest:updated'
  | 'chat:message'
  | 'chat:reaction'
  | 'chat:typing'
  | 'presence:update';

export type RealtimeConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export interface RealtimeEnvelope<T = Record<string, unknown>> {
  type: RealtimeEventType | string;
  event?: RealtimeEventType | string;
  channel_id?: string;
  payload?: T;
  data?: T;
  [key: string]: unknown;
}

type EventHandler<T = Record<string, unknown>> = (payload: T, raw: RealtimeEnvelope<T>) => void;
type StatusHandler = (status: RealtimeConnectionStatus) => void;

const BASE_BACKOFF_MS = [1000, 2000, 4000, 8000, 16000, 30000] as const;
const PING_INTERVAL_MS = 25_000;

class RealtimeWsClient {
  private ws: WebSocket | null = null;
  private status: RealtimeConnectionStatus = 'disconnected';
  private activeToken: string | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private manualClosed = false;
  private joinedChannels = new Set<string>();
  private eventListeners = new Map<string, Set<EventHandler>>();
  private statusListeners = new Set<StatusHandler>();
  private lastDisconnectedAtMs = 0;

  getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  isConnected(): boolean {
    return this.status === 'connected' && this.ws?.readyState === WebSocket.OPEN;
  }

  getDisconnectedDurationMs(): number {
    if (this.isConnected()) return 0;
    return this.lastDisconnectedAtMs > 0 ? Date.now() - this.lastDisconnectedAtMs : 0;
  }

  subscribeStatus(handler: StatusHandler): () => void {
    this.statusListeners.add(handler);
    handler(this.status);
    return () => {
      this.statusListeners.delete(handler);
    };
  }

  on<T = Record<string, unknown>>(
    eventType: RealtimeEventType | '*',
    handler: EventHandler<T>
  ): () => void {
    let set = this.eventListeners.get(eventType);
    if (!set) {
      set = new Set();
      this.eventListeners.set(eventType, set);
    }
    set.add(handler as EventHandler);
    return () => {
      set?.delete(handler as EventHandler);
    };
  }

  connect(tokenOverride?: string | null): void {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    const token = tokenOverride ?? getAuthToken();
    if (!token) {
      this.disconnect();
      return;
    }

    if (
      this.activeToken === token &&
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.manualClosed = false;
    this.activeToken = token;
    this.clearTimers();

    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/api/ws/realtime?token=${encodeURIComponent(token)}`;
    this.setStatus('connecting');

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.reconnectAttempt = 0;
        this.lastDisconnectedAtMs = 0;
        this.setStatus('connected');
        this.startPing();
        // Re-join any subscribed chat channels cleanly
        for (const ch of this.joinedChannels) {
          this.send({ type: 'chat:join', channel_id: ch });
        }
      };

      socket.onmessage = (ev: MessageEvent) => {
        if (typeof ev.data !== 'string') return;
        let parsed: RealtimeEnvelope;
        try {
          parsed = JSON.parse(ev.data) as RealtimeEnvelope;
        } catch {
          return;
        }
        const evName = String(parsed.type || parsed.event || '');
        if (!evName || evName === 'pong') return;
        const payload = (parsed.payload ?? parsed.data ?? parsed) as Record<string, unknown>;
        this.dispatch(evName, payload, parsed);
        this.dispatch('*', payload, parsed);
      };

      socket.onerror = () => {
        // handled on close
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.ws = null;
        this.stopPing();
        this.lastDisconnectedAtMs = Date.now();
        this.setStatus('disconnected');
        if (!this.manualClosed && this.activeToken) {
          this.scheduleReconnect();
        }
      };
    } catch {
      this.lastDisconnectedAtMs = Date.now();
      this.setStatus('disconnected');
      this.scheduleReconnect();
    }
  }

  disconnect(): void {
    this.manualClosed = true;
    this.activeToken = null;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  send(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  joinChannel(channelId: string): void {
    if (!channelId) return;
    this.joinedChannels.add(channelId);
    this.send({ type: 'chat:join', channel_id: channelId });
  }

  leaveChannel(channelId: string): void {
    if (!channelId) return;
    this.joinedChannels.delete(channelId);
    this.send({ type: 'chat:leave', channel_id: channelId });
  }

  sendTyping(channelId: string, isTyping = true): void {
    if (!channelId) return;
    this.send({ type: 'chat:typing', channel_id: channelId, is_typing: isTyping });
  }

  private setStatus(next: RealtimeConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const fn of this.statusListeners) {
      try {
        fn(next);
      } catch {
        // isolate subscriber errors
      }
    }
  }

  private dispatch(
    name: string,
    payload: Record<string, unknown>,
    raw: RealtimeEnvelope
  ): void {
    const handlers = this.eventListeners.get(name);
    if (!handlers || handlers.size === 0) return;
    for (const fn of handlers) {
      try {
        fn(payload, raw);
      } catch {
        // isolate subscriber errors
      }
    }
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      this.send({ type: 'ping', ts: Date.now() });
    }, PING_INTERVAL_MS);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearTimers(): void {
    this.stopPing();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || this.manualClosed || !this.activeToken) return;
    const base = BASE_BACKOFF_MS[Math.min(this.reconnectAttempt, BASE_BACKOFF_MS.length - 1)];
    const jitter = Math.round(base * 0.25 * Math.random());
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualClosed && this.activeToken) {
        this.connect(this.activeToken);
      }
    }, base + jitter);
  }
}

export const realtimeWs = new RealtimeWsClient();
