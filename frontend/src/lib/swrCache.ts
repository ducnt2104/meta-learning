/**
 * Lightweight Local-First Stale-While-Revalidate (SWR) Cache + Hover Prefetcher.
 * Delivers instant <16ms transitions by serving fresh/stale L1 memory + sessionStorage data
 * while revalidating transparently in the background.
 */

interface CacheRecord<T> {
  data: T;
  fetchedAt: number;
  staleTimeMs: number;
}

const memoryCache = new Map<string, CacheRecord<unknown>>();
const inflightMap = new Map<string, Promise<unknown>>();

const STORAGE_PREFIX = 'ml_swr_v3:';

function readPersisted<T>(key: string): CacheRecord<T> | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheRecord<T>;
    if (parsed && typeof parsed.fetchedAt === 'number' && 'data' in parsed) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writePersisted<T>(key: string, rec: CacheRecord<T>): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    const json = JSON.stringify(rec);
    if (json.length < 180_000) {
      sessionStorage.setItem(STORAGE_PREFIX + key, json);
    }
  } catch {
    // ignore quota errors
  }
}

export function getSwrCached<T>(key: string): { data: T; isStale: boolean } | null {
  let rec = memoryCache.get(key) as CacheRecord<T> | undefined;
  if (!rec) {
    const persisted = readPersisted<T>(key);
    if (persisted) {
      memoryCache.set(key, persisted);
      rec = persisted;
    }
  }
  if (!rec) return null;
  const age = Date.now() - rec.fetchedAt;
  return {
    data: rec.data,
    isStale: age > rec.staleTimeMs,
  };
}

export function setSwrCached<T>(key: string, data: T, staleTimeMs = 60_000): void {
  const rec: CacheRecord<T> = { data, fetchedAt: Date.now(), staleTimeMs };
  memoryCache.set(key, rec);
  writePersisted(key, rec);
}

export function invalidateSwrCache(prefix: string): void {
  for (const k of Array.from(memoryCache.keys())) {
    if (k.startsWith(prefix)) memoryCache.delete(k);
  }
  if (typeof sessionStorage !== 'undefined') {
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
        const sk = sessionStorage.key(i);
        if (sk && sk.startsWith(STORAGE_PREFIX + prefix)) {
          sessionStorage.removeItem(sk);
        }
      }
    } catch {
      // ignore
    }
  }
}

/**
 * Deduplicated Stale-While-Revalidate fetcher.
 * Returns cached data immediately if fresh, or triggers background revalidation if stale.
 */
export async function fetchWithSwr<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: { staleTimeMs?: number; onRevalidated?: (fresh: T) => void; force?: boolean }
): Promise<T> {
  const staleTimeMs = options?.staleTimeMs ?? 60_000;
  const cached = !options?.force ? getSwrCached<T>(key) : null;

  const triggerFetch = (): Promise<T> => {
    const existing = inflightMap.get(key) as Promise<T> | undefined;
    if (existing) return existing;
    const p = fetcher()
      .then((fresh) => {
        setSwrCached(key, fresh, staleTimeMs);
        options?.onRevalidated?.(fresh);
        return fresh;
      })
      .finally(() => {
        inflightMap.delete(key);
      });
    inflightMap.set(key, p);
    return p;
  };

  if (cached) {
    if (cached.isStale) {
      void triggerFetch().catch(() => {});
    }
    return cached.data;
  }

  return triggerFetch();
}

/** Hover-intent prefetch helper (safe no-op on error). */
export function prefetchSwr<T>(key: string, fetcher: () => Promise<T>, staleTimeMs = 60_000): void {
  const cached = getSwrCached<T>(key);
  if (cached && !cached.isStale) return;
  void fetchWithSwr(key, fetcher, { staleTimeMs }).catch(() => {});
}
