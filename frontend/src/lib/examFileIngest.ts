/**
 * Multi-File Local Exam Ingestion Pipeline.
 * Handles `.pdf` (smart per-page digital text vs scan OCR routing), `.docx` (WASM zip+xml+OMML+media),
 * `.xlsx/.csv` (lazy xlsx), `.txt/.md/.json`, and images (`.png/.jpg/.webp`) cleanly off the main thread.
 * Feeds extracted structured output into WASM `parseExamAst()` (<20ms) to produce a full Auto-Built Exam Draft.
 */

import { createId } from './id';
import { enrichQuestionsWithMediaTags } from './examMediaTags';
import {
  normalizeOcrTextSmart,
  probeDeviceHardware,
  suggestBloomLevelLocal,
} from './localAiEngine';
import {
  detectOcrLayoutRgba,
  extractDocxLocal,
  parseExamAst,
  preprocessOcrRgba,
} from './wasm';
import type {
  CognitiveLevel,
  DocxLocalMediaItem,
  ExamAstMetadata,
  ExamAstParseResult,
  ExamSection,
  Question,
  QuestionType,
  ReadingPassage,
} from '@/types';

export interface IngestSourceBlock {
  id: string;
  filename: string;
  pageLabel: string;
  startLine: number;
  endLine: number;
  text: string;
  mode: 'digital_text' | 'docx_local' | 'ocr_scan' | 'spreadsheet';
  ocrConfidence?: number;
}

export interface AutoBuiltExamDraft {
  metadata: ExamAstMetadata;
  passages: ReadingPassage[];
  questions: Question[];
  /** Pending base64/data_url WebP media extracted locally, ready for upload on Publish */
  extractedMedia: Array<{
    rel_id: string;
    filename: string;
    data_url: string;
    mime: string;
  }>;
  sourceBlocks: IngestSourceBlock[];
  combinedSourceText: string;
  warnings: string[];
  confidence: number;
  greenCount: number;
  yellowCount: number;
  sourceFilenames: string[];
  elapsedMs: number;
}

export interface IngestProgress {
  stage: 'reading' | 'pdf_routing' | 'ocr' | 'docx' | 'ast_parse' | 'done';
  percent: number;
  message: string;
  currentPage?: number;
  totalPages?: number;
}

export interface IngestOptions {
  onProgress?: (progress: IngestProgress) => void;
  signal?: AbortSignal;
  subjectHint?: string;
}

const DIGITAL_PAGE_MIN_CHARS = 40;
const CUSTOM_CODE_REGEX = /^[A-Z0-9]{6,12}$/;

/**
 * Validates custom exam share codes (6-12 uppercase alphanumeric chars, matching Backend Phase 3).
 */
export function validateCustomExamCode(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = (raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!raw.trim()) {
    return { valid: true, normalized: '' };
  }
  if (normalized.length < 6 || normalized.length > 12) {
    return {
      valid: false,
      normalized,
      error: 'Mã phòng thi tùy chỉnh phải gồm từ 6 đến 12 ký tự chữ in hoa hoặc chữ số.',
    };
  }
  if (!CUSTOM_CODE_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Mã phòng thi chỉ được chứa chữ cái A–Z và chữ số 0–9.',
    };
  }
  return { valid: true, normalized };
}

/**
 * Sanitizes questions prior to `POST /api/exams` or `PATCH /api/exams/:id` so Rust `serde`
 * receives a valid non-negative integer `correct_index: usize` (never `null`) on ALL 4 GDPT types,
 * clamped within MCQ option bounds, with client-only anchor metadata stripped cleanly.
 */
export function sanitizeQuestionsForPublish(questions: readonly Question[]): Question[] {
  return (questions || []).map((q) => {
    const qt = q.question_type || 'MCQ_SINGLE';
    const rawOpts = Array.isArray(q.options) ? q.options : [];
    const safeOpts =
      qt === 'MCQ_SINGLE'
        ? rawOpts.length >= 2
          ? rawOpts.map((o) => String(o ?? ''))
          : [...rawOpts.map((o) => String(o ?? '')), ...Array(Math.max(0, 2 - rawOpts.length)).fill('')]
        : rawOpts;

    let safeCorrectIndex =
      typeof q.correct_index === 'number' && Number.isFinite(q.correct_index) && q.correct_index >= 0
        ? Math.floor(q.correct_index)
        : 0;
    if (qt === 'MCQ_SINGLE' && safeOpts.length > 0 && safeCorrectIndex >= safeOpts.length) {
      safeCorrectIndex = 0;
    } else if (qt !== 'MCQ_SINGLE') {
      safeCorrectIndex = 0;
    }

    const cleaned: Record<string, unknown> = {
      ...q,
      options: safeOpts,
      correct_index: safeCorrectIndex,
    };
    delete cleaned.source_line;
    delete cleaned.source_snippet;
    return cleaned as unknown as Question;
  });
}

/**
 * Compresses an image Blob / data URL into lightweight WebP (<= maxDim px, quality 0.82)
 * using OffscreenCanvas or HTMLCanvasElement, falling back safely if WebP encoding is unsupported.
 */
export async function compressImageToWebp(
  input: Blob | string,
  maxDim = 1400,
  quality = 0.82
): Promise<{ dataUrl: string; mime: string }> {
  const fallbackDataUrl =
    typeof input === 'string'
      ? input
      : await new Promise<string>((resolve) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || ''));
          fr.onerror = () => resolve('');
          fr.readAsDataURL(input);
        });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { dataUrl: fallbackDataUrl, mime: 'image/png' };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = fallbackDataUrl;
    });
    const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { dataUrl: fallbackDataUrl, mime: 'image/png' };
    ctx.drawImage(img, 0, 0, w, h);

    const webp = canvas.toDataURL('image/webp', quality);
    if (webp.startsWith('data:image/webp')) {
      return { dataUrl: webp, mime: 'image/webp' };
    }
    const jpeg = canvas.toDataURL('image/jpeg', 0.86);
    return { dataUrl: jpeg, mime: 'image/jpeg' };
  } catch {
    return { dataUrl: fallbackDataUrl, mime: 'image/png' };
  }
}

// ============================================================
// Dedicated OCR Worker RPC Client (Lazy-Spawned, Cancelable)
// ============================================================

let ocrWorkerInstance: Worker | null = null;
let ocrRpcId = 1;

function getOcrWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (ocrWorkerInstance) return ocrWorkerInstance;
  try {
    ocrWorkerInstance = new Worker(new URL('../workers/ocr.worker.ts', import.meta.url), {
      type: 'module',
    });
    return ocrWorkerInstance;
  } catch {
    return null;
  }
}

async function recognizeBlobInOcrWorker(
  blob: Blob,
  pageIndex: number,
  totalPages: number,
  onProgress?: (msg: string, pct: number) => void,
  signal?: AbortSignal
): Promise<{ text: string; confidence: number }> {
  const worker = getOcrWorker();
  if (!worker) {
    return { text: '', confidence: 0 };
  }
  const id = ocrRpcId++;
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const onMsg = (ev: MessageEvent) => {
      const msg = ev.data;
      if (!msg || msg.id !== id) return;
      if (msg.type === 'progress') {
        onProgress?.(String(msg.message || ''), Number(msg.progress || 0));
      } else if (msg.type === 'result') {
        cleanup();
        resolve({ text: String(msg.text || ''), confidence: Number(msg.confidence || 0) });
      } else if (msg.type === 'error') {
        cleanup();
        reject(new Error(String(msg.error || 'Lỗi nhận diện hình ảnh.')));
      }
    };
    const onErr = () => {
      cleanup();
      reject(new Error('Không thể khởi chạy bộ nhận diện chữ cục bộ.'));
    };
    const cleanup = () => {
      worker.removeEventListener('message', onMsg);
      worker.removeEventListener('error', onErr);
      signal?.removeEventListener('abort', onAbort);
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
    worker.addEventListener('message', onMsg);
    worker.addEventListener('error', onErr);
    worker.postMessage({
      id,
      cmd: 'recognize',
      image: blob,
      lang: 'vie+eng',
      pageIndex,
      totalPages,
    });
  });
}

/**
 * Runs WASM layout analysis (2-column split + deskew + CLAHE/Sauvola adaptive threshold)
 * on a canvas and OCRs each detected column cleanly in reading order.
 */
async function preprocessAndOcrCanvas(
  canvas: HTMLCanvasElement,
  pageIndex: number,
  totalPages: number,
  onProgress?: (msg: string, pct: number) => void,
  signal?: AbortSignal
): Promise<{ text: string; confidence: number; isTwoColumn: boolean }> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { text: '', confidence: 0, isTwoColumn: false };
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);

  const layout = await detectOcrLayoutRgba(imgData.data, w, h);
  const cols =
    layout.is_two_column && layout.columns.length >= 2
      ? layout.columns
      : [{ x: 0, y: 0, width: w, height: h }];

  const colTexts: string[] = [];
  let confSum = 0;

  for (let ci = 0; ci < cols.length; ci++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const col = cols[ci];
    const cw = Math.max(1, Math.min(w - col.x, col.width));
    const ch = Math.max(1, Math.min(h - col.y, col.height));
    const colCanvas = document.createElement('canvas');
    colCanvas.width = cw;
    colCanvas.height = ch;
    const colCtx = colCanvas.getContext('2d');
    if (!colCtx) continue;
    colCtx.drawImage(canvas, col.x, col.y, cw, ch, 0, 0, cw, ch);

    const colImg = colCtx.getImageData(0, 0, cw, ch);
    const enhanced = await preprocessOcrRgba(colImg.data, cw, ch, {
      grayscale: true,
      clahe: layout.needs_enhancement,
      adaptive_threshold: true,
      denoise: true,
      deskew: Math.abs(layout.deskew_angle_deg) > 0.6,
      angle_deg: layout.deskew_angle_deg,
    });
    const outImg = new ImageData(new Uint8ClampedArray(enhanced), cw, ch);
    colCtx.putImageData(outImg, 0, 0);

    const blob = await new Promise<Blob | null>((resolve) =>
      colCanvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!blob) continue;

    const ocrRes = await recognizeBlobInOcrWorker(
      blob,
      pageIndex,
      totalPages,
      onProgress,
      signal
    );
    if (ocrRes.text) colTexts.push(ocrRes.text);
    confSum += ocrRes.confidence;
  }

  return {
    text: colTexts.join('\n\n'),
    confidence: cols.length > 0 ? Math.round(confSum / cols.length) : 0,
    isTwoColumn: Boolean(layout.is_two_column),
  };
}

// ============================================================
// Per-Format Extractors
// ============================================================

async function ingestPdfFile(
  file: File,
  opts: IngestOptions
): Promise<{ blocks: Omit<IngestSourceBlock, 'startLine' | 'endLine'>[]; warnings: string[] }> {
  const warnings: string[] = [];
  const blocks: Omit<IngestSourceBlock, 'startLine' | 'endLine'>[] = [];

  // Lazy load pdfjs-dist + local bundled worker URL (zero CDN dependency!)
  const [pdfjs, workerUrlMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrlMod.default;

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const pdf = await loadingTask.promise;
  const totalPages = pdf.numPages;

  for (let p = 1; p <= totalPages; p++) {
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    opts.onProgress?.({
      stage: 'pdf_routing',
      percent: Math.round(((p - 1) / Math.max(1, totalPages)) * 75),
      message: `Đang phân tích trang ${p}/${totalPages} (${file.name})...`,
      currentPage: p,
      totalPages,
    });

    const page = await pdf.getPage(p);
    const textContent = await page.getTextContent();

    // Reconstruct natural reading order using (y desc, x asc) coordinates
    type PositionedItem = { str: string; x: number; y: number };
    const positioned: PositionedItem[] = [];
    for (const rawItem of textContent.items) {
      if ('str' in rawItem && typeof rawItem.str === 'string') {
        const tr = rawItem.transform || [1, 0, 0, 1, 0, 0];
        positioned.push({ str: rawItem.str, x: Number(tr[4] || 0), y: Number(tr[5] || 0) });
      }
    }
    positioned.sort((a, b) => (Math.abs(b.y - a.y) > 4 ? b.y - a.y : a.x - b.x));

    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;
    for (const item of positioned) {
      if (lastY !== null && Math.abs(item.y - lastY) > 5) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = item.str;
      } else {
        currentLine += currentLine && !currentLine.endsWith(' ') && !item.str.startsWith(' ') ? ` ${item.str}` : item.str;
      }
      lastY = item.y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const digitalText = lines.join('\n').trim();
    const nonWsLen = digitalText.replace(/\s+/g, '').length;

    if (nonWsLen >= DIGITAL_PAGE_MIN_CHARS) {
      blocks.push({
        id: createId('blk'),
        filename: file.name,
        pageLabel: `Trang ${p}/${totalPages}`,
        text: digitalText,
        mode: 'digital_text',
      });
    } else if (typeof document !== 'undefined') {
      // Scanned PDF page -> render to canvas -> WASM preprocess -> OCR Worker
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        const ocrRes = await preprocessAndOcrCanvas(
          canvas,
          p,
          totalPages,
          (msg, subPct) => {
            const overall = Math.round(((p - 1 + subPct) / Math.max(1, totalPages)) * 75);
            opts.onProgress?.({
              stage: 'ocr',
              percent: overall,
              message: msg || `Đang nhận diện trang ${p}/${totalPages}...`,
              currentPage: p,
              totalPages,
            });
          },
          opts.signal
        );
        const hw = await probeDeviceHardware();
        const smartRes = await normalizeOcrTextSmart(
          ocrRes.text,
          {
            subject: opts.subjectHint || file.name,
            isTwoColumn: ocrRes.isTwoColumn,
            hardware: hw,
          },
          undefined,
          opts.signal
        );
        const cleaned = smartRes.text;
        if (cleaned) {
          blocks.push({
            id: createId('blk'),
            filename: file.name,
            pageLabel: `Trang ${p}/${totalPages} (Scan)`,
            text: cleaned,
            mode: 'ocr_scan',
            ocrConfidence: ocrRes.confidence,
          });
        } else {
          warnings.push(`Trang ${p} của "${file.name}" không đọc được chữ rõ ràng.`);
        }
      }
    } else {
      warnings.push(`Trang ${p} của "${file.name}" là trang ảnh scan.`);
    }
  }

  return { blocks, warnings };
}

async function ingestImageFile(
  file: File,
  pageIdx: number,
  totalPages: number,
  opts: IngestOptions
): Promise<{ block: Omit<IngestSourceBlock, 'startLine' | 'endLine'> | null; warnings: string[] }> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { block: null, warnings: [`Không thể xử lý ảnh "${file.name}" trong môi trường hiện tại.`] };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, img.naturalWidth);
    canvas.height = Math.max(1, img.naturalHeight);
    const ctx = canvas.getContext('2d');
    if (!ctx) return { block: null, warnings: [] };
    ctx.drawImage(img, 0, 0);

    const ocrRes = await preprocessAndOcrCanvas(
      canvas,
      pageIdx,
      totalPages,
      (msg, pct) => {
        opts.onProgress?.({
          stage: 'ocr',
          percent: Math.round(((pageIdx - 1 + pct) / Math.max(1, totalPages)) * 75),
          message: msg || `Đang nhận diện ảnh ${pageIdx}/${totalPages}...`,
          currentPage: pageIdx,
          totalPages,
        });
      },
      opts.signal
    );
    const hw = await probeDeviceHardware();
    const smartRes = await normalizeOcrTextSmart(
      ocrRes.text,
      {
        subject: opts.subjectHint || file.name,
        isTwoColumn: ocrRes.isTwoColumn,
        hardware: hw,
      },
      undefined,
      opts.signal
    );
    const cleaned = smartRes.text;
    if (!cleaned) {
      return {
        block: null,
        warnings: [`Ảnh "${file.name}" chưa đọc được nội dung câu hỏi rõ ràng.`],
      };
    }
    return {
      block: {
        id: createId('blk'),
        filename: file.name,
        pageLabel: totalPages > 1 ? `Ảnh ${pageIdx}/${totalPages}` : file.name,
        text: cleaned,
        mode: 'ocr_scan',
        ocrConfidence: ocrRes.confidence,
      },
      warnings: [],
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function ingestSpreadsheetFile(
  file: File
): Promise<{ block: Omit<IngestSourceBlock, 'startLine' | 'endLine'>; warnings: string[] }> {
  const lower = file.name.toLowerCase();
  let csvText = '';
  if (lower.endsWith('.csv')) {
    csvText = await file.text();
  } else {
    const XLSX = await import('xlsx');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheetsText: string[] = [];
    for (const name of wb.SheetNames) {
      const sheet = wb.Sheets[name];
      if (!sheet) continue;
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      if (rows.length === 0) continue;
      rows.forEach((row, idx) => {
        const stem = String(
          row.content || row.question || row['Câu hỏi'] || row['Nội dung'] || Object.values(row)[0] || ''
        ).trim();
        if (!stem) return;
        const optA = String(row.A || row.a || row['Đáp án A'] || row.option_a || '').trim();
        const optB = String(row.B || row.b || row['Đáp án B'] || row.option_b || '').trim();
        const optC = String(row.C || row.c || row['Đáp án C'] || row.option_c || '').trim();
        const optD = String(row.D || row.d || row['Đáp án D'] || row.option_d || '').trim();
        const ans = String(row.answer || row['Đáp án đúng'] || row.correct || '').trim().toUpperCase();
        const expl = String(row.explanation || row['Lời giải'] || '').trim();

        const parts = [`Câu ${idx + 1}: ${stem}`];
        if (optA) parts.push(`${ans === 'A' ? '*' : ''}A. ${optA}`);
        if (optB) parts.push(`${ans === 'B' ? '*' : ''}B. ${optB}`);
        if (optC) parts.push(`${ans === 'C' ? '*' : ''}C. ${optC}`);
        if (optD) parts.push(`${ans === 'D' ? '*' : ''}D. ${optD}`);
        if (expl) parts.push(`Lời giải: ${expl}`);
        sheetsText.push(parts.join('\n'));
      });
    }
    csvText = sheetsText.join('\n\n') || XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]);
  }

  return {
    block: {
      id: createId('blk'),
      filename: file.name,
      pageLabel: `Bảng tính (${file.name})`,
      text: csvText,
      mode: 'spreadsheet',
    },
    warnings: [],
  };
}

// ============================================================
// AST -> Frontend Question/Exam Draft Mapper
// ============================================================

function mapAstToQuestions(
  ast: ExamAstParseResult,
  mediaDataUrlByRel: Map<string, string>
): Question[] {
  const validTypes = new Set<QuestionType>([
    'MCQ_SINGLE',
    'TRUE_FALSE_GROUP',
    'SHORT_ANSWER',
    'ESSAY',
  ]);
  const validSections = new Set<ExamSection>(['PART_I', 'PART_II', 'PART_III', 'PART_IV']);

  return (ast.questions || []).map((aq) => {
    const qt: QuestionType = validTypes.has(aq.question_type as QuestionType)
      ? (aq.question_type as QuestionType)
      : 'MCQ_SINGLE';
    const sec: ExamSection = validSections.has(aq.section as ExamSection)
      ? (aq.section as ExamSection)
      : qt === 'TRUE_FALSE_GROUP'
      ? 'PART_II'
      : qt === 'SHORT_ANSWER'
      ? 'PART_III'
      : qt === 'ESSAY'
      ? 'PART_IV'
      : 'PART_I';

    const resolvedMediaUrls = (aq.media_urls || []).map((u) => mediaDataUrlByRel.get(u) || u);
    const firstImg =
      (aq.image_url && (mediaDataUrlByRel.get(aq.image_url) || aq.image_url)) ||
      resolvedMediaUrls[0] ||
      null;

    const pointsCenti =
      typeof aq.points_centi === 'number'
        ? aq.points_centi
        : typeof aq.points === 'number' && aq.points >= 0
        ? Math.round(aq.points * 100)
        : qt === 'TRUE_FALSE_GROUP'
        ? 100
        : qt === 'SHORT_ANSWER'
        ? 50
        : qt === 'ESSAY'
        ? 200
        : 25;

    const validCog = new Set<CognitiveLevel>(['REMEMBER', 'UNDERSTAND', 'APPLY', 'HIGH_APPLY']);
    const cognitiveLevel: CognitiveLevel = validCog.has(aq.cognitive_level as CognitiveLevel)
      ? (aq.cognitive_level as CognitiveLevel)
      : suggestBloomLevelLocal(aq.content, qt);

    return {
      id: aq.id || createId('q'),
      content: aq.content || '',
      options:
        qt === 'MCQ_SINGLE'
          ? aq.options && aq.options.length >= 2
            ? aq.options
            : ['', '', '', '']
          : aq.options || [],
      correct_index: typeof aq.correct_index === 'number' ? aq.correct_index : null,
      true_false_items:
        qt === 'TRUE_FALSE_GROUP'
          ? (aq.true_false_items || []).map((tf, i) => ({
              id: tf.id || String.fromCharCode(97 + i),
              content: tf.content || '',
              is_true: Boolean(tf.is_true),
            }))
          : [],
      accepted_answers: qt === 'SHORT_ANSWER' ? aq.accepted_answers || [] : [],
      numeric_tolerance: aq.numeric_tolerance ?? 0,
      sample_answer: aq.sample_answer ?? null,
      rubric_criteria:
        qt === 'ESSAY'
          ? (aq.rubric_criteria || []).map((r) => ({
              id: createId('rub'),
              description: r.description,
              max_score_centi: Math.round((r.max_score || 1) * 100),
            }))
          : [],
      allow_essay_images: qt === 'ESSAY',
      explanation: aq.explanation || '',
      topic_tag: aq.topic_tag || ast.metadata?.subject || '',
      difficulty:
        aq.difficulty === 'easy' || aq.difficulty === 'hard' ? aq.difficulty : 'medium',
      cognitive_level: cognitiveLevel,
      question_type: qt,
      section: sec,
      points_centi: pointsCenti,
      passage_id: aq.passage_id || null,
      image_url: firstImg,
      media_urls: resolvedMediaUrls,
      confidence: aq.confidence === 'yellow' ? 'yellow' : 'green',
      confidence_score: typeof aq.confidence_score === 'number' ? aq.confidence_score : 0.9,
      review_reasons: Array.isArray(aq.review_reasons) ? aq.review_reasons : [],
      // Attach source anchor fields cleanly as optional properties for Split-View jump-to-source
      ...(typeof aq.source_line === 'number' ? { source_line: aq.source_line } : {}),
      ...(aq.source_snippet ? { source_snippet: aq.source_snippet } : {}),
    } as Question & { source_line?: number; source_snippet?: string };
  });
}

/**
 * Main entry point: ingests 1 or many dropped files (.pdf, .docx, .txt, .md, .xlsx, .csv, images)
 * entirely locally in Web Workers + WASM and produces an AutoBuiltExamDraft ready for Split-View inspection.
 */
export async function ingestExamFiles(
  filesInput: File[] | FileList,
  opts: IngestOptions = {}
): Promise<AutoBuiltExamDraft> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const files = Array.from(filesInput || []);
  if (files.length === 0) {
    throw new Error('Vui lòng chọn ít nhất một tệp đề thi.');
  }

  const rawBlocks: Omit<IngestSourceBlock, 'startLine' | 'endLine'>[] = [];
  const allWarnings: string[] = [];
  const extractedMedia: AutoBuiltExamDraft['extractedMedia'] = [];
  const mediaDataUrlByRel = new Map<string, string>();
  let singleDocxJsonPayload: string | null = null;

  const imageFiles = files.filter((f) => /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name));
  let imageCounter = 0;

  for (let fi = 0; fi < files.length; fi++) {
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const file = files[fi];
    const lower = file.name.toLowerCase();

    opts.onProgress?.({
      stage: 'reading',
      percent: Math.round((fi / files.length) * 20),
      message: `Đang đọc tệp ${fi + 1}/${files.length}: ${file.name}...`,
    });

    if (lower.endsWith('.pdf')) {
      const pdfRes = await ingestPdfFile(file, opts);
      rawBlocks.push(...pdfRes.blocks);
      allWarnings.push(...pdfRes.warnings);
    } else if (lower.endsWith('.docx')) {
      opts.onProgress?.({
        stage: 'docx',
        percent: 35,
        message: `Đang trích xuất văn bản, công thức và hình ảnh từ ${file.name}...`,
      });
      const bytes = new Uint8Array(await file.arrayBuffer());
      const docxRes = await extractDocxLocal(bytes);
      allWarnings.push(...(docxRes.warnings || []));

      // Compress embedded Word media to lightweight WebP
      const compressedMedia: DocxLocalMediaItem[] = [];
      for (const m of docxRes.media || []) {
        const rawUrl = m.data_url || `data:${m.mime || 'image/png'};base64,${m.base64}`;
        const { dataUrl, mime } = await compressImageToWebp(rawUrl);
        mediaDataUrlByRel.set(m.rel_id, dataUrl);
        mediaDataUrlByRel.set(rawUrl, dataUrl);
        extractedMedia.push({
          rel_id: m.rel_id,
          filename: m.filename.replace(/\.[^.]+$/, mime === 'image/webp' ? '.webp' : '.jpg'),
          data_url: dataUrl,
          mime,
        });
        compressedMedia.push({ ...m, data_url: dataUrl, mime });
      }

      if (files.length === 1 && docxRes.elements.length > 0) {
        singleDocxJsonPayload = JSON.stringify({ ...docxRes, media: compressedMedia });
      }
      if (docxRes.plain_text.trim()) {
        rawBlocks.push({
          id: createId('blk'),
          filename: file.name,
          pageLabel: file.name,
          text: docxRes.plain_text,
          mode: 'docx_local',
        });
      }
    } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
      const sheetRes = await ingestSpreadsheetFile(file);
      rawBlocks.push(sheetRes.block);
      allWarnings.push(...sheetRes.warnings);
    } else if (/\.(png|jpe?g|webp|bmp|gif)$/i.test(lower)) {
      imageCounter += 1;
      const imgRes = await ingestImageFile(file, imageCounter, imageFiles.length, opts);
      if (imgRes.block) rawBlocks.push(imgRes.block);
      allWarnings.push(...imgRes.warnings);
    } else {
      // .txt, .md, .json or plain text
      const txt = await file.text();
      rawBlocks.push({
        id: createId('blk'),
        filename: file.name,
        pageLabel: file.name,
        text: txt,
        mode: 'digital_text',
      });
    }
  }

  // Compute exact 1-based line ranges for every source block (enables Split-View jump-to-source!)
  const sourceBlocks: IngestSourceBlock[] = [];
  const textParts: string[] = [];
  let currentLine = 1;
  for (const blk of rawBlocks) {
    const cleanText = blk.text.replace(/\r\n/g, '\n');
    const lineCount = cleanText.split('\n').length;
    sourceBlocks.push({
      ...blk,
      text: cleanText,
      startLine: currentLine,
      endLine: currentLine + lineCount - 1,
    });
    textParts.push(cleanText);
    currentLine += lineCount + 1; // +1 for blank separator line
  }
  const combinedSourceText = textParts.join('\n\n');

  opts.onProgress?.({
    stage: 'ast_parse',
    percent: 85,
    message: 'Đang dựng cấu trúc đề thi, ngữ liệu, bảng đáp án và chỉ báo độ tin cậy...',
  });

  const astInput = singleDocxJsonPayload || combinedSourceText;
  const ast = await parseExamAst(astInput);
  allWarnings.push(...(ast.warnings || []));

  const questions = enrichQuestionsWithMediaTags(mapAstToQuestions(ast, mediaDataUrlByRel));
  const passages: ReadingPassage[] = (ast.passages || []).map((p) => ({
    id: p.id,
    title: p.title,
    content: p.content,
    media_urls: (p.media_urls || []).map((u) => mediaDataUrlByRel.get(u) || u),
    question_indices: p.question_indices || [],
  }));

  const greenCount = questions.filter((q) => q.confidence !== 'yellow').length;
  const yellowCount = questions.length - greenCount;

  // Ensure structure summary reflects mapped Bloom & Part counts accurately
  const partCounts = {
    part_i: questions.filter((q) => (q.section || 'PART_I') === 'PART_I').length,
    part_ii: questions.filter((q) => q.section === 'PART_II').length,
    part_iii: questions.filter((q) => q.section === 'PART_III').length,
    part_iv: questions.filter((q) => q.section === 'PART_IV').length,
  };
  const bloomDist = {
    remember: questions.filter((q) => q.cognitive_level === 'REMEMBER').length,
    understand: questions.filter((q) => q.cognitive_level === 'UNDERSTAND').length,
    apply: questions.filter((q) => q.cognitive_level === 'APPLY').length,
    high_apply: questions.filter((q) => q.cognitive_level === 'HIGH_APPLY').length,
  };

  const fallbackTitle = files[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  const metadata: ExamAstMetadata = {
    ...ast.metadata,
    title: ast.metadata?.title?.trim() || fallbackTitle,
    structure_summary: {
      total_questions: questions.length,
      part_counts: partCounts,
      bloom_distribution: bloomDist,
      detected_topics: ast.metadata?.structure_summary?.detected_topics || [],
    },
  };

  const elapsedMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
  );

  opts.onProgress?.({
    stage: 'done',
    percent: 100,
    message: `Hoàn tất phân tích ${questions.length} câu hỏi!`,
  });

  return {
    metadata,
    passages,
    questions,
    extractedMedia,
    sourceBlocks,
    combinedSourceText,
    warnings: Array.from(new Set(allWarnings)),
    confidence:
      questions.length > 0 ? Number((greenCount / questions.length).toFixed(2)) : ast.confidence || 0,
    greenCount,
    yellowCount,
    sourceFilenames: files.map((f) => f.name),
    elapsedMs,
  };
}

/**
 * Parses pasted raw text directly into an AutoBuiltExamDraft (instant local WASM AST).
 */
export async function ingestRawExamText(
  rawText: string,
  sourceLabel = 'Văn bản dán trực tiếp'
): Promise<AutoBuiltExamDraft> {
  const file = new File([rawText], `${sourceLabel}.txt`, { type: 'text/plain;charset=utf-8' });
  return ingestExamFiles([file]);
}
