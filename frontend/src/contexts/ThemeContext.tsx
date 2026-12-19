import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type ColorMode = 'light' | 'dark' | 'system';
export type ThemePack = 'default' | 'xmas' | 'tet';
export type FontFamilyOption = 'inter' | 'lexend' | 'serif' | 'mono';
export type LineHeightOption = 'compact' | 'normal' | 'relaxed';
/** Legacy compatibility alias */
export type ThemeMode = 'light' | 'dark' | 'tet' | 'xmas';

export interface AppearanceSettings {
  colorMode: ColorMode;
  themePack: ThemePack;
  reduceMotion: boolean;
  fontFamily: FontFamilyOption;
  fontSize: number; // 14..22 px
  lineHeight: LineHeightOption;
  showFocusBar: boolean;
}

interface ThemeContextValue {
  settings: AppearanceSettings;
  updateSettings: (partial: Partial<AppearanceSettings>) => void;
  resetSettings: () => void;
  // Backwards-compatible helpers
  theme: ThemeMode;
  isDark: boolean;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
}

const SETTINGS_KEY = 'metalearn_settings';
const LEGACY_THEME_KEY = 'metalearn_theme';

const FONT_MAP: Record<FontFamilyOption, string> = {
  inter: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
  lexend: "'Lexend', 'Inter', system-ui, sans-serif",
  serif: "'Merriweather', 'Times New Roman', Georgia, serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
};

const LINE_HEIGHT_MAP: Record<LineHeightOption, string> = {
  compact: '1.4',
  normal: '1.6',
  relaxed: '1.85',
};

function getSystemPrefersDark(): boolean {
  try {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch {
    return false;
  }
}

function getSystemReduceMotion(): boolean {
  try {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

function defaultSettings(): AppearanceSettings {
  return {
    colorMode: 'system',
    themePack: 'default',
    reduceMotion: getSystemReduceMotion(),
    fontFamily: 'inter',
    fontSize: 16,
    lineHeight: 'normal',
    showFocusBar: false,
  };
}

function loadInitialSettings(): AppearanceSettings {
  const base = defaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
      return {
        colorMode:
          parsed.colorMode === 'light' || parsed.colorMode === 'dark' || parsed.colorMode === 'system'
            ? parsed.colorMode
            : base.colorMode,
        themePack:
          parsed.themePack === 'default' || parsed.themePack === 'xmas' || parsed.themePack === 'tet'
            ? parsed.themePack
            : base.themePack,
        reduceMotion: typeof parsed.reduceMotion === 'boolean' ? parsed.reduceMotion : base.reduceMotion,
        fontFamily:
          parsed.fontFamily && parsed.fontFamily in FONT_MAP ? parsed.fontFamily : base.fontFamily,
        fontSize:
          typeof parsed.fontSize === 'number'
            ? Math.min(22, Math.max(14, Math.round(parsed.fontSize)))
            : base.fontSize,
        lineHeight:
          parsed.lineHeight && parsed.lineHeight in LINE_HEIGHT_MAP ? parsed.lineHeight : base.lineHeight,
        showFocusBar: Boolean(parsed.showFocusBar),
      };
    }
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy === 'dark') return { ...base, colorMode: 'dark' };
    if (legacy === 'light') return { ...base, colorMode: 'light' };
    if (legacy === 'tet') return { ...base, colorMode: 'light', themePack: 'tet' };
    if (legacy === 'xmas') return { ...base, colorMode: 'light', themePack: 'xmas' };
  } catch {
    // ignore storage errors
  }
  return base;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppearanceSettings>(loadInitialSettings);
  const [systemDark, setSystemDark] = useState<boolean>(getSystemPrefersDark);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const isDark = settings.colorMode === 'dark' || (settings.colorMode === 'system' && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('theme-tet', settings.themePack === 'tet');
    root.classList.toggle('theme-xmas', settings.themePack === 'xmas');
    root.setAttribute('data-theme-pack', settings.themePack);
    root.setAttribute('data-reduce-motion', settings.reduceMotion ? 'true' : 'false');
    root.setAttribute('data-line-height', settings.lineHeight);
    root.style.fontSize = `${Math.min(22, Math.max(14, settings.fontSize))}px`;
    root.style.setProperty('--app-font-family', FONT_MAP[settings.fontFamily]);
    root.style.setProperty('--app-line-height', LINE_HEIGHT_MAP[settings.lineHeight]);

    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      localStorage.setItem(
        LEGACY_THEME_KEY,
        settings.themePack !== 'default' ? settings.themePack : isDark ? 'dark' : 'light'
      );
    } catch {
      // ignore quota errors
    }
  }, [settings, isDark]);

  const updateSettings = useCallback((partial: Partial<AppearanceSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...partial,
      fontSize:
        typeof partial.fontSize === 'number'
          ? Math.min(22, Math.max(14, Math.round(partial.fontSize)))
          : prev.fontSize,
    }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(defaultSettings());
  }, []);

  const theme: ThemeMode =
    settings.themePack === 'tet'
      ? 'tet'
      : settings.themePack === 'xmas'
      ? 'xmas'
      : isDark
      ? 'dark'
      : 'light';

  const setTheme = useCallback((mode: ThemeMode) => {
    if (mode === 'tet') setSettings((prev) => ({ ...prev, themePack: 'tet' }));
    else if (mode === 'xmas') setSettings((prev) => ({ ...prev, themePack: 'xmas' }));
    else if (mode === 'dark') setSettings((prev) => ({ ...prev, colorMode: 'dark', themePack: 'default' }));
    else setSettings((prev) => ({ ...prev, colorMode: 'light', themePack: 'default' }));
  }, []);

  const toggleTheme = useCallback(() => {
    setSettings((prev) => {
      const currentlyDark = prev.colorMode === 'dark' || (prev.colorMode === 'system' && getSystemPrefersDark());
      return { ...prev, colorMode: currentlyDark ? 'light' : 'dark' };
    });
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        settings,
        updateSettings,
        resetSettings,
        theme,
        isDark,
        toggleTheme,
        setTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
