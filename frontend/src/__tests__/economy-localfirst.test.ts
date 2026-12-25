import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _resetUuidV7StateForTests,
  extractUuidV7TimestampMs,
  generateUuidV7,
  isValidUuidV7,
} from '@/lib/uuidv7';
import {
  COIN_REWARD_RULES,
  computeStreakMultiplier,
} from '@/types';
import type { CoinRewardReason, UserWallet } from '@/types';
import {
  BACKOFF_STEPS_MS,
  computeBackoffDelayMs,
  enqueueCheckinMutation,
  enqueueEarnMutation,
  enqueueEquipMutation,
  enqueueOutboxMutation,
  enqueuePurchaseMutation,
  flushOutbox,
  getOutboxSnapshot,
  onOutboxWalletReconciled,
  resetOutboxForTests,
} from '@/lib/outboxSync';
import { getSyncOutboxMutations } from '@/lib/indexedDb';
import {
  DEFAULT_AI_CACHE_TTL_MS,
  abortAiChannel,
  abortAllAiChannels,
  buildAiCacheKey,
  clearAiLocalCache,
  createAbortableAiRequest,
  fnv1a64Hex,
  getActiveAiChannelCount,
  getAiCacheStats,
  getAiCachedValue,
  invalidateAiCacheKey,
  isAbortError,
  normalizeVietnameseQuery,
  pruneExpiredAiCache,
  setAiCachedValue,
} from '@/lib/aiLocalCache';
import {
  getActiveSoundPack,
  getSoundMasterVolume,
  isSoundMuted,
  playSound,
  previewSoundPack,
  setActiveSoundPack,
  setSoundMasterVolume,
  setSoundMuted,
} from '@/effects/soundEngine';
import {
  canvasEngine,
  detectDeviceTier,
  dispatchCoinFly,
  dispatchTaskEffect,
} from '@/effects/canvasEngine';
import { SOUND_PACKS_CATALOG } from '@/catalog';
import type { SoundEventType } from '@/catalog/types';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeMockWallet(balance = 320): UserWallet {
  return {
    balance,
    total_earned: balance,
    daily_streak: 3,
    last_checkin_date: '2026-12-24',
    owned_items: ['title_tan_binh_tri_thuc'],
    equipped: { title: 'title_tan_binh_tri_thuc' },
    presets: [],
    onboarding_completed_v1: true,
    read_handbook_chapters: ['bat-dau-nhanh'],
    claimed_milestones: [],
    daily_caps_used: {},
    version: 2,
    updated_at_ms: Date.now(),
  };
}

describe('UUIDv7 Monotonic Generator (RFC 9562)', () => {
  beforeEach(() => {
    _resetUuidV7StateForTests();
  });

  it('generates RFC 9562 valid UUIDv7 strings and rejects invalid values', () => {
    const id = generateUuidV7();
    expect(isValidUuidV7(id)).toBe(true);
    expect(id[14]).toBe('7');
    expect(['8', '9', 'a', 'b']).toContain(id[19].toLowerCase());

    expect(isValidUuidV7('')).toBe(false);
    expect(isValidUuidV7('not-a-uuid')).toBe(false);
    // UUIDv4 must fail v7 validation
    expect(isValidUuidV7('550e8400-e29b-41d4-a716-446655440000')).toBe(false);
    // Invalid RFC variant nibble ('0' instead of 8/9/a/b)
    expect(isValidUuidV7('01941234-5678-7abc-0123-456789abcdef')).toBe(false);
  });

  it('maintains strict lexicographical monotonic ordering over 200 rapid calls', () => {
    const ids: string[] = [];
    for (let i = 0; i < 200; i += 1) {
      ids.push(generateUuidV7());
    }

    expect(new Set(ids).size).toBe(200);
    for (let i = 0; i < ids.length; i += 1) {
      expect(isValidUuidV7(ids[i])).toBe(true);
      if (i > 0) {
        expect(ids[i] > ids[i - 1]).toBe(true);
      }
    }
  });

  it('remains strictly monotonic within the same millisecond and under slight clock drift', () => {
    const fixedTs = 1766563000000;
    const sameMsIds = Array.from({ length: 200 }, () => generateUuidV7(fixedTs));
    expect(new Set(sameMsIds).size).toBe(200);

    for (let i = 1; i < sameMsIds.length; i += 1) {
      expect(sameMsIds[i] > sameMsIds[i - 1]).toBe(true);
    }

    // Even if clock ticks backward by 50ms, generated UUID stays strictly greater
    const afterDrift = generateUuidV7(fixedTs - 50);
    expect(afterDrift > sameMsIds[sameMsIds.length - 1]).toBe(true);
  });

  it('extracts embedded 48-bit Unix millisecond timestamps accurately', () => {
    const targetMs = 1766563210987;
    const id = generateUuidV7(targetMs);
    expect(extractUuidV7TimestampMs(id)).toBe(targetMs);

    const laterMs = targetMs + 60_000;
    const laterId = generateUuidV7(laterMs);
    expect(extractUuidV7TimestampMs(laterId)).toBe(laterMs);

    expect(extractUuidV7TimestampMs('invalid-id')).toBeNull();
  });
});

describe('MetaLearn Coin Economy Rules & Streak Multiplier', () => {
  const ALL_12_REASONS: CoinRewardReason[] = [
    'onboarding_complete',
    'handbook_chapter_first',
    'handbook_chapter_read',
    'daily_checkin',
    'complete_module',
    'exam_submit',
    'exam_high_score',
    'practice_combo',
    'mistake_review',
    'pomodoro_complete',
    'create_content',
    'milestone_claim',
    'lab_challenge',
  ];

  it('defines all 12 reward reasons with positive integer amounts, caps, and Vietnamese labels', () => {
    expect(Object.keys(COIN_REWARD_RULES).sort()).toEqual([...ALL_12_REASONS].sort());

    for (const reason of ALL_12_REASONS) {
      const rule = COIN_REWARD_RULES[reason];
      expect(rule.reason).toBe(reason);
      expect(Number.isInteger(rule.baseAmount) && rule.baseAmount > 0).toBe(true);
      expect(Number.isInteger(rule.maxCount) && rule.maxCount > 0).toBe(true);
      expect(typeof rule.isLifetimeCap).toBe('boolean');
      expect(rule.label.trim().length).toBeGreaterThan(5);
    }

    // Spot-check canonical anti-abuse values
    expect(COIN_REWARD_RULES.onboarding_complete.baseAmount).toBe(100);
    expect(COIN_REWARD_RULES.onboarding_complete.maxCount).toBe(1);
    expect(COIN_REWARD_RULES.onboarding_complete.isLifetimeCap).toBe(true);

    expect(COIN_REWARD_RULES.handbook_chapter_first.baseAmount).toBe(40);
    expect(COIN_REWARD_RULES.handbook_chapter_read.baseAmount).toBe(15);
    expect(COIN_REWARD_RULES.handbook_chapter_read.maxCount).toBe(5);
    expect(COIN_REWARD_RULES.daily_checkin.baseAmount).toBe(20);
    expect(COIN_REWARD_RULES.daily_checkin.maxCount).toBe(1);
    expect(COIN_REWARD_RULES.complete_module.baseAmount).toBe(50);
    expect(COIN_REWARD_RULES.exam_submit.baseAmount).toBe(30);
    expect(COIN_REWARD_RULES.exam_high_score.baseAmount).toBe(40);
    expect(COIN_REWARD_RULES.pomodoro_complete.baseAmount).toBe(25);
  });

  it('scales streak multiplier cleanly from 1.0 -> 1.2 -> 1.5 -> 2.0 -> 2.5', () => {
    expect(computeStreakMultiplier(0)).toBe(1.0);
    expect(computeStreakMultiplier(1)).toBe(1.0);
    expect(computeStreakMultiplier(2)).toBe(1.0);

    expect(computeStreakMultiplier(3)).toBe(1.2);
    expect(computeStreakMultiplier(4)).toBe(1.2);

    expect(computeStreakMultiplier(5)).toBe(1.5);
    expect(computeStreakMultiplier(6)).toBe(1.5);

    expect(computeStreakMultiplier(7)).toBe(2.0);
    expect(computeStreakMultiplier(13)).toBe(2.0);

    expect(computeStreakMultiplier(14)).toBe(2.5);
    expect(computeStreakMultiplier(30)).toBe(2.5);
    expect(computeStreakMultiplier(365)).toBe(2.5);
  });
});

describe('Local-First Outbox Sync — Backoff, Optimistic Apply & Idempotency', () => {
  beforeEach(async () => {
    _resetUuidV7StateForTests();
    vi.stubGlobal('localStorage', createMemoryStorage());
    await resetOutboxForTests();
  });

  afterEach(async () => {
    await resetOutboxForTests();
    vi.unstubAllGlobals();
  });

  it('computes exponential backoff within safe jitter bounds (1s -> 2s -> 4s -> 8s -> 30s)', () => {
    expect(BACKOFF_STEPS_MS).toEqual([1000, 2000, 4000, 8000, 30000]);

    for (let retry = 0; retry < BACKOFF_STEPS_MS.length; retry += 1) {
      const base = BACKOFF_STEPS_MS[retry];
      expect(computeBackoffDelayMs(retry, () => 0)).toBe(base);
      expect(computeBackoffDelayMs(retry, () => 0.5)).toBe(Math.round(base * 1.125));
      expect(computeBackoffDelayMs(retry, () => 1)).toBe(Math.round(base * 1.25));
    }

    // Strict exponential growth across steps at constant jitter
    const delays = [0, 1, 2, 3, 4].map((step) => computeBackoffDelayMs(step, () => 0.25));
    for (let i = 1; i < delays.length; i += 1) {
      expect(delays[i]).toBeGreaterThan(delays[i - 1]);
    }

    // Clamps safely for negative and very large retry counts
    expect(computeBackoffDelayMs(-5, () => 0)).toBe(1000);
    expect(computeBackoffDelayMs(99, () => 1)).toBe(37500);
    expect(computeBackoffDelayMs(0, () => 999)).toBe(1250);
    expect(computeBackoffDelayMs(0, () => -5)).toBe(1000);
  });

  it('applies optimistic UI synchronously, assigns UUIDv7 idempotency keys, and deduplicates same ID', async () => {
    let optimisticApplied = false;
    const explicitId = generateUuidV7();

    const first = enqueueEarnMutation(
      { reason: 'complete_module', amount: 50 },
      {
        id: explicitId,
        autoFlush: false,
        optimisticApply: () => {
          optimisticApplied = true;
        },
      },
    );
    expect(optimisticApplied).toBe(true);
    expect(isValidUuidV7(first.id)).toBe(true);
    expect(first.record.payload.idempotency_key).toBe(explicitId);
    await first.persisted;

    // Enqueueing a duplicate mutation with the same explicit idempotency ID keeps 1 stored entry
    const dup = enqueueOutboxMutation(
      'earn',
      { reason: 'complete_module', amount: 50 },
      { id: explicitId, autoFlush: false },
    );
    await dup.persisted;

    const checkin = enqueueCheckinMutation({}, { autoFlush: false });
    const purchase = enqueuePurchaseMutation(
      { item_id: 'title_hoc_ba_xanh', category: 'titles', price: 120 },
      { autoFlush: false },
    );
    const equip = enqueueEquipMutation(
      { equipped: { title: 'title_hoc_ba_xanh' } },
      { autoFlush: false },
    );
    await Promise.all([checkin.persisted, purchase.persisted, equip.persisted]);

    const pending = await getSyncOutboxMutations();
    expect(pending).toHaveLength(4);
    expect(pending.filter((r) => r.id === explicitId)).toHaveLength(1);
    expect(pending.map((r) => r.kind)).toEqual(['earn', 'checkin', 'purchase', 'equip']);
  });

  it('reconciles applied, duplicate skipped, and terminal error IDs cleanly during flushOutbox', async () => {
    localStorage.setItem('metalearn_auth_token', 'test-session-token');

    const m1 = enqueueEarnMutation({ reason: 'exam_submit' }, { autoFlush: false });
    const m2 = enqueueEarnMutation({ reason: 'exam_submit' }, { autoFlush: false });
    const m3 = enqueueEarnMutation({ reason: 'daily_checkin' }, { autoFlush: false });
    await Promise.all([m1.persisted, m2.persisted, m3.persisted]);

    const serverWallet = makeMockWallet(450);
    const reconciledWallets: UserWallet[] = [];
    const unsubscribe = onOutboxWalletReconciled((w) => reconciledWallets.push(w));

    const responseBody = {
      applied_ids: [m1.id],
      skipped_ids: [m2.id], // server recognized duplicate idempotency replay
      errors: [{ id: m3.id, code: 'ALREADY_CHECKED_IN', message: 'Đã điểm danh hôm nay' }],
      wallet: serverWallet,
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(responseBody), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await flushOutbox({ force: true });
    unsubscribe();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res).not.toBeNull();
    expect(res?.applied_ids).toEqual([m1.id]);
    expect(res?.skipped_ids).toEqual([m2.id]);
    expect(reconciledWallets).toHaveLength(1);
    expect(reconciledWallets[0].balance).toBe(450);

    // All three (applied, skipped duplicate, terminal non-retryable) must be cleared from outbox
    const remaining = await getSyncOutboxMutations();
    expect(remaining).toHaveLength(0);
    expect(getOutboxSnapshot().pendingCount).toBe(0);
    expect(getOutboxSnapshot().status).toBe('synced');
  });

  it('retains mutations with backoff retry metadata when sync encounters transient network failure', async () => {
    localStorage.setItem('metalearn_auth_token', 'test-session-token');

    const m = enqueueEarnMutation({ reason: 'pomodoro_complete' }, { autoFlush: false });
    await m.persisted;

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network offline')));

    const beforeMs = Date.now();
    const res = await flushOutbox({ force: true });
    expect(res).toBeNull();

    const remaining = await getSyncOutboxMutations();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe(m.id);
    expect(remaining[0].retry_count).toBe(1);
    expect(remaining[0].status).toBe('failed');
    expect(remaining[0].next_retry_at_ms).toBeGreaterThanOrEqual(beforeMs + 1000);
  });
});

describe('AI Local Cache (Tier-0) & AbortController Channel Manager', () => {
  beforeEach(async () => {
    await clearAiLocalCache();
    abortAllAiChannels();
  });

  afterEach(async () => {
    abortAllAiChannels();
    await clearAiLocalCache();
  });

  it('normalizes Vietnamese diacritics and whitespace while preserving math operators', () => {
    expect(normalizeVietnameseQuery('Giải phương trình bậc 2')).toBe('giai phuong trinh bac 2');
    expect(normalizeVietnameseQuery('  Định   lý   Pythagore??  ')).toBe('dinh ly pythagore');
    expect(normalizeVietnameseQuery('ĐƯỜNG TRÒN LƯỢNG GIÁC')).toBe('duong tron luong giac');
    expect(normalizeVietnameseQuery('Tính 5! = 120')).toBe('tinh 5! = 120');
    expect(normalizeVietnameseQuery('')).toBe('');

    const eqPlus = normalizeVietnameseQuery('Giải x^2 + 2x - 3 = 0');
    const eqMinus = normalizeVietnameseQuery('Giải x^2 - 2x + 3 = 0');
    expect(eqPlus).not.toBe(eqMinus);
    expect(eqPlus).toContain('x^2 + 2x - 3 = 0');
  });

  it('builds deterministic, order-independent cache keys and hashes', () => {
    expect(fnv1a64Hex('metalearn')).toMatch(/^[0-9a-f]{16}$/);
    expect(DEFAULT_AI_CACHE_TTL_MS).toBe(24 * 60 * 60 * 1000);

    const k1 = buildAiCacheKey('explain', {
      subject: 'Toán học',
      question: 'Giải phương trình bậc 2',
    });
    const k2 = buildAiCacheKey('explain', {
      question: '  giai   phuong trinh bac 2 ',
      subject: 'toan hoc',
    });
    const k3 = buildAiCacheKey('explain', {
      question: 'Giải bất phương trình bậc 2',
      subject: 'Toán học',
    });

    expect(k1).toBe(k2);
    expect(k1).toMatch(/^ai:explain:[0-9a-f]{16}$/);
    expect(k1).not.toBe(k3);
  });

  it('caches and returns values immediately, expires cleanly past TTL, and supports invalidation', async () => {
    const key = buildAiCacheKey('socratic', { q: 'Tích phân cơ bản', step: 1 });
    const now = 1_766_560_000_000;
    const ttlMs = 5_000;

    expect(await getAiCachedValue(key, now)).toBeNull();

    const payload = { hint: 'Hãy đặt ẩn phụ u = x^2 + 1', step: 1, has_next_step: true };
    await setAiCachedValue(key, 'socratic', payload, ttlMs, now);

    // Instant hit within TTL
    const hit = await getAiCachedValue<typeof payload>(key, now + 1_000);
    expect(hit).toEqual(payload);
    expect(getAiCacheStats().memoryHits).toBeGreaterThanOrEqual(1);

    // Expired past TTL must return null
    const expired = await getAiCachedValue<typeof payload>(key, now + ttlMs + 1);
    expect(expired).toBeNull();

    // Explicit invalidation and pruning
    const key2 = buildAiCacheKey('socratic', { q: 'Đạo hàm', step: 1 });
    await setAiCachedValue(key2, 'socratic', { hint: 'Áp dụng công thức lũy thừa' }, 2_000, now);
    expect(await pruneExpiredAiCache(now + 3_000)).toBeGreaterThanOrEqual(1);
    expect(await getAiCachedValue(key2, now + 3_000)).toBeNull();

    const key3 = buildAiCacheKey('socratic', { q: 'Giới hạn', step: 2 });
    await setAiCachedValue(key3, 'socratic', { hint: 'Khử dạng vô định 0/0' }, 60_000, now);
    await invalidateAiCacheKey(key3);
    expect(await getAiCachedValue(key3, now + 10)).toBeNull();
  });

  it('aborts superseded requests on the same AI channel without affecting other channels', () => {
    const req1 = createAbortableAiRequest('explain-panel');
    const otherChannel = createAbortableAiRequest('socratic-panel');
    expect(req1.signal.aborted).toBe(false);
    expect(otherChannel.signal.aborted).toBe(false);
    expect(getActiveAiChannelCount()).toBe(2);

    // Starting a second request on the SAME channel immediately aborts req1
    const req2 = createAbortableAiRequest('explain-panel');
    expect(req1.signal.aborted).toBe(true);
    expect(isAbortError(req1.signal.reason)).toBe(true);
    expect(req2.signal.aborted).toBe(false);
    expect(otherChannel.signal.aborted).toBe(false);
    expect(getActiveAiChannelCount()).toBe(2);

    // External AbortSignal propagation
    const external = new AbortController();
    const req3 = createAbortableAiRequest('photo-channel', external.signal);
    expect(req3.signal.aborted).toBe(false);
    external.abort();
    expect(req3.signal.aborted).toBe(true);

    abortAiChannel('socratic-panel');
    expect(otherChannel.signal.aborted).toBe(true);

    req2.cleanup();
    req3.cleanup();
    expect(getActiveAiChannelCount()).toBe(0);
  });
});

describe('Sound Engine & Canvas Engine — Safe Execution in Node/Vitest', () => {
  afterEach(() => {
    setSoundMuted(false);
    setSoundMasterVolume(0.45);
    setActiveSoundPack(SOUND_PACKS_CATALOG[0].id);
  });

  it('executes playSound, previewSoundPack, and sound controls without throwing in Node', () => {
    const events: SoundEventType[] = ['click', 'success', 'error', 'unlock', 'complete', 'coin'];

    for (const event of events) {
      expect(() => playSound(event)).not.toThrow();
      expect(() => playSound(event, SOUND_PACKS_CATALOG[5].id, 0.8)).not.toThrow();
      expect(() => playSound(event, 'unknown_pack_id', 0.5)).not.toThrow();
    }

    expect(() => previewSoundPack(SOUND_PACKS_CATALOG[10].id)).not.toThrow();

    setSoundMuted(true);
    expect(isSoundMuted()).toBe(true);
    expect(() => playSound('coin')).not.toThrow();

    setSoundMasterVolume(1.8);
    expect(getSoundMasterVolume()).toBe(1);
    setSoundMasterVolume(-0.4);
    expect(getSoundMasterVolume()).toBe(0);
    setSoundMasterVolume(Number.NaN);
    expect(getSoundMasterVolume()).toBe(0.45);

    setActiveSoundPack(SOUND_PACKS_CATALOG[3].id);
    expect(getActiveSoundPack()).toBe(SOUND_PACKS_CATALOG[3].id);
  });

  it('detectDeviceTier and canvasEngine helpers return valid profile and never throw in Node', () => {
    const profile = detectDeviceTier();
    expect(['low', 'mid', 'high']).toContain(profile.tier);
    expect(['off', 'low', 'normal', 'max']).toContain(profile.recommendedIntensity);
    expect(Number.isFinite(profile.maxDpr) && profile.maxDpr > 0).toBe(true);
    expect(profile.particleScale).toBeGreaterThanOrEqual(0);
    expect(profile.particleScale).toBeLessThanOrEqual(1);
    expect(typeof profile.reducedMotion).toBe('boolean');
    expect(typeof profile.isSmallTouch).toBe('boolean');

    expect(() =>
      canvasEngine.updateConfig({
        backgroundId: null,
        cursorTrailId: null,
        clickEffectId: null,
        taskEffectId: null,
        enableBackground: true,
        enableCursorTrail: true,
        enableClickEffect: true,
        enableTaskEffect: true,
        intensity: profile.recommendedIntensity,
        lowSpecMode: false,
      }),
    ).not.toThrow();
    expect(() => dispatchTaskEffect('task_phao_hoa_giao_thua', 300, 200)).not.toThrow();
    expect(() => dispatchCoinFly(100, 400, 900, 40, 25)).not.toThrow();
  });
});
