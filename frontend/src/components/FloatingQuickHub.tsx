import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  BookMarked,
  Compass,
  MessageSquarePlus,
  SlidersHorizontal,
  Timer,
  X,
} from 'lucide-react';
import { openHandbook } from './HandbookCornerWidget';
import { openFeedbackModal } from './FeedbackWidget';
import { StudyFocusBar } from './StudyFocusBar';
import { MiniAudioController } from './audio/MiniAudioController';

interface FloatingQuickHubProps {
  onOpenSettings?: () => void;
  zenMode?: boolean;
  onToggleZen?: () => void;
  /** Render as an inline compact topbar button (zero floating overlap across 360px–1920px). */
  variant?: 'topbar' | 'mobile-icon';
}

const HUB_HIDDEN_PATHS = new Set(['/login', '/register', '/forgot-password']);

/**
 * Topbar-docked Quick Hub replacing the old right-edge floating orange pill
 * that overlapped `/profile` pet progress bars and `/shop` sort dropdowns.
 */
export function FloatingQuickHub({
  onOpenSettings,
  zenMode = false,
  onToggleZen,
  variant = 'topbar',
}: FloatingQuickHubProps) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [showFocusPanel, setShowFocusPanel] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (HUB_HIDDEN_PATHS.has(pathname) || pathname.startsWith('/exam/')) {
    return null;
  }

  return (
    <div ref={containerRef} data-no-print="true" className="no-print relative shrink-0">
      {variant === 'mobile-icon' ? (
        <button
          type="button"
          data-tour-id="floating-handbook-btn"
          onClick={() => setOpen((v) => !v)}
          className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
            open
              ? 'bg-accent-600 text-white'
              : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
          }`}
          aria-label="Mở tiện ích nhanh & Sổ tay"
          aria-expanded={open}
          title="Tiện ích nhanh & Sổ tay"
        >
          {open ? <X className="h-4 w-4" /> : <Compass className="h-4 w-4" />}
        </button>
      ) : (
        <button
          type="button"
          data-tour-id="floating-handbook-btn"
          onClick={() => setOpen((v) => !v)}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
            open
              ? 'border-accent-600 bg-accent-600 text-white'
              : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:bg-surface-muted hover:text-ink'
          }`}
          aria-label="Mở tiện ích nhanh & Sổ tay"
          aria-expanded={open}
          title="Tiện ích nhanh & Sổ tay"
        >
          {open ? (
            <X className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Compass className="h-3.5 w-3.5 shrink-0 text-accent-600" />
          )}
          <span>Tiện ích</span>
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Trung tâm tiện ích nhanh"
          className="fixed right-3 top-[60px] z-[65] w-[280px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-line bg-surface p-2.5 text-ink shadow-2xl sm:absolute sm:right-0 sm:top-full sm:mt-2"
        >
          <div className="mb-2 flex items-center justify-between border-b border-line px-1 pb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Compass className="h-3.5 w-3.5 text-accent-600" />
              Tiện ích nhanh
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
              aria-label="Đóng bảng tiện ích nhanh"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="max-h-[70vh] space-y-1 overflow-y-auto">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                openHandbook();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
            >
              <BookMarked className="h-4 w-4 shrink-0 text-accent-600" />
              <span>Sổ tay hướng dẫn</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFocusPanel((v) => !v)}
              className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                showFocusPanel
                  ? 'bg-accent-50 text-accent-700 dark:bg-accent-950/45 dark:text-accent-300'
                  : 'text-ink hover:bg-surface-muted'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Timer className="h-4 w-4 shrink-0 text-accent-600" />
                <span>Đồng hồ tập trung & Nhạc nền</span>
              </span>
              <span className="text-[10px] font-semibold opacity-75">
                {showFocusPanel ? 'Ẩn' : 'Mở'}
              </span>
            </button>

            {showFocusPanel && (
              <div className="rounded-xl border border-line bg-surface-muted/40 p-2">
                <StudyFocusBar
                  variant="embedded"
                  zenMode={zenMode}
                  onToggleZen={onToggleZen}
                />
              </div>
            )}

            <div className="px-1 py-1">
              <MiniAudioController variant="hub" />
            </div>

            {onOpenSettings && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenSettings();
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-accent-600" />
                <span>Cài đặt nhanh</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                openFeedbackModal();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
            >
              <MessageSquarePlus className="h-4 w-4 shrink-0 text-accent-600" />
              <span>Góp ý & Báo lỗi</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
