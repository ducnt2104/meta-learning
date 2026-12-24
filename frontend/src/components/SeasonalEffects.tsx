import { useTheme } from '@/contexts/ThemeContext';
import { AnimatedThemeCanvas } from '@/effects/AnimatedThemeCanvas';

export function SeasonalEffects() {
  const { settings, activeTheme } = useTheme();
  return (
    <AnimatedThemeCanvas
      themeId={activeTheme}
      reduceMotion={settings.reduceMotion}
      lowSpecMode={settings.lowSpecMode}
      intensity={settings.lowSpecMode ? 'off' : 'normal'}
    />
  );
}
