import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  BookMarked,
  ChevronLeft,
  ChevronRight,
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
}

const HUB_HIDDEN_PATHS = new Set(['/login', '/register', '/forgot-password']);
const HUB_TUCKED_KEY = 'metalearn_quick_hub_tucked_v1';

/**
 * Single collapsible right-edge Quick Hub replacing scattered overlapping FABs
 * (Handbook FAB, Feedback FAB, Mobile Pomodoro pill).
 * Anchored cleanly on the right edge (`right-0`) at mid-lower edge so it NEVER covers
 * card action CTAs (e.g. "Hỏi AI giải thích"), toasts, or mobile bottom navigation.
 */
export function FloatingQuickHub({
  onOpenSettings,
  zenMode = false,
  onToggleZen,
}: FloatingQuickHubProps) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [showFocusPanel, setShowFocusPanel] = useState(false);
  const [tucked, setTucked] = useState<boolean>(() => {
    try {
      return localStorage.getItem(HUB_TUCKED_KEY) === '1';
    } catch {
      return false;
    }
  });

  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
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

  const toggleTucked = (next: boolean) => {
    setTucked(next);
    if (next) setOpen(false);
    try {
      localStorage.setItem(HUB_TUCKED_KEY, next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div
      ref={panelRef}
      data-no-print="true"
      className="no-print fixed bottom-[84px] right-0 z-[55] flex flex-col items-end gap-2 lg:bottom-20"
    >
      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Trung tâm tiện ích nhanh"
          className="mr-3 w-[272px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-line bg-surface p-2.5 text-ink shadow-2xl"
        >
          <div className="mb-2 flex items-center justify-between border-b border-line pb-2 px-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Compass className="h-3.5 w-3.5 text-accent-600" />
              Tiện ích nhanh
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => toggleTucked(true)}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                title="Thu gọn vào mép phải"
                aria-label="Thu gọn tiện ích vào mép phải"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                aria-label="Đóng bảng tiện ích nhanh"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1">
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

      {/* Right-Edge Docked Trigger (never covers bottom-right card buttons or toasts) */}
      {tucked ? (
        <button
          type="button"
          data-tour-id="floating-handbook-btn"
          onClick={() => {
            toggleTucked(false);
            setOpen(true);
          }}
          className="flex h-11 w-8 items-center justify-center rounded-l-full border border-r-0 border-line-strong bg-surface/95 text-accent-600 shadow-lg transition-transform hover:w-9 active:scale-95"
          aria-label="Mở tiện ích nhanh & Sổ tay"
          title="Tiện ích nhanh & Sổ tay"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      ) : (
        <button
          type="button"
          data-tour-id="floating-handbook-btn"
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-[44px] items-center gap-1.5 rounded-l-full border border-r-0 border-accent-500/40 bg-accent-600 pl-3 pr-2.5 text-white shadow-lg transition-transform hover:bg-accent-700 active:scale-[0.97]"
          aria-label="Mở tiện ích nhanh & Sổ tay"
          aria-expanded={open}
          title="Tiện ích nhanh & Sổ tay"
        >
          {open ? (
            <X className="h-4 w-4 shrink-0" />
          ) : (
            <BookMarked className="h-4 w-4 shrink-0" />
          )}
          <span className="hidden text-xs font-semibold sm:inline">Tiện ích</span>
        </button>
      )}
    </div>
  );
}
