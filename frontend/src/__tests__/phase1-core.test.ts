import { describe, expect, it } from 'vitest';
import {
  HANDBOOK_CHAPTERS,
  TOTAL_HANDBOOK_CHAPTERS,
} from '@/handbook/handbookData';
import {
  FREE_THEME_IDS,
  THEME_CATALOG,
  normalizeSettings,
} from '@/contexts/ThemeContext';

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

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(THIS_DIR, '..');

function readSrc(relPath: string): string {
  const full = path.resolve(SRC_ROOT, relPath);
  expect(fs.existsSync(full), `Missing expected file ${relPath}`).toBe(true);
  return fs.readFileSync(full, 'utf-8');
}

describe('Phase 1 Frontend Core — Architectural & UX Regression Guards', () => {
  it('mounts ScrollToTop and root NotificationProvider inside App.tsx', () => {
    const appSrc = readSrc('App.tsx');
    expect(appSrc).toContain('ScrollToTop');
    expect(appSrc).toContain('<ScrollToTop />');
    expect(appSrc).toContain('<NotificationProvider>');
    expect(appSrc).toContain('hideFloatingTrigger');

    const scrollSrc = readSrc('components/ScrollToTop.tsx');
    expect(scrollSrc).toContain('window.scrollTo');
    expect(scrollSrc).toContain('[data-scroll-container]');
  });

  it('implements Portal + viewport clamping + mobile drawer in NotificationBell with shared NotificationContext', () => {
    const bellSrc = readSrc('components/NotificationBell.tsx');
    expect(bellSrc).toContain('createPortal');
    expect(bellSrc).toContain('getBoundingClientRect');
    expect(bellSrc).toContain('VIEWPORT_PADDING = 12');
    expect(bellSrc).toContain('useNotifications');
    // Must not call /api/notifications directly inside NotificationBell anymore
    expect(bellSrc).not.toContain('/api/notifications');

    const ctxSrc = readSrc('contexts/NotificationContext.tsx');
    expect(ctxSrc).toContain('inFlightRef');
    expect(ctxSrc).toContain('/api/notifications');
  });

  it('locks ThemeContext preview to RAM-only without localStorage persistence and supports ownership reconciliation', () => {
    const themeSrc = readSrc('contexts/ThemeContext.tsx');
    expect(themeSrc).toContain('startThemePreview');
    expect(themeSrc).toContain('stopThemePreview');
    expect(themeSrc).toContain('previewTheme');
    expect(themeSrc).toContain('reconcileThemeOwnership');
    expect(themeSrc).toContain('registerOwnershipChecker');
    expect(themeSrc).toContain('localStorage.setItem(LEGACY_THEME_KEY, persistedTheme)');
    expect(FREE_THEME_IDS.has('light')).toBe(true);
    expect(FREE_THEME_IDS.has('cyberpunk')).toBe(false);
    expect(THEME_CATALOG).toHaveLength(20);
    expect(normalizeSettings({ theme: 'dark' }).theme).toBe('dark');
  });

  it('renders full Part II 4-statement comparison badges and inline retry in MistakeNotebookPage', () => {
    const mistakeSrc = readSrc('pages/MistakeNotebookPage.tsx');
    expect(mistakeSrc).toContain('TfStatementComparisonList');
    expect(mistakeSrc).toContain('Bạn chọn:');
    expect(mistakeSrc).toContain('Đáp án:');
    expect(mistakeSrc).toContain('Làm lại câu này ngay');
    expect(mistakeSrc).toContain('tf_comparisons');
  });

  it('keeps Landing Quick-Join free of extra Xem hướng dẫn / Về Đội ngũ DNT buttons', () => {
    const landingSrc = readSrc('pages/LandingPage.tsx');
    expect(landingSrc).not.toContain('Xem hướng dẫn');
    expect(landingSrc).not.toContain('Về Đội ngũ DNT');

    const joinSrc = readSrc('pages/JoinExamPage.tsx');
    expect(joinSrc).not.toContain('8–12 ký tự');
    expect(joinSrc).not.toContain('chuẩn A50');
  });

  it('implements Handbook Full-Chapter Linear Flow, slim mobile header, and fixed Tiến độ đọc spacing', () => {
    expect(HANDBOOK_CHAPTERS).toHaveLength(5);
    expect(TOTAL_HANDBOOK_CHAPTERS).toBe(5);

    const handbookSrc = readSrc('components/HandbookCornerWidget.tsx');
    expect(handbookSrc).toContain('Bắt đầu hướng dẫn trực tiếp (Full Spotlight Tour)');
    expect(handbookSrc).toContain('gap-3 whitespace-nowrap');
    expect(handbookSrc).toContain('md:hidden');
    // Must not render fragmented "{ch.topics.length} mục" or "{activeChapter.order}.{topicIdx + 1}"
    expect(handbookSrc).not.toContain('ch.topics.length} mục');
    expect(handbookSrc).not.toContain('{activeChapter.order}.{topicIdx + 1}');
  });

  it('includes Mobile Sub-Navigation Pill Bar and unified FloatingQuickHub in Layout.tsx', () => {
    const layoutSrc = readSrc('components/Layout.tsx');
    expect(layoutSrc).toContain('FloatingQuickHub');
    expect(layoutSrc).toContain('Điều hướng phụ');
    expect(layoutSrc).not.toContain('StudyFocusBar variant="floating"');

    const feedbackSrc = readSrc('components/FeedbackWidget.tsx');
    expect(feedbackSrc).toContain('createPortal');
    expect(feedbackSrc).not.toContain('fixed bottom-36');
  });

  it('enforces 0 prompt-spec / marketing-bloat copy across Phase 1 frontend-core files', () => {
    const CORE_FILES = [
      'components/Layout.tsx',
      'components/SettingsDrawer.tsx',
      'components/CommandPalette.tsx',
      'components/CoinWalletBadge.tsx',
      'components/OnboardingTour.tsx',
      'components/HandbookCornerWidget.tsx',
      'components/A50AnswerSheet.tsx',
      'components/A50ShortAnswerInput.tsx',
      'components/ExamQuestionEditor.tsx',
      'components/ImportPreviewModal.tsx',
      'handbook/handbookData.ts',
      'pages/LandingPage.tsx',
      'pages/JoinExamPage.tsx',
      'pages/AboutPage.tsx',
      'pages/GuidePage.tsx',
      'pages/SettingsPage.tsx',
      'pages/StudentDashboardPage.tsx',
      'pages/TeacherDashboardPage.tsx',
      'pages/ExamCreatorPage.tsx',
      'pages/ExamRoomPage.tsx',
      'pages/PublicResourcePage.tsx',
      'pages/QuestionBankPage.tsx',
    ];

    const BANNED: Array<{ label: string; regex: RegExp }> = [
      { label: '520+ Hiệu ứng / 520 vật phẩm', regex: /520\+|520 vật phẩm/ },
      { label: '20 Chủ đề', regex: /20 [Cc]hủ đề/ },
      { label: '5 nhóm điều hướng', regex: /5 nhóm điều hướng/ },
      { label: '8–12 ký tự', regex: /8[–-]12 ký tự/ },
      { label: 'chuẩn A50 / phiếu A50 / (A50)', regex: /[Cc]huẩn A50|[Pp]hiếu (?:trả lời )?A50|Trả lời ngắn A50|\(A50\)/ },
      { label: 'TODO/FIXME', regex: /\b(TODO|FIXME)\b/ },
    ];

    const hits: string[] = [];
    for (const rel of CORE_FILES) {
      const content = readSrc(rel);
      for (const rule of BANNED) {
        if (rule.regex.test(content)) {
          hits.push(`${rel} matched ${rule.label}`);
        }
      }
    }

    expect(hits, `Prompt-spec copy leaks found:\n${hits.join('\n')}`).toEqual([]);
  });
});
