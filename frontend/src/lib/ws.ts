import { getAuthToken } from './api';
import { generateUuidV7 } from './uuidv7';
import type { ChatMessageItem, ChatShareCard } from '@/types';

export type RealtimeEventType =
  | 'notification:new'
  | 'mail:new'
  | 'wallet:updated'
  | 'quest:updated'
  | 'chat:message'
  | 'chat:ack'
  | 'chat:error'
  | 'chat:deleted'
  | 'chat:message_deleted'
  | 'chat:pinned'
  | 'chat:reaction'
  | 'chat:typing'
  | 'chat:room_updated'
  | 'chat:member_restricted'
  | 'chat:member_removed'
  | 'chat:room_disbanded'
  | 'chat:bulk_deleted'
  | 'chat:muted'
  | 'auth:session_revoked'
  | 'system:broadcast'
  | 'system:maintenance'
  | 'group:message'
  | 'group:pomodoro'
  | 'community:request_created'
  | 'community:request_updated'
  | 'community:disbanded'
  | 'presence:update'
  | 'class:updated';

export type RealtimeConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export interface RealtimeEnvelope<T = Record<string, unknown>> {
  type: RealtimeEventType | string;
  event?: RealtimeEventType | string;
  channel_id?: string;
  client_msg_id?: string;
  clientMsgId?: string;
  payload?: T;
  data?: T;
  [key: string]: unknown;
}

export interface SendChatWsOptions {
  clientMsgId?: string;
  share_card?: ChatShareCard | null;
  sticker_id?: string | null;
  sticker?: { pack_id: string; code: string; glyph?: string; label?: string } | null;
  lucky_mlc?: { amount: number; recipient_id?: string; note?: string } | null;
  reply_to_id?: string | null;
  ackTimeoutMs?: number;
}

export interface ChatWsAckResult {
  ok: boolean;
  clientMsgId: string;
  id?: string;
  channelId?: string;
  createdAtMs?: number;
  message?: ChatMessageItem;
  code?: string;
  retryAfterSec?: number;
  error?: string;
}

export interface SendChatWsHandle {
  clientMsgId: string;
  sent: boolean;
  ack: Promise<ChatWsAckResult>;
}

type EventHandler<T = Record<string, unknown>> = (payload: T, raw: RealtimeEnvelope<T>) => void;
type StatusHandler = (status: RealtimeConnectionStatus) => void;

const BASE_BACKOFF_MS = [1000, 2000, 4000, 8000, 16000, 30000] as const;
const PING_INTERVAL_MS = 25_000;
const PONG_TIMEOUT_MS = 60_000;
const DEFAULT_CHAT_ACK_TIMEOUT_MS = 8_000;

interface PendingChatAck {
  channelId: string;
  resolve: (result: ChatWsAckResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class RealtimeWsClient {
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
  private pendingAcks = new Map<string, PendingChatAck>();
  private lastDisconnectedAtMs = 0;
  private lastPongAtMs = 0;
  private lifecycleBound = false;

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

  private bindBrowserLifecycle(): void {
    if (this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = true;

    window.addEventListener('online', () => {
      if (!this.manualClosed && this.activeToken && !this.isConnected()) {
        this.reconnectAttempt = 0;
        this.connect(this.activeToken);
      }
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        if (this.manualClosed || !this.activeToken) return;
        const stale =
          this.isConnected() &&
          this.lastPongAtMs > 0 &&
          Date.now() - this.lastPongAtMs > PONG_TIMEOUT_MS;
        if (!this.isConnected() || stale) {
          this.reconnectAttempt = 0;
          this.connect(this.activeToken, { force: stale });
        }
      });
    }
  }

  private detachAndCloseSocket(socket: WebSocket): void {
    try {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      socket.close();
    } catch {
      // ignore close errors
    }
  }

  connect(tokenOverride?: string | null, options?: { force?: boolean }): void {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    this.bindBrowserLifecycle();

    const token = tokenOverride ?? getAuthToken();
    if (!token) {
      this.disconnect();
      return;
    }

    const force = Boolean(options?.force);
    const tokenChanged = this.activeToken !== null && this.activeToken !== token;
    if (
      !force &&
      !tokenChanged &&
      this.activeToken === token &&
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    // Never leak previous account's subscribed private rooms onto a different user's session
    if (tokenChanged) {
      this.joinedChannels.clear();
    }

    this.manualClosed = false;
    this.activeToken = token;
    this.clearTimers();

    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      this.detachAndCloseSocket(old);
      this.failAllPendingAcks('Đang khởi tạo lại kết nối realtime');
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
        this.lastPongAtMs = Date.now();
        this.setStatus('connected');
        this.startPing();
        // Automatically re-subscribe all active chat channels after reconnect
        for (const ch of this.joinedChannels) {
          this.send({ type: 'chat:join', channel_id: ch });
        }
      };

      socket.onmessage = (ev: MessageEvent) => {
        if (this.ws !== socket) return;
        if (typeof ev.data !== 'string') return;
        this.lastPongAtMs = Date.now();

        let parsed: RealtimeEnvelope;
        try {
          parsed = JSON.parse(ev.data) as RealtimeEnvelope;
        } catch {
          return;
        }
        const evName = String(parsed.type || parsed.event || '');
        if (!evName || evName === 'pong') return;
        if (evName === 'ping') {
          this.send({ type: 'pong', ts: Date.now() });
          return;
        }

        const payload = (parsed.payload ?? parsed.data ?? parsed) as Record<string, unknown>;
        this.resolvePendingAck(evName, payload, parsed);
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
        this.failAllPendingAcks('Kết nối realtime bị gián đoạn');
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
    this.joinedChannels.clear();
    this.clearTimers();
    this.failAllPendingAcks('Đã ngắt kết nối realtime');
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      this.detachAndCloseSocket(old);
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

  /**
   * Optimistic UI chat send over WebSocket:
   * - Dispatches `chat:send` immediately (<16ms) with a unique `clientMsgId`
   * - Resolves `ack` when server replies with `chat:ack` or echoes `chat:message` containing `clientMsgId`
   * - Resolves `{ ok: false, error }` on `chat:error`, disconnect, or timeout so callers can show retry UI
   */
  sendChatMessage(
    channelId: string,
    content: string,
    options: SendChatWsOptions = {}
  ): SendChatWsHandle {
    const clientMsgId = options.clientMsgId || generateUuidV7();
    const rawTimeout = options.ackTimeoutMs;
    const timeoutMs =
      typeof rawTimeout === 'number' && Number.isFinite(rawTimeout)
        ? Math.max(1500, rawTimeout)
        : DEFAULT_CHAT_ACK_TIMEOUT_MS;

    if (!channelId || !this.isConnected()) {
      return {
        clientMsgId,
        sent: false,
        ack: Promise.resolve({
          ok: false,
          clientMsgId,
          error: 'WebSocket chưa kết nối',
        }),
      };
    }

    const packet: Record<string, unknown> = {
      type: 'chat:send',
      channel_id: channelId,
      content,
      clientMsgId,
      client_msg_id: clientMsgId,
    };
    if (options.share_card) packet.share_card = options.share_card;
    if (options.sticker_id) packet.sticker_id = options.sticker_id;
    if (options.sticker) packet.sticker = options.sticker;
    if (options.lucky_mlc) packet.lucky_mlc = options.lucky_mlc;
    if (options.reply_to_id) packet.reply_to_id = options.reply_to_id;

    const sent = this.send(packet);
    if (!sent) {
      return {
        clientMsgId,
        sent: false,
        ack: Promise.resolve({
          ok: false,
          clientMsgId,
          error: 'Không gửi được gói tin WebSocket',
        }),
      };
    }

    const ack = new Promise<ChatWsAckResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingAcks.delete(clientMsgId);
        resolve({
          ok: false,
          clientMsgId,
          error: 'Quá thời gian phản hồi từ máy chủ',
        });
      }, timeoutMs);

      this.pendingAcks.set(clientMsgId, { channelId, resolve, timer });
    });

    return { clientMsgId, sent: true, ack };
  }

  private resolvePendingAck(
    evName: string,
    payload: Record<string, unknown>,
    raw: RealtimeEnvelope
  ): void {
    const cid =
      (typeof payload.clientMsgId === 'string' && payload.clientMsgId) ||
      (typeof payload.client_msg_id === 'string' && payload.client_msg_id) ||
      (typeof raw.clientMsgId === 'string' && raw.clientMsgId) ||
      (typeof raw.client_msg_id === 'string' && raw.client_msg_id) ||
      '';

    if (!cid) return;
    const entry = this.pendingAcks.get(cid);
    if (!entry) return;

    const eventChannelId =
      (typeof payload.channel_id === 'string' && payload.channel_id) ||
      (typeof raw.channel_id === 'string' && raw.channel_id) ||
      '';
    if (eventChannelId && eventChannelId !== entry.channelId) {
      return;
    }

    if (evName === 'chat:ack' || evName === 'chat:message') {
      clearTimeout(entry.timer);
      this.pendingAcks.delete(cid);
      if (evName === 'chat:ack' && payload.ok === false) {
        const errText =
          (typeof payload.error === 'string' && payload.error) ||
          (typeof payload.message === 'string' && payload.message) ||
          'Gửi tin nhắn thất bại';
        const code = typeof payload.code === 'string' ? payload.code : undefined;
        const retryAfterRaw = payload.retry_after_sec ?? payload.retryAfterSec;
        const retryAfterSec =
          typeof retryAfterRaw === 'number' && Number.isFinite(retryAfterRaw)
            ? retryAfterRaw
            : undefined;
        entry.resolve({
          ok: false,
          clientMsgId: cid,
          channelId: eventChannelId || entry.channelId,
          code,
          retryAfterSec,
          error: errText,
        });
        return;
      }
      const candidate = (payload.message ?? payload) as Record<string, unknown>;
      const isFullMessage =
        candidate &&
        typeof candidate === 'object' &&
        typeof candidate.content === 'string';
      entry.resolve({
        ok: true,
        clientMsgId: cid,
        id: typeof candidate.id === 'string' ? candidate.id : undefined,
        channelId: eventChannelId || entry.channelId,
        createdAtMs:
          typeof candidate.created_at_ms === 'number' ? candidate.created_at_ms : undefined,
        message: isFullMessage ? (candidate as unknown as ChatMessageItem) : undefined,
      });
    } else if (evName === 'chat:error') {
      clearTimeout(entry.timer);
      this.pendingAcks.delete(cid);
      const errText =
        (typeof payload.error === 'string' && payload.error) ||
        (typeof payload.message === 'string' && payload.message) ||
        'Gửi tin nhắn thất bại';
      const code = typeof payload.code === 'string' ? payload.code : undefined;
      const retryAfterRaw = payload.retry_after_sec ?? payload.retryAfterSec;
      const retryAfterSec =
        typeof retryAfterRaw === 'number' && Number.isFinite(retryAfterRaw)
          ? retryAfterRaw
          : undefined;
      entry.resolve({
        ok: false,
        clientMsgId: cid,
        channelId: eventChannelId || entry.channelId,
        code,
        retryAfterSec,
        error: errText,
      });
    }
  }

  private failAllPendingAcks(reason: string): void {
    for (const [cid, entry] of this.pendingAcks.entries()) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, clientMsgId: cid, error: reason });
    }
    this.pendingAcks.clear();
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
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (this.lastPongAtMs > 0 && Date.now() - this.lastPongAtMs > PONG_TIMEOUT_MS) {
        // Heartbeat missed beyond 60s -> force-close to trigger clean reconnect
        try {
          this.ws.close(4000, 'Heartbeat timeout');
        } catch {
          // ignore
        }
        return;
      }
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
    const jitter = Math.round(base * 0.3 * Math.random());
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
