import React, { useEffect, useMemo, useRef } from 'react';
import { getUiEffectById } from '../catalog';
import {
  DEFAULT_EFFECT_TOGGLES,
  type EffectIntensity,
  type EffectToggles,
  type EffectsPreviewOverride,
} from '../catalog/types';
import { canvasEngine } from './canvasEngine';
import { ensureAudioUnlocked, setActiveSoundPack, setSoundMuted } from './soundEngine';
import './effects.css';

export interface EffectsStageProps {
  backgroundId?: string | null;
  cursorTrailId?: string | null;
  clickEffectId?: string | null;
  uiEffectId?: string | null;
  taskEffectId?: string | null;
  soundPackId?: string | null;
  toggles?: Partial<EffectToggles>;
  intensity?: EffectIntensity;
  lowSpecMode?: boolean;
  previewOverride?: EffectsPreviewOverride | null;
}

export const EffectsStage: React.FC<EffectsStageProps> = ({
  backgroundId,
  cursorTrailId,
  clickEffectId,
  uiEffectId,
  taskEffectId,
  soundPackId,
  toggles,
  intensity = 'normal',
  lowSpecMode = false,
  previewOverride,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const mergedToggles = useMemo<EffectToggles>(
    () => ({
      ...DEFAULT_EFFECT_TOGGLES,
      ...(toggles ?? {}),
    }),
    [toggles],
  );

  const effectiveBackgroundId =
    previewOverride?.backgroundId !== undefined ? previewOverride.backgroundId : backgroundId;
  const effectiveCursorTrailId =
    previewOverride?.cursorTrailId !== undefined ? previewOverride.cursorTrailId : cursorTrailId;
  const effectiveClickEffectId =
    previewOverride?.clickEffectId !== undefined ? previewOverride.clickEffectId : clickEffectId;
  const effectiveUiEffectId =
    previewOverride?.uiEffectId !== undefined ? previewOverride.uiEffectId : uiEffectId;
  const effectiveTaskEffectId =
    previewOverride?.taskEffectId !== undefined ? previewOverride.taskEffectId : taskEffectId;

  // Bind audio engine unlock + active sound pack / mute state
  useEffect(() => {
    ensureAudioUnlocked();
  }, []);

  useEffect(() => {
    setSoundMuted(!mergedToggles.sounds);
  }, [mergedToggles.sounds]);

  useEffect(() => {
    if (soundPackId) {
      setActiveSoundPack(soundPackId);
    }
  }, [soundPackId]);

  // Apply global UI effect attributes and CSS variables on documentElement
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const activeUi =
      mergedToggles.uiEffects && !lowSpecMode && intensity !== 'off'
        ? getUiEffectById(effectiveUiEffectId)
        : undefined;

    if (!activeUi) {
      root.removeAttribute('data-ui-effect');
      root.style.removeProperty('--ml-ui-primary');
      root.style.removeProperty('--ml-ui-secondary');
      root.style.removeProperty('--ml-ui-glow-alpha');
      root.style.removeProperty('--ml-ui-border-width');
      root.style.removeProperty('--ml-ui-speed');
      return;
    }

    const { effectType, primary, secondary, glowAlpha, borderWidth, speed } = activeUi.config;
    const durationSec = Math.max(1.6, 5.2 / Math.max(0.5, speed));
    const intensityFactor = intensity === 'low' ? 0.55 : intensity === 'max' ? 1.15 : 0.9;

    root.setAttribute('data-ui-effect', effectType);
    root.style.setProperty('--ml-ui-primary', primary);
    root.style.setProperty('--ml-ui-secondary', secondary);
    root.style.setProperty(
      '--ml-ui-glow-alpha',
      String(Math.min(0.85, glowAlpha * intensityFactor)),
    );
    root.style.setProperty('--ml-ui-border-width', `${borderWidth}px`);
    root.style.setProperty('--ml-ui-speed', `${durationSec.toFixed(2)}s`);

    return () => {
      root.removeAttribute('data-ui-effect');
    };
  }, [effectiveUiEffectId, mergedToggles.uiEffects, lowSpecMode, intensity]);

  // Attach single unified pooled canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvasEngine.attach(canvas);
    return () => {
      canvasEngine.detach();
    };
  }, []);

  // Push config updates cleanly without recreating the rAF loop
  useEffect(() => {
    canvasEngine.updateConfig({
      backgroundId: effectiveBackgroundId,
      cursorTrailId: effectiveCursorTrailId,
      clickEffectId: effectiveClickEffectId,
      taskEffectId: effectiveTaskEffectId,
      enableBackground: mergedToggles.backgrounds,
      enableCursorTrail: mergedToggles.cursorTrails,
      enableClickEffect: mergedToggles.clickEffects,
      enableTaskEffect: mergedToggles.taskEffects,
      intensity,
      lowSpecMode,
    });
  }, [
    effectiveBackgroundId,
    effectiveCursorTrailId,
    effectiveClickEffectId,
    effectiveTaskEffectId,
    mergedToggles.backgrounds,
    mergedToggles.cursorTrails,
    mergedToggles.clickEffects,
    mergedToggles.taskEffects,
    intensity,
    lowSpecMode,
  ]);

  if (lowSpecMode || intensity === 'off') {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-no-print="true"
      className="ml-effects-canvas pointer-events-none fixed inset-0 z-40 h-full w-full select-none"
    />
  );
};

export default EffectsStage;
