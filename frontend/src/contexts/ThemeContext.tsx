import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type CanonicalThemeId =
  | 'light'
  | 'dark'
  | 'paper'
  | 'high-contrast'
  | 'glass-ice'
  | 'cyberpunk'
  | 'synthwave'
  | 'bento-pastel'
  | 'nord'
  | 'tokyo-night'
  | 'dracula'
  | 'catppuccin'
  | 'cattien'
  | 'ocean'
  | 'nebula'
  | 'eclipse'
  | 'tet'
  | 'xmas'
  | 'mid-autumn'
  | 'sakura';

/** Preserves `'festive'` legacy alias transparently mapped to `'tet'` or `'xmas'`. */
export type ThemeId = CanonicalThemeId | 'festive';
export type ThemeCategory = 'basic' | 'modern' | 'nature' | 'seasonal';
export type BorderRadiusMode = 'sharp' | 'rounded' | 'pill';
export type FestiveVariant = 'tet' | 'xmas';
export type FontScaleLevel = 'sm' | 'md' | 'lg' | 'xl';
export type FontFamilyOption = 'inter' | 'lexend' | 'serif' | 'mono';

/** Backwards-compatible aliases */
export type ColorMode = 'light' | 'dark' | 'system';
export type ThemePack = 'default' | 'xmas' | 'tet';
export type LineHeightOption = 'compact' | 'normal' | 'relaxed';
export type ThemeMode = ThemeId;

export interface ThemeMeta {
  id: CanonicalThemeId;
  label: string;
  shortLabel: string;
  description: string;
  category: ThemeCategory;
  free: boolean;
  coinPrice: number;
  isDark: boolean;
  swatches: [string, string, string];
}

export const THEME_CATEGORY_LABELS: Record<ThemeCategory, string> = {
  basic: 'Cơ bản',
  modern: 'Hiện đại',
  nature: 'Thiên nhiên & Nghệ thuật',
  seasonal: 'Theo Mùa & Lễ Hội',
};

export interface BorderRadiusMeta {
  id: BorderRadiusMode;
  label: string;
  hint: string;
}

export const BORDER_RADIUS_OPTIONS: BorderRadiusMeta[] = [
  { id: 'sharp', label: 'Sắc cạnh', hint: 'Góc vuông hiện đại (4px)' },
  { id: 'rounded', label: 'Bo chuẩn', hint: 'Cân bằng, dễ nhìn (12px)' },
  { id: 'pill', label: 'Bo mềm', hint: 'Mềm mại, thân thiện (24px)' },
];

export const THEME_CATALOG: ThemeMeta[] = [
  // ── 1. Cơ bản (4 Free) ──────────────────────────────────────────────
  {
    id: 'light',
    label: 'Sáng Tinh Khiết',
    shortLabel: 'Sáng',
    description: 'Nền sáng thoáng, sắc nét tối ưu cho học ban ngày',
    category: 'basic',
    free: true,
    coinPrice: 0,
    isDark: false,
    swatches: ['#F8FAFC', '#FFFFFF', '#4F46E5'],
  },
  {
    id: 'dark',
    label: 'Tối OLED',
    shortLabel: 'Tối OLED',
    description: 'Nền đen sâu dịu mắt, tiết kiệm pin khi học ban đêm',
    category: 'basic',
    free: true,
    coinPrice: 0,
    isDark: true,
    swatches: ['#05070D', '#0E1320', '#6366F1'],
  },
  {
    id: 'paper',
    label: 'Giấy Đọc Sách',
    shortLabel: 'Giấy sách',
    description: 'Sắc giấy ngà ấm giảm ánh sáng xanh khi đọc tài liệu dài',
    category: 'basic',
    free: true,
    coinPrice: 0,
    isDark: false,
    swatches: ['#F7F2E7', '#FFFDF8', '#9A3412'],
  },
  {
    id: 'high-contrast',
    label: 'Tương Phản Cao',
    shortLabel: 'Tương phản',
    description: 'Chuẩn dễ đọc tối đa với viền rõ và độ tương phản mạnh',
    category: 'basic',
    free: true,
    coinPrice: 0,
    isDark: false,
    swatches: ['#FFFFFF', '#000000', '#002B99'],
  },

  // ── 2. Hiện đại (8 Unlockable) ──────────────────────────────────────
  {
    id: 'glass-ice',
    label: 'Glassmorphism Băng Giá',
    shortLabel: 'Băng Giá',
    description: 'Kính mờ băng thanh khiết kết hợp xanh lam lạnh tươi mới',
    category: 'modern',
    free: false,
    coinPrice: 250,
    isDark: false,
    swatches: ['#E8F3FC', '#F7FBFF', '#0284C7'],
  },
  {
    id: 'cyberpunk',
    label: 'Cyberpunk Neon',
    shortLabel: 'Cyberpunk',
    description: 'Tương lai rực rỡ với hồng neon và xanh điện quang sắc lẹm',
    category: 'modern',
    free: false,
    coinPrice: 450,
    isDark: true,
    swatches: ['#090614', '#DB2777', '#06B6D4'],
  },
  {
    id: 'synthwave',
    label: 'Synthwave 80s',
    shortLabel: 'Synthwave',
    description: 'Hoài niệm thập niên 80 với tím hoàng hôn và cam rực lửa',
    category: 'modern',
    free: false,
    coinPrice: 400,
    isDark: true,
    swatches: ['#140B29', '#C026D3', '#F97316'],
  },
  {
    id: 'bento-pastel',
    label: 'Bento Pastel',
    shortLabel: 'Bento Pastel',
    description: 'Sắc tím oải hương và bạc hà nhẹ nhàng đầy cảm hứng',
    category: 'modern',
    free: false,
    coinPrice: 200,
    isDark: false,
    swatches: ['#FAF6FF', '#7C3AED', '#14B8A6'],
  },
  {
    id: 'nord',
    label: 'Nord Bắc Âu',
    shortLabel: 'Nord',
    description: 'Tông xám băng Bắc Âu tối giản, êm dịu cho lập trình & học tập',
    category: 'modern',
    free: false,
    coinPrice: 300,
    isDark: true,
    swatches: ['#2E3440', '#3B4252', '#88C0D0'],
  },
  {
    id: 'tokyo-night',
    label: 'Tokyo Night',
    shortLabel: 'Tokyo Night',
    description: 'Sắc đêm Tokyo hiện đại với lam sáng và tím dịu mắt',
    category: 'modern',
    free: false,
    coinPrice: 350,
    isDark: true,
    swatches: ['#1A1B26', '#24283B', '#7AA2F7'],
  },
  {
    id: 'dracula',
    label: 'Dracula',
    shortLabel: 'Dracula',
    description: 'Bảng màu tối huyền thoại với tím hoa cà và hồng sắc nét',
    category: 'modern',
    free: false,
    coinPrice: 350,
    isDark: true,
    swatches: ['#282A36', '#BD93F9', '#FF79C6'],
  },
  {
    id: 'catppuccin',
    label: 'Catppuccin Mocha',
    shortLabel: 'Catppuccin',
    description: 'Tông tối pastel dịu ngọt, cân bằng hoàn hảo cho mắt',
    category: 'modern',
    free: false,
    coinPrice: 350,
    isDark: true,
    swatches: ['#1E1E2E', '#CBA6F7', '#74C7EC'],
  },

  // ── 3. Thiên nhiên & Nghệ thuật (2 Free + 2 Unlockable) ─────────────
  {
    id: 'cattien',
    label: 'Rừng Nhiệt Đới — Đại ngàn Cát Tiên',
    shortLabel: 'Cát Tiên',
    description: 'Xanh rừng ngọc & hổ phách ấm áp lấy cảm hứng từ thiên nhiên',
    category: 'nature',
    free: true,
    coinPrice: 0,
    isDark: false,
    swatches: ['#F2F7F4', '#065F46', '#D97706'],
  },
  {
    id: 'ocean',
    label: 'Đại Dương Sâu',
    shortLabel: 'Đại Dương',
    description: 'Xanh lam học thuật mát mẻ giúp giữ tập trung cao độ',
    category: 'nature',
    free: true,
    coinPrice: 0,
    isDark: false,
    swatches: ['#F1F7FC', '#0369A1', '#0D9488'],
  },
  {
    id: 'nebula',
    label: 'Vũ Trụ Tinh Vân',
    shortLabel: 'Tinh Vân',
    description: 'Chiều sâu ngân hà cùng dải tinh vân tím và ánh lam cực quang',
    category: 'nature',
    free: false,
    coinPrice: 500,
    isDark: true,
    swatches: ['#0A0618', '#7C3AED', '#22D3EE'],
  },
  {
    id: 'eclipse',
    label: 'Nhật Thực Vàng Đen',
    shortLabel: 'Nhật Thực',
    description: 'Đen huyền bí kết hợp hào quang vàng kim sang trọng',
    category: 'nature',
    free: false,
    coinPrice: 600,
    isDark: true,
    swatches: ['#08080A', '#D97706', '#FBBF24'],
  },

  // ── 4. Theo Mùa & Lễ Hội (4 Unlockable) ─────────────────────────────
  {
    id: 'tet',
    label: 'Tết Nguyên Đán',
    shortLabel: 'Tết',
    description: 'Đỏ son may mắn và vàng mai rực rỡ chào đón năm mới',
    category: 'seasonal',
    free: false,
    coinPrice: 300,
    isDark: false,
    swatches: ['#FFFAF3', '#B91C1C', '#F59E0B'],
  },
  {
    id: 'xmas',
    label: 'Giáng Sinh Tuyết Rơi',
    shortLabel: 'Giáng Sinh',
    description: 'Xanh thông mùa đông ấm cúng điểm sắc đỏ lễ hội',
    category: 'seasonal',
    free: false,
    coinPrice: 300,
    isDark: false,
    swatches: ['#F3FAF6', '#166534', '#B91C1C'],
  },
  {
    id: 'mid-autumn',
    label: 'Trung Thu Đêm Trăng',
    shortLabel: 'Trung Thu',
    description: 'Bầu trời thu thẫm sâu rực ánh trăng rằm và đèn lồng vàng',
    category: 'seasonal',
    free: false,
    coinPrice: 350,
    isDark: true,
    swatches: ['#0D1326', '#D97706', '#EF4444'],
  },
  {
    id: 'sakura',
    label: 'Hoa Anh Đào Mùa Xuân',
    shortLabel: 'Hoa Anh Đào',
    description: 'Hồng phấn thanh tao của sắc hoa anh đào đầu xuân',
    category: 'seasonal',
    free: false,
    coinPrice: 300,
    isDark: false,
    swatches: ['#FFF5F8', '#DB2777', '#F472B6'],
  },
];

export const FREE_THEME_IDS: ReadonlySet<CanonicalThemeId> = new Set(
  THEME_CATALOG.filter((t) => t.free).map((t) => t.id)
);

export const DARK_THEME_IDS: ReadonlySet<CanonicalThemeId> = new Set(
  THEME_CATALOG.filter((t) => t.isDark).map((t) => t.id)
);

const CANONICAL_THEME_SET: ReadonlySet<string> = new Set(THEME_CATALOG.map((t) => t.id));
const THEME_META_BY_ID: ReadonlyMap<CanonicalThemeId, ThemeMeta> = new Map(
  THEME_CATALOG.map((t) => [t.id, t])
);

export function resolveCanonicalThemeId(
  theme: ThemeId | string | undefined,
  festiveVariant: FestiveVariant = 'tet'
): CanonicalThemeId {
  if (theme === 'festive') {
    return festiveVariant === 'xmas' ? 'xmas' : 'tet';
  }
  if (typeof theme === 'string' && CANONICAL_THEME_SET.has(theme)) {
    return theme as CanonicalThemeId;
  }
  return 'light';
}

export function isThemeDark(theme: ThemeId, highContrastDark = false, festiveVariant: FestiveVariant = 'tet'): boolean {
  const canonical = resolveCanonicalThemeId(theme, festiveVariant);
  if (canonical === 'high-contrast') return Boolean(highContrastDark);
  return DARK_THEME_IDS.has(canonical);
}

export function getThemeMeta(theme: ThemeId, festiveVariant: FestiveVariant = 'tet'): ThemeMeta {
  const canonical = resolveCanonicalThemeId(theme, festiveVariant);
  return THEME_META_BY_ID.get(canonical) || THEME_CATALOG[0];
}

export interface FontScaleMeta {
  id: FontScaleLevel;
  label: string;
  bodyPx: number;
  readingPx: number;
  hint: string;
}

export const FONT_SCALE_OPTIONS: FontScaleMeta[] = [
  { id: 'sm', label: 'Nhỏ', bodyPx: 15, readingPx: 16, hint: '15px / Đề 16px' },
  { id: 'md', label: 'Chuẩn', bodyPx: 16, readingPx: 17.5, hint: '16px / Đề 17.5px' },
  { id: 'lg', label: 'Lớn', bodyPx: 18, readingPx: 19.5, hint: '18px / Đề 19.5px' },
  { id: 'xl', label: 'Rất lớn', bodyPx: 20, readingPx: 22, hint: '20px / Đề 22px' },
];

export interface AppearanceSettings {
  theme: ThemeId;
  festiveVariant: FestiveVariant;
  highContrastDark: boolean;
  borderRadius: BorderRadiusMode;
  fontScale: FontScaleLevel;
  fontFamily: FontFamilyOption;
  reduceMotion: boolean;
  lowSpecMode: boolean;
  showFocusBar: boolean;
  /** Backwards-compatible derived fields */
  colorMode: ColorMode;
  themePack: ThemePack;
  fontSize: number;
  lineHeight: LineHeightOption;
}

export interface ThemeContextValue {
  settings: AppearanceSettings;
  updateSettings: (partial: Partial<AppearanceSettings>) => void;
  resetSettings: () => void;
  /** Currently rendered theme on DOM (previewTheme when active, else persistedTheme). */
  activeTheme: CanonicalThemeId;
  activeThemeMeta: ThemeMeta;
  /** Owned/persisted theme stored in settings (never mutated by ephemeral preview). */
  persistedTheme: CanonicalThemeId;
  /** RAM-only temporary preview theme (never written to localStorage or API). */
  previewTheme: CanonicalThemeId | null;
  previewExpiresAt: number | null;
  previewExpiresAtMs: number | null;
  startThemePreview: (id: ThemeId, durationMs?: number) => void;
  stopThemePreview: () => void;
  setThemeId: (id: ThemeId) => void;
  setBorderRadius: (radius: BorderRadiusMode) => void;
  /** Registers an ownership validator (provided by EconomyProvider) to guard persistence & boot. */
  registerOwnershipChecker: (checker: ((id: CanonicalThemeId) => boolean) | null) => void;
  reconcileThemeOwnership: (isOwnedFn: (id: CanonicalThemeId) => boolean) => void;
  /** Backwards-compatible helpers */
  theme: ThemeId;
  isDark: boolean;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
}

const SETTINGS_KEY = 'metalearn_settings';
const LEGACY_THEME_KEY = 'metalearn_theme';

const FONT_MAP: Record<FontFamilyOption, string> = {
  inter: "'Inter', 'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', sans-serif",
  lexend: "'Lexend', 'Be Vietnam Pro', 'Inter', system-ui, sans-serif",
  serif: "'Merriweather', 'Noto Serif', Georgia, serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
};

const SCALE_TO_PX: Record<FontScaleLevel, number> = {
  sm: 15,
  md: 16,
  lg: 18,
  xl: 20,
};

function pxToFontScale(px: number): FontScaleLevel {
  if (px <= 15) return 'sm';
  if (px <= 17) return 'md';
  if (px <= 19) return 'lg';
  return 'xl';
}

function getSystemReduceMotion(): boolean {
  try {
    return Boolean(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

export function normalizeSettings(raw: Partial<AppearanceSettings>): AppearanceSettings {
  const inferredFestiveVariant: FestiveVariant =
    raw.festiveVariant === 'xmas' || raw.themePack === 'xmas' || raw.theme === 'xmas' ? 'xmas' : 'tet';

  let canonicalTheme: CanonicalThemeId;
  if (raw.theme === 'festive') {
    canonicalTheme = inferredFestiveVariant;
  } else if (typeof raw.theme === 'string' && CANONICAL_THEME_SET.has(raw.theme)) {
    canonicalTheme = raw.theme as CanonicalThemeId;
  } else if (raw.themePack === 'tet' || raw.themePack === 'xmas') {
    canonicalTheme = raw.themePack;
  } else if (raw.colorMode === 'dark') {
    canonicalTheme = 'dark';
  } else {
    canonicalTheme = 'light';
  }

  const festiveVariant: FestiveVariant =
    canonicalTheme === 'xmas' ? 'xmas' : canonicalTheme === 'tet' ? 'tet' : inferredFestiveVariant;

  const borderRadius: BorderRadiusMode =
    raw.borderRadius === 'sharp' || raw.borderRadius === 'rounded' || raw.borderRadius === 'pill'
      ? raw.borderRadius
      : 'rounded';

  const fontScale: FontScaleLevel =
    raw.fontScale === 'sm' || raw.fontScale === 'md' || raw.fontScale === 'lg' || raw.fontScale === 'xl'
      ? raw.fontScale
      : typeof raw.fontSize === 'number'
      ? pxToFontScale(raw.fontSize)
      : 'md';

  const fontFamily: FontFamilyOption =
    raw.fontFamily && raw.fontFamily in FONT_MAP ? raw.fontFamily : 'inter';

  const lowSpecMode = Boolean(raw.lowSpecMode);
  const reduceMotion =
    lowSpecMode || (typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : getSystemReduceMotion());
  const highContrastDark = Boolean(raw.highContrastDark);
  const showFocusBar = Boolean(raw.showFocusBar);

  const themePack: ThemePack =
    canonicalTheme === 'tet' ? 'tet' : canonicalTheme === 'xmas' ? 'xmas' : 'default';
  const darkActive = isThemeDark(canonicalTheme, highContrastDark, festiveVariant);
  const colorMode: ColorMode = darkActive ? 'dark' : 'light';
  const lineHeight: LineHeightOption =
    raw.lineHeight === 'compact' || raw.lineHeight === 'relaxed' ? raw.lineHeight : 'normal';

  return {
    theme: canonicalTheme,
    festiveVariant,
    highContrastDark,
    borderRadius,
    fontScale,
    fontFamily,
    reduceMotion,
    lowSpecMode,
    showFocusBar,
    colorMode,
    themePack,
    fontSize: SCALE_TO_PX[fontScale],
    lineHeight,
  };
}

function defaultSettings(): AppearanceSettings {
  return normalizeSettings({
    theme: 'light',
    festiveVariant: 'tet',
    highContrastDark: false,
    borderRadius: 'rounded',
    fontScale: 'md',
    fontFamily: 'inter',
    reduceMotion: getSystemReduceMotion(),
    lowSpecMode: false,
    showFocusBar: false,
  });
}

function loadInitialSettings(): AppearanceSettings {
  try {
    if (typeof localStorage === 'undefined') return defaultSettings();
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      return normalizeSettings(JSON.parse(raw) as Partial<AppearanceSettings>);
    }
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy && (CANONICAL_THEME_SET.has(legacy) || legacy === 'festive')) {
      return normalizeSettings({ theme: legacy as ThemeId });
    }
  } catch {
    // ignore storage errors
  }
  return defaultSettings();
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const MAX_PREVIEW_DURATION_MS = 15_000;

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppearanceSettings>(loadInitialSettings);
  const [previewTheme, setPreviewTheme] = useState<CanonicalThemeId | null>(null);
  const [previewExpiresAtMs, setPreviewExpiresAtMs] = useState<number | null>(null);

  const previewTimerRef = React.useRef<number | null>(null);
  const ownershipCheckerRef = React.useRef<((id: CanonicalThemeId) => boolean) | null>(null);

  const persistedTheme = resolveCanonicalThemeId(settings.theme, settings.festiveVariant);
  const activeTheme = previewTheme ?? persistedTheme;
  const activeThemeMeta = getThemeMeta(activeTheme, settings.festiveVariant);
  const isDark = isThemeDark(activeTheme, settings.highContrastDark, settings.festiveVariant);

  const clearPreviewTimer = useCallback(() => {
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  }, []);

  const stopThemePreview = useCallback(() => {
    clearPreviewTimer();
    setPreviewTheme(null);
    setPreviewExpiresAtMs(null);
  }, [clearPreviewTimer]);

  const startThemePreview = useCallback(
    (id: ThemeId, durationMs = MAX_PREVIEW_DURATION_MS) => {
      clearPreviewTimer();
      const canonical = resolveCanonicalThemeId(id, settings.festiveVariant);
      const clampedMs = Math.max(1000, Math.min(durationMs, MAX_PREVIEW_DURATION_MS));
      setPreviewTheme(canonical);
      setPreviewExpiresAtMs(Date.now() + clampedMs);
      previewTimerRef.current = window.setTimeout(() => {
        previewTimerRef.current = null;
        setPreviewTheme(null);
        setPreviewExpiresAtMs(null);
      }, clampedMs);
    },
    [clearPreviewTimer, settings.festiveVariant]
  );

  useEffect(() => () => clearPreviewTimer(), [clearPreviewTimer]);

  const canPersistTheme = useCallback((id: CanonicalThemeId): boolean => {
    if (FREE_THEME_IDS.has(id)) return true;
    const checker = ownershipCheckerRef.current;
    return checker ? checker(id) : true;
  }, []);

  const registerOwnershipChecker = useCallback(
    (checker: ((id: CanonicalThemeId) => boolean) | null) => {
      ownershipCheckerRef.current = checker;
    },
    []
  );

  const reconcileThemeOwnership = useCallback(
    (isOwnedFn: (id: CanonicalThemeId) => boolean) => {
      setSettings((prev) => {
        const current = resolveCanonicalThemeId(prev.theme, prev.festiveVariant);
        if (FREE_THEME_IDS.has(current) || isOwnedFn(current)) {
          return prev;
        }
        return normalizeSettings({ ...prev, theme: 'light' });
      });
    },
    []
  );

  // Apply DOM presentation tokens (supports RAM-only previewTheme without touching storage)
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', activeTheme);
    root.setAttribute('data-radius', settings.borderRadius);
    if (previewTheme) {
      root.setAttribute('data-theme-preview', 'true');
    } else {
      root.removeAttribute('data-theme-preview');
    }

    if (activeTheme === 'tet' || activeTheme === 'xmas') {
      root.setAttribute('data-festive-variant', activeTheme);
      root.classList.toggle('theme-tet', activeTheme === 'tet');
      root.classList.toggle('theme-xmas', activeTheme === 'xmas');
    } else {
      root.removeAttribute('data-festive-variant');
      root.classList.remove('theme-tet', 'theme-xmas');
    }

    root.classList.toggle('dark', isDark);
    root.setAttribute('data-font-scale', settings.fontScale);
    root.setAttribute('data-low-spec', settings.lowSpecMode ? 'true' : 'false');
    root.setAttribute('data-reduce-motion', settings.reduceMotion || settings.lowSpecMode ? 'true' : 'false');
    root.style.removeProperty('font-size');
    root.style.setProperty('--app-font-family', FONT_MAP[settings.fontFamily]);

    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', activeThemeMeta.swatches[0]);
    }
  }, [settings, activeTheme, activeThemeMeta, isDark, previewTheme]);

  // Persist ONLY owned settings (NEVER previewTheme!)
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      localStorage.setItem(LEGACY_THEME_KEY, persistedTheme);
    } catch {
      // ignore quota errors
    }
  }, [settings, persistedTheme]);

  const updateSettings = useCallback(
    (partial: Partial<AppearanceSettings>) => {
      setSettings((prev) => {
        const next: Partial<AppearanceSettings> = { ...prev, ...partial };
        if (partial.theme === 'festive') {
          const variant = partial.festiveVariant ?? prev.festiveVariant;
          next.theme = variant === 'xmas' ? 'xmas' : 'tet';
          next.festiveVariant = variant;
        } else if (partial.themePack === 'tet' || partial.themePack === 'xmas') {
          next.theme = partial.themePack;
          next.festiveVariant = partial.themePack;
        } else if (
          partial.themePack === 'default' &&
          (prev.theme === 'tet' || prev.theme === 'xmas' || prev.theme === 'festive') &&
          !partial.theme
        ) {
          next.theme = 'light';
        }

        if (partial.colorMode === 'dark' && !partial.theme) {
          next.theme = 'dark';
        } else if (partial.colorMode === 'light' && !partial.theme) {
          next.theme = 'light';
        }

        if (next.theme) {
          const requested = resolveCanonicalThemeId(
            next.theme,
            next.festiveVariant ?? prev.festiveVariant
          );
          if (!canPersistTheme(requested)) {
            next.theme = prev.theme;
          }
        }

        if (typeof partial.fontSize === 'number' && !partial.fontScale) {
          next.fontScale = pxToFontScale(partial.fontSize);
        }
        if (partial.lowSpecMode === true) {
          next.reduceMotion = true;
        }
        return normalizeSettings(next);
      });
    },
    [canPersistTheme]
  );

  const resetSettings = useCallback(() => {
    stopThemePreview();
    setSettings(defaultSettings());
  }, [stopThemePreview]);

  const setThemeId = useCallback(
    (id: ThemeId) => {
      setSettings((prev) => {
        const requested = resolveCanonicalThemeId(
          id === 'festive' ? prev.festiveVariant : id,
          prev.festiveVariant
        );
        if (!canPersistTheme(requested)) {
          return prev;
        }
        return normalizeSettings({
          ...prev,
          theme: requested,
        });
      });
    },
    [canPersistTheme]
  );

  const setBorderRadius = useCallback((radius: BorderRadiusMode) => {
    setSettings((prev) => normalizeSettings({ ...prev, borderRadius: radius }));
  }, []);

  const setTheme = useCallback(
    (mode: ThemeMode) => {
      setSettings((prev) => {
        const nextVariant = mode === 'tet' || mode === 'xmas' ? mode : prev.festiveVariant;
        const requested = resolveCanonicalThemeId(
          mode === 'festive' ? prev.festiveVariant : mode,
          nextVariant
        );
        if (!canPersistTheme(requested)) {
          return prev;
        }
        return normalizeSettings({
          ...prev,
          theme: requested,
          festiveVariant: nextVariant,
        });
      });
    },
    [canPersistTheme]
  );

  const toggleTheme = useCallback(() => {
    stopThemePreview();
    setSettings((prev) => {
      const currentlyDark = isThemeDark(prev.theme, prev.highContrastDark, prev.festiveVariant);
      return normalizeSettings({ ...prev, theme: currentlyDark ? 'light' : 'dark' });
    });
  }, [stopThemePreview]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      settings,
      updateSettings,
      resetSettings,
      activeTheme,
      activeThemeMeta,
      persistedTheme,
      previewTheme,
      previewExpiresAt: previewExpiresAtMs,
      previewExpiresAtMs,
      startThemePreview,
      stopThemePreview,
      setThemeId,
      setBorderRadius,
      registerOwnershipChecker,
      reconcileThemeOwnership,
      theme: activeTheme,
      isDark,
      toggleTheme,
      setTheme,
    }),
    [
      settings,
      updateSettings,
      resetSettings,
      activeTheme,
      activeThemeMeta,
      persistedTheme,
      previewTheme,
      previewExpiresAtMs,
      startThemePreview,
      stopThemePreview,
      setThemeId,
      setBorderRadius,
      registerOwnershipChecker,
      reconcileThemeOwnership,
      isDark,
      toggleTheme,
      setTheme,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
