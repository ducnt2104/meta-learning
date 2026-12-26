import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  shouldIgnoreExamShortcut,
  shouldRequireExamLogin,
  shouldShowRequiredClassField,
} from '@/lib/examShortcuts';
import { evaluateHardwareGraphicsTier, GRAPHICS_TIER_SPECS } from '@/contexts/GraphicsContext';
import { resolveSystemThemeId } from '@/contexts/ThemeContext';
import {
  cancelExamPrefetch,
  clearExamPrefetchState,
  getPrefetchedExamSync,
  scheduleExamPrefetch,
} from '@/lib/examPrefetch';
import type { PublicExamResponse } from '@/types';

describe('Phase 2: Guest Exam Lobby (require_login=false) & Auto System Theme', () => {
  it('never blocks guests when exam.require_login is false', () => {
    expect(shouldRequireExamLogin({ require_login: false }, false)).toBe(false);
    expect(shouldRequireExamLogin({ require_login: undefined }, false)).toBe(false);
    expect(shouldRequireExamLogin({ require_login: true }, false)).toBe(true);
    expect(shouldRequireExamLogin({ require_login: true }, true)).toBe(false);
  });

  it('shows required class field strictly when ask_class_name is true', () => {
    expect(shouldShowRequiredClassField({ ask_class_name: true })).toBe(true);
    expect(shouldShowRequiredClassField({ ask_class_name: false })).toBe(false);
    expect(shouldShowRequiredClassField({ ask_class_name: undefined })).toBe(false);
  });

  it('resolves system theme synchronously without FOUC', () => {
    expect(resolveSystemThemeId(true)).toBe('dark');
    expect(resolveSystemThemeId(false)).toBe('light');
  });
});

describe('Phase 3: 5-Tier Adaptive Graphics Hardware Probe', () => {
  it('forces Tier 1 when prefers-reduced-motion is enabled', () => {
    const res = evaluateHardwareGraphicsTier({
      prefersReducedMotion: true,
      hardwareConcurrency: 16,
      deviceMemoryGb: 32,
      webglRenderer: 'ANGLE (NVIDIA GeForce RTX 4090)',
    });
    expect(res.recommendedTier).toBe(1);
    expect(GRAPHICS_TIER_SPECS[1].enableBlur).toBe(false);
    expect(GRAPHICS_TIER_SPECS[1].enableTransitions).toBe(false);
    expect(GRAPHICS_TIER_SPECS[1].maxParticles).toBe(0);
  });

  it('downgrades SwiftShader / software WebGL renderers to Tier 2', () => {
    const res = evaluateHardwareGraphicsTier({
      prefersReducedMotion: false,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
      webglRenderer: 'Google SwiftShader',
    });
    expect(res.recommendedTier).toBe(2);
    expect(GRAPHICS_TIER_SPECS[2].enableBlur).toBe(false);
    expect(GRAPHICS_TIER_SPECS[2].maxParticles).toBe(0);
  });

  it('recommends Tier 5 for high-end multi-core GPU devices', () => {
    const res = evaluateHardwareGraphicsTier({
      prefersReducedMotion: false,
      hardwareConcurrency: 12,
      deviceMemoryGb: 16,
      webglRenderer: 'ANGLE (NVIDIA GeForce RTX 4070 Direct3D11)',
    });
    expect(res.recommendedTier).toBe(5);
    expect(GRAPHICS_TIER_SPECS[5].targetFps).toBe(120);
    expect(GRAPHICS_TIER_SPECS[5].enableCanvasAmbient).toBe(true);
  });
});

describe('Phase 1: 120ms Debounced & Cancellable Hover Exam Prefetch', () => {
  afterEach(() => {
    clearExamPrefetchState();
    vi.useRealTimers();
  });

  it('cancels prefetch cleanly if pointer leaves before 120ms', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(
      async (code: string) =>
        ({
          id: 'ex-1',
          title: 'Đề Sinh THPT',
          share_code: code,
          question_count: 28,
        }) as PublicExamResponse
    );

    scheduleExamPrefetch('R9HXX9', fetcher, 120);
    vi.advanceTimersByTime(80);
    cancelExamPrefetch('R9HXX9');
    vi.advanceTimersByTime(200);

    expect(fetcher).not.toHaveBeenCalled();
    expect(getPrefetchedExamSync('R9HXX9')).toBeNull();
  });

  it('fetches and caches exam data after 120ms hover dwell', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(
      async (code: string) =>
        ({
          id: 'ex-2',
          title: 'Đề Toán 12',
          share_code: code,
          question_count: 40,
        }) as PublicExamResponse
    );

    scheduleExamPrefetch('TOAN12', fetcher, 120);
    await vi.advanceTimersByTimeAsync(130);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(getPrefetchedExamSync('TOAN12')?.id).toBe('ex-2');
  });
});

describe('Phase 5: Global Exam Keyboard Shortcuts Input Focus Guard', () => {
  it('ignores shortcuts inside input, textarea, select, math-field, and contenteditable', () => {
    expect(shouldIgnoreExamShortcut({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    expect(shouldIgnoreExamShortcut({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(shouldIgnoreExamShortcut({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true);
    expect(shouldIgnoreExamShortcut({ tagName: 'MATH-FIELD' } as unknown as EventTarget)).toBe(true);
    expect(
      shouldIgnoreExamShortcut({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)
    ).toBe(true);
    expect(
      shouldIgnoreExamShortcut({
        tagName: 'SPAN',
        getAttribute: (n: string) => (n === 'contenteditable' ? 'true' : null),
      } as unknown as EventTarget)
    ).toBe(true);
  });

  it('allows shortcuts on normal exam buttons/divs and blocks modifier combos', () => {
    expect(shouldIgnoreExamShortcut({ tagName: 'DIV' } as unknown as EventTarget)).toBe(false);
    expect(shouldIgnoreExamShortcut({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false);
    expect(
      shouldIgnoreExamShortcut({ tagName: 'DIV' } as unknown as EventTarget, { ctrlKey: true })
    ).toBe(true);
    expect(
      shouldIgnoreExamShortcut({ tagName: 'DIV' } as unknown as EventTarget, { metaKey: true })
    ).toBe(true);
  });
});
