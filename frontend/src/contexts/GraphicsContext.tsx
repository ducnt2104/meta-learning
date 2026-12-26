import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import type { GraphicsTier } from '@/types';

export const GRAPHICS_TIER_STORAGE_KEY = 'metalearn_graphics_tier';
export const GRAPHICS_TIER_MANUAL_KEY = 'metalearn_graphics_tier_manual';

export interface GraphicsTierSpec {
  tier: GraphicsTier;
  name: string;
  shortLabel: string;
  description: string;
  maxParticles: number;
  enableBlur: boolean;
  enableTransitions: boolean;
  enableConfetti: boolean;
  enableTopAura: boolean;
  enableCanvasAmbient: boolean;
  targetFps: number;
}

export const GRAPHICS_TIER_SPECS: Record<GraphicsTier, GraphicsTierSpec> = {
  1: {
    tier: 1,
    name: 'Mức 1 — Siêu nhẹ',
    shortLabel: 'Siêu nhẹ',
    description: 'Tắt hoàn toàn kính mờ, đổ bóng động, hạt nền và chuyển động. Tối ưu cho máy cấu hình thấp hoặc tiết kiệm pin tối đa.',
    maxParticles: 0,
    enableBlur: false,
    enableTransitions: false,
    enableConfetti: false,
    enableTopAura: false,
    enableCanvasAmbient: false,
    targetFps: 30,
  },
  2: {
    tier: 2,
    name: 'Mức 2 — Nhẹ',
    shortLabel: 'Nhẹ',
    description: 'Giữ chuyển đổi nút gọn nhẹ (150ms), tắt kính mờ nặng và các hạt nền để phản hồi nhanh.',
    maxParticles: 0,
    enableBlur: false,
    enableTransitions: true,
    enableConfetti: false,
    enableTopAura: false,
    enableCanvasAmbient: false,
    targetFps: 60,
  },
  3: {
    tier: 3,
    name: 'Mức 3 — Cân bằng',
    shortLabel: 'Cân bằng',
    description: 'Chuyển động mượt mà, phản hồi chọn đáp án tinh tế và pháo giấy nhẹ khi nộp bài.',
    maxParticles: 45,
    enableBlur: false,
    enableTransitions: true,
    enableConfetti: true,
    enableTopAura: true,
    enableCanvasAmbient: false,
    targetFps: 60,
  },
  4: {
    tier: 4,
    name: 'Mức 4 — Cao',
    shortLabel: 'Cao',
    description: 'Hiệu ứng kính mờ tinh tế, chuyển câu mượt, nền chuyển sắc nhẹ và khung ánh kim Top 1–3.',
    maxParticles: 120,
    enableBlur: true,
    enableTransitions: true,
    enableConfetti: true,
    enableTopAura: true,
    enableCanvasAmbient: false,
    targetFps: 60,
  },
  5: {
    tier: 5,
    name: 'Mức 5 — Tối đa',
    shortLabel: 'Tối đa',
    description: 'Đầy đủ hiệu ứng đồ họa cao cấp 120FPS, hạt nền tự động tạm dừng khi chuyển tab và hào quang Top 1–3 rực rỡ.',
    maxParticles: 240,
    enableBlur: true,
    enableTransitions: true,
    enableConfetti: true,
    enableTopAura: true,
    enableCanvasAmbient: true,
    targetFps: 120,
  },
};

export interface HardwareProbeInput {
  prefersReducedMotion: boolean;
  hardwareConcurrency: number;
  deviceMemoryGb: number | null;
  webglRenderer: string | null;
}

export interface HardwareProbeResult {
  recommendedTier: GraphicsTier;
  reason: string;
  renderer: string | null;
  cores: number;
  memoryGb: number | null;
  reducedMotion: boolean;
  probeDurationMs: number;
}

const SOFTWARE_RENDERER_REGEX =
  /swiftshader|llvmpipe|software|microsoft basic render|mesa offscreen|lavapipe/i;

const HIGH_END_GPU_REGEX =
  /rtx|radeon rx|apple m[1-9]|apple gpu|geforce gtx 1[6-9]|geforce gtx 2|geforce gtx 3|geforce gtx 4|arc a\d|adreno 7|immortalis|mali-g7[1-9]/i;

/**
 * Pure deterministic hardware tier recommendation (<1ms).
 * Used both at runtime and in automated unit tests.
 */
export function evaluateHardwareGraphicsTier(input: HardwareProbeInput): {
  recommendedTier: GraphicsTier;
  reason: string;
} {
  if (input.prefersReducedMotion) {
    return {
      recommendedTier: 1,
      reason: 'Hệ thống đang bật chế độ giảm chuyển động — ưu tiên Mức 1 (Siêu nhẹ).',
    };
  }
  const renderer = (input.webglRenderer || '').trim();
  if (renderer && SOFTWARE_RENDERER_REGEX.test(renderer)) {
    return {
      recommendedTier: 2,
      reason: 'Thiết bị dùng đồ họa phần mềm — tự động chọn Mức 2 (Nhẹ) để giữ khung hình ổn định.',
    };
  }
  const cores = Number.isFinite(input.hardwareConcurrency) ? input.hardwareConcurrency : 4;
  const mem =
    typeof input.deviceMemoryGb === 'number' && Number.isFinite(input.deviceMemoryGb)
      ? input.deviceMemoryGb
      : null;

  if (cores <= 2 || (mem !== null && mem <= 2)) {
    return {
      recommendedTier: 2,
      reason: 'Thiết bị cấu hình gọn nhẹ — tự động chọn Mức 2 (Nhẹ) để phản hồi tức thì.',
    };
  }

  if (cores >= 8 && (mem === null || mem >= 8) && renderer && HIGH_END_GPU_REGEX.test(renderer)) {
    return {
      recommendedTier: 5,
      reason: 'Thiết bị đồ họa mạnh — sẵn sàng cho Mức 5 (Tối đa 120FPS).',
    };
  }

  if (cores >= 6 && (mem === null || mem >= 6) && renderer) {
    return {
      recommendedTier: 4,
      reason: 'Thiết bị xử lý tốt — đề xuất Mức 4 (Cao).',
    };
  }

  return {
    recommendedTier: 3,
    reason: 'Cấu hình ổn định — đề xuất Mức 3 (Cân bằng).',
  };
}

function detectWebglRendererQuick(): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const gl =
      (canvas.getContext('webgl2', { powerPreference: 'low-power', failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null) ||
      (canvas.getContext('webgl', { powerPreference: 'low-power' }) as WebGLRenderingContext | null);
    if (!gl) return null;
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = debugExt
      ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();
    return renderer.trim() || null;
  } catch {
    return null;
  }
}

export function runDeviceHardwareProbe(): HardwareProbeResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const prefersReducedMotion = Boolean(
    typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const cores =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 4;
  const navMem =
    typeof navigator !== 'undefined' && 'deviceMemory' in navigator
      ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory)
      : null;
  const memoryGb = navMem !== null && Number.isFinite(navMem) ? navMem : null;
  const webglRenderer = prefersReducedMotion ? null : detectWebglRendererQuick();

  const evaluated = evaluateHardwareGraphicsTier({
    prefersReducedMotion,
    hardwareConcurrency: cores,
    deviceMemoryGb: memoryGb,
    webglRenderer,
  });

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    recommendedTier: evaluated.recommendedTier,
    reason: evaluated.reason,
    renderer: webglRenderer,
    cores,
    memoryGb,
    reducedMotion: prefersReducedMotion,
    probeDurationMs: Math.max(0, Math.round((t1 - t0) * 10) / 10),
  };
}

function clampTier(val: unknown): GraphicsTier | null {
  const n = Number(val);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
  return null;
}

function readStoredTier(): { tier: GraphicsTier; isManual: boolean } {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = clampTier(localStorage.getItem(GRAPHICS_TIER_STORAGE_KEY));
      const manual = localStorage.getItem(GRAPHICS_TIER_MANUAL_KEY) === '1';
      if (saved) return { tier: saved, isManual: manual };
    }
  } catch {
    // ignore storage errors
  }
  const prefersReduce = Boolean(
    typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  return { tier: prefersReduce ? 1 : 3, isManual: false };
}

interface GraphicsContextValue {
  tier: GraphicsTier;
  spec: GraphicsTierSpec;
  isManualDefault: boolean;
  probeResult: HardwareProbeResult | null;
  savingDefault: boolean;
  setTierPreview: (tier: GraphicsTier) => void;
  saveAsDefaultTier: (tier: GraphicsTier) => Promise<void>;
  reDetectDeviceTier: () => void;
}

const GraphicsContext = createContext<GraphicsContextValue | null>(null);

export function GraphicsProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, updateProfile } = useAuth();
  const [initial] = useState(readStoredTier);
  const [tier, setTier] = useState<GraphicsTier>(initial.tier);
  const [isManualDefault, setIsManualDefault] = useState<boolean>(initial.isManual);
  const [probeResult, setProbeResult] = useState<HardwareProbeResult | null>(null);
  const [savingDefault, setSavingDefault] = useState(false);

  // Sync root data-graphics-tier attribute & CSS variables synchronously on change
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-graphics-tier', String(tier));
    const spec = GRAPHICS_TIER_SPECS[tier];
    root.style.setProperty('--ml-graphics-tier', String(tier));
    root.style.setProperty('--ml-transition-ms', spec.enableTransitions ? (tier === 2 ? '150ms' : '200ms') : '0ms');
    root.style.setProperty('--ml-blur-strength', spec.enableBlur ? (tier >= 5 ? '16px' : '12px') : '0px');
  }, [tier]);

  // Hydrate server-saved default tier on login if user hasn't set a manual local tier
  useEffect(() => {
    const serverTier = clampTier(user?.default_graphics_tier);
    if (serverTier && !isManualDefault) {
      setTier(serverTier);
      try {
        localStorage.setItem(GRAPHICS_TIER_STORAGE_KEY, String(serverTier));
      } catch {
        // ignore
      }
    }
  }, [user?.default_graphics_tier, isManualDefault]);

  // Non-blocking <300ms async hardware probe in requestIdleCallback on first visit
  useEffect(() => {
    let cancelled = false;
    const executeProbe = () => {
      if (cancelled) return;
      const result = runDeviceHardwareProbe();
      setProbeResult(result);
      if (!isManualDefault) {
        const stored = clampTier(
          typeof localStorage !== 'undefined' ? localStorage.getItem(GRAPHICS_TIER_STORAGE_KEY) : null
        );
        if (!stored) {
          setTier(result.recommendedTier);
          try {
            localStorage.setItem(GRAPHICS_TIER_STORAGE_KEY, String(result.recommendedTier));
          } catch {
            // ignore
          }
        }
      }
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(executeProbe, { timeout: 240 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(executeProbe, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isManualDefault]);

  const setTierPreview = useCallback((nextTier: GraphicsTier) => {
    setTier(nextTier);
  }, []);

  const saveAsDefaultTier = useCallback(
    async (nextTier: GraphicsTier) => {
      setTier(nextTier);
      setIsManualDefault(true);
      try {
        localStorage.setItem(GRAPHICS_TIER_STORAGE_KEY, String(nextTier));
        localStorage.setItem(GRAPHICS_TIER_MANUAL_KEY, '1');
      } catch {
        // ignore
      }
      if (isAuthenticated) {
        setSavingDefault(true);
        try {
          await updateProfile({ default_graphics_tier: nextTier });
        } catch {
          // Local storage remains authoritative even if offline
        } finally {
          setSavingDefault(false);
        }
      }
    },
    [isAuthenticated, updateProfile]
  );

  const reDetectDeviceTier = useCallback(() => {
    const result = runDeviceHardwareProbe();
    setProbeResult(result);
    setTier(result.recommendedTier);
    setIsManualDefault(false);
    try {
      localStorage.setItem(GRAPHICS_TIER_STORAGE_KEY, String(result.recommendedTier));
      localStorage.removeItem(GRAPHICS_TIER_MANUAL_KEY);
    } catch {
      // ignore
    }
  }, []);

  const value = useMemo<GraphicsContextValue>(
    () => ({
      tier,
      spec: GRAPHICS_TIER_SPECS[tier],
      isManualDefault,
      probeResult,
      savingDefault,
      setTierPreview,
      saveAsDefaultTier,
      reDetectDeviceTier,
    }),
    [tier, isManualDefault, probeResult, savingDefault, setTierPreview, saveAsDefaultTier, reDetectDeviceTier]
  );

  return <GraphicsContext.Provider value={value}>{children}</GraphicsContext.Provider>;
}

export function useGraphics(): GraphicsContextValue {
  const ctx = useContext(GraphicsContext);
  if (!ctx) {
    return {
      tier: 3,
      spec: GRAPHICS_TIER_SPECS[3],
      isManualDefault: false,
      probeResult: null,
      savingDefault: false,
      setTierPreview: () => {},
      saveAsDefaultTier: async () => {},
      reDetectDeviceTier: () => {},
    };
  }
  return ctx;
}
