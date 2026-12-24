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
const ITEM_CACHE = new Map<string, LabCatalogItem>();
let allLoadedPromise: Promise<LabCatalogItem[]> | null = null;
let wasmIndexBuilt = false;

/**
 * Dynamic per-subject code-splitting loader with IndexedDB Stale-While-Revalidate cache.
 */
export async function loadSubjectCatalog(subject: LabSubjectId): Promise<LabCatalogItem[]> {
  const hit = SUBJECT_CACHE.get(subject);
  if (hit) return hit;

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
  return loaded;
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

export async function loadLabById(labId: string, subjectHint?: LabSubjectId): Promise<LabCatalogItem | null> {
  const direct = ITEM_CACHE.get(labId);
  if (direct) return direct;

  if (subjectHint) {
    const list = await loadSubjectCatalog(subjectHint);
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
