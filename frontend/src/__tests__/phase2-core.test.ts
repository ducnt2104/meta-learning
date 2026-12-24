import { describe, expect, it } from 'vitest';
import {
  fsrsBatchPrioritize,
  fsrsSchedule,
  scoreExamSections,
  searchIndexBuild,
  searchIndexClear,
  searchIndexQuery,
  validateExamScoring,
} from '@/lib/wasm';
import { formatMilli } from '@/types/v2';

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
  expect(fs.existsSync(full), `Missing expected file ${relPath}`).toBe(true);
  return fs.readFileSync(full, 'utf-8');
}

describe('Phase 2 Frontend Core — WASM Bridge, Section Scoring, Inbox & Admin v2', () => {
  it('validates Mode 1 (per_section_total) & Mode 2 (per_question_by_part) in exact millipoints', async () => {
    const mode1 = await validateExamScoring({
      mode: 'per_section_total',
      section_counts: { PART_I: 12, PART_II: 4, PART_III: 6, PART_IV: 0 },
      section_totals_milli: { PART_I: 3000, PART_II: 4000, PART_III: 3000, PART_IV: 0 },
      tf_tiers_milli: [0, 100, 250, 500, 1000],
    });
    expect(mode1.valid).toBe(true);
    expect(mode1.total_max_milli).toBe(10000);
    expect(mode1.total_max_display).toBe('10');
    const part1 = mode1.sections.find((s) => s.section === 'PART_I');
    expect(part1?.per_question_base_milli).toBe(250);

    const mode2 = await validateExamScoring({
      mode: 'per_question_by_part',
      section_counts: { PART_I: 18, PART_II: 4, PART_III: 6, PART_IV: 0 },
      per_question_milli: { PART_I: 250, PART_II: 1000, PART_III: 250, PART_IV: 0 },
      tf_tiers_milli: [0, 100, 250, 500, 1000],
    });
    expect(mode2.valid).toBe(true);
    expect(mode2.total_max_milli).toBe(10000);
    expect(formatMilli(1250)).toBe('1.25');

    // Rejects non-monotonic Part II tiers
    const badTiers = await validateExamScoring({
      mode: 'per_question_by_part',
      section_counts: { PART_I: 0, PART_II: 2, PART_III: 0, PART_IV: 0 },
      per_question_milli: { PART_II: 1000 },
      tf_tiers_milli: [0, 500, 250, 750, 1000],
    });
    expect(badTiers.valid).toBe(false);
    expect(badTiers.errors.length).toBeGreaterThan(0);
  });

  it('scores sections, runs stateful Vietnamese search index, and schedules FSRS-5 cards', async () => {
    const scored = await scoreExamSections(
      [
        {
          id: 'q1',
          content: '1 + 1 = ?',
          options: ['1', '2', '3', '4'],
          correct_index: 1,
          section: 'PART_I',
          question_type: 'MCQ_SINGLE',
          points_centi: 50,
        },
      ],
      [{ question_id: 'q1', selected_index: 1 }]
    );
    expect(scored.correct_count).toBe(1);
    expect(scored.total_awarded_milli).toBeGreaterThan(0);

    const build = await searchIndexBuild('phase2_test', [
      { id: 'lab-1', title: 'Dao động điều hòa con lắc lò xo', subject: 'Vật lí', grade: 'Lớp 11' },
      { id: 'lab-2', title: 'Đồ thị hàm số bậc ba', subject: 'Toán học', grade: 'Lớp 12' },
    ]);
    expect(build.count).toBe(2);

    const queryRes = await searchIndexQuery('phase2_test', 'con lac lo xo', { subject: 'Vật lý' }, 10);
    expect(queryRes.results.length).toBeGreaterThan(0);
    expect(queryRes.results[0].id).toBe('lab-1');

    const cleared = await searchIndexClear('phase2_test');
    expect(cleared.removed).toBe(true);

    const now = Date.now();
    const sched = await fsrsSchedule({ id: 'card-1', state: 'new' }, 3, now);
    expect(sched.next_review_ms).toBeGreaterThan(now);
    expect(sched.previews).toHaveLength(4);

    const prio = await fsrsBatchPrioritize(
      [
        { id: 'c1', next_review_ms: now - 86_400_000, state: 'review', stability: 2 },
        { id: 'c2', next_review_ms: now + 86_400_000 * 5, state: 'review', stability: 10 },
      ],
      now,
      10
    );
    expect(prio.items[0].id).toBe('c1');
    expect(prio.due_count).toBeGreaterThanOrEqual(1);
  });

  it('wires SectionScoringPanel into both Main Exam & Sub-Exam in ExamCreatorPage without buried <details>', () => {
    const creatorSrc = readSrc('pages/ExamCreatorPage.tsx');
    expect(creatorSrc).toContain('SectionScoringPanel');
    expect(creatorSrc).toContain('section_scoring');
    expect(creatorSrc).not.toContain('Cấu hình Giám sát thi & Bảng điểm Phần II Đúng/Sai');
  });

  it('wires Inbox route, GiftcodeRedeemModal, AudioProvider & Admin v2 panels cleanly', () => {
    const appSrc = readSrc('App.tsx');
    expect(appSrc).toContain('path="/inbox"');
    expect(appSrc).toContain('<AudioProvider>');

    const adminSrc = readSrc('pages/AdminDashboardPage.tsx');
    expect(adminSrc).toContain('AdminGiftcodesPanel');
    expect(adminSrc).toContain('AdminMailComposerPanel');
    expect(adminSrc).toContain('AdminAuditLogsPanel');
    expect(adminSrc).toContain('AdminUserResourceModal');

    const inboxSrc = readSrc('pages/InboxPage.tsx');
    expect(inboxSrc).toContain('claimAllMail');
    expect(inboxSrc).toContain('GiftcodeRedeemModal');

    const apiSrc = readSrc('lib/api.ts');
    expect(apiSrc).toContain('/api/inbox/claim-all');
    expect(apiSrc).toContain('/api/giftcodes/redeem');
    expect(apiSrc).toContain('/api/admin/giftcodes');
    expect(apiSrc).toContain('/api/admin/mail/send');
    expect(apiSrc).toContain('/api/admin/audit-logs');
    expect(apiSrc).toContain('/resources');
  });
});
