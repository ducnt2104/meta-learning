/**
 * Local Asset Cache Manager (Cache Storage + OPFS + metadata persistence).
 * Stores downloadable OCR language packs (`vie+eng`) and offline study helper dictionaries
 * so subsequent OCR & local parsing runs work offline without re-downloading.
 */

export const LOCAL_PACK_CACHE_NAME = 'metalearn-local-packs-v1';
const META_STORAGE_KEY = 'ml_local_packs_meta_v1';
const OPFS_DIR_NAME = 'metalearn-local-packs';

export type LocalPackId = 'ocr_vie_eng' | 'offline_study_pack';

export interface LocalPackAssetSpec {
  key: string;
  url: string;
  approxBytes: number;
}

export interface LocalPackDefinition {
  id: LocalPackId;
  title: string;
  description: string;
  approxSizeLabel: string;
  approxBytes: number;
  version: string;
  assets: LocalPackAssetSpec[];
}

export interface InstalledPackMeta {
  id: LocalPackId;
  version: string;
  sizeBytes: number;
  installedAtMs: number;
  assetKeys: string[];
}

export interface PackDownloadProgress {
  packId: LocalPackId;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  stage: string;
}

export interface LocalStorageSummary {
  usedBytes: number;
  quotaBytes: number;
  packsBytes: number;
  installedPacks: Record<LocalPackId, InstalledPackMeta | null>;
}

// Lightweight fast traineddata sources (tessdata_fast, cached in Cache Storage on first fetch)
export const LOCAL_PACK_CATALOG: readonly LocalPackDefinition[] = [
  {
    id: 'ocr_vie_eng',
    title: 'Gói nhận diện chữ Việt & Anh (OCR)',
    description:
      'Lưu sẵn bộ từ điển nhận diện ảnh chụp đề thi & PDF scan trên máy để tách câu hỏi nhanh và dùng khi không có mạng.',
    approxSizeLabel: '~5.6 MB',
    approxBytes: 5_600_000,
    version: '4.1.0-fast',
    assets: [
      {
        key: 'vie.traineddata.gz',
        url: 'https://tessdata.projectnaptha.com/4.0.0_fast/vie.traineddata.gz',
        approxBytes: 1_500_000,
      },
      {
        key: 'eng.traineddata.gz',
        url: 'https://tessdata.projectnaptha.com/4.0.0_fast/eng.traineddata.gz',
        approxBytes: 4_100_000,
      },
    ],
  },
  {
    id: 'offline_study_pack',
    title: 'Gói chuẩn hóa công thức & phân loại kiến thức cục bộ',
    description:
      'Bộ quy tắc chuẩn hóa công thức Toán/Hóa, phân loại mức độ tư duy (NB/TH/VD/VDC) và tóm tắt học liệu ngay trên thiết bị.',
    approxSizeLabel: '~0.2 MB',
    approxBytes: 200_000,
    version: '5.0.0',
    assets: [],
  },
];

// In-memory fallback for environments without Cache Storage (e.g. Node/Vitest)
const memoryPackStore = new Map<string, Uint8Array>();
let memoryMeta: Partial<Record<LocalPackId, InstalledPackMeta>> = {};

function readMetaMap(): Partial<Record<LocalPackId, InstalledPackMeta>> {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(META_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Partial<Record<LocalPackId, InstalledPackMeta>>;
    }
  } catch {
    // ignore storage errors
  }
  return { ...memoryMeta };
}

function writeMetaMap(next: Partial<Record<LocalPackId, InstalledPackMeta>>): void {
  memoryMeta = { ...next };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(META_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota
  }
}

async function openPackCache(): Promise<Cache | null> {
  try {
    if (typeof caches !== 'undefined' && typeof caches.open === 'function') {
      return await caches.open(LOCAL_PACK_CACHE_NAME);
    }
  } catch {
    // Cache Storage unavailable
  }
  return null;
}

async function writeOpfsFile(filename: string, data: Uint8Array): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return;
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
    const fh = await dir.getFileHandle(filename, { create: true });
    if (typeof fh.createWritable === 'function') {
      const writable = await fh.createWritable();
      await writable.write(new Blob([new Uint8Array(data)]));
      await writable.close();
    }
  } catch {
    // OPFS optional
  }
}

async function clearOpfsPacks(): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return;
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(OPFS_DIR_NAME, { recursive: true });
  } catch {
    // OPFS directory may not exist
  }
}

export function getInstalledPackMeta(packId: LocalPackId): InstalledPackMeta | null {
  const map = readMetaMap();
  return map[packId] || null;
}

export async function getLocalStorageSummary(): Promise<LocalStorageSummary> {
  const metaMap = readMetaMap();
  const installedPacks: Record<LocalPackId, InstalledPackMeta | null> = {
    ocr_vie_eng: metaMap.ocr_vie_eng || null,
    offline_study_pack: metaMap.offline_study_pack || null,
  };
  const packsBytes = Object.values(installedPacks).reduce(
    (sum, item) => sum + (item?.sizeBytes || 0),
    0
  );

  let usedBytes = packsBytes;
  let quotaBytes = 0;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') usedBytes = Math.max(packsBytes, est.usage);
      if (typeof est.quota === 'number') quotaBytes = est.quota;
    }
  } catch {
    // estimate optional
  }

  return { usedBytes, quotaBytes, packsBytes, installedPacks };
}

async function fetchWithProgress(
  url: string,
  onChunk: (deltaBytes: number, totalBytes: number) => void,
  signal?: AbortSignal
): Promise<Uint8Array> {
  const res = await fetch(url, { signal, mode: 'cors' });
  if (!res.ok) {
    throw new Error('Không thể tải gói dữ liệu lúc này. Vui lòng kiểm tra kết nối mạng.');
  }
  const contentLen = Number(res.headers.get('content-length') || 0);
  if (!res.body) {
    const ab = await res.arrayBuffer();
    const bytes = new Uint8Array(ab);
    onChunk(bytes.byteLength, contentLen || bytes.byteLength);
    return bytes;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      onChunk(value.byteLength, contentLen);
    }
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const ch of chunks) {
    merged.set(ch, offset);
    offset += ch.byteLength;
  }
  return merged;
}

/**
 * Downloads (with streaming progress) and persists a local pack into Cache Storage & OPFS.
 */
export async function downloadLocalPack(
  packId: LocalPackId,
  onProgress?: (progress: PackDownloadProgress) => void,
  signal?: AbortSignal
): Promise<InstalledPackMeta> {
  const def = LOCAL_PACK_CATALOG.find((p) => p.id === packId);
  if (!def) {
    throw new Error('Không tìm thấy gói dữ liệu được yêu cầu.');
  }

  // Built-in lightweight deterministic rules pack (instant local installation)
  if (def.assets.length === 0) {
    onProgress?.({
      packId,
      loadedBytes: def.approxBytes,
      totalBytes: def.approxBytes,
      percent: 100,
      stage: 'Đã sẵn sàng trên thiết bị',
    });
    const meta: InstalledPackMeta = {
      id: packId,
      version: def.version,
      sizeBytes: def.approxBytes,
      installedAtMs: Date.now(),
      assetKeys: ['rules_v5.json'],
    };
    const all = readMetaMap();
    all[packId] = meta;
    writeMetaMap(all);
    return meta;
  }

  const cache = await openPackCache();
  let totalExpected = def.assets.reduce((s, a) => s + a.approxBytes, 0);
  let totalLoaded = 0;
  const storedKeys: string[] = [];

  for (let i = 0; i < def.assets.length; i++) {
    const asset = def.assets[i];
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const cacheUrl = `https://local-packs.metalearn.internal/${asset.key}`;

    // Skip network if already cached
    const existing = cache ? await cache.match(cacheUrl) : undefined;
    if (existing) {
      const ab = await existing.arrayBuffer();
      totalLoaded += ab.byteLength;
      storedKeys.push(asset.key);
      onProgress?.({
        packId,
        loadedBytes: totalLoaded,
        totalBytes: Math.max(totalExpected, totalLoaded),
        percent: Math.min(99, Math.round((totalLoaded / Math.max(1, totalExpected)) * 100)),
        stage: `Đã có sẵn tệp ${i + 1}/${def.assets.length}`,
      });
      continue;
    }

    let assetServerTotal = 0;
    const bytes = await fetchWithProgress(
      asset.url,
      (delta, serverTotal) => {
        if (serverTotal > 0 && assetServerTotal === 0) {
          assetServerTotal = serverTotal;
          totalExpected = totalExpected - asset.approxBytes + serverTotal;
        }
        totalLoaded += delta;
        const denom = Math.max(totalExpected, totalLoaded, 1);
        onProgress?.({
          packId,
          loadedBytes: totalLoaded,
          totalBytes: denom,
          percent: Math.min(99, Math.round((totalLoaded / denom) * 100)),
          stage: `Đang tải gói dữ liệu (${i + 1}/${def.assets.length})...`,
        });
      },
      signal
    );

    if (cache) {
      await cache.put(
        cacheUrl,
        new Response(new Blob([new Uint8Array(bytes)]), {
          headers: { 'Content-Type': 'application/gzip' },
        })
      );
    } else {
      memoryPackStore.set(asset.key, bytes);
    }
    await writeOpfsFile(asset.key, bytes);
    storedKeys.push(asset.key);
  }

  const meta: InstalledPackMeta = {
    id: packId,
    version: def.version,
    sizeBytes: totalLoaded,
    installedAtMs: Date.now(),
    assetKeys: storedKeys,
  };
  const all = readMetaMap();
  all[packId] = meta;
  writeMetaMap(all);

  onProgress?.({
    packId,
    loadedBytes: totalLoaded,
    totalBytes: totalLoaded,
    percent: 100,
    stage: 'Hoàn tất lưu trên thiết bị',
  });
  return meta;
}

/**
 * Retrieves a cached OCR traineddata blob URL if already downloaded locally.
 */
export async function getCachedAssetBytes(key: string): Promise<Uint8Array | null> {
  const cache = await openPackCache();
  if (cache) {
    const hit = await cache.match(`https://local-packs.metalearn.internal/${key}`);
    if (hit) {
      const ab = await hit.arrayBuffer();
      return new Uint8Array(ab);
    }
  }
  return memoryPackStore.get(key) || null;
}

/**
 * Deletes all downloaded local packs from Cache Storage, OPFS, memory fallback, and metadata.
 */
export async function clearAllLocalPacks(): Promise<void> {
  memoryPackStore.clear();
  writeMetaMap({});
  try {
    if (typeof caches !== 'undefined' && typeof caches.delete === 'function') {
      await caches.delete(LOCAL_PACK_CACHE_NAME);
    }
  } catch {
    // ignore
  }
  await clearOpfsPacks();
}

export function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
