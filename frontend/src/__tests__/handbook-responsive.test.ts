import { describe, expect, it } from 'vitest';
import {
  HANDBOOK_CHAPTERS,
  TOTAL_HANDBOOK_CHAPTERS,
  fuzzySearchHandbook,
  getHandbookChapterById,
} from '@/handbook/handbookData';
import { THEME_CATALOG } from '@/contexts/ThemeContext';

type NodeFsModule = {
  readFileSync(filePath: string, encoding: 'utf-8'): string;
  statSync(filePath: string): { isDirectory(): boolean; isFile(): boolean };
  readdirSync(filePath: string): string[];
  existsSync(filePath: string): boolean;
};

type NodePathModule = {
  resolve(...paths: string[]): string;
  join(...paths: string[]): string;
  dirname(filePath: string): string;
  relative(from: string, to: string): string;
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
const FRONTEND_ROOT = path.resolve(THIS_DIR, '..', '..');

const CANONICAL_TOUR_IDS = new Set([
  'nav-overview',
  'nav-learn',
  'nav-exam',
  'nav-classes',
  'nav-settings',
  'header-search-btn',
  'header-coin-wallet',
  'header-theme-btn',
  'floating-handbook-btn',
  'focus-study-bar',
  'shop-categories',
  'exam-code-input',
  'library-3d-studio',
  'learn-diagnostic-card',
  'mistake-flashcard-btn',
  'classroom-create-btn',
]);

function collectFilesRecursively(targetPath: string): string[] {
  expect(fs.existsSync(targetPath)).toBe(true);
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) return [targetPath];

  const collected: string[] = [];
  for (const entry of fs.readdirSync(targetPath)) {
    const full = path.join(targetPath, entry);
    const entryStat = fs.statSync(full);
    if (entryStat.isDirectory()) {
      collected.push(...collectFilesRecursively(full));
    } else if (entryStat.isFile()) {
      collected.push(full);
    }
  }
  return collected;
}

describe('Interactive Handbook Data & Vietnamese Fuzzy Search', () => {
  it('provides 5 complete Vietnamese chapters with well-formed topics and valid spotlight targets', () => {
    expect(HANDBOOK_CHAPTERS).toHaveLength(5);
    expect(TOTAL_HANDBOOK_CHAPTERS).toBe(5);

    const chapterIds = new Set<string>();
    const topicIds = new Set<string>();
    let totalTopics = 0;

    HANDBOOK_CHAPTERS.forEach((chapter, idx) => {
      expect(chapter.order).toBe(idx + 1);
      expect(chapterIds.has(chapter.id)).toBe(false);
      chapterIds.add(chapter.id);
      expect(getHandbookChapterById(chapter.id)).toBe(chapter);
      expect(chapter.title.trim().length).toBeGreaterThan(5);
      expect(chapter.shortTitle.trim().length).toBeGreaterThan(3);
      expect(chapter.subtitle.trim().length).toBeGreaterThan(15);
      expect(chapter.estimatedMinutes).toBeGreaterThan(0);
      expect(chapter.topics.length).toBeGreaterThanOrEqual(4);

      for (const topic of chapter.topics) {
        totalTopics += 1;
        expect(topicIds.has(topic.id)).toBe(false);
        topicIds.add(topic.id);
        expect(topic.title.trim().length).toBeGreaterThan(5);
        expect(topic.summary.trim().length).toBeGreaterThan(15);
        expect(topic.steps.length).toBeGreaterThanOrEqual(2);
        for (const step of topic.steps) {
          expect(step.trim().length).toBeGreaterThan(10);
        }
        expect(topic.keywords.length).toBeGreaterThanOrEqual(2);
        for (const kw of topic.keywords) {
          expect(kw.trim().length).toBeGreaterThan(0);
        }

        if (topic.spotlight) {
          expect(topic.spotlight.route.startsWith('/')).toBe(true);
          expect(topic.spotlight.description.trim().length).toBeGreaterThan(10);
          expect(CANONICAL_TOUR_IDS.has(topic.spotlight.tourId)).toBe(true);
        }
      }
    });

    expect(totalTopics).toBeGreaterThanOrEqual(20);
  });

  it('returns relevant ranked matches for diacritic-insensitive and typo-tolerant Vietnamese queries', () => {
    expect(fuzzySearchHandbook('')).toEqual([]);
    expect(fuzzySearchHandbook('   ')).toEqual([]);

    const queryExpectations: Array<{
      query: string;
      expectedTopicId: string;
      expectedChapterId: string;
    }> = [
      {
        query: 'phong thi',
        expectedTopicId: 'phong-thi-chuan-a50',
        expectedChapterId: 'man-hinh-tinh-nang',
      },
      {
        query: 'cua hang',
        expectedTopicId: 'cua-hang-10-danh-muc-520-hieu-ung',
        expectedChapterId: 'coin-va-cua-hang',
      },
      {
        query: 'so tay',
        expectedTopicId: 'so-tay-cau-sai-flashcard-sm2',
        expectedChapterId: 'man-hinh-tinh-nang',
      },
      {
        query: 'ngoai tuyen',
        expectedTopicId: 'che-do-luu-ngoai-tuyen-tu-dong',
        expectedChapterId: 'phim-tat-offline-faq',
      },
      {
        query: 'socratic',
        expectedTopicId: 'goi-y-socratic-3-buoc',
        expectedChapterId: 'ai-va-toi-uu',
      },
      {
        query: 'giao dien',
        expectedTopicId: '20-giao-dien-4-co-chu',
        expectedChapterId: 'phim-tat-offline-faq',
      },
      {
        query: 'otp',
        expectedTopicId: 'faq-khac-phuc-su-co',
        expectedChapterId: 'phim-tat-offline-faq',
      },
      // 1-edit typo tolerance verification
      {
        query: 'pomodro',
        expectedTopicId: 'hoi-ai-tung-cau-sai-va-pomodoro',
        expectedChapterId: 'ai-va-toi-uu',
      },
    ];

    for (const { query, expectedTopicId, expectedChapterId } of queryExpectations) {
      const results = fuzzySearchHandbook(query);
      expect(results.length, `Query "${query}" should return matches`).toBeGreaterThan(0);

      // Results must be sorted descending by score
      for (let i = 1; i < results.length; i += 1) {
        expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score);
      }

      const top3Ids = results.slice(0, 3).map((r) => r.topic.id);
      expect(
        top3Ids,
        `Query "${query}" expected "${expectedTopicId}" in top 3, got [${top3Ids.join(', ')}]`,
      ).toContain(expectedTopicId);

      const matchedEntry = results.find((r) => r.topic.id === expectedTopicId);
      expect(matchedEntry?.chapterId).toBe(expectedChapterId);
      expect(matchedEntry?.score).toBeGreaterThan(0);
    }
  });
});

describe('Mobile-First CSS Guardrails & 20-Theme Token Verification (via node:fs)', () => {
  const indexHtmlPath = path.resolve(FRONTEND_ROOT, 'index.html');
  const indexCssPath = path.resolve(FRONTEND_ROOT, 'src', 'index.css');

  it('verifies viewport-fit=cover and Zero-FOUC 20-theme boot script in frontend/index.html', () => {
    const html = fs.readFileSync(indexHtmlPath, 'utf-8');
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('name="theme-color"');
    expect(html).toContain("'festive'");

    for (const theme of THEME_CATALOG) {
      expect(html, `index.html Zero-FOUC script missing theme "${theme.id}"`).toContain(
        `'${theme.id}'`,
      );
    }
  });

  it('verifies mobile-first guardrails and all 20 [data-theme="..."] CSS selectors in frontend/src/index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Horizontal overflow prevention, safe-area insets, touch target HIG >=44px, and responsive card-tables
    expect(css).toContain('overflow-x: clip');
    expect(css).toContain('safe-area-inset-bottom');
    expect(css).toContain('.pb-safe');
    expect(css).toContain('.touch-target');
    expect(css).toMatch(/min-height:\s*44px/);
    expect(css).toMatch(/@media\s*\(pointer:\s*coarse\)/);
    expect(css).toContain('.responsive-table-cards');

    // 4-level font scale & 3-mode border radius tokens
    for (const scale of ['sm', 'md', 'lg', 'xl']) {
      expect(css).toMatch(new RegExp(`\\[data-font-scale=['"]${scale}['"]\\]`));
    }
    for (const radius of ['sharp', 'rounded', 'pill']) {
      expect(css).toMatch(new RegExp(`\\[data-radius=['"]${radius}['"]\\]`));
    }

    // All 20 canonical themes must define dedicated [data-theme="..."] selectors
    expect(THEME_CATALOG).toHaveLength(20);
    for (const theme of THEME_CATALOG) {
      const selectorPattern = new RegExp(`\\[data-theme=['"]${theme.id}['"]\\]`);
      expect(
        css,
        `index.css missing [data-theme="${theme.id}"] token block`,
      ).toMatch(selectorPattern);
    }
  });
});

describe('Static UI Blacklist & Zero-Stub Guard (Wave 1-2 Modules)', () => {
  const BLACKLIST_PATTERNS: Array<{ label: string; regex: RegExp }> = [
    { label: 'Argon2', regex: /Argon2/i },
    { label: 'Failover', regex: /Failover/i },
    { label: 'allow-same-origin', regex: /allow-same-origin/i },
    { label: 'WASM Engine', regex: /WASM Engine/i },
    { label: 'Azota', regex: /Azota/i },
    {
      label: 'Phòng thí nghiệm số trực quan 60FPS',
      regex: /Phòng thí nghiệm số trực quan 60FPS/i,
    },
    { label: 'TODO', regex: /\bTODO\b/ },
    { label: 'FIXME', regex: /\bFIXME\b/ },
  ];

  const SCAN_TARGETS = [
    path.resolve(FRONTEND_ROOT, 'src', 'catalog'),
    path.resolve(FRONTEND_ROOT, 'src', 'effects'),
    path.resolve(FRONTEND_ROOT, 'src', 'handbook'),
    path.resolve(FRONTEND_ROOT, 'src', 'pages', 'ShopPage.tsx'),
    path.resolve(FRONTEND_ROOT, 'src', 'components', 'SpotlightEngine.tsx'),
    path.resolve(FRONTEND_ROOT, 'src', 'components', 'HandbookCornerWidget.tsx'),
  ];

  it('finds 0 blacklisted technical/competitor/stub strings across all scanned v3.0 files', () => {
    const filesToScan = SCAN_TARGETS.flatMap((target) => collectFilesRecursively(target));
    expect(filesToScan.length).toBeGreaterThanOrEqual(20);

    const violations: string[] = [];

    for (const filePath of filesToScan) {
      const content = fs.readFileSync(filePath, 'utf-8');
      const relPath = path.relative(FRONTEND_ROOT, filePath);

      for (const { label, regex } of BLACKLIST_PATTERNS) {
        if (regex.test(content)) {
          const lines = content.split(/\r?\n/);
          lines.forEach((line, idx) => {
            if (regex.test(line)) {
              violations.push(`${relPath}:${idx + 1} matched "${label}"`);
            }
          });
        }
      }
    }

    expect(violations, `UI blacklist violations found:\n${violations.join('\n')}`).toEqual([]);
  });
});
