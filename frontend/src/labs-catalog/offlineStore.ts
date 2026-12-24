import type { LabCatalogItem, LabManifestEntry, LabSubjectId } from './types';

const DB_NAME = 'metalearn_labs_v3';
const DB_VERSION = 1;
const STORE_SAVED = 'saved_labs';
const STORE_PROGRESS = 'lab_progress';
const STORE_CATALOG_CACHE = 'subject_cache';

const LS_SAVED_KEY = 'ml_labs_v3_saved_ids';
const LS_PROGRESS_KEY = 'ml_labs_v3_progress';

export interface LocalLabProgress {
  labId: string;
  completedStepIds: string[];
  quizPassed: boolean;
  quizScore: number;
  updatedAtMs: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openLabsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SAVED)) {
          db.createObjectStore(STORE_SAVED, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_PROGRESS)) {
          db.createObjectStore(STORE_PROGRESS, { keyPath: 'labId' });
        }
        if (!db.objectStoreNames.contains(STORE_CATALOG_CACHE)) {
          db.createObjectStore(STORE_CATALOG_CACHE, { keyPath: 'subject' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function readLsSet(key: string): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeLs(key: string, value: unknown): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // storage quota ignored
  }
}

export async function cacheSubjectCatalogOffline(
  subject: LabSubjectId,
  items: LabCatalogItem[],
): Promise<void> {
  const db = await openLabsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_CATALOG_CACHE, 'readwrite');
      tx.objectStore(STORE_CATALOG_CACHE).put({
        subject,
        items,
        cachedAtMs: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getCachedSubjectCatalog(subject: LabSubjectId): Promise<LabCatalogItem[] | null> {
  const db = await openLabsDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_CATALOG_CACHE, 'readonly');
      const req = tx.objectStore(STORE_CATALOG_CACHE).get(subject);
      req.onsuccess = () => {
        const rec = req.result as { items?: LabCatalogItem[] } | undefined;
        resolve(Array.isArray(rec?.items) ? rec.items : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLabOffline(item: LabCatalogItem): Promise<void> {
  const currentIds = new Set(readLsSet(LS_SAVED_KEY));
  currentIds.add(item.id);
  writeLs(LS_SAVED_KEY, [...currentIds]);

  const db = await openLabsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SAVED, 'readwrite');
      tx.objectStore(STORE_SAVED).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function removeSavedLabOffline(labId: string): Promise<void> {
  const currentIds = readLsSet(LS_SAVED_KEY).filter((id) => id !== labId);
  writeLs(LS_SAVED_KEY, currentIds);

  const db = await openLabsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SAVED, 'readwrite');
      tx.objectStore(STORE_SAVED).delete(labId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getSavedLabIds(): Promise<Set<string>> {
  const ids = new Set<string>(readLsSet(LS_SAVED_KEY));
  const db = await openLabsDb();
  if (!db) return ids;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SAVED, 'readonly');
      const req = tx.objectStore(STORE_SAVED).getAllKeys();
      req.onsuccess = () => {
        for (const k of req.result || []) {
          if (typeof k === 'string') ids.add(k);
        }
        resolve(ids);
      };
      req.onerror = () => resolve(ids);
    } catch {
      resolve(ids);
    }
  });
}

export async function getSavedLabById(labId: string): Promise<LabCatalogItem | null> {
  const db = await openLabsDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SAVED, 'readonly');
      const req = tx.objectStore(STORE_SAVED).get(labId);
      req.onsuccess = () => resolve((req.result as LabCatalogItem) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getLabProgress(labId: string): Promise<LocalLabProgress | null> {
  const db = await openLabsDb();
  if (db) {
    const rec = await new Promise<LocalLabProgress | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_PROGRESS, 'readonly');
        const req = tx.objectStore(STORE_PROGRESS).get(labId);
        req.onsuccess = () => resolve((req.result as LocalLabProgress) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (rec) return rec;
  }
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LS_PROGRESS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, LocalLabProgress>) : {};
    return map[labId] || null;
  } catch {
    return null;
  }
}

export async function saveLabProgress(progress: LocalLabProgress): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LS_PROGRESS_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, LocalLabProgress>) : {};
      map[progress.labId] = progress;
      localStorage.setItem(LS_PROGRESS_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }

  const db = await openLabsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_PROGRESS, 'readwrite');
      tx.objectStore(STORE_PROGRESS).put(progress);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getAllCompletedLabIds(): Promise<Set<string>> {
  const out = new Set<string>();
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LS_PROGRESS_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, LocalLabProgress>) : {};
      for (const rec of Object.values(map)) {
        if (rec?.quizPassed) out.add(rec.labId);
      }
    }
  } catch {
    // ignore
  }
  const db = await openLabsDb();
  if (!db) return out;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PROGRESS, 'readonly');
      const req = tx.objectStore(STORE_PROGRESS).getAll();
      req.onsuccess = () => {
        for (const rec of (req.result as LocalLabProgress[]) || []) {
          if (rec?.quizPassed) out.add(rec.labId);
        }
        resolve(out);
      };
      req.onerror = () => resolve(out);
    } catch {
      resolve(out);
    }
  });
}

export function normalizeLabSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/vat\s*ly/g, 'vat li')
    .replace(/dia\s*ly/g, 'dia li')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function localFuzzyFilterLabs(
  entries: LabManifestEntry[],
  query: string,
  filters: {
    subject?: LabSubjectId | 'all';
    grade?: number | 'all';
    engine_type?: string;
    difficulty?: string;
    offlineOnly?: boolean;
    savedIds?: Set<string>;
  },
): LabManifestEntry[] {
  const normQ = normalizeLabSearchText(query);
  const tokens = normQ ? normQ.split(' ').filter(Boolean) : [];

  const scored: Array<{ entry: LabManifestEntry; score: number }> = [];
  for (const entry of entries) {
    if (filters.subject && filters.subject !== 'all' && entry.subject !== filters.subject) continue;
    if (filters.grade && filters.grade !== 'all' && entry.grade !== filters.grade) continue;
    if (filters.engine_type && filters.engine_type !== 'all' && entry.engine_type !== filters.engine_type) {
      continue;
    }
    if (filters.difficulty && filters.difficulty !== 'all' && entry.difficulty !== filters.difficulty) {
      continue;
    }
    if (filters.offlineOnly && (!filters.savedIds || !filters.savedIds.has(entry.id))) continue;

    if (tokens.length === 0) {
      scored.push({ entry, score: 1 });
      continue;
    }

    const hayTitle = normalizeLabSearchText(entry.title);
    const hayBody = normalizeLabSearchText(
      `${entry.chapter} ${entry.summary} ${entry.tags.join(' ')} ${entry.scene}`,
    );
    let score = 0;
    let allHit = true;
    for (const tk of tokens) {
      if (hayTitle.includes(tk)) score += 4;
      else if (hayBody.includes(tk)) score += 2;
      else {
        allHit = false;
        break;
      }
    }
    if (allHit && score > 0) {
      if (hayTitle.startsWith(normQ)) score += 5;
      scored.push({ entry, score });
    }
  }

  if (tokens.length > 0) {
    scored.sort((a, b) => b.score - a.score);
  }
  return scored.map((s) => s.entry);
}
