import type {
  ExamDraft,
  LearningPath,
  LibraryItem,
  LibraryManifestItem,
  LocalSubmissionRecord,
  QuestionFlag,
  QueuedSubmission,
} from '@/types';
import { createId } from './id';

const DB_NAME = 'metalearn_ai_local';
const DB_VERSION = 2;
const STORE_META = 'meta';
const STORE_PATHS = 'learning_paths';
const STORE_SUBMISSIONS = 'local_submissions';
const STORE_DRAFTS = 'exam_drafts';
const STORE_LIBRARY_MANIFEST = 'library_manifest';
const STORE_LIBRARY_ITEMS = 'library_items';
const STORE_SUBMISSION_QUEUE = 'submission_queue';
const STORE_QUESTION_FLAGS = 'question_flags';
const GUEST_ID_KEY = 'metalearn_guest_session_id';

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
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function lsSet(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage quota ignored
  }
}

function lsRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function getGuestSessionId(): string {
  try {
    let existing = localStorage.getItem(GUEST_ID_KEY);
    if (!existing) {
      existing = createId('guest');
      localStorage.setItem(GUEST_ID_KEY, existing);
    }
    return existing;
  } catch {
    return createId('guest');
  }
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
    guest_session_id: path.guest_session_id || getGuestSessionId(),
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

export async function clearGuestLocalStores(): Promise<void> {
  await idbClear(STORE_PATHS);
  await idbClear(STORE_SUBMISSIONS);
  lsRemove('ml_local_paths');
  lsRemove('ml_local_submissions');
}

// Exam Drafts (survives F5 and network drops)
export async function saveExamDraft(draft: ExamDraft): Promise<void> {
  const enriched: ExamDraft = { ...draft, updated_at: Date.now() };
  lsSet(`exam_draft_${draft.share_code}`, enriched);
  await idbPut(STORE_DRAFTS, enriched);
}

export async function loadExamDraft(shareCode: string): Promise<ExamDraft | null> {
  const lsDraft = lsGet<ExamDraft | null>(`exam_draft_${shareCode}`, null);
  const db = await openDb();
  if (!db) return lsDraft;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DRAFTS, 'readonly');
      const req = tx.objectStore(STORE_DRAFTS).get(shareCode);
      req.onsuccess = () => {
        const idbDraft = (req.result as ExamDraft) || null;
        if (!idbDraft) return resolve(lsDraft);
        if (!lsDraft) return resolve(idbDraft);
        resolve(idbDraft.updated_at >= lsDraft.updated_at ? idbDraft : lsDraft);
      };
      req.onerror = () => resolve(lsDraft);
    } catch {
      resolve(lsDraft);
    }
  });
}

export async function deleteExamDraft(shareCode: string): Promise<void> {
  lsRemove(`exam_draft_${shareCode}`);
  await idbDelete(STORE_DRAFTS, shareCode);
}

export async function getGuestItemCount(): Promise<{ paths: number; submissions: number }> {
  const [paths, submissions] = await Promise.all([getLocalLearningPaths(), getLocalSubmissions()]);
  return { paths: paths.length, submissions: submissions.length };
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
