import { describe, expect, it } from 'vitest';
import {
  advanceSpacedSession,
  createSpacedSession,
  examDifficultyLabel,
  examVisibilityLabel,
  extractExamCodeFromInput,
  formatReviewAnswer,
  isExamInTrash,
  markExamRestored,
  markExamSoftDeleted,
  matchesDurationBucket,
  normalizeExamVisibility,
  removeExamFromList,
  resolveDurationBucketBounds,
  revealSpacedCard,
  sanitizePreviewSampleQuestion,
} from '@/lib/examStudioHelpers';
import type { MyExamStudioItem, SpacedRepetitionCard } from '@/types';

type NodeFsModule = {
  readFileSync(filePath: string, encoding: 'utf-8'): string;
  existsSync(filePath: string): boolean;
};
type NodePathModule = {
  resolve(...paths: string[]): string;
  dirname(filePath: string): string;
};
type NodeUrlModule = {
  fileURLToPath(url: string): string;
};

const loadNodeBuiltin = async <T>(specifier: string): Promise<T> =>
  (await import(/* @vite-ignore */ specifier)) as T;

const fs = await loadNodeBuiltin<NodeFsModule>('node:fs');
const path = await loadNodeBuiltin<NodePathModule>('node:path');
const { fileURLToPath } = await loadNodeBuiltin<NodeUrlModule>('node:url');

const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readSrc(relPath: string): string {
  const full = path.resolve(SRC_ROOT, relPath);
  expect(fs.existsSync(full), `Missing file ${relPath}`).toBe(true);
  return fs.readFileSync(full, 'utf-8');
}

describe('Phase 4 Exam Studio, Public Library & Spaced Repetition', () => {
  it('normalizes canonical and alias exam visibilities and returns Vietnamese labels', () => {
    expect(normalizeExamVisibility('PUBLIC')).toBe('PUBLIC_COMMUNITY');
    expect(normalizeExamVisibility('PUBLIC_COMMUNITY')).toBe('PUBLIC_COMMUNITY');
    expect(normalizeExamVisibility('UNLISTED')).toBe('LINK_ONLY');
    expect(normalizeExamVisibility('LINK_ONLY')).toBe('LINK_ONLY');
    expect(normalizeExamVisibility('CLASSROOM')).toBe('CLASS_ASSIGNED');
    expect(normalizeExamVisibility('CLASS_ASSIGNED')).toBe('CLASS_ASSIGNED');
    expect(normalizeExamVisibility('PRIVATE')).toBe('PRIVATE');
    expect(normalizeExamVisibility(undefined)).toBe('PRIVATE');

    expect(examVisibilityLabel('PUBLIC')).toBe('Công khai');
    expect(examVisibilityLabel('UNLISTED')).toBe('Chỉ có link');
    expect(examVisibilityLabel('CLASSROOM')).toBe('Gán vào lớp');
    expect(examVisibilityLabel('PRIVATE')).toBe('Riêng tư');
    expect(examDifficultyLabel('hard')).toBe('Nâng cao');
  });

  it('resolves and filters duration buckets accurately', () => {
    expect(resolveDurationBucketBounds('all')).toEqual({});
    expect(resolveDurationBucketBounds('under_15')).toEqual({ durationMax: 15 });
    expect(resolveDurationBucketBounds('15_45')).toEqual({ durationMin: 15, durationMax: 45 });
    expect(resolveDurationBucketBounds('45_90')).toEqual({ durationMin: 45, durationMax: 90 });
    expect(resolveDurationBucketBounds('over_90')).toEqual({ durationMin: 90 });

    expect(matchesDurationBucket(10, 'under_15')).toBe(true);
    expect(matchesDurationBucket(20, 'under_15')).toBe(false);
    expect(matchesDurationBucket(45, '15_45')).toBe(true);
    expect(matchesDurationBucket(60, '45_90')).toBe(true);
    expect(matchesDurationBucket(120, 'over_90')).toBe(true);
    expect(matchesDurationBucket(60, 'over_90')).toBe(false);
  });

  it('strips all answer keys and explanations in safe preview sanitizer (zero answer leak)', () => {
    const rawFromServer: Record<string, unknown> = {
      index: 0,
      question_type: 'MCQ_SINGLE',
      content: 'Đạo hàm của $x^2$ là gì?',
      options: ['2x', 'x', '2', 'x^2'],
      correct_answer: 0,
      correct_index: 0,
      correct_answers: ['2x'],
      answer_key: 'A',
      explanation: 'Áp dụng quy tắc lũy thừa.',
      solution: '2x',
    };

    const sanitized = sanitizePreviewSampleQuestion(rawFromServer, 0);
    expect(sanitized).toEqual({
      index: 0,
      question_type: 'MCQ_SINGLE',
      content: 'Đạo hàm của $x^2$ là gì?',
      options: ['2x', 'x', '2', 'x^2'],
    });
    const keys = Object.keys(sanitized);
    expect(keys).not.toContain('correct_answer');
    expect(keys).not.toContain('correct_index');
    expect(keys).not.toContain('correct_answers');
    expect(keys).not.toContain('answer_key');
    expect(keys).not.toContain('explanation');
    expect(keys).not.toContain('solution');
  });

  it('handles soft-delete, trash, restore, and permanent remove list transitions cleanly', () => {
    const base: MyExamStudioItem[] = [
      {
        id: 'ex-1',
        code: 'TOAN12A',
        title: 'Đề Toán 12',
        subject: 'Toán học',
        grade: 'Lớp 12',
        duration_minutes: 45,
        question_count: 30,
        visibility: 'PUBLIC_COMMUNITY',
        class_ids: [],
        is_published: true,
        attempts_count: 14,
        avg_score: 7.8,
        rating_avg: 4.7,
        bookmark_count: 5,
        created_at: '2026-12-20T00:00:00Z',
        deleted_at: null,
      },
    ];

    expect(isExamInTrash(base[0])).toBe(false);
    const trashed = markExamSoftDeleted(base, 'ex-1', '2026-12-25T00:00:00Z');
    expect(isExamInTrash(trashed[0])).toBe(true);

    const restored = markExamRestored(trashed, 'ex-1');
    expect(isExamInTrash(restored[0])).toBe(false);

    const removed = removeExamFromList(restored, 'ex-1');
    expect(removed).toHaveLength(0);
  });

  it('runs Spaced Repetition session state transitions cleanly from reveal -> rate -> complete', () => {
    const cards: SpacedRepetitionCard[] = [
      { id: 'm1', question_content: 'Câu sai 1', correct_answer_display: 'A' },
      { id: 'm2', question_content: 'Câu sai 2', correct_answer_display: 'B' },
    ];

    let state = createSpacedSession(cards);
    expect(state.completed).toBe(false);
    expect(state.currentIndex).toBe(0);
    expect(state.revealed).toBe(false);

    state = revealSpacedCard(state);
    expect(state.revealed).toBe(true);

    // Rate "Quên" (quality 1)
    state = advanceSpacedSession(state, 1);
    expect(state.currentIndex).toBe(1);
    expect(state.revealed).toBe(false);
    expect(state.reviewedCount).toBe(1);
    expect(state.againCount).toBe(1);
    expect(state.recalledCount).toBe(0);
    expect(state.completed).toBe(false);

    // Reveal & Rate "Tốt" (quality 4)
    state = revealSpacedCard(state);
    state = advanceSpacedSession(state, 4);
    expect(state.reviewedCount).toBe(2);
    expect(state.recalledCount).toBe(1);
    expect(state.againCount).toBe(1);
    expect(state.completed).toBe(true);
  });

  it('extracts exam codes from raw slugs or full URLs and formats review answers cleanly', () => {
    expect(extractExamCodeFromInput('K7M9P2X4Q8')).toBe('K7M9P2X4Q8');
    expect(
      extractExamCodeFromInput('https://metalearn.vn/exam/de-thi-toan-12?ref=share')
    ).toBe('de-thi-toan-12');
    expect(formatReviewAnswer(1, ['x', '2x', '3x'])).toBe('B: 2x');
    expect(formatReviewAnswer({ a: true, b: false })).toBe('A) Đúng · B) Sai');
    expect(formatReviewAnswer(null)).toBe('(Bỏ trống)');
  });

  it('enforces zero window.prompt/alert/confirm and zero TODO/FIXME across Phase 4 files', () => {
    const files = [
      'types/exams.ts',
      'lib/examStudioHelpers.ts',
      'components/exams/ExamPreviewModal.tsx',
      'components/exams/PublicExamsTab.tsx',
      'components/exams/MyExamStudioTab.tsx',
      'components/exams/SubmissionReviewModal.tsx',
      'components/exams/SpacedRepetitionRunner.tsx',
      'components/exams/HistorySpacedRepTab.tsx',
      'pages/JoinExamPage.tsx',
      'pages/ExamAnalyticsPage.tsx',
    ];
    for (const rel of files) {
      const src = readSrc(rel);
      expect(src, `${rel} must not call native prompt/alert/confirm`).not.toMatch(
        /window\.(prompt|alert|confirm)/
      );
      expect(src, `${rel} must not contain TODO/FIXME`).not.toMatch(/\b(TODO|FIXME)\b/);
    }
  });
});
