import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useTheme } from '@/contexts/ThemeContext';

export interface CanvasViewportSize {
  width: number;
  height: number;
  dpr: number;
}

export interface CanvasFrameInfo {
  width: number;
  height: number;
  dpr: number;
  /** Clamped frame delta in seconds (`<= 0.05`). */
  dt: number;
  /** Accumulated active animation time in seconds. */
  time: number;
  /** True when the rAF loop is actively stepping; false on static redraws. */
  isAnimating: boolean;
}

export interface UseCanvasViewportOptions {
  /** Whether simulation playback is currently active. Defaults to true. */
  playing?: boolean;
  /** Fallback width before ResizeObserver fires. */
  defaultWidth?: number;
  /** Fallback height before ResizeObserver fires. */
  defaultHeight?: number;
  /** Optional explicit max DPR cap (still respects eco/balanced ThemeContext mode). */
  maxDpr?: number;
  /** Optional draw callback executed cleanly with transformed DPR context. */
  onFrame?: (ctx: CanvasRenderingContext2D, frame: CanvasFrameInfo) => void;
  /** Incremented or toggled by callers to trigger a reset of accumulated animation clock. */
  resetKey?: number;
}

export interface UseCanvasViewportResult {
  containerRef: RefObject<HTMLDivElement>;
  canvasRef: RefObject<HTMLCanvasElement>;
  size: CanvasViewportSize;
  width: number;
  height: number;
  dpr: number;
  inViewport: boolean;
  docHidden: boolean;
  effectiveReducedMotion: boolean;
  /** True only when `playing && inViewport && !docHidden && !effectiveReducedMotion`. */
  isAnimating: boolean;
  /** Ready-to-pass prop for React Three Fiber `<Canvas frameloop={frameloop} />`. */
  frameloop: 'always' | 'demand';
  /** Imperatively requests a single clean draw pass (useful when paused or sliders change). */
  redraw: () => void;
  /** Resets internal animation clock to 0 and triggers an immediate redraw. */
  resetClock: () => void;
}

const MAX_FRAME_DT_SEC = 0.05;

/**
 * Unified viewport, DPR, visibility, and rAF lifecycle hook for 2D Canvas and 3D WebGL labs:
 * - Zero `getBoundingClientRect()` calls inside rAF (tracks dimensions via `ResizeObserver`)
 * - DPR capped to `1` in eco mode and `2` in balanced/high mode
 * - Auto-pauses rAF / R3F `frameloop` when scrolled out of viewport, tab hidden, or reduced-motion active
 * - Full cleanup of observers, listeners, and rAF handles on unmount
 */
export function useCanvasViewport(
  options: UseCanvasViewportOptions = {}
): UseCanvasViewportResult {
  const {
    playing = true,
    defaultWidth = 640,
    defaultHeight = 360,
    maxDpr,
    onFrame,
    resetKey = 0,
  } = options;

  const { performanceMode, effectiveReducedMotion } = useTheme();

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  const computeDpr = useCallback(() => {
    const modeCap = performanceMode === 'eco' ? 1 : 2;
    const cap = typeof maxDpr === 'number' && Number.isFinite(maxDpr)
      ? Math.min(modeCap, Math.max(1, maxDpr))
      : modeCap;
    if (typeof window === 'undefined') return 1;
    return Math.min(cap, Math.max(1, window.devicePixelRatio || 1));
  }, [performanceMode, maxDpr]);

  const [size, setSize] = useState<CanvasViewportSize>(() => ({
    width: defaultWidth,
    height: defaultHeight,
    dpr: computeDpr(),
  }));
  const [inViewport, setInViewport] = useState(true);
  const [docHidden, setDocHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );

  const sizeRef = useRef(size);
  sizeRef.current = size;
  const animTimeRef = useRef(0);
  const lastTsRef = useRef<number | null>(null);

  const isAnimating = Boolean(
    playing && inViewport && !docHidden && !effectiveReducedMotion
  );
  const frameloop: 'always' | 'demand' = isAnimating ? 'always' : 'demand';

  // Keep DPR updated when performanceMode changes
  useEffect(() => {
    const nextDpr = computeDpr();
    setSize((prev) => (prev.dpr === nextDpr ? prev : { ...prev, dpr: nextDpr }));
  }, [computeDpr]);

  // Document visibility listener
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVis = () => setDocHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // ResizeObserver + IntersectionObserver on container/canvas
  useEffect(() => {
    const target = containerRef.current ?? canvasRef.current;
    if (!target) return;

    const updateRect = (w: number, h: number) => {
      const safeW = Math.max(120, Math.round(w));
      const safeH = Math.max(100, Math.round(h));
      const nextDpr = computeDpr();
      setSize((prev) =>
        prev.width === safeW && prev.height === safeH && prev.dpr === nextDpr
          ? prev
          : { width: safeW, height: safeH, dpr: nextDpr }
      );
    };

    const rect = target.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      updateRect(rect.width, rect.height);
    }

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          updateRect(width, height);
        }
      });
      ro.observe(target);
    }

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setInViewport(entry.isIntersecting);
          }
        },
        { threshold: 0.01 }
      );
      io.observe(target);
    }

    return () => {
      ro?.disconnect();
      io?.disconnect();
    };
  }, [computeDpr]);

  // Sync backing canvas pixel dimensions whenever size or dpr changes
  const prepareCanvasContext = useCallback((): CanvasRenderingContext2D | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const { width, height, dpr } = sizeRef.current;
    const pixelW = Math.max(1, Math.round(width * dpr));
    const pixelH = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }, []);

  const drawSingleFrame = useCallback(
    (dt: number, animating: boolean) => {
      const fn = onFrameRef.current;
      if (!fn) return;
      const ctx = prepareCanvasContext();
      if (!ctx) return;
      const { width, height, dpr } = sizeRef.current;
      fn(ctx, {
        width,
        height,
        dpr,
        dt,
        time: animTimeRef.current,
        isAnimating: animating,
      });
    },
    [prepareCanvasContext]
  );

  const redraw = useCallback(() => {
    drawSingleFrame(0, false);
  }, [drawSingleFrame]);

  const resetClock = useCallback(() => {
    animTimeRef.current = 0;
    lastTsRef.current = null;
    drawSingleFrame(0, false);
  }, [drawSingleFrame]);

  // Reset clock cleanly when resetKey increments
  useEffect(() => {
    if (resetKey > 0) {
      animTimeRef.current = 0;
      lastTsRef.current = null;
      drawSingleFrame(0, false);
    }
  }, [resetKey, drawSingleFrame]);

  // Re-render once on resize even when paused
  useEffect(() => {
    drawSingleFrame(0, isAnimating);
  }, [size.width, size.height, size.dpr, drawSingleFrame, isAnimating]);

  // Managed rAF loop (only active when onFrame is supplied AND isAnimating is true)
  useEffect(() => {
    if (!onFrameRef.current) return;
    if (!isAnimating) {
      lastTsRef.current = null;
      drawSingleFrame(0, false);
      return;
    }

    let rafId = 0;
    let alive = true;
    lastTsRef.current = null;

    const tick = (nowMs: number) => {
      if (!alive) return;
      const prev = lastTsRef.current;
      lastTsRef.current = nowMs;
      const rawDt = prev === null ? 1 / 60 : (nowMs - prev) / 1000;
      const clampedDt =
        Number.isFinite(rawDt) && rawDt >= 0 ? Math.min(MAX_FRAME_DT_SEC, rawDt) : 0;
      animTimeRef.current += clampedDt;
      drawSingleFrame(clampedDt, true);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
      lastTsRef.current = null;
    };
  }, [isAnimating, drawSingleFrame]);

  return {
    containerRef,
    canvasRef,
    size,
    width: size.width,
    height: size.height,
    dpr: size.dpr,
    inViewport,
    docHidden,
    effectiveReducedMotion,
    isAnimating,
    frameloop,
    redraw,
    resetClock,
  };
}

/**
 * Attaches clean `webglcontextlost` / `webglcontextrestored` listeners to a WebGL canvas
 * (for React Three Fiber `onCreated={({ gl }) => ...}` or raw Three.js canvases).
 */
export function attachWebGLContextLossGuard(
  canvas: HTMLCanvasElement | null | undefined,
  onLost?: () => void,
  onRestored?: () => void
): () => void {
  if (!canvas) return () => undefined;
  const handleLost = (e: Event) => {
    e.preventDefault();
    onLost?.();
  };
  const handleRestored = () => {
    onRestored?.();
  };
  canvas.addEventListener('webglcontextlost', handleLost, false);
  canvas.addEventListener('webglcontextrestored', handleRestored, false);
  return () => {
    canvas.removeEventListener('webglcontextlost', handleLost, false);
    canvas.removeEventListener('webglcontextrestored', handleRestored, false);
  };
}
