import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type ThemeId = 'light' | 'dark' | 'cattien' | 'ocean' | 'festive' | 'high-contrast';
export type FestiveVariant = 'tet' | 'xmas';
export type FontScaleLevel = 'sm' | 'md' | 'lg' | 'xl';
export type FontFamilyOption = 'inter' | 'lexend' | 'serif' | 'mono';

/** Backwards-compatible aliases */
export type ColorMode = 'light' | 'dark' | 'system';
export type ThemePack = 'default' | 'xmas' | 'tet';
export type LineHeightOption = 'compact' | 'normal' | 'relaxed';
export type ThemeMode = ThemeId | 'tet' | 'xmas';

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  shortLabel: string;
  description: string;
  swatches: [string, string, string];
}

export const THEME_CATALOG: ThemeMeta[] = [
  {
    id: 'light',
    label: 'Sáng Tối giản',
    shortLabel: 'Sáng',
    description: 'Nền sáng thoáng, rõ nét cho học ban ngày',
    swatches: ['#F8FAFC', '#FFFFFF', '#4F46E5'],
  },
  {
    id: 'dark',
    label: 'Tối Dịu mắt',
    shortLabel: 'Tối',
    description: 'Nền tối mềm, chống chói khi học đêm',
    swatches: ['#0B0F19', '#121826', '#6366F1'],
  },
  {
    id: 'cattien',
    label: 'Đại ngàn Cát Tiên',
    shortLabel: 'Cát Tiên',
    description: 'Xanh rừng ngọc & hổ phách dịu mắt',
    swatches: ['#F2F7F4', '#065F46', '#D97706'],
  },
  {
    id: 'ocean',
    label: 'Học thuật Xanh',
    shortLabel: 'Xanh biển',
    description: 'Xanh lam học thuật tập trung cao độ',
    swatches: ['#F1F7FC', '#0369A1', '#0D9488'],
  },
  {
    id: 'festive',
    label: 'Lễ hội',
    shortLabel: 'Lễ hội',
    description: 'Tết Nguyên Đán & Giáng sinh ấm áp',
    swatches: ['#FFFAF3', '#B91C1C', '#F59E0B'],
  },
  {
    id: 'high-contrast',
    label: 'Tương phản cao',
    shortLabel: 'Tương phản',
    description: 'Chữ đen nền trắng sắc nét, viền đậm rõ',
    swatches: ['#FFFFFF', '#000000', '#002B99'],
  },
];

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

interface ThemeContextValue {
  settings: AppearanceSettings;
  updateSettings: (partial: Partial<AppearanceSettings>) => void;
  resetSettings: () => void;
  activeTheme: ThemeId;
  setThemeId: (id: ThemeId) => void;
  /** Backwards-compatible helpers */
  theme: ThemeId;
  isDark: boolean;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
}

const SETTINGS_KEY = 'metalearn_settings';
const LEGACY_THEME_KEY = 'metalearn_theme';

const VALID_THEMES: ThemeId[] = ['light', 'dark', 'cattien', 'ocean', 'festive', 'high-contrast'];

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
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

function normalizeSettings(raw: Partial<AppearanceSettings>): AppearanceSettings {
  const theme: ThemeId =
    raw.theme && VALID_THEMES.includes(raw.theme)
      ? raw.theme
      : raw.themePack === 'tet' || raw.themePack === 'xmas'
      ? 'festive'
      : raw.colorMode === 'dark'
      ? 'dark'
      : 'light';

  const festiveVariant: FestiveVariant =
    raw.festiveVariant === 'xmas' || raw.themePack === 'xmas' ? 'xmas' : 'tet';

  const fontScale: FontScaleLevel =
    raw.fontScale === 'sm' || raw.fontScale === 'md' || raw.fontScale === 'lg' || raw.fontScale === 'xl'
      ? raw.fontScale
      : typeof raw.fontSize === 'number'
      ? pxToFontScale(raw.fontSize)
      : 'md';

  const fontFamily: FontFamilyOption =
    raw.fontFamily && raw.fontFamily in FONT_MAP ? raw.fontFamily : 'inter';

  const lowSpecMode = Boolean(raw.lowSpecMode);
  const reduceMotion = lowSpecMode || (typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : getSystemReduceMotion());
  const highContrastDark = Boolean(raw.highContrastDark);
  const showFocusBar = Boolean(raw.showFocusBar);

  const themePack: ThemePack = theme === 'festive' ? festiveVariant : 'default';
  const colorMode: ColorMode = theme === 'dark' ? 'dark' : 'light';
  const lineHeight: LineHeightOption =
    raw.lineHeight === 'compact' || raw.lineHeight === 'relaxed' ? raw.lineHeight : 'normal';

  return {
    theme,
    festiveVariant,
    highContrastDark,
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
    fontScale: 'md',
    fontFamily: 'inter',
    reduceMotion: getSystemReduceMotion(),
    lowSpecMode: false,
    showFocusBar: false,
  });
}

function loadInitialSettings(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      return normalizeSettings(JSON.parse(raw) as Partial<AppearanceSettings>);
    }
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy === 'dark') return normalizeSettings({ theme: 'dark' });
    if (legacy === 'tet') return normalizeSettings({ theme: 'festive', festiveVariant: 'tet' });
    if (legacy === 'xmas') return normalizeSettings({ theme: 'festive', festiveVariant: 'xmas' });
  } catch {
    // ignore storage errors
  }
  return defaultSettings();
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppearanceSettings>(loadInitialSettings);

  const isDark =
    settings.theme === 'dark' || (settings.theme === 'high-contrast' && settings.highContrastDark);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);

    if (settings.theme === 'festive') {
      root.setAttribute('data-festive-variant', settings.festiveVariant);
      root.classList.toggle('theme-tet', settings.festiveVariant === 'tet');
      root.classList.toggle('theme-xmas', settings.festiveVariant === 'xmas');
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

    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      localStorage.setItem(
        LEGACY_THEME_KEY,
        settings.theme === 'festive' ? settings.festiveVariant : settings.theme
      );
    } catch {
      // ignore quota errors
    }
  }, [settings, isDark]);

  const updateSettings = useCallback((partial: Partial<AppearanceSettings>) => {
    setSettings((prev) => {
      const next: Partial<AppearanceSettings> = { ...prev, ...partial };
      if (partial.themePack === 'tet' || partial.themePack === 'xmas') {
        next.theme = 'festive';
        next.festiveVariant = partial.themePack;
      } else if (partial.themePack === 'default' && prev.theme === 'festive' && !partial.theme) {
        next.theme = 'light';
      }
      if (partial.colorMode === 'dark' && !partial.theme) {
        next.theme = 'dark';
      } else if (partial.colorMode === 'light' && !partial.theme) {
        next.theme = 'light';
      }
      if (typeof partial.fontSize === 'number' && !partial.fontScale) {
        next.fontScale = pxToFontScale(partial.fontSize);
      }
      if (partial.lowSpecMode === true) {
        next.reduceMotion = true;
      }
      return normalizeSettings(next);
    });
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(defaultSettings());
  }, []);

  const setThemeId = useCallback((id: ThemeId) => {
    setSettings((prev) => normalizeSettings({ ...prev, theme: id }));
  }, []);

  const setTheme = useCallback((mode: ThemeMode) => {
    if (mode === 'tet') {
      setSettings((prev) => normalizeSettings({ ...prev, theme: 'festive', festiveVariant: 'tet' }));
    } else if (mode === 'xmas') {
      setSettings((prev) => normalizeSettings({ ...prev, theme: 'festive', festiveVariant: 'xmas' }));
    } else {
      setSettings((prev) => normalizeSettings({ ...prev, theme: mode }));
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setSettings((prev) =>
      normalizeSettings({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' })
    );
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      settings,
      updateSettings,
      resetSettings,
      activeTheme: settings.theme,
      setThemeId,
      theme: settings.theme,
      isDark,
      toggleTheme,
      setTheme,
    }),
    [settings, updateSettings, resetSettings, setThemeId, isDark, toggleTheme, setTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
