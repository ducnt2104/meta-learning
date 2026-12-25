import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appendPendingCheatLogToSession,
  DB_VERSION,
  deleteExamSessionSnapshot,
  loadExamSessionSnapshot,
  saveExamSessionSnapshot,
} from '@/lib/indexedDb';
import { flushExamSessionOutbox, resetOutboxForTests } from '@/lib/outboxSync';
import {
  hasPrefetchedRoute,
  normalizePrefetchPath,
  prefetchRoute,
  resetRoutePrefetchCache,
} from '@/lib/routePrefetch';
import {
  detectOcrLayoutRgba,
  extractDocxLocal,
  generateExamVariants,
  parseExamAst,
  preprocessOcrRgba,
  searchIndexBuild,
  searchIndexQuery,
  shuffleExamDeterministic,
} from '@/lib/wasm';
import type { ExamSessionSnapshot } from '@/types';

function makeMockExamSnapshot(shareCode = 'TOAN12A'): ExamSessionSnapshot {
  const now = Date.now();
  return {
    share_code: shareCode,
    attempt_id: 'att_offline_001',
    exam_meta: {
      id: 'exam_1',
      title: 'Đề kiểm tra Giải tích 12',
      share_code: shareCode,
      question_count: 2,
      duration_minutes: 45,
      exam_mode: 'EXAM',
    },
    questions: [
      {
        id: 'q1',
        content: 'Tìm đạo hàm của hàm số $y = x^2$.',
        options: ['$2x$', '$x$', '$x^2$', '$2$'],
        question_type: 'MCQ_SINGLE',
        section: 'PART_I',
        passage_id: 'pas_1',
      },
      {
        id: 'q2',
        content: 'Tính $\\int_0^1 2x\\,dx$.',
        options: [],
        question_type: 'SHORT_ANSWER',
        section: 'PART_III',
        accepted_answers: ['1'],
      },
    ],
    passages: [
      {
        id: 'pas_1',
        title: 'Ngữ liệu 1',
        content: 'Cho hàm số đa thức liên tục trên $\\mathbb{R}$.',
        media_urls: [],
        question_indices: [0],
      },
    ],
    student_name: 'Trần Minh Quân',
    class_name: '12A1',
    sub_exam_code: '101',
    section_order: ['PART_I', 'PART_II', 'PART_III', 'PART_IV'],
    hide_group_titles: false,
    restart_numbering_per_part: false,
    total_score_centi: 1000,
    exam_mode: 'EXAM',
    is_unlimited_time: false,
    started_at_ms: now - 120_000,
    ends_at_ms: now + 2_580_000,
    remaining_sec: 2580,
    elapsed_sec: 120,
    answers: {
      mcq: { q1: 0 },
      tf: {},
      short: { q2: '1' },
      essayText: {},
      essayMedia: {},
    },
    question_flags: { q2: true },
    timings_ms: { q1: 14500, q2: 9200 },
    tab_switch_count: 1,
    pending_cheat_logs: [],
    dirty_sync: true,
    updated_at_ms: now,
  };
}

describe('v5 Phase 2 — Local-First Offline Exam Room, Route Prefetch & WASM Contracts', () => {
  beforeEach(async () => {
    resetRoutePrefetchCache();
    await resetOutboxForTests();
    await deleteExamSessionSnapshot('TOAN12A');
  });

  it('persists and restores full offline exam session snapshot (questions, passages, timer, flags, cheat logs)', async () => {
    expect(DB_VERSION).toBeGreaterThanOrEqual(4);

    const snap = makeMockExamSnapshot('toan12a');
    await saveExamSessionSnapshot(snap);
    await appendPendingCheatLogToSession('TOAN12A', {
      id: 'cheat_1',
      event_type: 'visibility_hidden',
      detail: 'Chuyển tab',
      timestamp_ms: Date.now(),
      retry_count: 0,
    });

    // Simulate reload: load by case-insensitive share code
    const restored = await loadExamSessionSnapshot('toan12a');
    expect(restored).not.toBeNull();
    expect(restored!.attempt_id).toBe('att_offline_001');
    expect(restored!.questions).toHaveLength(2);
    expect(restored!.passages).toHaveLength(1);
    expect(restored!.answers.mcq.q1).toBe(0);
    expect(restored!.answers.short.q2).toBe('1');
    expect(restored!.question_flags.q2).toBe(true);
    expect(restored!.remaining_sec).toBe(2580);
    expect(restored!.pending_cheat_logs).toHaveLength(1);
    expect(restored!.pending_cheat_logs[0].event_type).toBe('visibility_hidden');

    await deleteExamSessionSnapshot('TOAN12A');
    expect(await loadExamSessionSnapshot('TOAN12A')).toBeNull();
  });

  it('flushes dirty exam autosave & buffered cheat logs on reconnect and retries transient failures', async () => {
    const origFetch = globalThis.fetch;
    const origLs = (globalThis as Record<string, unknown>).localStorage;
    const memLs = new Map<string, string>([['metalearn_auth_token', 'tok_phase2']]);
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => memLs.get(k) ?? null,
        setItem: (k: string, v: string) => memLs.set(k, String(v)),
        removeItem: (k: string) => memLs.delete(k),
      },
    });

    const snap = makeMockExamSnapshot('TOAN12A');
    snap.pending_cheat_logs = [
      { id: 'c1', event_type: 'visibility_hidden', detail: 'Tab switch', timestamp_ms: Date.now() },
      { id: 'c2', event_type: 'window_blur', detail: 'Blur', timestamp_ms: Date.now() },
    ];
    await saveExamSessionSnapshot(snap);

    const calledUrls: string[] = [];
    let cheatCall = 0;
    globalThis.fetch = (async (url: string | URL | Request) => {
      const u = String(url);
      calledUrls.push(u);
      if (u.includes('/cheat-log')) {
        cheatCall += 1;
        if (cheatCall === 2) {
          return new Response(JSON.stringify({ error: 'temporary' }), { status: 503 });
        }
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      const res = await flushExamSessionOutbox('TOAN12A');
      expect(res.syncedSessions).toBe(1);
      expect(res.syncedCheatLogs).toBe(1);
      expect(res.failed).toBe(1);
      expect(calledUrls.some((u) => u.includes('/api/attempts/att_offline_001/autosave'))).toBe(true);

      const after = await loadExamSessionSnapshot('TOAN12A');
      expect(after!.dirty_sync).toBe(false);
      expect(after!.pending_cheat_logs).toHaveLength(1);
      expect(after!.pending_cheat_logs[0].id).toBe('c2');
      expect(after!.pending_cheat_logs[0].retry_count).toBe(1);
    } finally {
      globalThis.fetch = origFetch;
      await deleteExamSessionSnapshot('TOAN12A');
      await resetOutboxForTests();
      if (origLs !== undefined) {
        Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: origLs });
      }
    }
  });

  it('deduplicates route prefetches, normalizes query params, and respects Save-Data', () => {
    expect(normalizePrefetchPath('/exams/new?mode=upload#top')).toBe('/exams/new');

    const loaderSpy = vi.fn().mockResolvedValue({});
    const customLoaders = { '/exams/new': loaderSpy };

    expect(prefetchRoute('/exams/new?mode=upload', customLoaders)).toBe(true);
    expect(hasPrefetchedRoute('/exams/new')).toBe(true);
    // Second hover/focus must NOT re-trigger dynamic import
    expect(prefetchRoute('/exams/new', customLoaders)).toBe(false);
    expect(loaderSpy).toHaveBeenCalledTimes(1);

    // Unknown route returns false safely
    expect(prefetchRoute('/unknown-route', customLoaders)).toBe(false);

    // Save-Data disables prefetching
    resetRoutePrefetchCache();
    const navProto = Object.getPrototypeOf(navigator);
    const origDesc = Object.getOwnPropertyDescriptor(navigator, 'connection');
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true, effectiveType: '4g' },
    });
    try {
      expect(prefetchRoute('/exams/new', customLoaders)).toBe(false);
      expect(loaderSpy).toHaveBeenCalledTimes(1);
    } finally {
      if (origDesc) {
        Object.defineProperty(navigator, 'connection', origDesc);
      } else if (navProto) {
        delete (navigator as unknown as Record<string, unknown>).connection;
      }
    }
  });

  it('verifies WASM / fallback wrapper contracts (AST, OCR, DOCX, deterministic shuffle, variants, BM25)', async () => {
    // 1. Exam AST parse (metadata + reading passage + confidence)
    const sampleExam = `SỞ GD&ĐT ĐỒNG NAI
ĐỀ KIỂM TRA HỌC KÌ I — NĂM HỌC 2025-2026
Môn: Toán — Lớp 12 — Thời gian làm bài: 45 phút — Mã đề: 101
Đọc đoạn văn sau và trả lời từ câu 1 đến câu 2:
Cho hàm số bậc ba liên tục trên R.
Câu 1: Đạo hàm của $x^2$ là gì?
*A. $2x$
B. $x$
C. $x^2$
D. $2$
Câu 2: Nguyên hàm của $2x$ là gì?
A. $x^2 + C$
B. $2$
C. $x$
D. $0$`;

    const ast = await parseExamAst(sampleExam);
    expect(ast.metadata.duration_minutes).toBe(45);
    expect(ast.metadata.original_code).toBe('101');
    expect(ast.passages.length).toBeGreaterThanOrEqual(1);
    expect(ast.questions.length).toBe(2);
    expect(ast.questions[0].confidence).toBe('green');
    expect(ast.questions[0].passage_id).toBe(ast.passages[0].id);
    expect(ast.green_count + ast.yellow_count).toBe(ast.questions.length);

    // 2. Deterministic shuffle across reloads + contiguous passage + pinned options
    const shuffleInput = {
      id: 'exam_det_1',
      questions: [
        { id: 'q1', section: 'PART_I', question_type: 'MCQ_SINGLE', options: ['A1', 'B1', 'C1', 'Tất cả đều đúng'], correct_index: 0, pinned_option_indices: [3], passage_id: 'p1' },
        { id: 'q2', section: 'PART_I', question_type: 'MCQ_SINGLE', options: ['A2', 'B2', 'C2', 'D2'], correct_index: 1, passage_id: 'p1' },
        { id: 'q3', section: 'PART_I', question_type: 'MCQ_SINGLE', options: ['A3', 'B3', 'C3', 'D3'], correct_index: 2 },
        { id: 'q4', section: 'PART_I', question_type: 'MCQ_SINGLE', options: ['A4', 'B4', 'C4', 'D4'], correct_index: 3 },
      ],
    };
    const s1 = await shuffleExamDeterministic(shuffleInput, 'exam_det_1', 'student_42');
    const s2 = await shuffleExamDeterministic(shuffleInput, 'exam_det_1', 'student_42');
    expect(s1.seed_hex).toBe(s2.seed_hex);
    expect(s1.question_order).toEqual(s2.question_order);
    expect(s1.questions.map((q) => q.id)).toEqual(s2.questions.map((q) => q.id));
    expect(s1.answer_key).toHaveLength(4);

    // Passage questions q1 and q2 must stay adjacent
    const ids1 = s1.questions.map((q) => q.id);
    const i1 = ids1.indexOf('q1');
    const i2 = ids1.indexOf('q2');
    expect(Math.abs(i1 - i2)).toBe(1);
    // Pinned option index 3 ('Tất cả đều đúng') must stay at index 3
    const shuffledQ1 = s1.questions.find((q) => q.id === 'q1');
    expect(shuffledQ1?.options?.[3]).toBe('Tất cả đều đúng');

    // 3. Generate 4 distinct exam variants + Master Answer Key Matrix
    const variants = await generateExamVariants(shuffleInput, 4, 101);
    expect(variants.variant_count).toBe(4);
    expect(variants.codes).toEqual(['101', '102', '103', '104']);
    expect(variants.variants).toHaveLength(4);
    expect(variants.master_answer_key_matrix).toHaveLength(4);
    expect(Object.keys(variants.master_answer_key_matrix[0].answers_by_code)).toEqual([
      '101',
      '102',
      '103',
      '104',
    ]);

    // 4. OCR preprocessing & layout detection on 8x8 RGBA buffer
    const rgba = new Uint8ClampedArray(8 * 8 * 4);
    for (let i = 0; i < 64; i++) {
      const v = i % 2 === 0 ? 30 : 230;
      rgba[i * 4] = v;
      rgba[i * 4 + 1] = v;
      rgba[i * 4 + 2] = v;
      rgba[i * 4 + 3] = 255;
    }
    const enhanced = await preprocessOcrRgba(rgba, 8, 8, { adaptive_threshold: true });
    expect(enhanced.length).toBe(rgba.length);
    const layout = await detectOcrLayoutRgba(rgba, 8, 8);
    expect(layout.columns.length).toBeGreaterThanOrEqual(1);
    expect(layout.contrast_score).toBeGreaterThan(0.5);

    // 5. Local DOCX wrapper safe contract (invalid bytes returns structured warnings without throwing)
    const docxRes = await extractDocxLocal(new Uint8Array([0, 1, 2, 3]));
    expect(Array.isArray(docxRes.elements)).toBe(true);
    expect(Array.isArray(docxRes.warnings)).toBe(true);

    // 6. BM25 search with diacritic-insensitive + diacritic-sensitive + snippets
    await searchIndexBuild('test_bm25', [
      { id: 'd1', title: 'Đạo hàm hàm số bậc ba', description: 'Ứng dụng khảo sát sự biến thiên' },
      { id: 'd2', title: 'Dao động điều hòa con lắc lò xo', description: 'Vật lí 11' },
    ]);
    const resFold = await searchIndexQuery('test_bm25', 'dao ham', { diacritic_sensitive: false }, 5);
    expect(resFold.results[0]?.id).toBe('d1');
    expect(resFold.results[0]?.snippet).toBeTruthy();
    const resStrict = await searchIndexQuery('test_bm25', 'đạo hàm', { diacritic_sensitive: true }, 5);
    expect(resStrict.results[0]?.id).toBe('d1');
  });
});
