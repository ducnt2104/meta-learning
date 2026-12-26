import type {
  AiLocalCacheEntry,
  CoinLedgerEntry,
  ExamDraft,
  ExamSessionSnapshot,
  HandbookProgressRecord,
  LearningPath,
  LibraryItem,
  LibraryManifestItem,
  LocalOutboxRecord,
  LocalSubmissionRecord,
  PendingCheatLogEvent,
  QuestionFlag,
  QueuedSubmission,
  UserWallet,
  WalletStateRecord,
} from '@/types';

const DB_NAME = 'metalearn_ai_local';
export const DB_VERSION = 4;

const STORE_META = 'meta';
const STORE_PATHS = 'learning_paths';
const STORE_SUBMISSIONS = 'local_submissions';
const STORE_DRAFTS = 'exam_drafts';
const STORE_LIBRARY_MANIFEST = 'library_manifest';
const STORE_LIBRARY_ITEMS = 'library_items';
const STORE_SUBMISSION_QUEUE = 'submission_queue';
const STORE_QUESTION_FLAGS = 'question_flags';

// v3.0 Ultra Stores
const STORE_WALLET_STATE = 'wallet_state';
const STORE_COIN_LEDGER = 'coin_ledger';
const STORE_SYNC_OUTBOX = 'sync_outbox';
const STORE_AI_LOCAL_CACHE = 'ai_local_cache';
const STORE_HANDBOOK_PROGRESS = 'handbook_progress';

// v4.0 Local-First Exam Session Snapshots
const STORE_EXAM_SESSIONS = 'exam_sessions';

const LS_WALLET_STATE_PREFIX = 'ml_v3_wallet_state_';
const LS_COIN_LEDGER_KEY = 'ml_v3_coin_ledger';
const LS_SYNC_OUTBOX_KEY = 'ml_v3_sync_outbox';
const LS_AI_LOCAL_CACHE_KEY = 'ml_v3_ai_local_cache';
const LS_HANDBOOK_PROGRESS_KEY = 'ml_v3_handbook_progress';
const LS_EXAM_SESSIONS_INDEX_KEY = 'ml_v4_exam_sessions_idx';
const LS_EXAM_SESSION_PREFIX = 'ml_v4_exam_session_';

// Lightweight in-memory fallback when both IndexedDB and localStorage are unavailable (e.g. SSR/Node tests)
const memoryFallbackStore = new Map<string, string>();

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_PATHS)) {
          db.createObjectStore(STORE_PATHS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_SUBMISSIONS)) {
          db.createObjectStore(STORE_SUBMISSIONS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
          db.createObjectStore(STORE_DRAFTS, { keyPath: 'share_code' });
        }
        if (!db.objectStoreNames.contains(STORE_LIBRARY_MANIFEST)) {
          db.createObjectStore(STORE_LIBRARY_MANIFEST, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_LIBRARY_ITEMS)) {
          db.createObjectStore(STORE_LIBRARY_ITEMS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_SUBMISSION_QUEUE)) {
          db.createObjectStore(STORE_SUBMISSION_QUEUE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_QUESTION_FLAGS)) {
          db.createObjectStore(STORE_QUESTION_FLAGS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_WALLET_STATE)) {
          db.createObjectStore(STORE_WALLET_STATE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_COIN_LEDGER)) {
          const ledgerStore = db.createObjectStore(STORE_COIN_LEDGER, { keyPath: 'id' });
          ledgerStore.createIndex('by_created_at_ms', 'created_at_ms', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_SYNC_OUTBOX)) {
          const outboxStore = db.createObjectStore(STORE_SYNC_OUTBOX, { keyPath: 'id' });
          outboxStore.createIndex('by_created_at_ms', 'created_at_ms', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_AI_LOCAL_CACHE)) {
          const aiCacheStore = db.createObjectStore(STORE_AI_LOCAL_CACHE, { keyPath: 'key' });
          aiCacheStore.createIndex('by_expires_at_ms', 'expires_at_ms', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_HANDBOOK_PROGRESS)) {
          db.createObjectStore(STORE_HANDBOOK_PROGRESS, { keyPath: 'chapter_id' });
        }
        if (!db.objectStoreNames.contains(STORE_EXAM_SESSIONS)) {
          const examSessStore = db.createObjectStore(STORE_EXAM_SESSIONS, {
            keyPath: 'share_code',
          });
          examSessStore.createIndex('by_updated_at_ms', 'updated_at_ms', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function lsGet<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    }
    const mem = memoryFallbackStore.get(key);
    return mem ? (JSON.parse(mem) as T) : fallback;
  } catch {
    return fallback;
  }
}

function lsSet(key: string, value: unknown): void {
  try {
    const serialized = JSON.stringify(value);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, serialized);
    } else {
      memoryFallbackStore.set(key, serialized);
    }
  } catch {
    // storage quota ignored
  }
}

function lsRemove(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    } else {
      memoryFallbackStore.delete(key);
    }
  } catch {
    // ignore
  }
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetAll<T>(storeName: string, lsFallbackKey: string): Promise<T[]> {
  const db = await openDb();
  if (!db) return lsGet<T[]>(lsFallbackKey, []);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) || []);
      req.onerror = () => resolve(lsGet<T[]>(lsFallbackKey, []));
    } catch {
      resolve(lsGet<T[]>(lsFallbackKey, []));
    }
  });
}

async function idbPut<T>(storeName: string, item: T): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbPutMany<T>(storeName: string, items: T[]): Promise<void> {
  if (items.length === 0) return;
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDeleteMany(storeName: string, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const key of keys) {
        store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbClear(storeName: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// Learning Paths
export async function getLocalLearningPaths(): Promise<LearningPath[]> {
  const list = await idbGetAll<LearningPath>(STORE_PATHS, 'ml_local_paths');
  return list.sort((a, b) => (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || ''));
}

export async function getLocalLearningPath(id: string): Promise<LearningPath | null> {
  const list = await getLocalLearningPaths();
  return list.find((p) => p.id === id) || null;
}

export async function saveLocalLearningPath(path: LearningPath): Promise<void> {
  const enriched = {
    ...path,
    updated_at: new Date().toISOString(),
  };
  await idbPut(STORE_PATHS, enriched);
  const all = lsGet<LearningPath[]>('ml_local_paths', []).filter((p) => p.id !== enriched.id);
  lsSet('ml_local_paths', [enriched, ...all]);
}

export async function deleteLocalLearningPath(id: string): Promise<void> {
  await idbDelete(STORE_PATHS, id);
  const all = lsGet<LearningPath[]>('ml_local_paths', []).filter((p) => p.id !== id);
  lsSet('ml_local_paths', all);
}

// Local Submissions
export async function getLocalSubmissions(): Promise<LocalSubmissionRecord[]> {
  const list = await idbGetAll<LocalSubmissionRecord>(STORE_SUBMISSIONS, 'ml_local_submissions');
  return list.sort((a, b) => (b.submitted_at || '').localeCompare(a.submitted_at || ''));
}

export async function saveLocalSubmission(record: LocalSubmissionRecord): Promise<void> {
  await idbPut(STORE_SUBMISSIONS, record);
  const all = lsGet<LocalSubmissionRecord[]>('ml_local_submissions', []).filter((r) => r.id !== record.id);
  lsSet('ml_local_submissions', [record, ...all]);
}

// Exam Drafts (survives F5 and network drops)
export async function saveExamDraft(draft: ExamDraft): Promise<void> {
  const enriched: ExamDraft = { ...draft, updated_at: Date.now() };
  lsSet(`exam_draft_${draft.share_code}`, enriched);
  await idbPut(STORE_DRAFTS, enriched);
}

export async function loadExamDraft(shareCode: string): Promise<ExamDraft | null> {
  const lsDraft = lsGet<ExamDraft | null>(`exam_draft_${shareCode}`, null);
  const idbDraft = await idbGet<ExamDraft>(STORE_DRAFTS, shareCode);
  if (!idbDraft) return lsDraft;
  if (!lsDraft) return idbDraft;
  return idbDraft.updated_at >= lsDraft.updated_at ? idbDraft : lsDraft;
}

export async function deleteExamDraft(shareCode: string): Promise<void> {
  lsRemove(`exam_draft_${shareCode}`);
  await idbDelete(STORE_DRAFTS, shareCode);
}

// ============================================================
// Library Manifest & Offline Lab HTML Cache
// ============================================================

export async function getCachedLibraryManifest(): Promise<LibraryManifestItem[]> {
  return idbGetAll<LibraryManifestItem>(STORE_LIBRARY_MANIFEST, 'ml_library_manifest');
}

export async function saveLibraryManifest(items: LibraryManifestItem[]): Promise<void> {
  lsSet('ml_library_manifest', items);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_LIBRARY_MANIFEST, 'readwrite');
      const store = tx.objectStore(STORE_LIBRARY_MANIFEST);
      store.clear();
      for (const item of items) {
        if (item.id) store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getCachedLibraryItem(idOrSlug: string): Promise<LibraryItem | null> {
  const all = await idbGetAll<LibraryItem>(STORE_LIBRARY_ITEMS, 'ml_library_items');
  return all.find((x) => x.id === idOrSlug || x.slug === idOrSlug) || null;
}

export async function getCachedLibraryItemIds(): Promise<Set<string>> {
  const all = await idbGetAll<LibraryItem>(STORE_LIBRARY_ITEMS, 'ml_library_items');
  const set = new Set<string>();
  for (const x of all) {
    if (x.id) set.add(x.id);
    if (x.slug) set.add(x.slug);
  }
  return set;
}

export async function saveCachedLibraryItem(item: LibraryItem): Promise<void> {
  await idbPut(STORE_LIBRARY_ITEMS, item);
  const lsList = lsGet<LibraryItem[]>('ml_library_items', []).filter((x) => x.id !== item.id);
  lsSet('ml_library_items', [item, ...lsList].slice(0, 20));
}

export async function deleteCachedLibraryItem(id: string): Promise<void> {
  await idbDelete(STORE_LIBRARY_ITEMS, id);
  const lsList = lsGet<LibraryItem[]>('ml_library_items', []).filter((x) => x.id !== id && x.slug !== id);
  lsSet('ml_library_items', lsList);
}

// ============================================================
// Offline Exam Submission Queue
// ============================================================

export async function getQueuedSubmissions(): Promise<QueuedSubmission[]> {
  const list = await idbGetAll<QueuedSubmission>(STORE_SUBMISSION_QUEUE, 'ml_submission_queue');
  return list.sort((a, b) => a.created_at - b.created_at);
}

export async function putQueuedSubmission(item: QueuedSubmission): Promise<void> {
  await idbPut(STORE_SUBMISSION_QUEUE, item);
  const list = lsGet<QueuedSubmission[]>('ml_submission_queue', []).filter((x) => x.id !== item.id);
  lsSet('ml_submission_queue', [...list, item]);
}

export async function removeQueuedSubmission(id: string): Promise<void> {
  await idbDelete(STORE_SUBMISSION_QUEUE, id);
  const list = lsGet<QueuedSubmission[]>('ml_submission_queue', []).filter((x) => x.id !== id);
  lsSet('ml_submission_queue', list);
}

// ============================================================
// Question Flags / Bookmarks (Optimistic Exam Room markers)
// ============================================================

export async function getQuestionFlags(shareCode: string): Promise<Record<string, boolean>> {
  const all = await idbGetAll<QuestionFlag>(STORE_QUESTION_FLAGS, 'ml_question_flags');
  const map: Record<string, boolean> = {};
  for (const f of all) {
    if (f.share_code === shareCode && f.flagged) map[f.question_id] = true;
  }
  return map;
}

export async function setQuestionFlag(shareCode: string, questionId: string, flagged: boolean): Promise<void> {
  const rec: QuestionFlag = {
    key: `${shareCode}:${questionId}`,
    share_code: shareCode,
    question_id: questionId,
    flagged,
    updated_at: Date.now(),
  };
  await idbPut(STORE_QUESTION_FLAGS, rec);
  const list = lsGet<QuestionFlag[]>('ml_question_flags', []).filter((x) => x.key !== rec.key);
  lsSet('ml_question_flags', [...list, rec]);
}

// ============================================================
// v3.0 Ultra — Wallet State (Local-First Snapshot)
// ============================================================

export async function getLocalWalletState(scopeKey = 'current'): Promise<UserWallet | null> {
  const lsRec = lsGet<WalletStateRecord | null>(`${LS_WALLET_STATE_PREFIX}${scopeKey}`, null);
  const idbRec = await idbGet<WalletStateRecord>(STORE_WALLET_STATE, scopeKey);
  if (!idbRec) return lsRec ? lsRec.wallet : null;
  if (!lsRec) return idbRec.wallet;
  return idbRec.updated_at_ms >= lsRec.updated_at_ms ? idbRec.wallet : lsRec.wallet;
}

export async function saveLocalWalletState(wallet: UserWallet, scopeKey = 'current'): Promise<void> {
  const record: WalletStateRecord = {
    key: scopeKey,
    wallet,
    updated_at_ms: Math.max(wallet.updated_at_ms || 0, Date.now()),
  };
  lsSet(`${LS_WALLET_STATE_PREFIX}${scopeKey}`, record);
  await idbPut(STORE_WALLET_STATE, record);
}

export async function clearLocalWalletState(scopeKey = 'current'): Promise<void> {
  lsRemove(`${LS_WALLET_STATE_PREFIX}${scopeKey}`);
  await idbDelete(STORE_WALLET_STATE, scopeKey);
}

// ============================================================
// v3.0 Ultra — Coin Ledger Cache
// ============================================================

export async function getLocalCoinLedger(limit = 100): Promise<CoinLedgerEntry[]> {
  const list = await idbGetAll<CoinLedgerEntry>(STORE_COIN_LEDGER, LS_COIN_LEDGER_KEY);
  return list
    .sort((a, b) => (b.created_at_ms || 0) - (a.created_at_ms || 0))
    .slice(0, Math.max(1, limit));
}

export async function putLocalCoinLedgerEntry(entry: CoinLedgerEntry): Promise<void> {
  await idbPut(STORE_COIN_LEDGER, entry);
  const existing = lsGet<CoinLedgerEntry[]>(LS_COIN_LEDGER_KEY, []).filter((e) => e.id !== entry.id);
  const merged = [entry, ...existing]
    .sort((a, b) => (b.created_at_ms || 0) - (a.created_at_ms || 0))
    .slice(0, 120);
  lsSet(LS_COIN_LEDGER_KEY, merged);
}

export async function putLocalCoinLedgerBatch(entries: CoinLedgerEntry[]): Promise<void> {
  if (entries.length === 0) return;
  await idbPutMany(STORE_COIN_LEDGER, entries);
  const byId = new Map<string, CoinLedgerEntry>();
  for (const prev of lsGet<CoinLedgerEntry[]>(LS_COIN_LEDGER_KEY, [])) {
    byId.set(prev.id, prev);
  }
  for (const item of entries) {
    byId.set(item.id, item);
  }
  const merged = Array.from(byId.values())
    .sort((a, b) => (b.created_at_ms || 0) - (a.created_at_ms || 0))
    .slice(0, 120);
  lsSet(LS_COIN_LEDGER_KEY, merged);
}

export async function clearLocalCoinLedger(): Promise<void> {
  await idbClear(STORE_COIN_LEDGER);
  lsRemove(LS_COIN_LEDGER_KEY);
}

// ============================================================
// v3.0 Ultra — Sync Outbox Queue (UUIDv7 ordered)
// ============================================================

export async function getSyncOutboxMutations(): Promise<LocalOutboxRecord[]> {
  const list = await idbGetAll<LocalOutboxRecord>(STORE_SYNC_OUTBOX, LS_SYNC_OUTBOX_KEY);
  return list.sort((a, b) => {
    if (a.created_at_ms !== b.created_at_ms) return a.created_at_ms - b.created_at_ms;
    return a.id.localeCompare(b.id);
  });
}

export async function putSyncOutboxMutation(record: LocalOutboxRecord): Promise<void> {
  await idbPut(STORE_SYNC_OUTBOX, record);
  const list = lsGet<LocalOutboxRecord[]>(LS_SYNC_OUTBOX_KEY, []).filter((x) => x.id !== record.id);
  list.push(record);
  list.sort((a, b) => (a.created_at_ms !== b.created_at_ms ? a.created_at_ms - b.created_at_ms : a.id.localeCompare(b.id)));
  lsSet(LS_SYNC_OUTBOX_KEY, list);
}

export async function removeSyncOutboxMutation(id: string): Promise<void> {
  await idbDelete(STORE_SYNC_OUTBOX, id);
  const list = lsGet<LocalOutboxRecord[]>(LS_SYNC_OUTBOX_KEY, []).filter((x) => x.id !== id);
  lsSet(LS_SYNC_OUTBOX_KEY, list);
}

export async function removeSyncOutboxMutations(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const removeSet = new Set(ids);
  await idbDeleteMany(STORE_SYNC_OUTBOX, ids);
  const list = lsGet<LocalOutboxRecord[]>(LS_SYNC_OUTBOX_KEY, []).filter((x) => !removeSet.has(x.id));
  lsSet(LS_SYNC_OUTBOX_KEY, list);
}

export async function clearSyncOutbox(): Promise<void> {
  await idbClear(STORE_SYNC_OUTBOX);
  lsRemove(LS_SYNC_OUTBOX_KEY);
}

// ============================================================
// v3.0 Ultra — AI Local Semantic/Hash Cache (Tier-0)
// ============================================================

export async function getAiLocalCacheEntry<T = unknown>(key: string): Promise<AiLocalCacheEntry<T> | null> {
  const idbHit = await idbGet<AiLocalCacheEntry<T>>(STORE_AI_LOCAL_CACHE, key);
  if (idbHit) return idbHit;
  const lsList = lsGet<AiLocalCacheEntry<T>[]>(LS_AI_LOCAL_CACHE_KEY, []);
  return lsList.find((x) => x.key === key) || null;
}

export async function putAiLocalCacheEntry<T = unknown>(entry: AiLocalCacheEntry<T>): Promise<void> {
  await idbPut(STORE_AI_LOCAL_CACHE, entry);
  const existing = lsGet<AiLocalCacheEntry[]>(LS_AI_LOCAL_CACHE_KEY, []).filter((x) => x.key !== entry.key);
  const next = [entry as AiLocalCacheEntry, ...existing]
    .sort((a, b) => (b.last_accessed_ms || 0) - (a.last_accessed_ms || 0))
    .slice(0, 60);
  lsSet(LS_AI_LOCAL_CACHE_KEY, next);
}

export async function deleteAiLocalCacheEntry(key: string): Promise<void> {
  await idbDelete(STORE_AI_LOCAL_CACHE, key);
  const existing = lsGet<AiLocalCacheEntry[]>(LS_AI_LOCAL_CACHE_KEY, []).filter((x) => x.key !== key);
  lsSet(LS_AI_LOCAL_CACHE_KEY, existing);
}

export async function getAllAiLocalCacheEntries(): Promise<AiLocalCacheEntry[]> {
  return idbGetAll<AiLocalCacheEntry>(STORE_AI_LOCAL_CACHE, LS_AI_LOCAL_CACHE_KEY);
}

export async function pruneExpiredAiLocalCache(nowMs = Date.now()): Promise<number> {
  const all = await getAllAiLocalCacheEntries();
  const expiredKeys = all.filter((e) => e.expires_at_ms <= nowMs).map((e) => e.key);
  if (expiredKeys.length > 0) {
    await idbDeleteMany(STORE_AI_LOCAL_CACHE, expiredKeys);
    const expiredSet = new Set(expiredKeys);
    const remaining = lsGet<AiLocalCacheEntry[]>(LS_AI_LOCAL_CACHE_KEY, []).filter((e) => !expiredSet.has(e.key));
    lsSet(LS_AI_LOCAL_CACHE_KEY, remaining);
  }
  return expiredKeys.length;
}

export async function clearAiLocalCacheStore(): Promise<void> {
  await idbClear(STORE_AI_LOCAL_CACHE);
  lsRemove(LS_AI_LOCAL_CACHE_KEY);
}

// ============================================================
// v3.0 Ultra — Interactive Handbook Chapter Progress
// ============================================================

export async function getAllHandbookProgress(): Promise<HandbookProgressRecord[]> {
  return idbGetAll<HandbookProgressRecord>(STORE_HANDBOOK_PROGRESS, LS_HANDBOOK_PROGRESS_KEY);
}

export async function getHandbookChapterProgress(chapterId: string): Promise<HandbookProgressRecord | null> {
  const idbHit = await idbGet<HandbookProgressRecord>(STORE_HANDBOOK_PROGRESS, chapterId);
  if (idbHit) return idbHit;
  const list = lsGet<HandbookProgressRecord[]>(LS_HANDBOOK_PROGRESS_KEY, []);
  return list.find((r) => r.chapter_id === chapterId) || null;
}

export async function saveHandbookChapterProgress(record: HandbookProgressRecord): Promise<void> {
  const normalized: HandbookProgressRecord = {
    ...record,
    scroll_percent: Math.max(0, Math.min(100, Math.round(record.scroll_percent))),
    updated_at_ms: record.updated_at_ms || Date.now(),
  };
  await idbPut(STORE_HANDBOOK_PROGRESS, normalized);
  const existing = lsGet<HandbookProgressRecord[]>(LS_HANDBOOK_PROGRESS_KEY, []).filter(
    (r) => r.chapter_id !== normalized.chapter_id
  );
  lsSet(LS_HANDBOOK_PROGRESS_KEY, [...existing, normalized]);
}

// ============================================================
// v4.0 Local-First — Full Offline Exam Session Snapshots
// ============================================================

function normalizeExamSessionKey(shareCode: string): string {
  return (shareCode || '').trim().toUpperCase();
}

export async function saveExamSessionSnapshot(snapshot: ExamSessionSnapshot): Promise<void> {
  const key = normalizeExamSessionKey(snapshot.share_code);
  if (!key) return;
  const enriched: ExamSessionSnapshot = {
    ...snapshot,
    share_code: key,
    updated_at_ms: snapshot.updated_at_ms || Date.now(),
  };
  // Synchronous localStorage mirror ensures even an instant F5 / tab crash loses 0 answers
  lsSet(`${LS_EXAM_SESSION_PREFIX}${key}`, enriched);
  const idx = lsGet<string[]>(LS_EXAM_SESSIONS_INDEX_KEY, []);
  if (!idx.includes(key)) {
    lsSet(LS_EXAM_SESSIONS_INDEX_KEY, [...idx, key]);
  }
  await idbPut(STORE_EXAM_SESSIONS, enriched);
}

export async function loadExamSessionSnapshot(
  shareCode: string
): Promise<ExamSessionSnapshot | null> {
  const key = normalizeExamSessionKey(shareCode);
  if (!key) return null;
  const lsSnap = lsGet<ExamSessionSnapshot | null>(`${LS_EXAM_SESSION_PREFIX}${key}`, null);
  const idbSnap = await idbGet<ExamSessionSnapshot>(STORE_EXAM_SESSIONS, key);
  if (!idbSnap) return lsSnap;
  if (!lsSnap) return idbSnap;
  return idbSnap.updated_at_ms >= lsSnap.updated_at_ms ? idbSnap : lsSnap;
}

export async function deleteExamSessionSnapshot(shareCode: string): Promise<void> {
  const key = normalizeExamSessionKey(shareCode);
  if (!key) return;
  lsRemove(`${LS_EXAM_SESSION_PREFIX}${key}`);
  const idx = lsGet<string[]>(LS_EXAM_SESSIONS_INDEX_KEY, []).filter((k) => k !== key);
  lsSet(LS_EXAM_SESSIONS_INDEX_KEY, idx);
  await idbDelete(STORE_EXAM_SESSIONS, key);
}

export async function getAllExamSessionSnapshots(): Promise<ExamSessionSnapshot[]> {
  const idbAll = await idbGetAll<ExamSessionSnapshot>(STORE_EXAM_SESSIONS, '');
  const idx = lsGet<string[]>(LS_EXAM_SESSIONS_INDEX_KEY, []);
  const byKey = new Map<string, ExamSessionSnapshot>();
  for (const s of idbAll) {
    if (s?.share_code) byKey.set(normalizeExamSessionKey(s.share_code), s);
  }
  for (const key of idx) {
    const lsSnap = lsGet<ExamSessionSnapshot | null>(`${LS_EXAM_SESSION_PREFIX}${key}`, null);
    if (!lsSnap) continue;
    const prev = byKey.get(key);
    if (!prev || lsSnap.updated_at_ms > prev.updated_at_ms) {
      byKey.set(key, lsSnap);
    }
  }
  return Array.from(byKey.values()).sort((a, b) => (b.updated_at_ms || 0) - (a.updated_at_ms || 0));
}

export async function appendPendingCheatLogToSession(
  shareCode: string,
  event: PendingCheatLogEvent
): Promise<void> {
  const snap = await loadExamSessionSnapshot(shareCode);
  if (!snap) return;
  const existing = Array.isArray(snap.pending_cheat_logs) ? snap.pending_cheat_logs : [];
  if (existing.some((e) => e.id === event.id)) return;
  await saveExamSessionSnapshot({
    ...snap,
    pending_cheat_logs: [...existing, event],
    dirty_sync: true,
    updated_at_ms: Date.now(),
  });
}

// ============================================================
// v5.1 Local-First — Public Exam Instant Cache (Prefetch + F5)
// ============================================================

const PUB_EXAM_CACHE_PREFIX = 'pub_exam_cache:';

export interface CachedPublicExamRecord<T = unknown> {
  key: string;
  share_code: string;
  data: T;
  cached_at_ms: number;
}

export async function saveCachedPublicExam<T = unknown>(
  shareCode: string,
  data: T
): Promise<void> {
  const code = normalizeExamSessionKey(shareCode);
  if (!code) return;
  const record: CachedPublicExamRecord<T> = {
    key: `${PUB_EXAM_CACHE_PREFIX}${code}`,
    share_code: code,
    data,
    cached_at_ms: Date.now(),
  };
  lsSet(record.key, record);
  await idbPut(STORE_META, record);
}

export async function getCachedPublicExam<T = unknown>(
  shareCode: string
): Promise<CachedPublicExamRecord<T> | null> {
  const code = normalizeExamSessionKey(shareCode);
  if (!code) return null;
  const key = `${PUB_EXAM_CACHE_PREFIX}${code}`;
  const idbHit = await idbGet<CachedPublicExamRecord<T>>(STORE_META, key);
  if (idbHit && idbHit.data) return idbHit;
  const lsHit = lsGet<CachedPublicExamRecord<T> | null>(key, null);
  return lsHit && lsHit.data ? lsHit : null;
}
