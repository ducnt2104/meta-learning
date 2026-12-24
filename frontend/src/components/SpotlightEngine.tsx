import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lightbulb,
  MousePointerClick,
  Sparkles,
  X,
} from 'lucide-react';

export const SPOTLIGHT_STEPS_EVENT = 'metalearn:spotlight-steps';

export interface SpotlightStep {
  id: string;
  tourId: string;
  route?: string;
  title: string;
  description: string;
  tip?: string;
  interactive?: boolean;
  badge?: string;
}

export interface SpotlightEngineProps {
  open: boolean;
  steps: SpotlightStep[];
  stepIndex: number;
  onStepChange: (next: number) => void;
  onComplete: () => void;
  onSkip: () => void;
  headerExtra?: React.ReactNode;
  completeLabel?: string;
}

interface CutoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PopoverCoords {
  left: number;
  top: number;
  width: number;
  placement: 'bottom' | 'top' | 'right' | 'left' | 'center';
}

const CUTOUT_PADDING = 8;
const CUTOUT_RADIUS = 14;
const POPOVER_GAP = 16;
const VIEWPORT_MARGIN = 12;
const TARGET_RETRY_TIMEOUT_MS = 1500;
const TARGET_RETRY_INTERVAL_MS = 90;

/**
 * Dispatches targeted Spotlight steps to the global Spotlight controller (OnboardingTour).
 */
export function launchSpotlightSteps(steps: SpotlightStep[]): void {
  if (!Array.isArray(steps) || steps.length === 0) return;
  window.dispatchEvent(
    new CustomEvent<{ steps: SpotlightStep[] }>(SPOTLIGHT_STEPS_EVENT, {
      detail: { steps },
    })
  );
}

function escapeAttrSelector(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

/**
 * Picks the visible DOM element matching `data-tour-id`, gracefully skipping hidden
 * desktop/mobile responsive duplicates (e.g. sidebar vs mobile bottom nav).
 */
function findVisibleTourElement(tourId: string): HTMLElement | null {
  if (typeof document === 'undefined' || !tourId) return null;
  const selector = `[data-tour-id="${escapeAttrSelector(tourId)}"]`;
  const nodes = document.querySelectorAll<HTMLElement>(selector);
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      continue;
    }
    return el;
  }
  return null;
}

function normalizePath(path: string): string {
  if (!path || path === '/') return '/';
  return path.replace(/\/+$/, '');
}

function measureCutout(el: HTMLElement, vw: number, vh: number): CutoutRect | null {
  const raw = el.getBoundingClientRect();
  if (raw.width <= 0 || raw.height <= 0) return null;

  const left = Math.max(4, raw.left - CUTOUT_PADDING);
  const top = Math.max(4, raw.top - CUTOUT_PADDING);
  const right = Math.min(vw - 4, raw.right + CUTOUT_PADDING);
  const bottom = Math.min(vh - 4, raw.bottom + CUTOUT_PADDING);
  const width = Math.max(24, right - left);
  const height = Math.max(24, bottom - top);

  return { x: left, y: top, width, height };
}

function computePopoverCoords(
  cutout: CutoutRect | null,
  vw: number,
  vh: number,
  popHeight: number
): PopoverCoords {
  const maxWidth = vw < 420 ? Math.max(260, vw - VIEWPORT_MARGIN * 2) : Math.min(380, vw - VIEWPORT_MARGIN * 2);
  const estHeight = Math.min(Math.max(popHeight, 180), vh - VIEWPORT_MARGIN * 2);

  if (!cutout) {
    return {
      left: Math.round(Math.max(VIEWPORT_MARGIN, (vw - maxWidth) / 2)),
      top: Math.round(Math.max(VIEWPORT_MARGIN, (vh - estHeight) / 2)),
      width: Math.round(maxWidth),
      placement: 'center',
    };
  }

  const clampX = (x: number) =>
    Math.round(Math.min(Math.max(x, VIEWPORT_MARGIN), Math.max(VIEWPORT_MARGIN, vw - maxWidth - VIEWPORT_MARGIN)));
  const clampY = (y: number) =>
    Math.round(Math.min(Math.max(y, VIEWPORT_MARGIN), Math.max(VIEWPORT_MARGIN, vh - estHeight - VIEWPORT_MARGIN)));

  const targetCenterX = cutout.x + cutout.width / 2;
  const targetCenterY = cutout.y + cutout.height / 2;

  const spaceBelow = vh - (cutout.y + cutout.height) - VIEWPORT_MARGIN;
  const spaceAbove = cutout.y - VIEWPORT_MARGIN;
  const spaceRight = vw - (cutout.x + cutout.width) - VIEWPORT_MARGIN;
  const spaceLeft = cutout.x - VIEWPORT_MARGIN;

  // Compact mobile screens: always prefer above/below so popover stays centered and readable
  if (vw < 640) {
    if (spaceBelow >= estHeight + POPOVER_GAP || (spaceBelow >= spaceAbove && targetCenterY < vh * 0.55)) {
      return {
        left: clampX((vw - maxWidth) / 2),
        top: clampY(cutout.y + cutout.height + POPOVER_GAP),
        width: Math.round(maxWidth),
        placement: 'bottom',
      };
    }
    return {
      left: clampX((vw - maxWidth) / 2),
      top: clampY(cutout.y - estHeight - POPOVER_GAP),
      width: Math.round(maxWidth),
      placement: 'top',
    };
  }

  // Desktop / Tablet smart 4-direction collision-aware placement
  if (spaceBelow >= estHeight + POPOVER_GAP) {
    return {
      left: clampX(targetCenterX - maxWidth / 2),
      top: clampY(cutout.y + cutout.height + POPOVER_GAP),
      width: Math.round(maxWidth),
      placement: 'bottom',
    };
  }

  if (spaceAbove >= estHeight + POPOVER_GAP) {
    return {
      left: clampX(targetCenterX - maxWidth / 2),
      top: clampY(cutout.y - estHeight - POPOVER_GAP),
      width: Math.round(maxWidth),
      placement: 'top',
    };
  }

  if (spaceRight >= maxWidth + POPOVER_GAP) {
    return {
      left: clampX(cutout.x + cutout.width + POPOVER_GAP),
      top: clampY(targetCenterY - estHeight / 2),
      width: Math.round(maxWidth),
      placement: 'right',
    };
  }

  if (spaceLeft >= maxWidth + POPOVER_GAP) {
    return {
      left: clampX(cutout.x - maxWidth - POPOVER_GAP),
      top: clampY(targetCenterY - estHeight / 2),
      width: Math.round(maxWidth),
      placement: 'left',
    };
  }

  // Fallback: pick whichever vertical/horizontal side has the most space
  const candidates: Array<{ dir: 'bottom' | 'top' | 'right' | 'left'; score: number }> = [
    { dir: 'bottom', score: spaceBelow },
    { dir: 'top', score: spaceAbove },
    { dir: 'right', score: spaceRight },
    { dir: 'left', score: spaceLeft },
  ];
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0].dir;

  if (best === 'bottom') {
    return {
      left: clampX(targetCenterX - maxWidth / 2),
      top: clampY(cutout.y + cutout.height + POPOVER_GAP),
      width: Math.round(maxWidth),
      placement: 'bottom',
    };
  }
  if (best === 'top') {
    return {
      left: clampX(targetCenterX - maxWidth / 2),
      top: clampY(cutout.y - estHeight - POPOVER_GAP),
      width: Math.round(maxWidth),
      placement: 'top',
    };
  }
  if (best === 'right') {
    return {
      left: clampX(cutout.x + cutout.width + POPOVER_GAP),
      top: clampY(targetCenterY - estHeight / 2),
      width: Math.round(maxWidth),
      placement: 'right',
    };
  }
  return {
    left: clampX(cutout.x - maxWidth - POPOVER_GAP),
    top: clampY(targetCenterY - estHeight / 2),
    width: Math.round(maxWidth),
    placement: 'left',
  };
}

export function SpotlightEngine({
  open,
  steps,
  stepIndex,
  onStepChange,
  onComplete,
  onSkip,
  headerExtra,
  completeLabel = 'Hoàn thành',
}: SpotlightEngineProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const rawMaskId = useId();
  const maskId = `ml-spotlight-mask-${rawMaskId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const [cutout, setCutout] = useState<CutoutRect | null>(null);
  const [locating, setLocating] = useState(false);
  const [popoverHeight, setPopoverHeight] = useState(250);

  const targetRef = useRef<HTMLElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const scrolledForStepRef = useRef<string>('');

  const safeIndex = Math.max(0, Math.min(stepIndex, Math.max(0, steps.length - 1)));
  const currentStep = steps[safeIndex] || null;
  const isFirst = safeIndex === 0;
  const isLast = safeIndex >= steps.length - 1;
  const isInteractive = Boolean(
    currentStep?.interactive || currentStep?.tourId === 'floating-handbook-btn'
  );

  // Navigate to step route when requested
  useEffect(() => {
    if (!open || !currentStep?.route) return;
    const targetPath = normalizePath(currentStep.route);
    const currentPath = normalizePath(location.pathname);
    if (targetPath !== currentPath) {
      navigate(currentStep.route);
    }
  }, [open, currentStep?.id, currentStep?.route, location.pathname, navigate]);

  // Measure target rect synchronized to animation frames (60FPS)
  const scheduleMeasure = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport((prev) => (prev.width === vw && prev.height === vh ? prev : { width: vw, height: vh }));

      let el = targetRef.current;
      if (el && !document.contains(el) && currentStep?.tourId) {
        el = findVisibleTourElement(currentStep.tourId);
        targetRef.current = el;
      }

      if (el) {
        const nextRect = measureCutout(el, vw, vh);
        setCutout((prev) => {
          if (
            prev &&
            nextRect &&
            Math.abs(prev.x - nextRect.x) < 0.5 &&
            Math.abs(prev.y - nextRect.y) < 0.5 &&
            Math.abs(prev.width - nextRect.width) < 0.5 &&
            Math.abs(prev.height - nextRect.height) < 0.5
          ) {
            return prev;
          }
          return nextRect;
        });
      } else {
        setCutout(null);
      }
    });
  }, [currentStep?.tourId]);

  // Find target element (with up to 1.5s retry after route transitions) + attach ResizeObserver & scroll/resize listeners
  useEffect(() => {
    if (!open || !currentStep) {
      targetRef.current = null;
      setCutout(null);
      setLocating(false);
      scrolledForStepRef.current = '';
      return;
    }

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let retryTimer: number | null = null;
    let settleTimer: number | null = null;
    const startedAt = Date.now();
    const stepKey = `${currentStep.id}:${currentStep.tourId}:${location.pathname}`;

    const attachToElement = (el: HTMLElement) => {
      if (cancelled) return;
      targetRef.current = el;
      setLocating(false);

      const raw = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isOffscreen =
        raw.top < 20 ||
        raw.bottom > vh - 20 ||
        raw.left < 8 ||
        raw.right > vw - 8;

      if (isOffscreen && scrolledForStepRef.current !== stepKey) {
        scrolledForStepRef.current = stepKey;
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        } catch {
          el.scrollIntoView();
        }
        settleTimer = window.setTimeout(() => {
          if (!cancelled) scheduleMeasure();
        }, 380);
      }

      scheduleMeasure();

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          scheduleMeasure();
        });
        resizeObserver.observe(el);
      }
    };

    const locateLoop = () => {
      if (cancelled) return;
      const found = findVisibleTourElement(currentStep.tourId);
      if (found) {
        attachToElement(found);
        return;
      }
      if (Date.now() - startedAt < TARGET_RETRY_TIMEOUT_MS) {
        setLocating(true);
        retryTimer = window.setTimeout(locateLoop, TARGET_RETRY_INTERVAL_MS);
      } else {
        targetRef.current = null;
        setCutout(null);
        setLocating(false);
      }
    };

    locateLoop();

    const onViewportChange = () => {
      if (currentStep.tourId) {
        const refreshed = findVisibleTourElement(currentStep.tourId);
        if (refreshed && refreshed !== targetRef.current) {
          resizeObserver?.disconnect();
          targetRef.current = refreshed;
          if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(() => scheduleMeasure());
            resizeObserver.observe(refreshed);
          }
        }
      }
      scheduleMeasure();
    };

    window.addEventListener('resize', onViewportChange, { passive: true });
    window.addEventListener('scroll', onViewportChange, { passive: true, capture: true });

    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, { capture: true });
    };
  }, [open, currentStep, location.pathname, scheduleMeasure]);

  // Measure popover height dynamically for accurate collision avoidance
  useLayoutEffect(() => {
    if (!open || !popoverRef.current) return;
    const node = popoverRef.current;
    const updateHeight = () => {
      const h = node.getBoundingClientRect().height;
      if (h > 40) {
        setPopoverHeight((prev) => (Math.abs(prev - h) > 2 ? h : prev));
      }
    };
    updateHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateHeight);
      ro.observe(node);
      return () => ro.disconnect();
    }
  }, [open, currentStep?.id, safeIndex]);

  // Keyboard shortcuts: ArrowLeft, ArrowRight, Escape
  useEffect(() => {
    if (!open || !currentStep) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isLast) {
          onComplete();
        } else {
          onStepChange(safeIndex + 1);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (!isFirst) {
          onStepChange(safeIndex - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, currentStep, isFirst, isLast, safeIndex, onStepChange, onComplete, onSkip]);

  if (!open || !currentStep || typeof document === 'undefined') {
    return null;
  }

  const coords = computePopoverCoords(cutout, viewport.width, viewport.height, popoverHeight);
  const progressPercent = Math.round(((safeIndex + 1) / Math.max(1, steps.length)) * 100);

  // Even-odd clip-path punches an exact unblurred cutout hole in the backdrop blur layer
  // so the highlighted target stays 100% crisp and readable.
  const blurClipPath = cutout
    ? `polygon(evenodd, 0px 0px, ${viewport.width}px 0px, ${viewport.width}px ${viewport.height}px, 0px ${viewport.height}px, 0px 0px, ${cutout.x}px ${cutout.y}px, ${cutout.x}px ${cutout.y + cutout.height}px, ${cutout.x + cutout.width}px ${cutout.y + cutout.height}px, ${cutout.x + cutout.width}px ${cutout.y}px, ${cutout.x}px ${cutout.y}px)`
    : undefined;

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[90] pointer-events-none select-none"
      data-no-print="true"
      aria-live="polite"
    >
      <style>{`
        @keyframes ml-spotlight-pulse {
          0%, 100% {
            box-shadow:
              0 0 0 2px rgb(var(--accent-400) / 0.95),
              0 0 0 6px rgb(var(--accent-500) / 0.28),
              0 0 26px 4px rgb(var(--accent-500) / 0.36);
          }
          50% {
            box-shadow:
              0 0 0 2.5px rgb(var(--accent-300) / 1),
              0 0 0 11px rgb(var(--accent-500) / 0.14),
              0 0 34px 8px rgb(var(--accent-500) / 0.45);
          }
        }
        .ml-spotlight-ring {
          animation: ml-spotlight-pulse 2s ease-in-out infinite;
        }
      `}</style>

      {/* Layer 1: Blur ONLY outside the spotlight cutout */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none transition-[clip-path] duration-200 ease-out"
        style={{
          backdropFilter: 'blur(5px)',
          WebkitBackdropFilter: 'blur(5px)',
          clipPath: blurClipPath,
        }}
      />

      {/* Layer 2: Precision SVG rounded-rect mask backdrop (rgba(5, 8, 16, 0.78)) */}
      <svg
        aria-hidden="true"
        className="fixed inset-0 h-full w-full pointer-events-none"
        width={viewport.width}
        height={viewport.height}
        viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        preserveAspectRatio="none"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width={viewport.width} height={viewport.height} fill="white" />
            {cutout && (
              <rect
                x={cutout.x}
                y={cutout.y}
                width={cutout.width}
                height={cutout.height}
                rx={CUTOUT_RADIUS}
                ry={CUTOUT_RADIUS}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width={viewport.width}
          height={viewport.height}
          fill="rgba(5, 8, 16, 0.78)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* Layer 3: Smart click-blocking panels (leave cutout open when interactive!) */}
      {cutout && isInteractive ? (
        <>
          {/* Top blocker */}
          <div
            aria-hidden="true"
            className="fixed left-0 top-0 right-0 pointer-events-auto"
            style={{ height: Math.max(0, cutout.y) }}
          />
          {/* Bottom blocker */}
          <div
            aria-hidden="true"
            className="fixed left-0 bottom-0 right-0 pointer-events-auto"
            style={{ top: cutout.y + cutout.height }}
          />
          {/* Left blocker */}
          <div
            aria-hidden="true"
            className="fixed left-0 pointer-events-auto"
            style={{
              top: cutout.y,
              height: cutout.height,
              width: Math.max(0, cutout.x),
            }}
          />
          {/* Right blocker */}
          <div
            aria-hidden="true"
            className="fixed right-0 pointer-events-auto"
            style={{
              top: cutout.y,
              height: cutout.height,
              left: cutout.x + cutout.width,
            }}
          />
        </>
      ) : (
        <div aria-hidden="true" className="fixed inset-0 pointer-events-auto" />
      )}

      {/* Layer 4: Glowing animated spotlight pulse ring around the cutout */}
      {cutout && (
        <div
          aria-hidden="true"
          className="ml-spotlight-ring fixed pointer-events-none transition-all duration-200 ease-out"
          style={{
            left: cutout.x,
            top: cutout.y,
            width: cutout.width,
            height: cutout.height,
            borderRadius: `${CUTOUT_RADIUS}px`,
          }}
        >
          {isInteractive && (
            <span
              className="absolute inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-accent-600 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-md"
              style={{
                top: cutout.y < 36 ? cutout.height + 6 : -28,
                ...(cutout.x + cutout.width / 2 > viewport.width - 104
                  ? { right: 0 }
                  : cutout.x + cutout.width / 2 < 104
                  ? { left: 0 }
                  : { left: '50%', transform: 'translateX(-50%)' }),
              }}
            >
              <MousePointerClick className="h-3 w-3" />
              Có thể bấm trực tiếp
            </span>
          )}
        </div>
      )}

      {/* Layer 5: Collision-aware Popover Card */}
      <div
        ref={popoverRef}
        role="dialog"
        aria-modal="true"
        aria-label={currentStep.title}
        className="pointer-events-auto select-text fixed z-[92] flex max-h-[calc(100vh-24px)] flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface text-ink shadow-2xl transition-[left,top] duration-200 ease-out"
        style={{
          left: coords.left,
          top: coords.top,
          width: coords.width,
        }}
      >
        {/* Top Progress Strip */}
        <div className="h-1 w-full bg-surface-muted">
          <div
            className="h-full bg-accent-600 transition-all duration-300 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-muted/50 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-accent-600 px-2.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
              <Sparkles className="h-3 w-3" />
              Bước {safeIndex + 1} / {steps.length}
            </span>
            {currentStep.badge && (
              <span className="truncate rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                {currentStep.badge}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {headerExtra}
            <button
              type="button"
              onClick={onSkip}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
              aria-label="Đóng hướng dẫn Spotlight"
              title="Đóng (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-4 py-3.5 space-y-3">
          <h3 className="text-base font-bold leading-snug text-ink">
            {currentStep.title}
          </h3>

          <p className="text-sm leading-relaxed text-ink-secondary">
            {currentStep.description}
          </p>

          {currentStep.tip && (
            <div className="flex items-start gap-2 rounded-xl border border-accent-200 bg-accent-50/80 px-3 py-2 text-xs leading-relaxed text-accent-900 dark:border-accent-800/80 dark:bg-accent-950/60 dark:text-accent-200">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600 dark:text-accent-400" />
              <span>{currentStep.tip}</span>
            </div>
          )}

          {!cutout && !locating && (
            <p className="text-[11px] text-ink-muted">
              Mục tiêu không hiển thị ở khung hình hiện tại — bạn vẫn có thể tiếp tục xem hướng dẫn bình thường.
            </p>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-muted/40 px-4 py-3">
          <button
            type="button"
            onClick={onSkip}
            className="btn-ghost min-h-[38px] px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink"
          >
            Bỏ qua
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => onStepChange(Math.max(0, safeIndex - 1))}
                className="btn-secondary min-h-[38px] px-3 py-1.5 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Quay lại
              </button>
            )}

            {isLast ? (
              <button
                type="button"
                onClick={onComplete}
                className="btn-accent min-h-[38px] px-4 py-1.5 text-xs font-semibold shadow-sm"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {completeLabel}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onStepChange(Math.min(steps.length - 1, safeIndex + 1))}
                className="btn-accent min-h-[38px] px-4 py-1.5 text-xs font-semibold shadow-sm"
              >
                Tiếp theo
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Subtle keyboard shortcut bar (desktop only) */}
        <div className="hidden items-center justify-between border-t border-line/60 bg-surface px-4 py-1.5 text-[10px] text-ink-muted sm:flex">
          <span>Dùng phím ← / → để chuyển bước</span>
          <span>Nhấn Esc để đóng</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
