/// <reference lib="webworker" />

/**
 * Dedicated Off-Main-Thread OCR Web Worker (Tesseract.js vie+eng).
 * Keeps UI at 60FPS while emitting live per-page progress ("Đang nhận diện trang X/Y...").
 */

interface OcrRecognizeRequest {
  id: number;
  cmd: 'recognize';
  image: Blob | ArrayBuffer | string;
  lang?: string;
  pageIndex?: number;
  totalPages?: number;
  langPath?: string;
}

interface OcrTerminateRequest {
  id: number;
  cmd: 'terminate';
}

type OcrWorkerRequest = OcrRecognizeRequest | OcrTerminateRequest;

interface TesseractWorkerLike {
  recognize: (image: unknown) => Promise<{
    data: {
      text: string;
      confidence: number;
      words?: Array<{ text: string; confidence: number }>;
    };
  }>;
  terminate: () => Promise<unknown>;
}

const LOCAL_PACK_CACHE_NAME = 'metalearn-local-packs-v1';

// Intercept *.traineddata(.gz) fetches so Settings pre-downloaded OCR packs & first-run OCR
// share 100% the same Cache Storage offline cache.
if (typeof self !== 'undefined' && typeof self.fetch === 'function') {
  const nativeFetch = self.fetch.bind(self);
  self.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr =
      typeof input === 'string'
        ? input
        : input instanceof URL
        ? input.href
        : input.url;
    const trainedMatch = urlStr.match(/\/([a-z0-9_-]+\.traineddata(?:\.gz)?)(?:[?#]|$)/i);
    if (!trainedMatch || typeof caches === 'undefined' || typeof caches.open !== 'function') {
      return nativeFetch(input, init);
    }

    const filename = trainedMatch[1];
    const cacheKey = `https://local-packs.metalearn.internal/${filename}`;
    try {
      const cache = await caches.open(LOCAL_PACK_CACHE_NAME);
      const cached = await cache.match(cacheKey);
      if (cached) {
        return cached.clone();
      }
      const resp = await nativeFetch(input, init);
      if (resp.ok) {
        try {
          await cache.put(cacheKey, resp.clone());
        } catch {
          // ignore cache quota errors
        }
      }
      return resp;
    } catch {
      return nativeFetch(input, init);
    }
  };
}

let activeWorker: TesseractWorkerLike | null = null;
let activeLang = '';
let activeProgressCb: ((progress: number) => void) | null = null;

async function ensureTesseractWorker(lang: string, langPath?: string): Promise<TesseractWorkerLike> {
  if (activeWorker && activeLang === lang) {
    return activeWorker;
  }
  if (activeWorker) {
    try {
      await activeWorker.terminate();
    } catch {
      // ignore termination error
    }
    activeWorker = null;
  }

  const tesseract = await import('tesseract.js');
  const options: Record<string, unknown> = {
    logger: (m: { status?: string; progress?: number }) => {
      if (typeof m?.progress === 'number' && activeProgressCb) {
        activeProgressCb(m.progress);
      }
    },
    cacheMethod: 'write',
  };
  if (langPath) {
    options.langPath = langPath;
  }

  // Tesseract.js v5/v6/v7 createWorker(langs, oem, options)
  const worker = await (
    tesseract.createWorker as unknown as (
      langs: string,
      oem?: number,
      opts?: Record<string, unknown>
    ) => Promise<TesseractWorkerLike>
  )(lang, 1, options);

  activeWorker = worker;
  activeLang = lang;
  return worker;
}

self.onmessage = async (ev: MessageEvent<OcrWorkerRequest>) => {
  const req = ev.data;
  if (req.cmd === 'terminate') {
    if (activeWorker) {
      try {
        await activeWorker.terminate();
      } catch {
        // ignore
      }
      activeWorker = null;
      activeLang = '';
    }
    self.postMessage({ id: req.id, type: 'terminated' });
    return;
  }

  const pageIdx = req.pageIndex ?? 1;
  const totalPages = req.totalPages ?? 1;
  const lang = req.lang || 'vie+eng';

  try {
    activeProgressCb = (pct: number) => {
      const clamped = Math.max(0, Math.min(1, pct));
      self.postMessage({
        id: req.id,
        type: 'progress',
        pageIndex: pageIdx,
        totalPages,
        progress: clamped,
        message:
          totalPages > 1
            ? `Đang nhận diện trang ${pageIdx}/${totalPages} (${Math.round(clamped * 100)}%)...`
            : `Đang nhận diện nội dung ảnh (${Math.round(clamped * 100)}%)...`,
      });
    };

    const worker = await ensureTesseractWorker(lang, req.langPath);
    const input =
      req.image instanceof ArrayBuffer ? new Blob([req.image], { type: 'image/png' }) : req.image;
    const res = await worker.recognize(input);
    const text = (res?.data?.text || '').trim();
    const confidence = typeof res?.data?.confidence === 'number' ? res.data.confidence : 0;

    self.postMessage({
      id: req.id,
      type: 'result',
      text,
      confidence,
      wordsCount: res?.data?.words?.length ?? (text ? text.split(/\s+/).length : 0),
    });
  } catch (err) {
    self.postMessage({
      id: req.id,
      type: 'error',
      error: err instanceof Error ? err.message : 'Không thể nhận diện văn bản từ hình ảnh.',
    });
  } finally {
    activeProgressCb = null;
  }
};
