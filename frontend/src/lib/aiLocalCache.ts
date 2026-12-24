import type { AiLocalCacheEntry } from '@/types';
import {
  clearAiLocalCacheStore,
  deleteAiLocalCacheEntry,
  getAiLocalCacheEntry,
  pruneExpiredAiLocalCache,
  putAiLocalCacheEntry,
} from './indexedDb';

/** Default Tier-0 TTL for AI explanations and Socratic hints (24 hours). */
export const DEFAULT_AI_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_MEMORY_LRU_ENTRIES = 120;

interface MemoryLruEntry {
  payload: unknown;
  expires_at_ms: number;
  namespace: string;
  hits: number;
}

const memoryLru = new Map<string, MemoryLruEntry>();
const activeChannels = new Map<string, AbortController>();

let memoryHits = 0;
let idbHits = 0;
let cacheMisses = 0;

/**
 * Normalizes Vietnamese text for semantic-ish local cache hashing while preserving
 * mathematical operators and LaTeX syntax so distinct formulas never collide.
 */
export function normalizeVietnameseQuery(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9+\-*/=^_\\{}()[\].,<>%!\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fast deterministic 64-bit FNV-1a hash (dual 32-bit lanes) returning 16 hex chars.
 */
export function fnv1a64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code & 0xff;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (code >>> 8) ^ (code & 0xff) ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function canonicalizeValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return normalizeVietnameseQuery(value);
  }
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sortedKeys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort();
    const out: Record<string, unknown> = {};
    for (const key of sortedKeys) {
      out[key] = canonicalizeValue(obj[key]);
    }
    return out;
  }
  return value;
}

/**
 * Builds a deterministic Tier-0 cache key from namespace + normalized request fields.
 */
export function buildAiCacheKey(namespace: string, parts: Record<string, unknown>): string {
  const canonical = JSON.stringify(canonicalizeValue(parts));
  return `ai:${namespace}:${fnv1a64Hex(canonical)}`;
}

function setMemoryLru(key: string, entry: MemoryLruEntry): void {
  if (memoryLru.has(key)) {
    memoryLru.delete(key);
  } else if (memoryLru.size >= MAX_MEMORY_LRU_ENTRIES) {
    const oldestKey = memoryLru.keys().next().value;
    if (oldestKey !== undefined) {
      memoryLru.delete(oldestKey);
    }
  }
  memoryLru.set(key, entry);
}

/**
 * Tier-0 lookup: checks hot in-memory LRU (<1ms) then IndexedDB (<30ms).
 * Returns null on cache miss or expired TTL.
 */
export async function getAiCachedValue<T>(key: string, nowMs = Date.now()): Promise<T | null> {
  const mem = memoryLru.get(key);
  if (mem) {
    if (mem.expires_at_ms > nowMs) {
      mem.hits += 1;
      memoryHits += 1;
      // Promote to most-recently-used
      memoryLru.delete(key);
      memoryLru.set(key, mem);
      return mem.payload as T;
    }
    memoryLru.delete(key);
  }

  const stored = await getAiLocalCacheEntry<T>(key);
  if (stored) {
    if (stored.expires_at_ms > nowMs) {
      idbHits += 1;
      const nextHits = (stored.hits || 0) + 1;
      setMemoryLru(key, {
        payload: stored.payload,
        expires_at_ms: stored.expires_at_ms,
        namespace: stored.namespace,
        hits: nextHits,
      });
      // Touch access metadata asynchronously without delaying the caller
      void putAiLocalCacheEntry<T>({
        ...stored,
        last_accessed_ms: nowMs,
        hits: nextHits,
      });
      return stored.payload;
    }
    void deleteAiLocalCacheEntry(key);
  }

  cacheMisses += 1;
  return null;
}

/**
 * Stores a response in both in-memory LRU and IndexedDB with TTL (default 24h).
 */
export async function setAiCachedValue<T>(
  key: string,
  namespace: string,
  payload: T,
  ttlMs = DEFAULT_AI_CACHE_TTL_MS,
  nowMs = Date.now()
): Promise<void> {
  const safeTtl = Math.max(1000, ttlMs);
  const expiresAt = nowMs + safeTtl;

  setMemoryLru(key, {
    payload,
    expires_at_ms: expiresAt,
    namespace,
    hits: 0,
  });

  const entry: AiLocalCacheEntry<T> = {
    key,
    namespace,
    payload,
    created_at_ms: nowMs,
    expires_at_ms: expiresAt,
    last_accessed_ms: nowMs,
    hits: 0,
  };
  await putAiLocalCacheEntry(entry);
}

export async function invalidateAiCacheKey(key: string): Promise<void> {
  memoryLru.delete(key);
  await deleteAiLocalCacheEntry(key);
}

export async function clearAiLocalCache(): Promise<void> {
  memoryLru.clear();
  memoryHits = 0;
  idbHits = 0;
  cacheMisses = 0;
  await clearAiLocalCacheStore();
}

export async function pruneExpiredAiCache(nowMs = Date.now()): Promise<number> {
  for (const [k, v] of memoryLru.entries()) {
    if (v.expires_at_ms <= nowMs) {
      memoryLru.delete(k);
    }
  }
  return pruneExpiredAiLocalCache(nowMs);
}

export function getAiCacheStats(): {
  memoryHits: number;
  idbHits: number;
  misses: number;
  memorySize: number;
} {
  return {
    memoryHits,
    idbHits,
    misses: cacheMisses,
    memorySize: memoryLru.size,
  };
}

// ============================================================
// AbortController Channel Manager (Cancel Stale Rapid AI Clicks)
// ============================================================

export interface AbortableAiRequestHandle {
  controller: AbortController;
  signal: AbortSignal;
  cleanup: () => void;
}

function makeAbortError(message = 'Request superseded'): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException(message, 'AbortError');
  }
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') {
    return true;
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return true;
  }
  if (typeof err === 'object' && 'name' in err && (err as { name?: unknown }).name === 'AbortError') {
    return true;
  }
  return false;
}

/**
 * Creates a managed AbortController for `channelKey`. If an earlier request on the
 * same channel is still in-flight, it is immediately aborted before starting the new one.
 */
export function createAbortableAiRequest(
  channelKey: string,
  externalSignal?: AbortSignal
): AbortableAiRequestHandle {
  const existing = activeChannels.get(channelKey);
  if (existing) {
    existing.abort(makeAbortError(`Superseded channel: ${channelKey}`));
    activeChannels.delete(channelKey);
  }

  const controller = new AbortController();
  activeChannels.set(channelKey, controller);

  let onExternalAbort: (() => void) | null = null;
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason ?? makeAbortError('External signal aborted'));
    } else {
      onExternalAbort = () => {
        controller.abort(externalSignal.reason ?? makeAbortError('External signal aborted'));
      };
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const cleanup = () => {
    if (activeChannels.get(channelKey) === controller) {
      activeChannels.delete(channelKey);
    }
    if (externalSignal && onExternalAbort) {
      externalSignal.removeEventListener('abort', onExternalAbort);
      onExternalAbort = null;
    }
  };

  return {
    controller,
    signal: controller.signal,
    cleanup,
  };
}

/** Aborts any in-flight AI request registered on `channelKey`. */
export function abortAiChannel(channelKey: string): void {
  const existing = activeChannels.get(channelKey);
  if (existing) {
    existing.abort(makeAbortError(`Aborted channel: ${channelKey}`));
    activeChannels.delete(channelKey);
  }
}

/** Aborts all active AI request channels (e.g. on page leave or logout). */
export function abortAllAiChannels(): void {
  for (const [key, controller] of activeChannels.entries()) {
    controller.abort(makeAbortError(`Aborted channel: ${key}`));
  }
  activeChannels.clear();
}

export function getActiveAiChannelCount(): number {
  return activeChannels.size;
}
