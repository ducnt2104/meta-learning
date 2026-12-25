import { beforeEach, describe, expect, it } from 'vitest';
import {
  evaluateQuestionConfidence,
  filterQuestionsByReviewMode,
} from '@/components/exams/ExamSplitViewInspector';
import {
  ingestExamFiles,
  sanitizeQuestionsForPublish,
  validateCustomExamCode,
} from '@/lib/examFileIngest';
import {
  generateFlashcardsLocal,
  generateStudySummaryLocal,
  getLocalAiMode,
  normalizeOcrTextLocal,
  probeDeviceHardware,
  resolveExecutionRoute,
  setLocalAiMode,
  suggestBloomLevelLocal,
} from '@/lib/localAiEngine';
import {
  clearAllLocalPacks,
  downloadLocalPack,
  formatBytesHuman,
  getLocalStorageSummary,
} from '@/lib/localAssetCache';
import type { Question } from '@/types';

function build50QuestionGdpt2018ExamText(): string {
  const lines: string[] = [
    'SỞ GD&ĐT ĐỒNG NAI — TRƯỜNG THPT NAM CÁT TIÊN',
    'ĐỀ KIỂM TRA HỌC KÌ I — NĂM HỌC 2025-2026',
    'Môn: Toán học — Lớp 12 — Thời gian làm bài: 90 phút — Mã đề: 105',
    '',
    'PHẦN I. TRẮC NGHIỆM NHIỀU PHƯƠNG ÁN LỰA CHỌN',
    'Đọc đoạn văn sau và trả lời từ câu 1 đến câu 3:',
    'Cho hàm số $y = f(x) = x^3 - 3x + 2$ xác định và liên tục trên $\\mathbb{R}$.',
  ];

  // 34 MCQ questions (1..34)
  for (let i = 1; i <= 34; i++) {
    lines.push(`Câu ${i}: Tính giá trị biểu thức bậc hai ứng với tham số $k = ${i}$ của hàm số $f(x) = x^2 + ${i}x$.`);
    lines.push(`*A. Giá trị ${i * 2}`);
    lines.push(`B. Giá trị ${i * 2 + 1}`);
    lines.push(`C. Giá trị ${i * 2 - 1}`);
    lines.push(`D. Giá trị ${i * 3}`);
  }

  // 8 True/False questions (35..42)
  lines.push('', 'PHẦN II. TRẮC NGHIỆM ĐÚNG SAI');
  for (let i = 35; i <= 42; i++) {
    lines.push(`Câu ${i}: Xét hàm số $g(x) = x^2 - ${i - 30}x + 1$ trên khoảng $(0; +\\infty)$.`);
    lines.push(`*a) Đạo hàm bậc nhất là $g'(x) = 2x - ${i - 30}$.`);
    lines.push(`b) Hàm số đồng biến trên toàn bộ trục số thực.`);
    lines.push(`*c) Đồ thị hàm số cắt trục tung tại điểm $(0; 1)$.`);
    lines.push(`d) Giá trị lớn nhất của hàm số bằng $10$.`);
  }

  // 6 Short Answer questions (43..48)
  lines.push('', 'PHẦN III. TRẢ LỜI NGẮN');
  for (let i = 43; i <= 48; i++) {
    lines.push(`Câu ${i}: Tính tích phân $\\int_0^1 ${i - 40}x\\,dx$ (làm tròn đến 1 chữ số thập phân).`);
  }

  // 2 Essay questions (49..50)
  lines.push('', 'PHẦN IV. TỰ LUẬN');
  lines.push('Câu 49: (1,0 điểm) Chứng minh rằng phương trình $x^3 + 3x - 2 = 0$ có đúng một nghiệm thực.');
  lines.push('Câu 50: (1,0 điểm) Tìm tất cả các giá trị nguyên của tham số m để hàm số đạt cực trị.');

  lines.push('', 'ĐÁP ÁN:');
  lines.push('43: 1,5 | 44: 2 | 45: 2,5 | 46: 3 | 47: 3,5 | 48: 4');
  lines.push('Lời giải Câu 1: Thay trực tiếp giá trị tham số vào biểu thức hàm số để rút gọn.');

  return lines.join('\n');
}

describe('v5 Phase 3 — Local Multi-File Exam Auto-Builder, Hardware Probe & Cache Manager', () => {
  beforeEach(async () => {
    setLocalAiMode('auto');
    await clearAllLocalPacks();
  });

  it('ingests multi-file 50-question GDPT 2018 exam into full Metadata, Passages & Confidence in < 2s', async () => {
    const partA = build50QuestionGdpt2018ExamText();
    const extraFile = new File(
      ['\nCâu 51: Câu bổ sung không có đáp án để kiểm tra chỉ báo vàng?\nA. Một\nB. Hai\nC. Ba\nD. Bốn'],
      'bo-sung.txt',
      { type: 'text/plain' }
    );
    const mainFile = new File([partA], 'de-thi-toan-12.txt', { type: 'text/plain' });

    const stages: string[] = [];
    const t0 = performance.now();
    const draft = await ingestExamFiles([mainFile, extraFile], {
      onProgress: (p) => stages.push(p.stage),
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(2000);
    expect(stages).toContain('reading');
    expect(stages).toContain('ast_parse');
    expect(stages).toContain('done');

    expect(draft.sourceFilenames).toEqual(['de-thi-toan-12.txt', 'bo-sung.txt']);
    expect(draft.sourceBlocks).toHaveLength(2);
    expect(draft.metadata.duration_minutes).toBe(90);
    expect(draft.metadata.original_code).toBe('105');
    expect(draft.metadata.school_year).toBe('2025-2026');
    expect(draft.passages.length).toBeGreaterThanOrEqual(1);
    expect(draft.questions.length).toBeGreaterThanOrEqual(35);
    expect(draft.greenCount + draft.yellowCount).toBe(draft.questions.length);
    expect(draft.greenCount).toBeGreaterThan(0);
  });

  it('probes hardware safely and routes constrained devices cleanly without crashes', async () => {
    // Low-spec phone (2GB RAM, 2 cores, no WebGPU)
    const lightHw = await probeDeviceHardware({
      hasWebGpu: false,
      deviceMemoryGb: 2,
      cpuCores: 2,
      storageQuotaMb: 256,
    });
    expect(lightHw.tier).toBe('light');
    expect(lightHw.recommendedMode).toBe('cloud');
    expect(resolveExecutionRoute('parse', lightHw, 'auto', true)).toBe('tier0_local');
    expect(resolveExecutionRoute('ocr_fix', lightHw, 'auto', true)).toBe('tier2_cloud_sse');
    expect(resolveExecutionRoute('ocr_fix', lightHw, 'auto', false)).toBe('tier0_local');

    // High-spec desktop (16GB RAM, 8 cores, WebGPU available)
    const highHw = await probeDeviceHardware({
      hasWebGpu: true,
      gpuAdapterName: 'Discrete GPU',
      deviceMemoryGb: 16,
      cpuCores: 8,
      storageQuotaMb: 4096,
    });
    expect(highHw.tier).toBe('high');
    expect(resolveExecutionRoute('ocr_fix', highHw, 'auto', true)).toBe('tier1_local_pack');
    expect(resolveExecutionRoute('ocr_fix', highHw, 'cloud', true)).toBe('tier2_cloud_sse');

    // Mode persistence
    setLocalAiMode('local');
    expect(getLocalAiMode()).toBe('local');
    setLocalAiMode('auto');
    expect(getLocalAiMode()).toBe('auto');

    // Deterministic offline study helpers
    expect(normalizeOcrTextLocal('Cầu 1: H2O + CO2 >= 0', 'Hóa học')).toContain('Câu 1:');
    expect(normalizeOcrTextLocal('Cầu 1: H2O + CO2 >= 0', 'Hóa học')).toContain('\\mathrm{H_2O}');
    expect(suggestBloomLevelLocal('Tìm tất cả các giá trị nguyên của tham số m để hàm số đạt cực trị')).toBe(
      'HIGH_APPLY'
    );
    expect(suggestBloomLevelLocal('Phát biểu nào sau đây là đúng về định nghĩa đạo hàm?')).toBe(
      'REMEMBER'
    );
    expect(generateStudySummaryLocal('Định luật Ôm phát biểu cường độ dòng điện tỉ lệ thuận với hiệu điện thế.').length).toBe(1);
    expect(
      generateFlashcardsLocal([
        { content: '2 + 2 = ?', options: ['3', '4'], correct_index: 1, explanation: 'Cộng cơ bản' },
      ])[0].back
    ).toContain('B. 4');
  });

  it('filters yellow confidence questions, validates 6-12 char exam codes, and manages local packs cache', async () => {
    const sampleQuestions: Question[] = [
      {
        id: 'q-ok',
        content: 'Đạo hàm của $x^3$ là gì?',
        options: ['$3x^2$', '$x^2$', '$3x$', '$x^3$'],
        correct_index: 0,
        question_type: 'MCQ_SINGLE',
        section: 'PART_I',
      },
      {
        id: 'q-missing-key',
        content: 'Câu chưa có đáp án đúng để kiểm tra lọc vàng',
        options: ['A1', 'B1', 'C1', 'D1'],
        correct_index: null,
        question_type: 'MCQ_SINGLE',
        section: 'PART_I',
      },
      {
        id: 'q-short-bad',
        content: 'Câu trả lời ngắn vượt quá 4 ký tự chuẩn A50',
        options: [],
        accepted_answers: ['123456'],
        question_type: 'SHORT_ANSWER',
        section: 'PART_III',
      },
    ];

    expect(evaluateQuestionConfidence(sampleQuestions[0]).status).toBe('green');
    expect(evaluateQuestionConfidence(sampleQuestions[1]).status).toBe('yellow');
    expect(evaluateQuestionConfidence(sampleQuestions[2]).status).toBe('yellow');

    const onlyYellow = filterQuestionsByReviewMode(sampleQuestions, true);
    expect(onlyYellow).toHaveLength(2);
    expect(onlyYellow.map((x) => x.question.id)).toEqual(['q-missing-key', 'q-short-bad']);
    expect(filterQuestionsByReviewMode(sampleQuestions, false)).toHaveLength(3);

    // Custom exam code validation (6-12 uppercase alphanumeric)
    expect(validateCustomExamCode('').valid).toBe(true);
    expect(validateCustomExamCode('TOAN12A1').valid).toBe(true);
    expect(validateCustomExamCode('toan-2026').normalized).toBe('TOAN2026');
    expect(validateCustomExamCode('ABC').valid).toBe(false);
    expect(validateCustomExamCode('ABCDEFGHIJKLM').valid).toBe(false);

    // Local cache manager download + summary + clear
    const progressEvents: number[] = [];
    const meta = await downloadLocalPack('offline_study_pack', (p) => progressEvents.push(p.percent));
    expect(meta.id).toBe('offline_study_pack');
    expect(progressEvents[progressEvents.length - 1]).toBe(100);

    const summary = await getLocalStorageSummary();
    expect(summary.installedPacks.offline_study_pack).not.toBeNull();
    expect(summary.packsBytes).toBeGreaterThan(0);
    expect(formatBytesHuman(5_600_000)).toBe('5.3 MB');

    await clearAllLocalPacks();
    const afterClear = await getLocalStorageSummary();
    expect(afterClear.installedPacks.offline_study_pack).toBeNull();
    expect(afterClear.packsBytes).toBe(0);
  });

  it('sanitizes all 4 GDPT question types with non-negative integer correct_index before publish', () => {
    const raw: Array<Question & { source_line?: number; source_snippet?: string }> = [
      {
        id: 'q-mcq-null',
        content: 'MCQ chưa xác định đáp án',
        options: ['A', 'B', 'C', 'D'],
        correct_index: null,
        question_type: 'MCQ_SINGLE',
        section: 'PART_I',
        source_line: 12,
        source_snippet: 'Câu 1',
      },
      {
        id: 'q-mcq-oob',
        content: 'MCQ chỉ số vượt quá số phương án',
        options: ['Đúng', 'Sai'],
        correct_index: 9,
        question_type: 'MCQ_SINGLE',
        section: 'PART_I',
      },
      {
        id: 'q-tf',
        content: 'Câu Đúng/Sai',
        options: [],
        correct_index: null,
        question_type: 'TRUE_FALSE_GROUP',
        section: 'PART_II',
      },
      {
        id: 'q-short',
        content: 'Câu trả lời ngắn',
        options: [],
        correct_index: null,
        accepted_answers: ['3,5'],
        question_type: 'SHORT_ANSWER',
        section: 'PART_III',
      },
      {
        id: 'q-essay',
        content: 'Câu tự luận',
        options: [],
        correct_index: null,
        sample_answer: 'Chứng minh theo định lý',
        question_type: 'ESSAY',
        section: 'PART_IV',
      },
    ];

    const sanitized = sanitizeQuestionsForPublish(raw);
    const serialized = JSON.parse(JSON.stringify(sanitized)) as Array<Record<string, unknown>>;
    expect(serialized).toHaveLength(5);
    for (const q of serialized) {
      expect(typeof q.correct_index).toBe('number');
      expect(Number.isInteger(q.correct_index)).toBe(true);
      expect(q.correct_index as number).toBeGreaterThanOrEqual(0);
      expect(q.source_line).toBeUndefined();
      expect(q.source_snippet).toBeUndefined();
    }
    expect(serialized[1].correct_index).toBe(0);
  });
});
