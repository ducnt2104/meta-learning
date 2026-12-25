import {
  LAB_SUBJECTS,
  toManifestEntry,
  type LabCatalogItem,
  type LabManifestEntry,
  type LabSubjectId,
} from './types';
import { cacheSubjectCatalogOffline, getCachedSubjectCatalog, getSavedLabById } from './offlineStore';
import { buildLabsWasmSearchIndex } from './wasmBridge';
import { searchIndexBuild } from '@/lib/wasm';

const SUBJECT_CACHE = new Map<LabSubjectId, LabCatalogItem[]>();
const SUBJECT_INFLIGHT = new Map<LabSubjectId, Promise<LabCatalogItem[]>>();
const ITEM_CACHE = new Map<string, LabCatalogItem>();
let allLoadedPromise: Promise<LabCatalogItem[]> | null = null;
let wasmIndexBuilt = false;

/** Static approximate subject counts (exact count refreshed once each subject chunk loads). */
export const SUBJECT_DEFAULT_COUNTS: Record<LabSubjectId, number> = {
  toan: 50,
  vat_li: 50,
  hoa_hoc: 50,
  sinh_hoc: 50,
  tin_hoc: 50,
  lich_su: 50,
  dia_li: 50,
  ngu_van: 50,
  tieng_anh: 50,
};

/**
 * Dynamic per-subject code-splitting loader with IndexedDB Stale-While-Revalidate cache.
 */
export async function loadSubjectCatalog(subject: LabSubjectId): Promise<LabCatalogItem[]> {
  const hit = SUBJECT_CACHE.get(subject);
  if (hit) return hit;

  const pending = SUBJECT_INFLIGHT.get(subject);
  if (pending) return pending;

  const task = (async () => {
    let loaded: LabCatalogItem[] = [];
    try {
      switch (subject) {
        case 'toan': {
          const mod = await import('./toan');
          loaded = mod.TOAN_LABS;
          break;
        }
        case 'vat_li': {
          const mod = await import('./vatLi');
          loaded = mod.VAT_LI_LABS;
          break;
        }
        case 'hoa_hoc': {
          const mod = await import('./hoaHoc');
          loaded = mod.HOA_HOC_LABS;
          break;
        }
        case 'sinh_hoc': {
          const mod = await import('./sinhHoc');
          loaded = mod.SINH_HOC_LABS;
          break;
        }
        case 'tin_hoc': {
          const mod = await import('./tinHoc');
          loaded = mod.TIN_HOC_LABS;
          break;
        }
        case 'lich_su': {
          const mod = await import('./lichSu');
          loaded = mod.LICH_SU_LABS;
          break;
        }
        case 'dia_li': {
          const mod = await import('./diaLi');
          loaded = mod.DIA_LI_LABS;
          break;
        }
        case 'ngu_van': {
          const mod = await import('./nguVan');
          loaded = mod.NGU_VAN_LABS;
          break;
        }
        case 'tieng_anh': {
          const mod = await import('./tiengAnh');
          loaded = mod.TIENG_ANH_LABS;
          break;
        }
      }
    } catch {
      const offline = await getCachedSubjectCatalog(subject);
      if (offline) loaded = offline;
    }

    SUBJECT_CACHE.set(subject, loaded);
    for (const item of loaded) {
      ITEM_CACHE.set(item.id, item);
    }
    void cacheSubjectCatalogOffline(subject, loaded);
    SUBJECT_INFLIGHT.delete(subject);
    return loaded;
  })();

  SUBJECT_INFLIGHT.set(subject, task);
  return task;
}

/**
 * Loads ONLY a single subject's lightweight manifest entries (zero eager download of other 8 chunks!).
 */
export async function loadSubjectManifest(subject: LabSubjectId): Promise<LabManifestEntry[]> {
  const items = await loadSubjectCatalog(subject);
  return items.map(toManifestEntry);
}

/**
 * Loads a subset of subjects lazily (e.g. first 2 core subjects on initial `/library` visit,
 * then additional subjects on demand when paginating or searching across "Tất cả môn").
 */
export async function loadSubjectsManifest(
  subjects: readonly LabSubjectId[]
): Promise<LabManifestEntry[]> {
  const chunks = await Promise.all(subjects.map((s) => loadSubjectCatalog(s)));
  return chunks.flat().map(toManifestEntry);
}

export function getLoadedSubjects(): LabSubjectId[] {
  return [...SUBJECT_CACHE.keys()];
}

export function getLoadedManifestEntries(): LabManifestEntry[] {
  const out: LabManifestEntry[] = [];
  for (const s of LAB_SUBJECTS) {
    const items = SUBJECT_CACHE.get(s.id);
    if (items) {
      for (const it of items) {
        out.push(toManifestEntry(it));
      }
    }
  }
  return out;
}

export async function loadAllLabsCatalog(): Promise<LabCatalogItem[]> {
  if (allLoadedPromise) return allLoadedPromise;
  allLoadedPromise = (async () => {
    const chunks = await Promise.all(LAB_SUBJECTS.map((s) => loadSubjectCatalog(s.id)));
    const flat = chunks.flat();
    if (!wasmIndexBuilt && flat.length > 0) {
      const searchDocs = flat.map((item) => ({
        id: item.id,
        title: item.title,
        description: `${item.chapter} ${item.summary}`,
        subject: item.subject,
        grade: String(item.grade),
        engine_type: item.engine_type,
        difficulty: item.difficulty,
        tags: item.tags,
      }));
      const [mainBuilt] = await Promise.all([
        buildLabsWasmSearchIndex(searchDocs),
        searchIndexBuild('labs_v3', searchDocs).catch(() => null),
      ]);
      wasmIndexBuilt = mainBuilt;
    }
    return flat;
  })();
  return allLoadedPromise;
}

export async function loadLabsManifest(): Promise<LabManifestEntry[]> {
  const all = await loadAllLabsCatalog();
  return all.map(toManifestEntry);
}

/**
 * Infers subject chunk from canonical lab ID prefix (`toan-*`, `vat_li-*`, `vl-*`, etc.)
 * to avoid downloading all 9 chunks on a deep link like `/library?lab=toan-12-...`.
 */
export function inferSubjectFromLabId(labId: string): LabSubjectId | undefined {
  const lower = labId.trim().toLowerCase();
  const prefixes: Array<[string, LabSubjectId]> = [
    ['toan', 'toan'],
    ['math', 'toan'],
    ['vat_li', 'vat_li'],
    ['vatli', 'vat_li'],
    ['vat-li', 'vat_li'],
    ['phys', 'vat_li'],
    ['hoa_hoc', 'hoa_hoc'],
    ['hoahoc', 'hoa_hoc'],
    ['hoa-hoc', 'hoa_hoc'],
    ['chem', 'hoa_hoc'],
    ['sinh_hoc', 'sinh_hoc'],
    ['sinhhoc', 'sinh_hoc'],
    ['sinh-hoc', 'sinh_hoc'],
    ['bio', 'sinh_hoc'],
    ['tin_hoc', 'tin_hoc'],
    ['tinhoc', 'tin_hoc'],
    ['tin-hoc', 'tin_hoc'],
    ['cs_', 'tin_hoc'],
    ['lich_su', 'lich_su'],
    ['lichsu', 'lich_su'],
    ['lich-su', 'lich_su'],
    ['hist', 'lich_su'],
    ['dia_li', 'dia_li'],
    ['diali', 'dia_li'],
    ['dia-li', 'dia_li'],
    ['geo', 'dia_li'],
    ['ngu_van', 'ngu_van'],
    ['nguvan', 'ngu_van'],
    ['ngu-van', 'ngu_van'],
    ['lit', 'ngu_van'],
    ['tieng_anh', 'tieng_anh'],
    ['tienganh', 'tieng_anh'],
    ['tieng-anh', 'tieng_anh'],
    ['lang', 'tieng_anh'],
  ];
  for (const [pref, subj] of prefixes) {
    if (lower.startsWith(pref)) return subj;
  }
  return undefined;
}

export async function loadLabById(labId: string, subjectHint?: LabSubjectId): Promise<LabCatalogItem | null> {
  const direct = ITEM_CACHE.get(labId);
  if (direct) return direct;

  const targetSubject = subjectHint ?? inferSubjectFromLabId(labId);
  if (targetSubject) {
    const list = await loadSubjectCatalog(targetSubject);
    const hit = list.find((i) => i.id === labId);
    if (hit) return hit;
  }

  const saved = await getSavedLabById(labId);
  if (saved) {
    ITEM_CACHE.set(saved.id, saved);
    return saved;
  }

  const all = await loadAllLabsCatalog();
  return all.find((i) => i.id === labId) ?? null;
}

export function getSubjectCountsFromManifest(
  entries: LabManifestEntry[],
): Record<LabSubjectId, number> {
  const counts: Record<LabSubjectId, number> = {
    toan: 0,
    vat_li: 0,
    hoa_hoc: 0,
    sinh_hoc: 0,
    tin_hoc: 0,
    lich_su: 0,
    dia_li: 0,
    ngu_van: 0,
    tieng_anh: 0,
  };
  for (const e of entries) {
    if (e.subject in counts) counts[e.subject] += 1;
  }
  return counts;
}
