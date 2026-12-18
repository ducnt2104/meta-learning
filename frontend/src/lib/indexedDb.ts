import type { ExamDraft, LearningPath, LocalSubmissionRecord } from '@/types';
import { createId } from './id';

const DB_NAME = 'metalearn_ai_local';
const DB_VERSION = 1;
const STORE_META = 'meta';
const STORE_PATHS = 'learning_paths';
const STORE_SUBMISSIONS = 'local_submissions';
const STORE_DRAFTS = 'exam_drafts';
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
