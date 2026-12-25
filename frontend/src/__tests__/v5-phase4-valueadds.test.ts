import { describe, expect, it } from 'vitest';
import {
  computeLocalDiagnosticReport,
  formatAvgTimePerQuestion,
  formatProctorEventLabel,
} from '@/lib/diagnosticGap';
import {
  buildGradebookSummaryAndDistribution,
  sanitizeSpreadsheetCell,
} from '@/lib/export';
import {
  buildPrintableVariantsHtml,
  escapeHtml,
  normalizeVariantsPreview,
} from '@/lib/printableVariants';
import { generateExamVariants } from '@/lib/wasm';

describe('v5 Phase 4 — Diagnostic Gap Analysis, Shuffled Print Export & Gradebook Stats', () => {
  it('computes accurate local Diagnostic Gap Report across topics, 4 GDPT types, Bloom levels & avg time (zero NaN)', () => {
    const items = [
      {
        question_id: 'q1',
        question_index: 0,
        is_correct: true,
        question_type: 'MCQ_SINGLE',
        topic_tag: 'Hàm số',
        cognitive_level: 'REMEMBER',
      },
      {
        question_id: 'q2',
        question_index: 1,
        is_correct: false,
        question_type: 'MCQ_SINGLE',
        topic_tag: 'Hàm số',
        cognitive_level: 'UNDERSTAND',
      },
      {
        question_id: 'q3',
        question_index: 2,
        is_correct: false,
        question_type: 'TRUE_FALSE_GROUP',
        topic_tag: 'Tích phân',
        cognitive_level: 'APPLY',
      },
      {
        question_id: 'q4',
        question_index: 3,
        is_correct: true,
        question_type: 'SHORT_ANSWER',
        topic_tag: 'Hình học Oxyz',
        cognitive_level: 'HIGH_APPLY',
      },
      {
        question_id: 'q5',
        question_index: 4,
        is_correct: false,
        question_type: 'ESSAY',
        topic_tag: 'Tích phân',
        cognitive_level: 'HIGH_APPLY',
      },
    ];

    const timingsMs = {
      q1: 20_000,
      q2: 40_000,
      q3: 60_000,
      q4: 30_000,
      q5: 100_000,
    };

    const report = computeLocalDiagnosticReport(items, timingsMs);
    expect(report.total_time_ms).toBe(250_000);
    expect(report.avg_time_ms).toBe(50_000);
    expect(Number.isNaN(report.avg_time_ms)).toBe(false);

    // Weak topics (< 60%): Tích phân (0%), Hàm số (50%)
    expect(report.weak_topics).toEqual(['Tích phân', 'Hàm số']);
    expect(report.wrong_question_ids).toEqual(['q2', 'q3', 'q5']);
    expect(report.wrong_question_indices).toEqual([1, 2, 4]);

    // 4 GDPT types all represented cleanly
    expect(report.question_type_breakdown.map((b) => b.key)).toEqual([
      'MCQ_SINGLE',
      'TRUE_FALSE_GROUP',
      'SHORT_ANSWER',
      'ESSAY',
    ]);
    const mcqBucket = report.question_type_breakdown.find((b) => b.key === 'MCQ_SINGLE')!;
    expect(mcqBucket.correct).toBe(1);
    expect(mcqBucket.total).toBe(2);
    expect(mcqBucket.accuracy_pct).toBe(50);
    expect(mcqBucket.avg_time_ms).toBe(30_000);

    // Bloom order: NB -> TH -> VD -> VDC
    expect(report.bloom_breakdown.map((b) => b.key)).toEqual([
      'REMEMBER',
      'UNDERSTAND',
      'APPLY',
      'HIGH_APPLY',
    ]);

    // Empty input produces zero NaN everywhere
    const empty = computeLocalDiagnosticReport([]);
    expect(empty.avg_time_ms).toBe(0);
    expect(empty.total_time_ms).toBe(0);
    expect(empty.topic_breakdown).toEqual([]);
    expect(empty.weak_topics).toEqual([]);

    // Friendly Vietnamese timing & proctor labels (zero raw 'ms' jargon)
    expect(formatAvgTimePerQuestion(50_000)).toBe('50 giây / câu');
    expect(formatAvgTimePerQuestion(95_000)).toBe('1 phút 35 giây / câu');
    expect(formatAvgTimePerQuestion(0)).toBe('Chưa có dữ liệu');
    expect(formatAvgTimePerQuestion(45_000)).not.toMatch(/\bms\b/i);
    expect(formatProctorEventLabel('visibility_hidden')).toContain('Chuyển tab');
    expect(formatProctorEventLabel('fullscreen_exit')).toContain('toàn màn hình');
  });

  it('builds print-ready B&W HTML for N shuffled codes + Master Answer Key with strict XSS escaping', async () => {
    const xssPayload = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
    const rawVariants = await generateExamVariants(
      {
        id: 'exam-print-1',
        title: `Đề Kiểm Tra ${xssPayload}`,
        passages: [
          {
            id: 'p1',
            title: `Bài đọc ${xssPayload}`,
            content: 'Đoạn văn dùng chung cho câu 1 và câu 2.',
            question_indices: [0, 1],
          },
        ],
        questions: [
          {
            id: 'q1',
            section: 'PART_I',
            question_type: 'MCQ_SINGLE',
            passage_id: 'p1',
            content: `Câu hỏi 1 ${xssPayload}`,
            options: ['Đáp án <A>', 'Đáp án "B"', "Đáp án 'C'", 'Đáp án & D'],
            correct_index: 0,
          },
          {
            id: 'q2',
            section: 'PART_I',
            question_type: 'MCQ_SINGLE',
            passage_id: 'p1',
            content: 'Câu hỏi 2 thuộc bài đọc',
            options: ['1', '2', '3', '4'],
            correct_index: 2,
          },
          {
            id: 'q3',
            section: 'PART_II',
            question_type: 'TRUE_FALSE_GROUP',
            content: 'Xét tính đúng sai các mệnh đề sau:',
            true_false_items: [
              { id: 'a', content: 'Mệnh đề a', is_true: true },
              { id: 'b', content: 'Mệnh đề b', is_true: false },
            ],
          },
          {
            id: 'q4',
            section: 'PART_III',
            question_type: 'SHORT_ANSWER',
            content: 'Tính giá trị biểu thức $2^3$.',
            accepted_answers: ['8'],
          },
        ],
      },
      4,
      101,
      {
        shuffle_questions: true,
        shuffle_options: true,
        keep_sections_ordered: true,
        keep_passages_contiguous: true,
      }
    );

    const normalized = normalizeVariantsPreview(rawVariants, {
      title: `Đề Kiểm Tra ${xssPayload}`,
      organization: 'TRƯỜNG THPT CHUYÊN <TEST>',
      subject: 'Toán học',
      duration_minutes: 45,
      passages: [
        {
          id: 'p1',
          title: `Bài đọc ${xssPayload}`,
          content: 'Đoạn văn dùng chung cho câu 1 và câu 2.',
          question_indices: [0, 1],
        },
      ],
    });

    expect(normalized.codes).toEqual(['101', '102', '103', '104']);
    expect(normalized.master_answer_key_matrix.length).toBe(4);

    const html = buildPrintableVariantsHtml({
      title: normalized.title,
      organization: normalized.organization,
      subject: normalized.subject,
      durationMinutes: normalized.duration_minutes,
      codes: normalized.codes,
      variants: normalized.variants,
      masterMatrix: normalized.master_answer_key_matrix,
      passages: normalized.passages,
    });

    // All 4 codes + print page breaks + Master Answer Key present
    expect(html).toContain('MÃ ĐỀ: 101');
    expect(html).toContain('MÃ ĐỀ: 102');
    expect(html).toContain('MÃ ĐỀ: 103');
    expect(html).toContain('MÃ ĐỀ: 104');
    expect(html).toContain('@media print');
    expect(html).toContain('BẢNG ĐÁP ÁN TỔNG HỢP (4 MÃ ĐỀ)');
    expect(html).toContain('Đoạn văn dùng chung cho câu 1 và câu 2.');

    // Strict XSS escaping: zero unescaped script/img tags!
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain(escapeHtml(xssPayload));
    expect(escapeHtml(`& < > " '`)).toBe('&amp; &lt; &gt; &quot; &#39;');
  });

  it('computes multi-sheet gradebook summary & 7-bin score distribution with exact invariants', () => {
    // 10 scores spanning all 7 buckets: 0-2, 2-4, 4-5, 5-6.5, 6.5-8, 8-9, 9-10
    const scores = [1.5, 3.0, 4.5, 5.0, 6.0, 7.0, 7.5, 8.0, 8.5, 9.5];
    const stats = buildGradebookSummaryAndDistribution(scores);

    expect(stats.totalCount).toBe(10);
    expect(stats.min).toBe(1.5);
    expect(stats.max).toBe(9.5);
    expect(stats.average).toBe(6.05);
    // Even count median: average of 5th (6.0) and 6th (7.0) = 6.5
    expect(stats.median).toBe(6.5);
    // >= 5.0: 5.0, 6.0, 7.0, 7.5, 8.0, 8.5, 9.5 => 7/10 = 70%
    expect(stats.passCount).toBe(7);
    expect(stats.passRatePct).toBe(70);
    // >= 8.0: 8.0, 8.5, 9.5 => 3/10 = 30%
    expect(stats.excellentCount).toBe(3);
    expect(stats.excellentRatePct).toBe(30);

    // Exact 7 buckets and sum(counts) === totalCount
    expect(stats.distribution.map((b) => b.range)).toEqual([
      '0–2',
      '2–4',
      '4–5',
      '5–6.5',
      '6.5–8',
      '8–9',
      '9–10',
    ]);
    expect(stats.distribution.map((b) => b.count)).toEqual([1, 1, 1, 2, 2, 2, 1]);
    const bucketSum = stats.distribution.reduce((acc, b) => acc + b.count, 0);
    expect(bucketSum).toBe(stats.totalCount);

    // Odd count median check
    const oddStats = buildGradebookSummaryAndDistribution([9, 3, 7]);
    expect(oddStats.median).toBe(7);
    expect(oddStats.distribution.reduce((acc, b) => acc + b.count, 0)).toBe(3);

    // Empty / invalid input check (zero NaN)
    const emptyStats = buildGradebookSummaryAndDistribution([Number.NaN, Number.POSITIVE_INFINITY]);
    expect(emptyStats.totalCount).toBe(0);
    expect(emptyStats.average).toBe(0);
    expect(emptyStats.median).toBe(0);
    expect(emptyStats.passRatePct).toBe(0);
    expect(emptyStats.distribution.reduce((acc, b) => acc + b.count, 0)).toBe(0);

    // Excel formula-injection sanitizer check
    expect(sanitizeSpreadsheetCell('=CMD|"/C calc"!A0')).toBe('\'=CMD|"/C calc"!A0');
    expect(sanitizeSpreadsheetCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('Nguyễn Văn A')).toBe('Nguyễn Văn A');
  });
});
