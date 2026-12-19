import type {
  Difficulty,
  ExamAnalytics,
  FuzzySearchResult,
  JsonCompressResult,
  NormalizeKeywordsResult,
  Question,
  ScoreLibraryMatchResult,
  SubmissionResult,
  TimingAnalysisResult,
  UserRole,
  WasmCompressResult,
  WasmCsvUserRow,
  WasmCsvUsersResult,
  WasmGuessFlag,
  WasmParseResult,
  WasmScoreDraftResult,
} from '@/types';
import { createId } from './id';

interface RawWasmModule {
  default?: () => Promise<unknown>;
  parse_exam_text?: (raw: string) => string;
  score_draft?: (answersJson: string, questionsJson: string) => string;
  compute_exam_analytics?: (submissionsJson: string, questionsJson: string) => string;
  compress_text?: (input: string) => string;
  extract_csv_users?: (csv: string) => string;
  detect_guesses?: (timingsJson: string, questionsJson: string, answersJson: string) => string;
  fuzzy_search_library?: (
    itemsJson: string,
    query: string,
    subjectFilter: string,
    gradeFilter: string
  ) => string;
  compress_json_payload?: (jsonStr: string) => string;
  analyze_timing_local?: (timingsJson: string, totalQuestions: number) => string;
  normalize_vn_keywords?: (text: string) => string;
  score_library_match?: (query: string, candidateJson: string) => string;
}

const wasmModules = import.meta.glob<RawWasmModule>('../wasm-pkg/wasm_core.js');

let cachedWasm: RawWasmModule | null = null;
let engineMode: 'wasm' | 'js' = 'js';
let initPromise: Promise<'wasm' | 'js'> | null = null;
const listeners = new Set<(mode: 'wasm' | 'js') => void>();

// Web Worker RPC bridge (keeps main thread 60fps!)
let workerInstance: Worker | null = null;
let workerFailed = false;
let nextRpcId = 1;
const pendingRpcs = new Map<
  number,
  { resolve: (val: unknown) => void; reject: (err: Error) => void }
>();

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (workerInstance) return workerInstance;
  try {
    const w = new Worker(new URL('../workers/wasm.worker.ts', import.meta.url), {
      type: 'module',
    });
    w.onmessage = (ev: MessageEvent<{ id: number; ok: boolean; mode?: 'wasm' | 'js'; data?: unknown; error?: string }>) => {
      const { id, ok, mode, data, error } = ev.data;
      if (mode) setMode(mode);
      const entry = pendingRpcs.get(id);
      if (!entry) return;
      pendingRpcs.delete(id);
      if (ok) entry.resolve(data);
      else entry.reject(new Error(error || 'WORKER_RPC_FAILED'));
    };
    w.onerror = () => {
      workerFailed = true;
      workerInstance = null;
      pendingRpcs.forEach((p) => p.reject(new Error('WORKER_CRASHED')));
      pendingRpcs.clear();
    };
    workerInstance = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

async function callWorker<T>(fn: string, args: unknown[]): Promise<T | null> {
  const w = getWorker();
  if (!w) return null;
  const id = nextRpcId++;
  return new Promise<T | null>((resolve) => {
    const timer = setTimeout(() => {
      pendingRpcs.delete(id);
      resolve(null);
    }, 10000);
    pendingRpcs.set(id, {
      resolve: (val) => {
        clearTimeout(timer);
        resolve(val as T);
      },
      reject: () => {
        clearTimeout(timer);
        resolve(null);
      },
    });
    w.postMessage({ id, fn, args });
  });
}

export function getEngineMode(): 'wasm' | 'js' {
  return engineMode;
}

export function subscribeEngineMode(cb: (mode: 'wasm' | 'js') => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function setMode(mode: 'wasm' | 'js'): void {
  if (engineMode !== mode) {
    engineMode = mode;
    listeners.forEach((fn) => fn(mode));
  }
}

export async function initWasm(): Promise<'wasm' | 'js'> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const workerRes = await callWorker<{ mode: 'wasm' | 'js' }>('__init__', []);
    if (workerRes?.mode === 'wasm') {
      setMode('wasm');
      return 'wasm';
    }
    const loader = wasmModules['../wasm-pkg/wasm_core.js'];
    if (!loader) {
      setMode('js');
      return 'js';
    }
    try {
      const mod = await loader();
      if (typeof mod.default === 'function') {
        await mod.default();
      }
      if (typeof mod.parse_exam_text === 'function') {
        cachedWasm = mod;
        setMode('wasm');
        return 'wasm';
      }
    } catch (err) {
      console.warn('[MetaLearn WASM] Falling back to JS engine:', err);
    }
    setMode('js');
    return 'js';
  })();
  return initPromise;
}

// ============================================================
// TypeScript Fallback Implementations (exact same contract)
// ============================================================

function jsParseExamText(raw: string): WasmParseResult {
  const warnings: string[] = [];
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) {
    return { questions: [], confidence: 0, warnings: ['Nội dung trống'], detected_answer_key_count: 0 };
  }

  // Split trailing answer key table if present
  let body = normalized;
  const answerKeyMap = new Map<number, number>();
  const keyHeadingRe = /(?:^|\n)\s*(?:#+\s*)?(?:\*\*)?(?:BẢNG\s+ĐÁP\s+ÁN|ĐÁP\s+ÁN\s+THAM\s+KHẢO|ĐÁP\s+ÁN)(?:\*\*)?\s*:?\s*\n([\s\S]+)$/i;
  const keyMatch = normalized.match(keyHeadingRe);
  if (keyMatch && keyMatch.index !== undefined) {
    const keySection = keyMatch[1];
    const pairRe = /(\d{1,3})\s*(?:[.\-:|\s]+)\s*([A-D])\b/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pairRe.exec(keySection)) !== null) {
      const qNum = parseInt(pm[1], 10);
      const letterIdx = pm[2].toUpperCase().charCodeAt(0) - 65;
      if (qNum > 0 && letterIdx >= 0 && letterIdx <= 3) {
        answerKeyMap.set(qNum, letterIdx);
      }
    }
    if (answerKeyMap.size > 0) {
      body = normalized.slice(0, keyMatch.index).trim();
    }
  }

  const questionSplitRe = /(?:^|\n)\s*(?:Câu|Bài)\s*(\d{1,3})\s*[:.)]\s*|(?:^|\n)\s*(\d{1,3})\s*[.)]\s+(?=\S)/gi;
  const hits: Array<{ index: number; end: number; num: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = questionSplitRe.exec(body)) !== null) {
    const num = parseInt(m[1] || m[2], 10);
    if (!Number.isNaN(num)) {
      hits.push({ index: m.index, end: m.index + m[0].length, num });
    }
  }

  if (hits.length === 0) {
    warnings.push('Không phát hiện được cấu trúc "Câu 1:" hoặc "1." chuẩn. Vui lòng kiểm tra định dạng.');
    return { questions: [], confidence: 0.1, warnings, detected_answer_key_count: answerKeyMap.size };
  }

  const questions: WasmParseResult['questions'] = [];
  let detectedKeys = 0;

  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i];
    const nextStart = i + 1 < hits.length ? hits[i + 1].index : body.length;
    let block = body.slice(hit.end, nextStart).trim();

    // Extract explanation
    let explanation = '';
    const expRe = /(?:^|\n)\s*(?:Lời giải|Giải thích|Hướng dẫn|HD)\s*[:.]\s*([\s\S]+)$/i;
    const expMatch = block.match(expRe);
    if (expMatch && expMatch.index !== undefined) {
      explanation = expMatch[1].trim();
      block = block.slice(0, expMatch.index).trim();
    }

    // Extract inline trailing answer
    let correctIndex: number | null = answerKeyMap.get(hit.num) ?? null;
    const inlineAnsRe = /(?:^|\n)\s*(?:Đáp án(?:\s+đúng)?)\s*[:.]\s*([A-D])\b.*$/im;
    const inlineAnsMatch = block.match(inlineAnsRe);
    if (inlineAnsMatch) {
      correctIndex = inlineAnsMatch[1].toUpperCase().charCodeAt(0) - 65;
      block = block.replace(inlineAnsRe, '').trim();
    }

    // Find options A. B. C. D.
    const optRe = /(?:^|[\s\n])(\*|<u>|\*\*)?([A-D])(\*\*)?(<\/u>)?\s*[.)]\s+/g;
    const optHits: Array<{ start: number; end: number; letter: string; marked: boolean }> = [];
    let om: RegExpExecArray | null;
    while ((om = optRe.exec(block)) !== null) {
      const markerStart = om.index;
      const marked = Boolean(om[1] || om[3] || om[4]);
      optHits.push({ start: markerStart, end: markerStart + om[0].length, letter: om[2], marked });
    }

    let content = block;
    const options: string[] = [];

    if (optHits.length >= 2) {
      // Pick the first clean A-sequential set
      content = block.slice(0, optHits[0].start).trim();
      for (let j = 0; j < optHits.length; j++) {
        const cur = optHits[j];
        const endPos = j + 1 < optHits.length ? optHits[j + 1].start : block.length;
        let optText = block.slice(cur.end, endPos).trim();
        let isCorrect = cur.marked;
        if (/\[x\]|\(đáp án đúng\)|\(đúng\)/i.test(optText)) {
          isCorrect = true;
          optText = optText.replace(/\[x\]|\(đáp án đúng\)|\(đúng\)/gi, '').trim();
        }
        if (isCorrect) {
          correctIndex = options.length;
        }
        options.push(optText.replace(/<\/u>/g, '').replace(/\*\*$/g, '').trim());
      }
    }

    if (correctIndex !== null && correctIndex >= 0 && correctIndex < options.length) {
      detectedKeys++;
    } else if (options.length >= 2 && correctIndex === null) {
      warnings.push(`Câu ${hit.num}: Chưa nhận diện được đáp án đúng.`);
    }

    const difficulty: Difficulty =
      content.length > 260 ? 'hard' : content.length > 120 ? 'medium' : 'easy';

    questions.push({
      id: createId(`q${hit.num}`),
      content: content.replace(/\n{3,}/g, '\n\n'),
      options: options.length > 0 ? options : ['', '', '', ''],
      correct_index: correctIndex !== null && correctIndex < Math.max(options.length, 4) ? correctIndex : null,
      explanation,
      topic_tag: '',
      difficulty,
    });
  }

  const withOptions = questions.filter((q) => q.options.filter(Boolean).length >= 2).length;
  const optionRatio = questions.length > 0 ? withOptions / questions.length : 0;
  const keyRatio = questions.length > 0 ? detectedKeys / questions.length : 0;
  const confidence = Math.round((optionRatio * 0.65 + keyRatio * 0.35) * 100) / 100;

  return {
    questions,
    confidence,
    warnings,
    detected_answer_key_count: detectedKeys,
  };
}

function jsScoreDraft(
  answers: Record<string, number | null>,
  questions: Question[]
): WasmScoreDraftResult {
  const details = questions.map((q) => {
    const selected = answers[q.id] ?? null;
    const correct = q.correct_index ?? null;
    const isCorrect = selected !== null && correct !== null && selected === correct;
    return { question_id: q.id, selected_index: selected, correct_index: correct, is_correct: isCorrect };
  });
  const correctCount = details.filter((d) => d.is_correct).length;
  const total = questions.length;
  const score = total > 0 ? Math.round((correctCount / total) * 1000) / 100 : 0;
  return { score, correct_count: correctCount, total_questions: total, details };
}

function jsComputeExamAnalytics(submissions: SubmissionResult[], questions: Question[]): ExamAnalytics {
  const validScores = submissions
    .map((s) => (typeof s.score === 'number' ? s.score : null))
    .filter((s): s is number => s !== null);
  const sorted = [...validScores].sort((a, b) => a - b);
  const total = submissions.length;
  const mean =
    validScores.length > 0
      ? Math.round((validScores.reduce((acc, v) => acc + v, 0) / validScores.length) * 100) / 100
      : 0;
  const median =
    sorted.length === 0
      ? 0
      : sorted.length % 2 === 1
      ? sorted[Math.floor(sorted.length / 2)]
      : Math.round(((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) * 100) / 100;
  const min = sorted.length > 0 ? sorted[0] : 0;
  const max = sorted.length > 0 ? sorted[sorted.length - 1] : 0;

  const bins = [
    { range: '0-2', count: 0 },
    { range: '2-4', count: 0 },
    { range: '4-6', count: 0 },
    { range: '6-8', count: 0 },
    { range: '8-10', count: 0 },
  ];
  for (const s of validScores) {
    if (s < 2) bins[0].count++;
    else if (s < 4) bins[1].count++;
    else if (s < 6) bins[2].count++;
    else if (s < 8) bins[3].count++;
    else bins[4].count++;
  }

  const leaderboard = [...submissions]
    .sort((a, b) => {
      const sa = a.score ?? 0;
      const sb = b.score ?? 0;
      if (sb !== sa) return sb - sa;
      return (a.time_spent_seconds || 0) - (b.time_spent_seconds || 0);
    })
    .map((s, idx) => ({
      submission_id: s.id || s.submission_id || String(idx),
      name: s.student_name,
      class_name: s.class_name,
      score: s.score ?? 0,
      time_spent_seconds: s.time_spent_seconds || 0,
      tab_switch_count: s.tab_switch_count || 0,
      rank: idx + 1,
      submitted_at: s.submitted_at || s.created_at,
    }));

  const itemAnalysis = questions.map((q) => {
    const optionCounts = new Array(Math.max(q.options.length, 4)).fill(0);
    let correctCount = 0;
    let attemptCount = 0;
    for (const sub of submissions) {
      const d = sub.details?.find((x) => x.question_id === q.id);
      if (d) {
        if (d.selected_index !== null && d.selected_index >= 0) {
          attemptCount++;
          if (d.selected_index < optionCounts.length) optionCounts[d.selected_index]++;
        }
        if (d.is_correct) correctCount++;
      }
    }
    let mostCommonWrong: number | null = null;
    let maxWrong = 0;
    optionCounts.forEach((cnt, idx) => {
      if (idx !== q.correct_index && cnt > maxWrong) {
        maxWrong = cnt;
        mostCommonWrong = idx;
      }
    });
    return {
      question_id: q.id,
      content: q.content,
      correct_count: correctCount,
      attempt_count: attemptCount,
      correct_rate: attemptCount > 0 ? correctCount / attemptCount : 0,
      option_counts: optionCounts,
      most_common_wrong_index: mostCommonWrong,
    };
  });

  return {
    exam_id: submissions[0]?.exam_id || '',
    total_submissions: total,
    mean,
    median,
    min,
    max,
    histogram: bins,
    item_analysis: itemAnalysis,
    leaderboard,
  };
}

function jsCompressText(input: string): WasmCompressResult {
  const originalBytes = new TextEncoder().encode(input).length;
  const cleaned = input
    .replace(/\r\n/g, '\n')
    .replace(/^\s*(?:Trang|Page)\s+\d+(?:\s*(?:\/|of)\s*\d+)?\s*$/gim, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const compressedBytes = new TextEncoder().encode(cleaned).length;
  const savedPercent =
    originalBytes > 0 ? Math.max(0, Math.round(((originalBytes - compressedBytes) / originalBytes) * 1000) / 10) : 0;
  return {
    compressed: cleaned,
    original_bytes: originalBytes,
    compressed_bytes: compressedBytes,
    saved_percent: savedPercent,
  };
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function jsExtractCsvUsers(csv: string): WasmCsvUsersResult {
  const clean = csv.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = clean.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { users: [], errors: [{ row: 1, message: 'Tệp CSV cần ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu' }] };
  }
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const findIdx = (aliases: string[]) => headers.findIndex((h) => aliases.includes(h));

  const uIdx = findIdx(['username', 'tai_khoan', 'tài_khoản', 'user', 'ma_hs']);
  const eIdx = findIdx(['email', 'thu_dien_tu', 'mail']);
  const nIdx = findIdx(['full_name', 'ho_ten', 'họ_tên', 'name', 'ten']);
  const rIdx = findIdx(['role', 'vai_tro', 'vai_trò', 'quyen']);
  const pIdx = findIdx(['password', 'mat_khau', 'mật_khẩu', 'pass']);

  const users: WasmCsvUserRow[] = [];
  const errors: Array<{ row: number; message: string }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const username = (uIdx >= 0 ? cols[uIdx] : '') || '';
    const email = (eIdx >= 0 ? cols[eIdx] : '') || `${username}@metalearn.local`;
    const fullName = (nIdx >= 0 ? cols[nIdx] : '') || username;
    const rawRole = ((rIdx >= 0 ? cols[rIdx] : '') || 'STUDENT').toUpperCase();
    const role: UserRole =
      rawRole.includes('ADMIN') || rawRole.includes('QUẢN TRỊ')
        ? 'ADMIN'
        : rawRole.includes('TEACH') || rawRole.includes('GV') || rawRole.includes('GIÁO VIÊN')
        ? 'TEACHER'
        : 'STUDENT';
    const password = (pIdx >= 0 ? cols[pIdx] : '') || 'HocSinh@123';

    if (!username) {
      errors.push({ row: i + 1, message: 'Thiếu tên đăng nhập (username)' });
      continue;
    }
    users.push({ username, email, full_name: fullName, role, password });
  }
  return { users, errors };
}

function jsDetectGuesses(
  timings: Record<string, number>,
  questions: Question[],
  answers: Record<string, number | null>
): WasmGuessFlag[] {
  const flags: WasmGuessFlag[] = [];
  for (const q of questions) {
    const ms = timings[q.id];
    if (typeof ms !== 'number') continue;
    const selected = answers[q.id];
    if (selected === null || selected === undefined) continue;
    const diff = q.difficulty || 'medium';
    if (ms < 1500) {
      flags.push({ question_id: q.id, time_ms: ms, difficulty: diff, reason: 'Trả lời quá nhanh (< 1.5s)' });
    } else if (ms < 3000 && (diff === 'medium' || diff === 'hard')) {
      flags.push({
        question_id: q.id,
        time_ms: ms,
        difficulty: diff,
        reason: 'Nghi đoán mò câu thông hiểu/vận dụng (< 3s)',
      });
    }
  }
  return flags;
}

// ============================================================
// Public Hybrid API (WASM first, TS Fallback)
// ============================================================

export async function parseExamText(raw: string): Promise<WasmParseResult> {
  const fromWorker = await callWorker<WasmParseResult>('parse_exam_text', [raw]);
  if (fromWorker) return fromWorker;
  await initWasm();
  if (cachedWasm?.parse_exam_text) {
    try {
      return JSON.parse(cachedWasm.parse_exam_text(raw)) as WasmParseResult;
    } catch (e) {
      console.warn('[WASM parse_exam_text failed]', e);
    }
  }
  return jsParseExamText(raw);
}

export async function scoreDraft(
  answers: Record<string, number | null>,
  questions: Question[]
): Promise<WasmScoreDraftResult> {
  const fromWorker = await callWorker<WasmScoreDraftResult>('score_draft', [
    JSON.stringify(answers),
    JSON.stringify(questions),
  ]);
  if (fromWorker) return fromWorker;
  await initWasm();
  if (cachedWasm?.score_draft) {
    try {
      return JSON.parse(
        cachedWasm.score_draft(JSON.stringify(answers), JSON.stringify(questions))
      ) as WasmScoreDraftResult;
    } catch (e) {
      console.warn('[WASM score_draft failed]', e);
    }
  }
  return jsScoreDraft(answers, questions);
}

export async function computeExamAnalytics(
  submissions: SubmissionResult[],
  questions: Question[]
): Promise<ExamAnalytics> {
  const fromWorker = await callWorker<ExamAnalytics>('compute_exam_analytics', [
    JSON.stringify(submissions),
    JSON.stringify(questions),
  ]);
  if (fromWorker) return fromWorker;
  await initWasm();
  if (cachedWasm?.compute_exam_analytics) {
    try {
      return JSON.parse(
        cachedWasm.compute_exam_analytics(JSON.stringify(submissions), JSON.stringify(questions))
      ) as ExamAnalytics;
    } catch (e) {
      console.warn('[WASM compute_exam_analytics failed]', e);
    }
  }
  return jsComputeExamAnalytics(submissions, questions);
}

export async function compressText(input: string): Promise<WasmCompressResult> {
  const fromWorker = await callWorker<WasmCompressResult>('compress_text', [input]);
  if (fromWorker) return fromWorker;
  await initWasm();
  if (cachedWasm?.compress_text) {
    try {
      return JSON.parse(cachedWasm.compress_text(input)) as WasmCompressResult;
    } catch (e) {
      console.warn('[WASM compress_text failed]', e);
    }
  }
  return jsCompressText(input);
}

export async function extractCsvUsers(csv: string): Promise<WasmCsvUsersResult> {
  const fromWorker = await callWorker<WasmCsvUsersResult>('extract_csv_users', [csv]);
  if (fromWorker) return fromWorker;
  await initWasm();
  if (cachedWasm?.extract_csv_users) {
    try {
      return JSON.parse(cachedWasm.extract_csv_users(csv)) as WasmCsvUsersResult;
    } catch (e) {
      console.warn('[WASM extract_csv_users failed]', e);
    }
  }
  return jsExtractCsvUsers(csv);
}

export async function detectGuesses(
  timings: Record<string, number>,
  questions: Question[],
  answers: Record<string, number | null>
): Promise<WasmGuessFlag[]> {
  const fromWorker = await callWorker<WasmGuessFlag[] | { flagged?: WasmGuessFlag[]; guesses?: WasmGuessFlag[] }>(
    'detect_guesses',
    [JSON.stringify(timings), JSON.stringify(questions), JSON.stringify(answers)]
  );
  if (fromWorker) {
    return Array.isArray(fromWorker) ? fromWorker : fromWorker.flagged || fromWorker.guesses || [];
  }
  await initWasm();
  if (cachedWasm?.detect_guesses) {
    try {
      const parsed = JSON.parse(
        cachedWasm.detect_guesses(JSON.stringify(timings), JSON.stringify(questions), JSON.stringify(answers))
      );
      return Array.isArray(parsed) ? parsed : parsed.flagged || parsed.guesses || parsed.flags || [];
    } catch (e) {
      console.warn('[WASM detect_guesses failed]', e);
    }
  }
  return jsDetectGuesses(timings, questions, answers);
}

// ============================================================
// Upgrade Module 2 Exports (Web Worker off-main-thread first!)
// ============================================================

function foldViMain(input: string): string {
  return (input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSubjectVi(input: string): string {
  return foldViMain(input).replace(/\bvat ly\b/g, 'vat li');
}

function joinKeywords(val: unknown): string {
  if (Array.isArray(val)) return val.map((v) => String(v ?? '')).join(' ');
  return String(val ?? '');
}

export async function fuzzySearchLibrary(
  items: Array<Record<string, unknown>>,
  query: string,
  subjectFilter = '',
  gradeFilter = ''
): Promise<FuzzySearchResult> {
  const itemsJson = JSON.stringify(items);
  const fromWorker = await callWorker<FuzzySearchResult>('fuzzy_search_library', [
    itemsJson,
    query,
    subjectFilter,
    gradeFilter,
  ]);
  if (fromWorker) return fromWorker;
  const t0 = performance.now();
  const qFold = normalizeSubjectVi(query);
  const qTokens = qFold ? qFold.split(' ').filter(Boolean) : [];
  const sFold = normalizeSubjectVi(subjectFilter);
  const gFold = foldViMain(gradeFilter);
  const results = items
    .filter((it) => {
      if (sFold && !normalizeSubjectVi(String(it.subject ?? '')).includes(sFold)) return false;
      if (gFold && !foldViMain(String(it.grade_level ?? it.grade ?? '')).includes(gFold)) return false;
      if (!qFold) return true;
      const hay = normalizeSubjectVi(
        `${it.title ?? ''} ${it.subject ?? ''} ${it.description ?? ''} ${joinKeywords(it.keywords)} ${joinKeywords(it.normalized_keywords)}`
      );
      return hay.includes(qFold) || qTokens.every((tok) => hay.includes(tok));
    })
    .map((it) => ({ id: String(it.id ?? ''), score: 10, matched_fields: ['title'] }));
  return { results, total: results.length, elapsed_us: Math.max(1, Math.round((performance.now() - t0) * 1000)) };
}

export async function compressJsonPayload(jsonStr: string): Promise<JsonCompressResult> {
  const fromWorker = await callWorker<JsonCompressResult>('compress_json_payload', [jsonStr]);
  if (fromWorker) return fromWorker;
  const enc = new TextEncoder();
  const original_bytes = enc.encode(jsonStr).length;
  try {
    const minified = JSON.stringify(JSON.parse(jsonStr));
    const minified_bytes = enc.encode(minified).length;
    const saved_percent =
      original_bytes > 0 ? Math.max(0, Math.round(((original_bytes - minified_bytes) / original_bytes) * 1000) / 10) : 0;
    return { minified, original_bytes, minified_bytes, saved_percent };
  } catch (e) {
    return { error: String(e), minified: jsonStr, original_bytes, minified_bytes: original_bytes, saved_percent: 0 };
  }
}

export async function analyzeTimingLocal(
  timings: Record<string, number> | Array<{ question_id: string; time_ms: number }> | number[],
  totalQuestions: number
): Promise<TimingAnalysisResult> {
  const json = JSON.stringify(timings);
  const fromWorker = await callWorker<TimingAnalysisResult>('analyze_timing_local', [json, totalQuestions]);
  if (fromWorker) return fromWorker;
  const values = (Array.isArray(timings)
    ? timings.map((x) => (typeof x === 'number' ? x : x.time_ms))
    : Object.values(timings)
  ).filter((n) => Number.isFinite(n) && n > 0);
  if (values.length === 0) {
    return {
      answered_count: 0,
      total_questions: totalQuestions,
      total_ms: 0,
      avg_ms: 0,
      median_ms: 0,
      min_ms: 0,
      max_ms: 0,
      fast_count: 0,
      pacing_status: 'idle',
      summary: 'Chưa có dữ liệu thời gian từng câu.',
    };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const total_ms = sorted.reduce((a, b) => a + b, 0);
  const avg_ms = Math.round(total_ms / sorted.length);
  const median_ms = sorted[Math.floor(sorted.length / 2)];
  const fast_count = sorted.filter((v) => v < 3000).length;
  const pacing_status = fast_count >= Math.ceil(sorted.length * 0.4) || avg_ms < 3500 ? 'rushed' : avg_ms > 90000 ? 'slow' : 'good';
  return {
    answered_count: sorted.length,
    total_questions: totalQuestions,
    total_ms,
    avg_ms,
    median_ms,
    min_ms: sorted[0],
    max_ms: sorted[sorted.length - 1],
    fast_count,
    pacing_status,
    summary: pacing_status === 'rushed' ? `Phản xạ nhanh (${fast_count} câu < 3s).` : pacing_status === 'slow' ? 'Thời gian mỗi câu hơi cao.' : 'Nhịp độ làm bài cân đối.',
  };
}

// ============================================================
// Upgrade Module 3 Exports (Zero-Token VN Matching)
// ============================================================

export async function normalizeVnKeywords(text: string): Promise<NormalizeKeywordsResult> {
  const fromWorker = await callWorker<NormalizeKeywordsResult>('normalize_vn_keywords', [text]);
  if (fromWorker) return fromWorker;
  const normalized_text = foldViMain(text);
  const stops = new Set([
    'la', 'cua', 'va', 'trong', 'cho', 'cac', 'nhung', 'mot', 'duoc', 've', 'voi', 'tu', 'theo', 'bai', 'hoc',
  ]);
  const keywords = Array.from(new Set(normalized_text.split(' ').filter((t) => t && !stops.has(t))));
  return { normalized_text, keywords };
}

export async function scoreLibraryMatch(
  query: string,
  candidate: Record<string, unknown>
): Promise<ScoreLibraryMatchResult> {
  const json = JSON.stringify(candidate);
  const fromWorker = await callWorker<ScoreLibraryMatchResult>('score_library_match', [query, json]);
  if (fromWorker) return fromWorker;
  const qFold = normalizeSubjectVi(query);
  const title = normalizeSubjectVi(String(candidate.title ?? ''));
  const hay = normalizeSubjectVi(
    `${candidate.title ?? ''} ${candidate.subject ?? ''} ${candidate.description ?? ''} ${joinKeywords(candidate.keywords)} ${joinKeywords(candidate.normalized_keywords)}`
  );
  const tokens = qFold.split(' ').filter(Boolean);
  const matched = tokens.filter((t) => hay.includes(t));
  const score =
    qFold && title && (title === qFold || title.includes(qFold))
      ? 90
      : tokens.length > 0
      ? Math.round((matched.length / tokens.length) * 85)
      : 0;
  return { score, tier: score >= 80 ? 'high' : score >= 50 ? 'medium' : 'low', matched_keywords: matched };
}
