import { describe, expect, it } from 'vitest';
import {
  computeRpgLevel,
  formatCompactNumber,
  formatExactNumber,
} from '@/lib/format';
import {
  buildPaginationRange,
  clampPageTarget,
  computePaginationState,
  parsePositiveIntParam,
  shouldClampUrlPage,
} from '@/hooks/usePagination';
import {
  apiRequest,
  buildChatMessagesQuery,
  normalizeCursorResponse,
  normalizePageResponse,
} from '@/lib/api';
import { RealtimeWsClient } from '@/lib/ws';
import { computeEffectBudget } from '@/contexts/ThemeContext';
import { normalizeVi, searchCatalogItemsWorker } from '@/lib/wasm';

describe('Phase 1 Foundation — Formatters & RPG Level Curve', () => {
  it('formats exact and compact numbers cleanly for large EXP/MLC values', () => {
    expect(formatCompactNumber(0)).toBe('0');
    expect(formatCompactNumber(null)).toBe('0');
    expect(formatCompactNumber(NaN)).toBe('0');
    expect(formatCompactNumber(950)).toBe('950');
    expect(formatCompactNumber(1_000)).toBe('1K');
    expect(formatCompactNumber(12_500)).toBe('12.5K');
    expect(formatCompactNumber(999_950)).toBe('1M');
    expect(formatCompactNumber(10_003_940)).toBe('10M');
    expect(formatCompactNumber(1_250_000_000)).toBe('1.3B');
    expect(formatCompactNumber(-4_500)).toBe('-4.5K');

    expect(formatExactNumber(10_003_940)).toBe('10.003.940');
    expect(formatExactNumber(undefined)).toBe('0');
  });

  it('computes nonlinear quadratic RPG levels monotonically without Lv.40016 inflation', () => {
    const l1 = computeRpgLevel(0);
    expect(l1.level).toBe(1);
    expect(l1.levelExpStart).toBe(0);
    expect(l1.nextLevelExp).toBe(250);
    expect(l1.expInLevel).toBe(0);
    expect(l1.expNeededInLevel).toBe(250);
    expect(l1.progressPct).toBe(0);

    expect(computeRpgLevel(249).level).toBe(1);
    expect(computeRpgLevel(250).level).toBe(2);
    expect(computeRpgLevel(250).levelExpStart).toBe(250);
    expect(computeRpgLevel(250).nextLevelExp).toBe(750);
    expect(computeRpgLevel(500).progressPct).toBe(50);

    expect(computeRpgLevel(749).level).toBe(2);
    expect(computeRpgLevel(750).level).toBe(3);

    const high = computeRpgLevel(10_003_940);
    expect(high.level).toBe(283);
    expect(high.levelExpStart).toBe(9_975_750);
    expect(high.nextLevelExp).toBe(10_046_500);
    expect(high.expInLevel).toBe(28_190);
    expect(high.expNeededInLevel).toBe(70_750);
    expect(high.progressPct).toBeGreaterThan(39);
    expect(high.progressPct).toBeLessThan(41);

    // Negative / invalid EXP clamped cleanly to Lv.1
    expect(computeRpgLevel(-500).level).toBe(1);
    expect(computeRpgLevel(Number.NaN).level).toBe(1);
  });
});

describe('Phase 1 Foundation — Pagination Math & Range Tokens', () => {
  it('computes clamped page state and exact 1-based item bounds', () => {
    const p1 = computePaginationState(1, 24, 1050);
    expect(p1).toMatchObject({
      page: 1,
      limit: 24,
      totalItems: 1050,
      totalPages: 44,
      offset: 0,
      startItem: 1,
      endItem: 24,
      hasPrev: false,
      hasNext: true,
    });

    // Clamps overflow page to totalPages
    const overflow = computePaginationState(999, 24, 50);
    expect(overflow.page).toBe(3);
    expect(overflow.startItem).toBe(49);
    expect(overflow.endItem).toBe(50);
    expect(overflow.hasNext).toBe(false);

    // Handles empty result set cleanly
    const empty = computePaginationState(2, 12, 0);
    expect(empty.page).toBe(1);
    expect(empty.totalPages).toBe(1);
    expect(empty.startItem).toBe(0);
    expect(empty.endItem).toBe(0);
  });

  it('builds accessible ellipsis page ranges across small and large page counts', () => {
    expect(buildPaginationRange(1, 5, 1)).toEqual([1, 2, 3, 4, 5]);
    expect(buildPaginationRange(1, 20, 1)).toEqual([1, 2, 3, 4, 5, 'ellipsis-right', 20]);
    expect(buildPaginationRange(10, 20, 1)).toEqual([
      1,
      'ellipsis-left',
      9,
      10,
      11,
      'ellipsis-right',
      20,
    ]);
    expect(buildPaginationRange(19, 20, 1)).toEqual([1, 'ellipsis-left', 16, 17, 18, 19, 20]);
  });
});

describe('Phase 1 Foundation — API Envelopes, Perf Budgets & Vietnamese Search', () => {
  it('normalizes dual camelCase/snake_case page and cursor API responses', () => {
    const pageRes = normalizePageResponse<{ id: string }>({
      items: [{ id: 'a' }, { id: 'b' }],
      page: 2,
      limit: 12,
      total: 30,
      total_pages: 3,
    });
    expect(pageRes.totalPages).toBe(3);
    expect(pageRes.total_pages).toBe(3);
    expect(pageRes.items).toHaveLength(2);

    const cursorRes = normalizeCursorResponse<{ id: string }>({
      messages: [{ id: 'm1' }],
      next_cursor: 'cur_99',
    });
    expect(cursorRes.hasMore).toBe(true);
    expect(cursorRes.has_more).toBe(true);
    expect(cursorRes.nextBeforeId).toBe('cur_99');
    expect(cursorRes.next_cursor).toBe('cur_99');
  });

  it('derives effect budgets cleanly across high, balanced, and eco modes', () => {
    expect(computeEffectBudget('high', false)).toEqual({
      maxParticles: 640,
      enable3D: true,
      enableHeavyShaders: true,
      targetFps: 60,
    });
    expect(computeEffectBudget('balanced', false)).toEqual({
      maxParticles: 240,
      enable3D: true,
      enableHeavyShaders: false,
      targetFps: 60,
    });
    expect(computeEffectBudget('eco', true)).toEqual({
      maxParticles: 0,
      enable3D: false,
      enableHeavyShaders: false,
      targetFps: 30,
    });
  });

  it('performs diacritic-insensitive Vietnamese catalog search cleanly', async () => {
    expect(normalizeVi('Pháo Hoa Đại Ngàn — Đặc Biệt!')).toBe('phao hoa dai ngan dac biet');

    const catalog = [
      { id: 'fx_1', name: 'Pháo Hoa Đêm Hội', category: 'task_effects', rarity: 'epic', description: 'Rực rỡ' },
      { id: 'fx_2', name: 'Cánh Hoa Anh Đào', category: 'backgrounds', rarity: 'rare', description: 'Mùa xuân' },
      { id: 'fx_3', name: 'Hào Quang Pha Lê', category: 'avatar_frames', rarity: 'mythic', description: 'Lấp lánh' },
    ];

    const res = await searchCatalogItemsWorker(catalog, 'phao hoa');
    expect(res.ids).toEqual(['fx_1']);
    expect(res.total).toBe(1);

    const filtered = await searchCatalogItemsWorker(catalog, '', { rarity: 'mythic' });
    expect(filtered.ids).toEqual(['fx_3']);
  });
});

describe('Phase 1 Foundation — Verifier Regression Guards (api, ws, usePagination)', () => {
  it('keeps chat before vs beforeId separate, strips auth on publicCacheable GETs, and guards NaN pagination', async () => {
    // before must NOT leak into beforeId (breaks backend legacy timestamp fallback)
    expect(buildChatMessagesQuery({ before: '1700000000000', limit: 30 })).toBe(
      '?before=1700000000000&limit=30'
    );
    expect(buildChatMessagesQuery({ beforeId: 'msg_42', limit: 30 })).toBe(
      '?beforeId=msg_42&limit=30'
    );

    // NaN / Infinity cannot propagate from normalizePageResponse
    const nanSafe = normalizePageResponse(
      {
        items: [{ id: 'x' }],
        page: Number.NaN,
        limit: Number.POSITIVE_INFINITY,
        total: Number.NaN,
        totalPages: Number.POSITIVE_INFINITY,
      },
      Number.NaN,
      -5
    );
    expect(nanSafe).toMatchObject({
      page: 1,
      limit: 24,
      total: 1,
      totalPages: 1,
      total_pages: 1,
    });

    // publicCacheable must strip caller-supplied Authorization & never send X-Guest-Session-Id
    const origFetch = globalThis.fetch;
    let capturedHeaders: Headers | null = null;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      capturedHeaders = new Headers(init?.headers);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      await apiRequest('/api/economy/catalog?page=1&limit=12', {
        method: 'GET',
        publicCacheable: true,
        headers: {
          Authorization: 'Bearer secret-token',
          'X-Guest-Session-Id': 'legacy-header',
        },
      });
      expect(capturedHeaders).not.toBeNull();
      expect(capturedHeaders!.get('Authorization')).toBeNull();
      expect(capturedHeaders!.get('X-Guest-Session-Id')).toBeNull();
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('validates strict URL page parsing, loading clamp guard, and NaN page targets', () => {
    expect(parsePositiveIntParam('12')).toBe(12);
    expect(parsePositiveIntParam('0')).toBeNull();
    expect(parsePositiveIntParam('-3')).toBeNull();
    expect(parsePositiveIntParam('1abc')).toBeNull();
    expect(parsePositiveIntParam('2.9')).toBeNull();
    expect(parsePositiveIntParam('abc')).toBeNull();
    expect(parsePositiveIntParam(null)).toBeNull();

    // Must not wipe ?page=5 while async totals are still loading
    expect(shouldClampUrlPage(true, 100, 5)).toBe(false);
    expect(shouldClampUrlPage(false, 0, undefined)).toBe(false);
    expect(shouldClampUrlPage(false, 0, 1)).toBe(true);
    expect(shouldClampUrlPage(false, 40, undefined)).toBe(true);

    // Must ignore NaN / Infinity rather than writing ?page=NaN
    expect(clampPageTarget(Number.NaN, 10)).toBeNull();
    expect(clampPageTarget(Number.POSITIVE_INFINITY, 10)).toBeNull();
    expect(clampPageTarget(99, 10)).toBe(10);
    expect(clampPageTarget(-2, 10)).toBe(1);
  });

  it('isolates WS sessions on disconnect/token-switch, supports force reconnect, guards ackTimeoutMs NaN, and respects backend slim chat:ack', async () => {
    class FakeWebSocket {
      static readonly CONNECTING = 0;
      static readonly OPEN = 1;
      static readonly CLOSING = 2;
      static readonly CLOSED = 3;
      static instances: FakeWebSocket[] = [];

      readyState = FakeWebSocket.CONNECTING;
      sent: Array<Record<string, unknown>> = [];
      onopen: ((ev: Event) => void) | null = null;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onerror: ((ev: Event) => void) | null = null;
      onclose: ((ev: CloseEvent) => void) | null = null;
      url: string;

      constructor(url: string) {
        this.url = url;
        FakeWebSocket.instances.push(this);
      }
      send(raw: string) {
        this.sent.push(JSON.parse(raw) as Record<string, unknown>);
      }
      close() {
        this.readyState = FakeWebSocket.CLOSED;
      }
      triggerOpen() {
        this.readyState = FakeWebSocket.OPEN;
        this.onopen?.({} as Event);
      }
      triggerMessage(data: Record<string, unknown>) {
        this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
      }
    }

    const origWindow = (globalThis as { window?: unknown }).window;
    const origWS = (globalThis as { WebSocket?: unknown }).WebSocket;
    (globalThis as { window?: unknown }).window = {
      location: { protocol: 'https:', host: 'example.com' },
      addEventListener: () => {},
    };
    (globalThis as { WebSocket?: unknown }).WebSocket = FakeWebSocket;

    try {
      const client = new RealtimeWsClient();
      client.connect('token-user-A');
      const wsA = FakeWebSocket.instances[0];
      wsA.triggerOpen();
      client.joinChannel('dm:private-A');
      expect(wsA.sent.some((m) => m.type === 'chat:join' && m.channel_id === 'dm:private-A')).toBe(
        true
      );

      // Force reconnect replaces OPEN socket and detaches stale handlers
      client.connect('token-user-A', { force: true });
      const wsA2 = FakeWebSocket.instances[1];
      expect(wsA.onmessage).toBeNull();
      expect(wsA.onopen).toBeNull();
      wsA2.triggerOpen();
      expect(wsA2.sent.some((m) => m.type === 'chat:join' && m.channel_id === 'dm:private-A')).toBe(
        true
      );

      // sendChatMessage guards NaN ackTimeoutMs, ignores wrong channel_id ack, and handles slim backend chat:ack
      const handle = client.sendChatMessage('dm:private-A', 'Xin chào', {
        clientMsgId: 'cid-1',
        ackTimeoutMs: Number.NaN,
      });
      expect(handle.sent).toBe(true);
      wsA2.triggerMessage({
        type: 'chat:ack',
        ok: true,
        id: 'srv-1',
        channel_id: 'other-channel',
        clientMsgId: 'cid-1',
        created_at_ms: 1700000001000,
      });
      wsA2.triggerMessage({
        type: 'chat:ack',
        ok: true,
        id: 'srv-2',
        channel_id: 'dm:private-A',
        clientMsgId: 'cid-1',
        created_at_ms: 1700000002000,
      });
      const ack = await handle.ack;
      expect(ack).toEqual({
        ok: true,
        clientMsgId: 'cid-1',
        id: 'srv-2',
        channelId: 'dm:private-A',
        createdAtMs: 1700000002000,
        message: undefined,
      });

      // disconnect() clears joinedChannels so User B never auto-subscribes User A's private DM
      client.disconnect();
      client.connect('token-user-B');
      const wsB = FakeWebSocket.instances[2];
      wsB.triggerOpen();
      expect(wsB.sent.some((m) => m.type === 'chat:join')).toBe(false);

      // Token switch without disconnect() also clears joinedChannels
      client.joinChannel('dm:private-B');
      client.connect('token-user-C');
      const wsC = FakeWebSocket.instances[3];
      wsC.triggerOpen();
      expect(wsC.sent.some((m) => m.type === 'chat:join')).toBe(false);
      client.disconnect();
    } finally {
      (globalThis as { window?: unknown }).window = origWindow;
      (globalThis as { WebSocket?: unknown }).WebSocket = origWS;
    }
  });
});
