/// <reference lib="webworker" />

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
  // Phase 1 v3.0 exports
  validate_exam_scoring?: (configJson: string) => string;
  score_exam_sections?: (snapshotJson: string, answersJson: string) => string;
  search_index_build?: (namespace: string, docsJson: string) => string;
  search_index_query?: (
    namespace: string,
    query: string,
    filtersJson: string,
    limit: number
  ) => string;
  search_index_clear?: (namespace: string) => string;
  fsrs_schedule?: (
    cardJson: string,
    rating: number,
    nowMs: number,
    paramsJson: string
  ) => string;
  fsrs_batch_prioritize?: (cardsJson: string, nowMs: number, limit: number) => string;
  // Phase 5 Simulation kernel exports
  sim_compute?: (engineId: string, paramsJson: string) => string;
  sim_eval_f32?: (engineId: string, paramsJson: string) => Float32Array;
  // v5.0 Phase 2 Local-First Engine exports
  extract_docx_local?: (bytes: Uint8Array) => string;
  preprocess_ocr_rgba?: (
    rgba: Uint8Array,
    width: number,
    height: number,
    optsJson: string
  ) => Uint8Array;
  detect_ocr_layout_rgba?: (rgba: Uint8Array, width: number, height: number) => string;
  parse_exam_ast?: (input: string) => string;
  shuffle_exam_deterministic?: (
    examJson: string,
    examId: string,
    userId: string,
    optsJson: string
  ) => string;
  generate_exam_variants?: (
    examJson: string,
    count: number,
    startCode: number,
    optsJson: string
  ) => string;
}

interface WorkerRequest {
  id: number;
  fn: string;
  args: unknown[];
  binary?: boolean | 'f32' | 'u8';
}

const wasmModules = import.meta.glob<RawWasmModule>('../wasm-pkg/wasm_core.js');
let cachedWasm: RawWasmModule | null = null;
let initPromise: Promise<'wasm' | 'js'> | null = null;

async function ensureInit(): Promise<'wasm' | 'js'> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const loader = wasmModules['../wasm-pkg/wasm_core.js'];
    if (!loader) return 'js';
    try {
      const mod = await loader();
      if (typeof mod.default === 'function') await mod.default();
      if (typeof mod.parse_exam_text === 'function') {
        cachedWasm = mod;
        return 'wasm';
      }
    } catch {
      // fall back to JS
    }
    return 'js';
  })();
  return initPromise;
}

function foldVi(input: string): string {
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
  return foldVi(input).replace(/\bvat ly\b/g, 'vat li');
}

function joinKeywords(val: unknown): string {
  if (Array.isArray(val)) return val.map((v) => String(v ?? '')).join(' ');
  return String(val ?? '');
}

function subsequenceScore(query: string, target: string): number {
  let qi = 0;
  for (let ti = 0; ti < target.length && qi < query.length; ti++) {
    if (target[ti] === query[qi]) qi++;
  }
  return qi === query.length ? Math.round((query.length / Math.max(target.length, 1)) * 20) : 0;
}

function jsFuzzySearch(itemsJson: string, query: string, subjectFilter: string, gradeFilter: string) {
  const t0 = performance.now();
  let items: Array<Record<string, unknown>> = [];
  try {
    items = JSON.parse(itemsJson);
  } catch {
    return { results: [], total: 0, elapsed_us: 0 };
  }
  const qFold = normalizeSubjectVi(query);
  const sFold = normalizeSubjectVi(subjectFilter);
  const gFold = foldVi(gradeFilter);
  const qTokens = qFold ? qFold.split(' ').filter(Boolean) : [];

  const results: Array<{ id: string; score: number; matched_fields: string[] }> = [];

  for (const item of items) {
    const id = String(item.id ?? '');
    const title = String(item.title ?? '');
    const subject = String(item.subject ?? '');
    const grade = String(item.grade_level ?? item.grade ?? '');
    const desc = String(item.description ?? '');
    const kwRaw = `${joinKeywords(item.keywords)} ${joinKeywords(item.normalized_keywords)}`.trim();

    if (sFold && !normalizeSubjectVi(subject).includes(sFold)) continue;
    if (gFold && !foldVi(grade).includes(gFold)) continue;

    if (!qFold) {
      results.push({ id, score: 1, matched_fields: [] });
      continue;
    }

    const tFold = normalizeSubjectVi(title);
    const subFold = normalizeSubjectVi(subject);
    const kFold = normalizeSubjectVi(kwRaw);
    const dFold = normalizeSubjectVi(desc);
    const matched: string[] = [];
    let score = 0;

    if (tFold === qFold) {
      score += 120;
      matched.push('title');
    } else if (tFold.includes(qFold)) {
      score += 80;
      matched.push('title');
    }
    if (kFold.includes(qFold)) {
      score += 50;
      matched.push('keywords');
    }
    if (subFold.includes(qFold)) {
      score += 35;
      matched.push('subject');
    }
    if (dFold.includes(qFold)) {
      score += 25;
      matched.push('description');
    }
    let tokenHits = 0;
    for (const tok of qTokens) {
      if (tFold.includes(tok)) {
        score += 16;
        tokenHits++;
      } else if (kFold.includes(tok)) {
        score += 10;
        tokenHits++;
      } else if (subFold.includes(tok) || dFold.includes(tok)) {
        score += 6;
        tokenHits++;
      }
    }
    if (score === 0 && qFold.length >= 3) {
      const sub = subsequenceScore(qFold.replace(/\s+/g, ''), tFold.replace(/\s+/g, ''));
      if (sub > 0) {
        score += sub;
        matched.push('fuzzy');
      }
    }
    if (tokenHits > 0 && matched.length === 0) matched.push('tokens');
    if (score > 0) results.push({ id, score, matched_fields: Array.from(new Set(matched)) });
  }

  results.sort((a, b) => b.score - a.score);
  const elapsed_us = Math.max(1, Math.round((performance.now() - t0) * 1000));
  return { results, total: results.length, elapsed_us };
}

function jsSearchCatalogItems(
  itemsJson: string,
  query: string,
  filtersJson: string
) {
  const t0 = performance.now();
  let items: Array<Record<string, unknown>> = [];
  let filters: Record<string, unknown> = {};
  try {
    items = JSON.parse(itemsJson);
  } catch {
    return { ids: [], total: 0, elapsed_us: 0 };
  }
  try {
    filters = filtersJson ? JSON.parse(filtersJson) : {};
  } catch {
    filters = {};
  }

  const qFold = foldVi(query);
  const qTokens = qFold ? qFold.split(' ').filter(Boolean) : [];
  const catFilter = typeof filters.category === 'string' ? foldVi(filters.category) : '';
  const rarityFilter = typeof filters.rarity === 'string' ? foldVi(filters.rarity) : '';
  const tagFilter = typeof filters.tag === 'string' ? foldVi(filters.tag) : '';
  const limit = typeof filters.limit === 'number' && filters.limit > 0 ? filters.limit : 0;

  const scored: Array<{ id: string; score: number }> = [];
  for (const item of items) {
    const id = String(item.id ?? '');
    if (!id) continue;

    if (catFilter && catFilter !== 'all' && foldVi(String(item.category ?? '')) !== catFilter) {
      continue;
    }
    if (rarityFilter && rarityFilter !== 'all' && foldVi(String(item.rarity ?? '')) !== rarityFilter) {
      continue;
    }
    if (tagFilter && tagFilter !== 'all') {
      const tagsStr = foldVi(joinKeywords(item.tags));
      if (!tagsStr.includes(tagFilter)) continue;
    }

    if (!qFold) {
      scored.push({ id, score: 1 });
      continue;
    }

    const nameFold = foldVi(String(item.name ?? item.title ?? ''));
    const descFold = foldVi(String(item.description ?? ''));
    const catFold = foldVi(String(item.categoryLabel ?? item.category ?? ''));
    const rarFold = foldVi(String(item.rarityLabel ?? item.rarity ?? ''));
    const tagsFold = foldVi(joinKeywords(item.tags));

    let score = 0;
    if (nameFold === qFold) score += 120;
    else if (nameFold.startsWith(qFold)) score += 95;
    else if (nameFold.includes(qFold)) score += 80;
    if (tagsFold.includes(qFold)) score += 50;
    if (catFold.includes(qFold) || rarFold.includes(qFold)) score += 35;
    if (descFold.includes(qFold)) score += 25;

    let matchedTokens = 0;
    let allTokensMatched = true;
    for (const tok of qTokens) {
      if (nameFold.includes(tok)) {
        score += 18;
        matchedTokens += 1;
      } else if (tagsFold.includes(tok)) {
        score += 12;
        matchedTokens += 1;
      } else if (catFold.includes(tok) || rarFold.includes(tok) || descFold.includes(tok)) {
        score += 8;
        matchedTokens += 1;
      } else {
        allTokensMatched = false;
      }
    }
    // Enforce AND semantics for multi-word queries so partial token hits don't pollute results
    if (qTokens.length > 1 && !allTokensMatched && score < 50) {
      score = 0;
    } else if (allTokensMatched && qTokens.length > 1) {
      score += 20;
    } else if (qTokens.length === 1 && matchedTokens === 0 && score < 25) {
      score = 0;
    }

    if (score === 0 && qFold.length >= 3) {
      const sub = subsequenceScore(qFold.replace(/\s+/g, ''), nameFold.replace(/\s+/g, ''));
      if (sub > 0) score += sub;
    }

    if (score > 0) scored.push({ id, score });
  }

  if (qFold) {
    scored.sort((a, b) => b.score - a.score);
  }
  const sliced = limit > 0 ? scored.slice(0, limit) : scored;
  const elapsed_us = Math.max(1, Math.round((performance.now() - t0) * 1000));
  return {
    ids: sliced.map((s) => s.id),
    total: scored.length,
    elapsed_us,
  };
}

function jsCompressJson(jsonStr: string) {
  const enc = new TextEncoder();
  const original_bytes = enc.encode(jsonStr).length;
  try {
    const parsed = JSON.parse(jsonStr);
    const minified = JSON.stringify(parsed);
    const minified_bytes = enc.encode(minified).length;
    const saved_percent =
      original_bytes > 0
        ? Math.max(0, Math.round(((original_bytes - minified_bytes) / original_bytes) * 1000) / 10)
        : 0;
    return { minified, original_bytes, minified_bytes, saved_percent };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : 'Invalid JSON',
      minified: jsonStr,
      original_bytes,
      minified_bytes: original_bytes,
      saved_percent: 0,
    };
  }
}

function jsAnalyzeTiming(timingsJson: string, totalQuestions: number) {
  let values: number[] = [];
  try {
    const raw = JSON.parse(timingsJson);
    if (Array.isArray(raw)) {
      values = raw
        .map((x) => (typeof x === 'number' ? x : Number(x?.time_ms ?? 0)))
        .filter((n) => Number.isFinite(n) && n > 0);
    } else if (raw && typeof raw === 'object') {
      values = Object.values(raw)
        .map((x) => Number(x))
        .filter((n) => Number.isFinite(n) && n > 0);
    }
  } catch {
    values = [];
  }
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
  const median_ms =
    sorted.length % 2 === 1
      ? sorted[Math.floor(sorted.length / 2)]
      : Math.round((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);
  const fast_count = sorted.filter((v) => v < 3000).length;
  const pacing_status =
    fast_count >= Math.ceil(sorted.length * 0.4) || avg_ms < 3500
      ? 'rushed'
      : avg_ms > 90000
      ? 'slow'
      : 'good';
  const summary =
    pacing_status === 'rushed'
      ? `Phản xạ khá nhanh (${fast_count} câu < 3s) — nên đọc kỹ đề hơn.`
      : pacing_status === 'slow'
      ? 'Thời gian trung bình mỗi câu hơi cao — luyện tập thêm để tăng tốc.'
      : 'Nhịp độ làm bài ổn định và cân đối.';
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
    summary,
  };
}

// Worker-side in-memory JS search index fallback (0ms main-thread block even if WASM fails to load)
const workerJsSearchIndexes = new Map<string, Array<Record<string, unknown>>>();

function jsSearchIndexBuild(namespace: string, docsJson: string) {
  const t0 = performance.now();
  let docs: Array<Record<string, unknown>> = [];
  try {
    const parsed = JSON.parse(docsJson);
    if (Array.isArray(parsed)) docs = parsed;
  } catch {
    docs = [];
  }
  workerJsSearchIndexes.set(namespace, docs);
  return {
    namespace,
    count: docs.length,
    vocab_size: docs.length * 4,
    build_us: Math.round((performance.now() - t0) * 1000),
  };
}

function jsSearchIndexQuery(namespace: string, query: string, filtersJson: string, limit: number) {
  const t0 = performance.now();
  const docs = workerJsSearchIndexes.get(namespace) || [];
  let filters: Record<string, unknown> = {};
  try {
    filters = JSON.parse(filtersJson || '{}');
  } catch {
    filters = {};
  }
  const res = jsFuzzySearch(
    JSON.stringify(docs),
    query,
    String(filters.subject || ''),
    String(filters.grade || filters.grade_level || '')
  );
  const sliced = limit > 0 ? res.results.slice(0, limit) : res.results;
  return {
    namespace,
    results: sliced.map((r) => ({ ...r, snippet: '', match_offsets: [] })),
    total: res.total,
    indexed_count: docs.length,
    elapsed_us: Math.round((performance.now() - t0) * 1000),
  };
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, fn, args, binary } = event.data;
  try {
    const mode = await ensureInit();
    if (mode === 'wasm' && cachedWasm) {
      const wasmFn = cachedWasm[fn as keyof RawWasmModule];
      if (typeof wasmFn === 'function') {
        if (binary === 'u8') {
          const rawOut = (wasmFn as (...a: unknown[]) => Uint8Array | ArrayLike<number>)(...args);
          const u8 =
            rawOut instanceof Uint8Array ? new Uint8Array(rawOut) : Uint8Array.from(rawOut || []);
          self.postMessage({ id, ok: true, mode: 'wasm', data: u8 }, [u8.buffer]);
          return;
        }
        if (binary === true || binary === 'f32') {
          const rawOut = (wasmFn as (...a: unknown[]) => Float32Array | ArrayLike<number>)(...args);
          const f32 =
            rawOut instanceof Float32Array ? new Float32Array(rawOut) : Float32Array.from(rawOut || []);
          self.postMessage({ id, ok: true, mode: 'wasm', data: f32 }, [f32.buffer]);
          return;
        }
        const resultStr = (wasmFn as (...a: unknown[]) => string)(...args);
        self.postMessage({ id, ok: true, mode: 'wasm', data: JSON.parse(resultStr) });
        return;
      }
    }

    // Worker-side JS fallback for new v2/v4 exports (existing 6 fall back to main-thread TS if WASM absent)
    if (fn === 'search_catalog_items') {
      const data = jsSearchCatalogItems(
        String(args[0] || '[]'),
        String(args[1] || ''),
        String(args[2] || '{}')
      );
      self.postMessage({ id, ok: true, mode, data });
      return;
    }
    if (fn === 'search_index_build') {
      const data = jsSearchIndexBuild(String(args[0] || 'default'), String(args[1] || '[]'));
      self.postMessage({ id, ok: true, mode: 'js', data });
      return;
    }
    if (fn === 'search_index_query') {
      const data = jsSearchIndexQuery(
        String(args[0] || 'default'),
        String(args[1] || ''),
        String(args[2] || '{}'),
        Number(args[3] || 20)
      );
      self.postMessage({ id, ok: true, mode: 'js', data });
      return;
    }
    if (fn === 'search_index_clear') {
      const ns = String(args[0] || 'default');
      const removed = workerJsSearchIndexes.delete(ns);
      self.postMessage({ id, ok: true, mode: 'js', data: { namespace: ns, removed } });
      return;
    }
    if (fn === 'fuzzy_search_library') {
      const data = jsFuzzySearch(String(args[0]), String(args[1]), String(args[2]), String(args[3]));
      self.postMessage({ id, ok: true, mode: 'js', data });
      return;
    }
    if (fn === 'compress_json_payload') {
      const data = jsCompressJson(String(args[0]));
      self.postMessage({ id, ok: true, mode: 'js', data });
      return;
    }
    if (fn === 'analyze_timing_local') {
      const data = jsAnalyzeTiming(String(args[0]), Number(args[1] || 0));
      self.postMessage({ id, ok: true, mode: 'js', data });
      return;
    }
    if (fn === 'normalize_vn_keywords') {
      const stops = new Set([
        'la', 'cua', 'va', 'trong', 'cho', 'cac', 'nhung', 'mot', 'duoc', 've', 'voi',
        'tu', 'theo', 'bai', 'hoc', 'em', 'muon', 'hay', 'tao', 'giai', 'thich', 'nhu', 'the',
      ]);
      const normalized_text = foldVi(String(args[0] || ''));
      const seen = new Set<string>();
      const keywords: string[] = [];
      for (const tok of normalized_text.split(' ')) {
        if (!tok || stops.has(tok) || seen.has(tok)) continue;
        seen.add(tok);
        keywords.push(tok);
      }
      self.postMessage({ id, ok: true, mode: 'js', data: { normalized_text, keywords } });
      return;
    }
    if (fn === 'score_library_match') {
      const qFold = normalizeSubjectVi(String(args[0] || ''));
      let cand: Record<string, unknown> = {};
      try {
        cand = JSON.parse(String(args[1] || '{}'));
      } catch {
        cand = {};
      }
      const title = normalizeSubjectVi(String(cand.title ?? ''));
      const hay = normalizeSubjectVi(
        `${cand.title ?? ''} ${cand.subject ?? ''} ${cand.description ?? ''} ${joinKeywords(cand.keywords)} ${joinKeywords(cand.normalized_keywords)}`
      );
      const qTokens = qFold.split(' ').filter((t) => t.length > 0);
      const matched = qTokens.filter((t) => hay.includes(t));
      let score = 0;
      if (qFold && title && (title === qFold || title.includes(qFold))) score = 90;
      else if (qTokens.length > 0) score = Math.round((matched.length / qTokens.length) * 85);
      const tier = score >= 80 ? 'high' : score >= 50 ? 'medium' : 'low';
      self.postMessage({ id, ok: true, mode: 'js', data: { score, tier, matched_keywords: matched } });
      return;
    }
    if (fn === '__init__') {
      self.postMessage({ id, ok: true, mode, data: { mode } });
      return;
    }
    self.postMessage({ id, ok: false, mode: 'js', error: 'FALLBACK_MAIN' });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      mode: 'js',
      error: err instanceof Error ? err.message : 'WORKER_ERROR',
    });
  }
};
