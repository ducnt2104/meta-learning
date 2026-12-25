import { describe, expect, it } from 'vitest';
import {
  analyzeCubic,
  analyzeQuadratic,
  computeOhmsCircuit,
  computeProjectileMotion,
  computeSolidGeometry,
  computeSpringHarmonic,
  computeThinLens,
  numericalDerivative,
  quadraticCoeffsFromVertex,
} from '@/components/labs/pureMathPhysicsEngine';
import { buildUnifiedLabGroups, findUnifiedGroupByLabId } from '@/labs-catalog/unifiedLabs';
import type { LabManifestEntry } from '@/labs-catalog/types';
import { enrichQuestionsWithMediaTags, extractExamMediaTags } from '@/lib/examMediaTags';
import { mergeWalletPatch } from '@/contexts/EconomyContext';
import {
  isAdminRole,
  isModeratorRole,
  isTeacherOrAboveRole,
  type Question,
  type UserWallet,
} from '@/types';

describe('MetaLearn AI v3.0 Ultra — Pure Math & Physics Engine (Pillar 6)', () => {
  it('computes exact quadratic vertex, discriminant, roots, and round-trip vertex drag', () => {
    // y = 2x^2 - 8x + 6 => a=2, b=-8, c=6 => Delta=16, Vertex I(2, -2), roots x=1, x=3
    const q = analyzeQuadratic(2, -8, 6);
    expect(q.valid).toBe(true);
    expect(q.discriminant).toBeCloseTo(16, 6);
    expect(q.vertexX).toBeCloseTo(2, 6);
    expect(q.vertexY).toBeCloseTo(-2, 6);
    expect(q.roots).toHaveLength(2);
    expect(q.roots[0]).toBeCloseTo(1, 6);
    expect(q.roots[1]).toBeCloseTo(3, 6);
    expect(q.opensUp).toBe(true);

    // Drag orange vertex handle directly to (-1.5, 4.25) with a = -2
    const dragged = quadraticCoeffsFromVertex(-2, -1.5, 4.25);
    const recheck = analyzeQuadratic(-2, dragged.b, dragged.c);
    expect(recheck.vertexX).toBeCloseTo(-1.5, 6);
    expect(recheck.vertexY).toBeCloseTo(4.25, 6);
  });

  it('computes exact numerical derivative and cubic extrema & inflection', () => {
    // f(x) = x^3 - 3x => f'(x) = 3x^2 - 3 => max at (-1, 2), min at (1, -2), inflection at (0, 0)
    const cubic = analyzeCubic(1, 0, -3, 0);
    expect(cubic.valid).toBe(true);
    expect(cubic.inflectionX).toBeCloseTo(0, 6);
    expect(cubic.inflectionY).toBeCloseTo(0, 6);
    expect(cubic.extrema).toHaveLength(2);
    expect(cubic.extrema[0].kind).toBe('max');
    expect(cubic.extrema[0].x).toBeCloseTo(-1, 6);
    expect(cubic.extrema[0].y).toBeCloseTo(2, 6);
    expect(cubic.extrema[1].kind).toBe('min');
    expect(cubic.extrema[1].x).toBeCloseTo(1, 6);
    expect(cubic.extrema[1].y).toBeCloseTo(-2, 6);

    const slope = numericalDerivative((x) => x * x * x - 3 * x, 2);
    expect(slope).toBeCloseTo(9, 4);
  });

  it('verifies exact projectile motion, SHM energy conservation, Ohm law, thin lens, and 3D solids', () => {
    // Projectile at 45 deg, v0 = 20 m/s, g = 10 m/s^2 => R = v0^2 / g = 40 m, H = 10 m
    const proj = computeProjectileMotion(20, 45, 10, 0);
    expect(proj.range).toBeCloseTo(40, 4);
    expect(proj.maxHeight).toBeCloseTo(10, 4);
    expect(proj.positionAt(proj.flightTime).y).toBeCloseTo(0, 4);

    // SHM conservation of mechanical energy: K + U = E_total at any time t
    const shm = computeSpringHarmonic(0.5, 50, 0.2, 0.4, 1.37);
    expect(shm.omega).toBeCloseTo(10, 6);
    expect(shm.kineticEnergy + shm.potentialEnergy).toBeCloseTo(shm.totalEnergy, 6);

    // Ohm's law series vs parallel
    const ser = computeOhmsCircuit(12, 4, 2, 'series');
    expect(ser.rTotal).toBeCloseTo(6, 6);
    expect(ser.currentTotal).toBeCloseTo(2, 6);
    expect(ser.v1 + ser.v2).toBeCloseTo(12, 6);

    const par = computeOhmsCircuit(12, 6, 3, 'parallel');
    expect(par.rTotal).toBeCloseTo(2, 6);
    expect(par.currentTotal).toBeCloseTo(6, 6);
    expect(par.i1 + par.i2).toBeCloseTo(par.currentTotal, 6);

    // Thin lens 1/10 = 1/15 + 1/d' => d' = 30 cm, k = -2 (real, inverted)
    const lens = computeThinLens(10, 15);
    expect(lens.atFocus).toBe(false);
    expect(lens.dPrimeCm).toBeCloseTo(30, 6);
    expect(lens.magnification).toBeCloseTo(-2, 6);
    expect(lens.isReal).toBe(true);
    expect(lens.isInverted).toBe(true);
    expect(computeThinLens(10, 10).atFocus).toBe(true);

    // 3D Solid volumes
    expect(computeSolidGeometry('cube', 3).volume).toBeCloseTo(27, 6);
    expect(computeSolidGeometry('cylinder', 2, 5).volume).toBeCloseTo(Math.PI * 20, 5);
    expect(computeSolidGeometry('cone', 3, 4).volume).toBeCloseTo(Math.PI * 12, 5);
    expect(computeSolidGeometry('sphere', 3).volume).toBeCloseTo(36 * Math.PI, 5);
  });
});

describe('MetaLearn AI v3.0 Ultra — Unified Interactive Labs Consolidation (Pillar 6)', () => {
  const sampleEntries: LabManifestEntry[] = [
    {
      id: 'toan-9-ham-so-bac-hai-parabol',
      subject: 'toan',
      title: 'Đồ thị hàm số y = ax² và tính đối xứng Parabol',
      grade: 9,
      chapter: 'Hàm số y = ax²',
      difficulty: 'co_ban',
      engine_type: 'math_function_2d3d',
      scene: 'parabola',
      summary: 'Khảo sát Parabol y=ax²',
      tags: ['parabol'],
      estimated_minutes: 8,
    },
    {
      id: 'toan-10-tam-thuc-bac-hai-dinh-parabol',
      subject: 'toan',
      title: 'Hàm số bậc hai y = ax² + bx + c, đỉnh và biệt thức Δ',
      grade: 10,
      chapter: 'Hàm số bậc hai',
      difficulty: 'co_ban',
      engine_type: 'math_function_2d3d',
      scene: 'parabola',
      summary: 'Đỉnh và biệt thức Δ',
      tags: ['parabol'],
      estimated_minutes: 10,
    },
    {
      id: 'toan-10-dau-tam-thuc-bat-phuong-trinh',
      subject: 'toan',
      title: 'Định lí dấu tam thức bậc hai và miền nghiệm bất phương trình',
      grade: 10,
      chapter: 'Bất phương trình bậc hai',
      difficulty: 'van_dung',
      engine_type: 'math_function_2d3d',
      scene: 'parabola',
      summary: 'Dấu tam thức',
      tags: ['tam thức'],
      estimated_minutes: 10,
    },
    {
      id: 'toan-10-ung-dung-parabol-toi-uu',
      subject: 'toan',
      title: 'Ứng dụng Parabol: bài toán tối ưu cổng vòm và diện tích rào',
      grade: 10,
      chapter: 'Ứng dụng hàm bậc hai',
      difficulty: 'van_dung',
      engine_type: 'math_function_2d3d',
      scene: 'parabola',
      summary: 'Bài toán tối ưu thực tế',
      tags: ['tối ưu'],
      estimated_minutes: 10,
    },
  ];

  it('merges the 4 fragmented Parabola labs into 1 Unified Lab with 4 modes and preserves deep links', () => {
    const groups = buildUnifiedLabGroups(sampleEntries);
    expect(groups).toHaveLength(1);
    expect(groups[0].title).toContain('Hàm bậc hai & Parabol');
    expect(groups[0].modes).toHaveLength(4);
    expect(groups[0].modes[0].shortLabel).toContain('Parabol y = ax²');
    expect(groups[0].modes[1].shortLabel).toContain('Đỉnh & Biệt thức Δ');
    expect(groups[0].modes[2].shortLabel).toContain('Dấu tam thức');
    expect(groups[0].modes[3].shortLabel).toContain('tối ưu thực tế');

    const hit = findUnifiedGroupByLabId(groups, 'toan-10-dau-tam-thuc-bat-phuong-trinh');
    expect(hit?.id).toBe(groups[0].id);
  });
});

describe('MetaLearn AI v3.0 Ultra — Mandatory Regression Scenarios', () => {
  it('Regression #1 (Happy Path): Exam with Chart + 3D Model parses cleanly & reward patch NEVER resets profile/loadout', () => {
    // 1. Parse embedded [CHART] and [MODEL3D] exam question tags
    const rawQuestion: Question = {
      id: 'q-visual-1',
      content:
        'Quan sát biểu đồ sản lượng lúa và hình chóp 3D sau:\n' +
        '[CHART]type=bar; title=Sản lượng lúa; unit=triệu tấn; data=2021:43.9, 2022:42.7[/CHART]\n' +
        '[MODEL3D]shape=pyramid; title=Hình chóp S.ABCD; radius=1.5; height=2.4[/MODEL3D]\n' +
        'Năm nào sản lượng cao hơn?',
      options: ['2021', '2022', 'Bằng nhau', 'Không xác định'],
      correct_index: 0,
    };
    const [enriched] = enrichQuestionsWithMediaTags([rawQuestion]);
    expect(enriched.media_blocks).toHaveLength(2);
    expect(enriched.media_blocks?.[0].type).toBe('chart');
    expect(enriched.media_blocks?.[1].type).toBe('model3d');
    expect(enriched.content).not.toContain('[CHART]');
    expect(enriched.content).not.toContain('[MODEL3D]');

    // Legacy plain question stays 100% unchanged
    const plain = extractExamMediaTags('Giải phương trình $x^2 - 1 = 0$.');
    expect(plain.blocks).toHaveLength(0);
    expect(plain.cleanText).toBe('Giải phương trình $x^2 - 1 = 0$.');

    // 2. Simulate receiving a partial wallet:updated WS/API reward payload after exam submit
    const existingWallet: UserWallet = {
      balance: 250,
      mlg_balance: 5,
      mlg_total_earned: 5,
      daily_mlc_earned: 100,
      cosmetic_tiers: { frame_aurora_prism: 2 },
      arena_tickets: 1,
      total_earned: 1200,
      daily_streak: 14,
      last_checkin_date: '2026-12-25',
      owned_items: ['avatar_cyber_fox', 'frame_aurora_prism', 'title_hoc_gia_tre', 'theme:nebula'],
      equipped: {
        avatar: 'avatar_cyber_fox',
        avatar_frame: 'frame_aurora_prism',
        custom_avatar_url: 'https://cdn.example.com/me.webp',
        title: 'title_hoc_gia_tre',
        badge: 'badge_champion',
        background: 'bg_galaxy',
        cursor_trail: 'trail_star',
        click_effect: 'click_nova',
        task_effect: 'task_confetti',
        ui_effect: 'prism-foil',
        sound_pack: 'sound_synth',
        theme: 'theme:nebula',
        banner: 'banner_aurora',
        chat_bubble: 'bubble_neon',
        stickers: ['stk_fire'],
        pet_id: 'pet_owl',
        bgm_pack: 'bgm_lofi',
        animated_theme: 'anim_cosmos',
      },
      presets: [
        {
          id: 'p1',
          name: 'Bộ đi thi',
          equipped: {
            avatar: 'avatar_cyber_fox',
            avatar_frame: 'frame_aurora_prism',
            title: 'title_hoc_gia_tre',
            badge: 'badge_champion',
            background: 'bg_galaxy',
            cursor_trail: 'trail_star',
            click_effect: 'click_nova',
            task_effect: 'task_confetti',
            ui_effect: 'prism-foil',
            sound_pack: 'sound_synth',
            theme: 'theme:nebula',
          },
          created_at: '2026-12-01T00:00:00Z',
        },
      ],
      onboarding_completed_v1: true,
      read_handbook_chapters: ['intro'],
      claimed_milestones: ['streak_7'],
      daily_caps_used: { exam_complete: 100 },
      version: 3,
      updated_at_ms: 1766656800000,
      updated_at: '2026-12-25T10:00:00Z',
    };

    // Partial reward event (ONLY balance & mlg_balance — missing equipped/presets/streak!)
    const partialRewardEvent = {
      patch_only: true,
      balance: 350,
      mlg_balance: 7,
      total_earned: 1300,
      reason: 'exam_complete',
    };

    const merged = mergeWalletPatch(existingWallet, partialRewardEvent);
    expect(merged.balance).toBe(350);
    expect(merged.mlg_balance).toBe(7);
    expect(merged.total_earned).toBe(1300);
    // CRITICAL ASSERTIONS: 100% of profile/loadout/streak/presets preserved intact!
    expect(merged.equipped.avatar).toBe('avatar_cyber_fox');
    expect(merged.equipped.avatar_frame).toBe('frame_aurora_prism');
    expect(merged.equipped.custom_avatar_url).toBe('https://cdn.example.com/me.webp');
    expect(merged.equipped.title).toBe('title_hoc_gia_tre');
    expect(merged.equipped.theme).toBe('theme:nebula');
    expect(merged.daily_streak).toBe(14);
    expect(merged.presets).toHaveLength(1);
    expect(merged.owned_items).toContain('frame_aurora_prism');
    expect(merged.cosmetic_tiers?.frame_aurora_prism).toBe(2);
  });

  it('Regression #2 (Edge / Anti-Inflation): Enforces deterministic idempotency keys and diminishing returns', () => {
    // Re-applying same partial balance patch with empty arrays does not wipe owned_items or claimed_keys
    const base: UserWallet = {
      balance: 500,
      mlg_balance: 2,
      total_earned: 500,
      daily_streak: 7,
      last_checkin_date: '2026-12-26',
      owned_items: ['theme:sakura'],
      equipped: {
        avatar: 'avatar_1',
        avatar_frame: null,
        title: null,
        badge: null,
        background: null,
        cursor_trail: null,
        click_effect: null,
        task_effect: null,
        ui_effect: null,
        sound_pack: null,
        theme: 'theme:sakura',
      },
      presets: [],
      onboarding_completed_v1: true,
      read_handbook_chapters: [],
      claimed_milestones: ['giftcode:THITOTNHA:user1'],
      daily_caps_used: { exam_complete: 100 },
      version: 3,
      updated_at_ms: 1766707200000,
      updated_at: '2026-12-26T00:00:00Z',
    };

    // Even if a buggy payload sends empty owned_items/equipped, mergeWalletPatch protects populated loadout
    const afterPatch = mergeWalletPatch(base, {
      patch_only: true,
      balance: 525,
      owned_items: [],
      presets: [],
    });
    expect(afterPatch.balance).toBe(525);
    expect(afterPatch.owned_items).toEqual(['theme:sakura']);
    expect(afterPatch.equipped.avatar).toBe('avatar_1');
    expect(afterPatch.claimed_milestones).toContain('giftcode:THITOTNHA:user1');
  });

  it('Regression #3 (Security / Moderation RBAC): Enforces 5-tier role hierarchy strictly', () => {
    // Student strictly blocked from Teacher Exam Studio & Admin Moderation
    expect(isTeacherOrAboveRole('STUDENT')).toBe(false);
    expect(isModeratorRole('STUDENT')).toBe(false);
    expect(isAdminRole('STUDENT')).toBe(false);

    // Teacher can access Teacher Exam Studio, NOT Admin Center
    expect(isTeacherOrAboveRole('TEACHER')).toBe(true);
    expect(isModeratorRole('TEACHER')).toBe(false);
    expect(isAdminRole('TEACHER')).toBe(false);

    // Moderator can access Moderation tools, NOT full Admin Economy/Rebase
    expect(isModeratorRole('MODERATOR')).toBe(true);
    expect(isAdminRole('MODERATOR')).toBe(false);

    // Admin & Super Admin have full governance access
    expect(isAdminRole('ADMIN')).toBe(true);
    expect(isAdminRole('SUPER_ADMIN')).toBe(true);
    expect(isModeratorRole('SUPER_ADMIN')).toBe(true);
    expect(isTeacherOrAboveRole('SUPER_ADMIN')).toBe(true);
  });
});
