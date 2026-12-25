import { describe, expect, it } from 'vitest';
import {
  buildGlobalSearchGroups,
  detectExamCodeShortcut,
  filterQuickNavItems,
  normalizeLabUrl,
  QUICK_NAV_DESTINATIONS,
} from '@/lib/commandPaletteHelpers';
import { buildMotivationMetrics, TOTAL_CATALOG_FALLBACK } from '@/lib/motivationHelpers';
import type { GlobalSearchResponse, MotivationSummaryResponse } from '@/lib/api';
import type { LabManifestEntry } from '@/labs-catalog/types';
import type { UserWallet } from '@/types';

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

const SRC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeWallet(overrides: Partial<UserWallet> = {}): UserWallet {
  return {
    balance: 1250,
    total_earned: 5000,
    exp: 1800,
    daily_streak: 6,
    owned_items: ['avt_owl', 'frm_gold', 'pet_owl', 'theme_ocean'],
    presets: [],
    onboarding_completed_v1: true,
    read_handbook_chapters: [],
    claimed_milestones: [],
    daily_caps_used: {},
    version: 1,
    updated_at_ms: 1735000000000,
    equipped: {
      avatar: 'avt_owl',
      avatar_frame: 'frm_gold',
      title: 'ttl_scholar',
      badge: 'bdg_star',
      pet_id: 'pet_owl',
    },
    ...overrides,
  };
}

describe('Phase 6 — Feature Discoverability, Live Ctrl+K & Motivation Loop', () => {
  it('ensures every static user-facing route in App.tsx is reachable via CommandPalette quick nav (zero hidden routes)', () => {
    const appSource = fs.readFileSync(path.resolve(SRC_DIR, 'App.tsx'), 'utf-8');
    const routeMatches = [...appSource.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]);

    // Routes excluded from Ctrl+K quick nav: landing, auth screens, parameterized detail routes, catch-all, legacy alias
    const excludedStatic = new Set([
      '/',
      '/login',
      '/register',
      '/forgot-password',
      '/join', // alias for /exams?tab=code
      '/exams/create', // alias for /exams/new
      '*',
    ]);

    const staticUserRoutes = routeMatches.filter(
      (r) => !r.includes(':') && !excludedStatic.has(r)
    );
    expect(staticUserRoutes.length).toBeGreaterThanOrEqual(20);

    const reachablePaths = new Set(
      QUICK_NAV_DESTINATIONS.map((d) => d.to.split('?')[0])
    );

    for (const route of staticUserRoutes) {
      expect(
        reachablePaths.has(route),
        `Route "${route}" in App.tsx must be reachable via QUICK_NAV_DESTINATIONS`
      ).toBe(true);
    }
  });

  it('verifies Sidebar in Layout.tsx wires Avatar & Name to /profile, exposes /lessons/studio, and unlocks /teacher for ADMIN', () => {
    const layoutSource = fs.readFileSync(
      path.resolve(SRC_DIR, 'components', 'Layout.tsx'),
      'utf-8'
    );
    // Sidebar exposes /lessons/studio under Học tập
    expect(layoutSource).toContain("to: '/lessons/studio'");
    // Sidebar exposes /teacher for both TEACHER and ADMIN
    expect(layoutSource).toContain("user?.role === 'TEACHER' || user?.role === 'ADMIN'");
    expect(layoutSource).toContain("to: '/teacher'");
    // Authenticated profile footer links Avatar and User Display Name to /profile (NOT /shop or /settings)
    const authFooterStart = layoutSource.indexOf('{isAuthenticated && user ? (');
    expect(authFooterStart).toBeGreaterThan(-1);
    const authFooterEnd = layoutSource.indexOf(') : (', authFooterStart);
    expect(authFooterEnd).toBeGreaterThan(authFooterStart);
    const authFooterChunk = layoutSource.slice(authFooterStart, authFooterEnd);
    const profileLinkMatches = [...authFooterChunk.matchAll(/to="\/profile"/g)];
    expect(profileLinkMatches.length).toBeGreaterThanOrEqual(2);
    // Dedicated Shop and Settings buttons remain present in footer
    expect(authFooterChunk).toContain('to="/shop"');
    expect(authFooterChunk).toContain('to="/settings"');
  });

  it('detects exam code shortcuts and normalizes legacy /library?open= URLs cleanly', () => {
    expect(detectExamCodeShortcut('toan12')).toEqual({
      code: 'TOAN12',
      url: '/exam/toan12',
    });
    expect(detectExamCodeShortcut('EXAM_2026-A')).toEqual({
      code: 'EXAM_2026-A',
      url: '/exam/EXAM_2026-A',
    });
    expect(detectExamCodeShortcut('ab')).toBeNull();
    expect(detectExamCodeShortcut('toan 12')).toBeNull();
    expect(detectExamCodeShortcut('!@#$')).toBeNull();

    expect(normalizeLabUrl('/library?open=phys_pendulum')).toBe(
      '/library?lab=phys_pendulum'
    );
    expect(normalizeLabUrl('/library?lab=math_parabola&subject=toan')).toBe(
      '/library?lab=math_parabola&subject=toan'
    );
    expect(normalizeLabUrl('/lessons/studio?id=ls-1')).toBe('/lessons/studio?id=ls-1');
  });

  it('groups all 6 GlobalSearchResult buckets, merges local labs without duplicates, and filters nav by role/diacritics', () => {
    const serverRes: GlobalSearchResponse = {
      lessons: [
        {
          id: 'lab-1',
          slug: 'math_parabola',
          title: 'Đồ thị Parabol 2D',
          subject: 'Toán học',
          kind: 'lab',
          url: '/library?open=math_parabola',
        },
      ],
      public_exams: [
        {
          id: 'ex-1',
          code: 'TOAN12',
          title: 'Đề thi thử Toán 12',
          subject: 'Toán học',
          grade: 'Lớp 12',
          duration_minutes: 90,
          url: '/exam/TOAN12',
        },
      ],
      my_exams: [
        {
          id: 'ex-2',
          code: 'MY01',
          title: 'Đề ôn tự tạo',
          subject: 'Toán học',
          visibility: 'PRIVATE',
          url: '/exams?tab=mine&q=MY01',
        },
      ],
      classes: [
        {
          id: 'cls-1',
          name: 'Lớp 12A1 Toán nâng cao',
          subject: 'Toán học',
          member_count: 35,
          is_member: true,
          url: '/classes/cls-1',
        },
      ],
      shop_items: [
        {
          id: 'avt_galaxy',
          name: 'Ảnh đại diện Ngân Hà',
          category: 'avatars',
          mega_group: 'profile_identity',
          rarity: 'epic',
          price: 450,
          url: '/shop?q=avt_galaxy&mega=profile_identity',
        },
      ],
      chat_rooms: [
        {
          id: 'room-1',
          name: 'Phòng ôn Toán 12',
          kind: 'study_room',
          subject: 'Toán học',
          member_count: 14,
          url: '/chat?channel=room-1',
        },
      ],
    };

    const localLabs: LabManifestEntry[] = [
      {
        id: 'math_parabola', // duplicate of server slug -> must be deduped!
        subject: 'toan',
        grade: 10,
        chapter: 'Hàm số',
        title: 'Đồ thị Parabol 2D',
        engine_type: 'math_function_2d3d',
        scene: 'parabola_2d',
        summary: 'Khảo sát đồ thị hàm bậc hai.',
        difficulty: 'co_ban',
        tags: ['parabol', 'toan'],
        estimated_minutes: 5,
      },
      {
        id: 'math_vector_3d',
        subject: 'toan',
        grade: 12,
        chapter: 'Oxyz',
        title: 'Tọa độ không gian Toán 12',
        engine_type: 'math_vector_matrix',
        scene: 'vector_3d',
        summary: 'Biểu diễn vectơ trong không gian Oxyz.',
        difficulty: 'nang_cao',
        tags: ['toan', 'oxyz'],
        estimated_minutes: 8,
      },
    ];

    const grouped = buildGlobalSearchGroups(serverRes, localLabs, 'toan12');
    const groupIds = new Set(grouped.map((g) => g.groupId));
    expect(groupIds.has('lessons')).toBe(true);
    expect(groupIds.has('public_exams')).toBe(true);
    expect(groupIds.has('my_exams')).toBe(true);
    expect(groupIds.has('classes')).toBe(true);
    expect(groupIds.has('shop_items')).toBe(true);
    expect(groupIds.has('chat_rooms')).toBe(true);

    // Server legacy ?open= must be normalized to ?lab=
    const lessonHit = grouped.find((g) => g.id === 'gs-lesson-lab-1');
    expect(lessonHit?.url).toBe('/library?lab=math_parabola');

    // Duplicate local lab must not appear twice
    expect(grouped.filter((g) => g.label === 'Đồ thị Parabol 2D').length).toBe(1);

    // Instant exam-code shortcut appears for code-shaped query
    expect(grouped.some((g) => g.id === 'shortcut-exam-TOAN12')).toBe(true);

    // Role & diacritic filtering
    const guestNav = filterQuickNavItems('', false, null);
    expect(guestNav.some((n) => n.to === '/admin')).toBe(false);
    expect(guestNav.some((n) => n.to === '/profile')).toBe(false);

    const adminNav = filterQuickNavItems('', true, 'ADMIN');
    expect(adminNav.some((n) => n.to === '/admin')).toBe(true);
    expect(adminNav.some((n) => n.to === '/teacher')).toBe(true);

    const vnSearch = filterQuickNavItems('bai giang', true, 'STUDENT');
    expect(vnSearch.some((n) => n.to === '/lessons/studio')).toBe(true);
  });

  it('computes MotivationLoopCard metrics cleanly from server summary and local fallback with zero NaN/mock numbers', () => {
    const wallet = makeWallet();
    const serverSummary: MotivationSummaryResponse = {
      streak_days: 9,
      exp: 3250,
      mlc_balance: 2400,
      owned_items_count: 54,
      total_catalog_count: 1080,
      pet_id: 'pet_owl',
      pet_stage: 3,
      pet_buffs: {
        mlc_bonus_pct: 16,
        exp_bonus_pct: 22,
        streak_shield: true,
      },
      quests_claimable_count: 2,
      quests_completed_today: 3,
      quests_total_today: 4,
      labs_completed_count: 12,
      exams_completed_count: 7,
      mistakes_due_count: 5,
      joined_classes_count: 3,
      next_actions: [
        {
          id: 'act-1',
          label: 'Nhận 2 nhiệm vụ hoàn thành',
          reward_hint: '+16% Pet Buff',
          href: '/quests',
        },
      ],
    };

    const fromServer = buildMotivationMetrics(serverSummary, wallet);
    expect(fromServer.source).toBe('server');
    expect(fromServer.streakDays).toBe(9);
    expect(fromServer.mlcBalance).toBe(2400);
    expect(fromServer.ownedCatalogPct).toBe(5);
    expect(fromServer.petMlcBonusPct).toBe(16);
    expect(fromServer.petExpBonusPct).toBe(22);
    expect(fromServer.petStreakShield).toBe(true);
    expect(fromServer.labsCompletedCount).toBe(12);
    expect(fromServer.examsCompletedCount).toBe(7);
    expect(fromServer.mistakesDueCount).toBe(5);
    expect(fromServer.joinedClassesCount).toBe(3);

    // Offline / null summary fallback uses live wallet, never NaN, never fake completed counts
    const fromLocal = buildMotivationMetrics(null, makeWallet({ exp: Number.NaN, balance: -50 }));
    expect(fromLocal.source).toBe('local');
    expect(Number.isFinite(fromLocal.levelInfo.level)).toBe(true);
    expect(fromLocal.levelInfo.level).toBeGreaterThanOrEqual(1);
    expect(fromLocal.mlcBalance).toBe(0);
    expect(fromLocal.totalCatalogCount).toBe(TOTAL_CATALOG_FALLBACK);
    expect(fromLocal.ownedItemsCount).toBe(4); // 4 owned_items in wallet
    expect(fromLocal.labsCompletedCount).toBe(0);
    expect(fromLocal.examsCompletedCount).toBe(0);
  });

  it('confirms dead orphan files were removed and zero legacy /library?open= links remain in runtime UI', () => {
    expect(fs.existsSync(path.resolve(SRC_DIR, 'components', 'EngineBadge.tsx'))).toBe(false);
    expect(fs.existsSync(path.resolve(SRC_DIR, 'lib', 'schemas.ts'))).toBe(false);

    const checkFiles = [
      'components/Layout.tsx',
      'components/CommandPalette.tsx',
      'components/MotivationLoopCard.tsx',
      'lib/commandPaletteHelpers.ts',
      'lib/motivationHelpers.ts',
      'pages/LearningPathPage.tsx',
      'pages/LearnPage.tsx',
      'pages/StudentDashboardPage.tsx',
      'pages/QuestsPage.tsx',
      'pages/PublicProfilePage.tsx',
      'pages/ShopPage.tsx',
    ];
    for (const rel of checkFiles) {
      const content = fs.readFileSync(path.resolve(SRC_DIR, rel), 'utf-8');
      expect(content, `${rel} must not contain legacy /library?open= links`).not.toContain(
        'href={`/library?open='
      );
      expect(content, `${rel} must not contain legacy /library?open= links`).not.toContain(
        'to={`/library?open='
      );
    }
  });

  it('verifies all Phase 6 deep-link targets honor URL query params (?mega, ?q, ?channel, ?status, ?id)', () => {
    const shopSrc = fs.readFileSync(path.resolve(SRC_DIR, 'pages', 'ShopPage.tsx'), 'utf-8');
    expect(shopSrc).toContain("searchParams.get('mega')");
    expect(shopSrc).toContain("searchParams.get('q')");

    const chatSrc = fs.readFileSync(path.resolve(SRC_DIR, 'pages', 'ChatPage.tsx'), 'utf-8');
    expect(chatSrc).toContain("searchParams.get('channel')");

    const discoverSrc = fs.readFileSync(
      path.resolve(SRC_DIR, 'components', 'community', 'CommunityDiscoverPanel.tsx'),
      'utf-8'
    );
    expect(discoverSrc).toContain("searchParams.get('q')");
    expect(discoverSrc).toContain('/banks?tab=community&sub=banks');
    expect(discoverSrc).toContain('/banks?tab=community&sub=matrices');
    expect(discoverSrc).toContain('/mistakes?tab=community');

    const libSrc = fs.readFileSync(path.resolve(SRC_DIR, 'pages', 'LibraryPage.tsx'), 'utf-8');
    expect(libSrc).toContain("searchParams.get('status')");
    expect(libSrc).toContain("searchParams.get('lab')");
    expect(libSrc).toContain('void openAsset(targetLabId)');

    const appSrc = fs.readFileSync(path.resolve(SRC_DIR, 'App.tsx'), 'utf-8');
    expect(appSrc).toContain("searchParams.get('id')");
    expect(appSrc).toContain('getLesson(lessonIdParam)');
  });
});
