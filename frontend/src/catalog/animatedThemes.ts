import type { BackgroundMode, Rarity } from './types';

export interface AnimatedThemeConfig {
  mode: BackgroundMode;
  palette: [string, string, string];
  density: number;
  speed: number;
  opacity: number;
  reducedMotionFallback: string;
}

export interface AnimatedThemeItem {
  id: string;
  name: string;
  description: string;
  category: 'animated_themes';
  rarity: Rarity;
  price: number;
  config: AnimatedThemeConfig;
}

type AnimatedThemeSeed = [
  id: string,
  name: string,
  description: string,
  rarity: Rarity,
  price: number,
  mode: BackgroundMode,
  palette: [string, string, string],
  density: number,
  speed: number,
  opacity: number,
  reducedMotionFallback: string,
];

const RAW_ANIMATED_THEMES: AnimatedThemeSeed[] = [
  [
    'anim_theme_sao_dem_tinh_lang',
    'Sao Đêm Tĩnh Lặng',
    'Lớp bầu trời sao mịn nhẹ tăng chiều sâu mà không gây rối mắt khi học.',
    'common',
    0,
    'starfield',
    ['#38BDF8', '#818CF8', '#E2E8F0'],
    0.45,
    0.55,
    0.34,
    'radial-gradient(circle at 20% 20%, rgba(56,189,248,0.12), transparent 60%)',
  ],
  [
    'anim_theme_cuc_quang_song',
    'Cực Quang Chuyển Động',
    'Dải cực quang xanh lục và tím lam trôi chậm mượt mà ở 60FPS.',
    'rare',
    360,
    'aurora',
    ['#10B981', '#06B6D4', '#8B5CF6'],
    0.6,
    0.75,
    0.42,
    'linear-gradient(135deg, rgba(16,185,129,0.12), rgba(139,92,246,0.12))',
  ],
  [
    'anim_theme_hoa_anh_dao_bay',
    'Cánh Anh Đào Bay',
    'Cánh hoa đào xoay khẽ trong làn gió xuân kết hợp ánh sáng dịu nhẹ.',
    'epic',
    680,
    'sakura',
    ['#F472B6', '#FBCFE8', '#FB7185'],
    0.55,
    0.7,
    0.45,
    'radial-gradient(circle at 80% 15%, rgba(244,114,182,0.14), transparent 55%)',
  ],
  [
    'anim_theme_cyber_matrix',
    'Mạng Lưới Cyber Matrix',
    'Lưới ánh sáng tương lai kết hợp dòng hạt kỹ thuật số sắc nét.',
    'epic',
    720,
    'synthgrid',
    ['#06B6D4', '#EC4899', '#8B5CF6'],
    0.65,
    0.9,
    0.4,
    'linear-gradient(180deg, rgba(6,182,212,0.1), rgba(236,72,153,0.12))',
  ],
  [
    'anim_theme_tinh_van_xoay',
    'Tinh Vân Xoáy Ngân Hà',
    'Đám mây tinh vân đa sắc phát sáng nhẹ cùng mưa sao băng thưa.',
    'legendary',
    1450,
    'nebula',
    ['#6366F1', '#EC4899', '#22D3EE'],
    0.75,
    0.85,
    0.48,
    'radial-gradient(circle at 50% 35%, rgba(99,102,241,0.18), rgba(236,72,153,0.08) 65%)',
  ],
  [
    'anim_theme_luong_tu_da_chieu',
    'Lăng Kính Lượng Tử',
    'Hiệu ứng lăng kính đa chiều kết hợp lưới neural ánh sáng thần thoại.',
    'mythic',
    2400,
    'prism',
    ['#F43F5E', '#FACC15', '#06B6D4'],
    0.8,
    1.0,
    0.5,
    'linear-gradient(120deg, rgba(244,63,94,0.14), rgba(250,204,21,0.10), rgba(6,182,212,0.14))',
  ],
];

export const ANIMATED_THEMES_CATALOG: AnimatedThemeItem[] = RAW_ANIMATED_THEMES.map(
  ([
    id,
    name,
    description,
    rarity,
    price,
    mode,
    palette,
    density,
    speed,
    opacity,
    reducedMotionFallback,
  ]) => ({
    id,
    name,
    description,
    category: 'animated_themes',
    rarity,
    price,
    config: { mode, palette, density, speed, opacity, reducedMotionFallback },
  }),
);

/**
 * Default ambient GPU/Canvas backdrop hints for canonical themes when motion is enabled.
 * Always disabled automatically when `reduceMotion` or `lowSpecMode` is active.
 */
export const CANONICAL_THEME_BACKDROP_PRESETS: Readonly<Record<string, AnimatedThemeConfig>> = {
  cyberpunk: {
    mode: 'synthgrid',
    palette: ['#EC4899', '#06B6D4', '#8B5CF6'],
    density: 0.45,
    speed: 0.75,
    opacity: 0.3,
    reducedMotionFallback: 'radial-gradient(circle at 80% 10%, rgba(236,72,153,0.12), transparent 55%)',
  },
  synthwave: {
    mode: 'synthgrid',
    palette: ['#C026D3', '#F97316', '#38BDF8'],
    density: 0.45,
    speed: 0.7,
    opacity: 0.3,
    reducedMotionFallback: 'linear-gradient(180deg, rgba(192,38,211,0.12), rgba(249,115,22,0.08))',
  },
  nebula: {
    mode: 'nebula',
    palette: ['#7C3AED', '#22D3EE', '#EC4899'],
    density: 0.55,
    speed: 0.65,
    opacity: 0.34,
    reducedMotionFallback: 'radial-gradient(circle at 30% 25%, rgba(124,58,237,0.15), transparent 60%)',
  },
  eclipse: {
    mode: 'embers',
    palette: ['#F59E0B', '#FBBF24', '#EA580C'],
    density: 0.4,
    speed: 0.6,
    opacity: 0.3,
    reducedMotionFallback: 'radial-gradient(circle at 50% 20%, rgba(245,158,11,0.14), transparent 55%)',
  },
  'mid-autumn': {
    mode: 'fireflies',
    palette: ['#F59E0B', '#FDE047', '#EF4444'],
    density: 0.45,
    speed: 0.55,
    opacity: 0.35,
    reducedMotionFallback: 'radial-gradient(circle at 80% 15%, rgba(251,191,36,0.14), transparent 50%)',
  },
  sakura: {
    mode: 'sakura',
    palette: ['#F472B6', '#FBCFE8', '#DB2777'],
    density: 0.45,
    speed: 0.6,
    opacity: 0.35,
    reducedMotionFallback: 'radial-gradient(circle at 75% 15%, rgba(244,114,182,0.12), transparent 55%)',
  },
  xmas: {
    mode: 'snow',
    palette: ['#E2E8F0', '#BAE6FD', '#FFFFFF'],
    density: 0.5,
    speed: 0.6,
    opacity: 0.38,
    reducedMotionFallback: 'radial-gradient(circle at 20% 10%, rgba(186,230,253,0.14), transparent 55%)',
  },
  tet: {
    mode: 'sakura',
    palette: ['#F59E0B', '#FBBF24', '#F43F5E'],
    density: 0.45,
    speed: 0.6,
    opacity: 0.36,
    reducedMotionFallback: 'radial-gradient(circle at 80% 15%, rgba(245,158,11,0.14), transparent 55%)',
  },
  'tokyo-night': {
    mode: 'starfield',
    palette: ['#7AA2F7', '#BB9AF7', '#7DCFFF'],
    density: 0.4,
    speed: 0.5,
    opacity: 0.28,
    reducedMotionFallback: 'radial-gradient(circle at 25% 20%, rgba(122,162,247,0.12), transparent 55%)',
  },
  'glass-ice': {
    mode: 'bubbles',
    palette: ['#38BDF8', '#BAE6FD', '#0284C7'],
    density: 0.35,
    speed: 0.5,
    opacity: 0.26,
    reducedMotionFallback: 'radial-gradient(circle at 70% 20%, rgba(56,189,248,0.12), transparent 55%)',
  },
};
