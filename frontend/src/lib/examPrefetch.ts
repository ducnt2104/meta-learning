import { api } from './api';
import { getCachedPublicExam, saveCachedPublicExam } from './indexedDb';
import type { PublicExamResponse } from '@/types';

const PREFETCH_DEBOUNCE_MS = 120;
const MEMORY_TTL_MS = 90_000;

interface PrefetchEntry {
  data: PublicExamResponse;
  fetchedAtMs: number;
}

const memoryCache = new Map<string, PrefetchEntry>();
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();
const inFlightControllers = new Map<string, AbortController>();

function normalizeKey(shareCode: string): string {
  return (shareCode || '').trim().toUpperCase();
}

export function getPrefetchedExamSync(shareCode: string): PublicExamResponse | null {
  const key = normalizeKey(shareCode);
  if (!key) return null;
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAtMs > MEMORY_TTL_MS) {
    memoryCache.delete(key);
    return null;
  }
  return entry.data;
}

export function primeExamPrefetchCache(shareCode: string, data: PublicExamResponse): void {
  const key = normalizeKey(shareCode);
  if (!key) return;
  memoryCache.set(key, { data, fetchedAtMs: Date.now() });
  void saveCachedPublicExam(key, data);
}

export async function readExamFromInstantCache(shareCode: string): Promise<PublicExamResponse | null> {
  const mem = getPrefetchedExamSync(shareCode);
  if (mem) return mem;
  const stored = await getCachedPublicExam<PublicExamResponse>(shareCode);
  if (stored?.data) {
    memoryCache.set(normalizeKey(shareCode), {
      data: stored.data,
      fetchedAtMs: stored.cached_at_ms,
    });
    return stored.data;
  }
  return null;
}

/**
 * Debounced (`120ms`) hover/focus prefetch for public exam cards.
 * Automatically cancelled if the pointer leaves or element blurs before 120ms or mid-flight.
 */
export function scheduleExamPrefetch(
  shareCode: string,
  fetcher?: (code: string, signal: AbortSignal) => Promise<PublicExamResponse>,
  debounceMs = PREFETCH_DEBOUNCE_MS
): void {
  const key = normalizeKey(shareCode);
  if (!key) return;
  if (getPrefetchedExamSync(key)) return;
  if (pendingTimers.has(key) || inFlightControllers.has(key)) return;

  const timer = setTimeout(() => {
    pendingTimers.delete(key);
    const controller = new AbortController();
    inFlightControllers.set(key, controller);

    const run = fetcher
      ? fetcher(key, controller.signal)
      : api.get<PublicExamResponse>(`/api/public/exams/${encodeURIComponent(shareCode.trim())}`, {
          publicCacheable: true,
          skipAuth: true,
          signal: controller.signal,
        });

    void run
      .then((data) => {
        if (!controller.signal.aborted && data && data.id) {
          primeExamPrefetchCache(key, data);
        }
      })
      .catch(() => {
        // Silent prefetch failure — full fetch runs normally when user clicks
      })
      .finally(() => {
        if (inFlightControllers.get(key) === controller) {
          inFlightControllers.delete(key);
        }
      });
  }, Math.max(0, debounceMs));

  pendingTimers.set(key, timer);
}

export function cancelExamPrefetch(shareCode: string): void {
  const key = normalizeKey(shareCode);
  if (!key) return;
  const timer = pendingTimers.get(key);
  if (timer !== undefined) {
    clearTimeout(timer);
    pendingTimers.delete(key);
  }
  const ctrl = inFlightControllers.get(key);
  if (ctrl) {
    ctrl.abort();
    inFlightControllers.delete(key);
  }
}

export function clearExamPrefetchState(): void {
  for (const timer of pendingTimers.values()) clearTimeout(timer);
  pendingTimers.clear();
  for (const ctrl of inFlightControllers.values()) ctrl.abort();
  inFlightControllers.clear();
  memoryCache.clear();
}
