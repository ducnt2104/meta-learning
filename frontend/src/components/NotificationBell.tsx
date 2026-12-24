import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CheckCheck, ExternalLink, Inbox, RefreshCw, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useNotifications, type NotificationItem } from '@/contexts/NotificationContext';

const VIEWPORT_PADDING = 12;
const DESKTOP_BREAKPOINT = 768;
const POPOVER_MAX_WIDTH = 360;
const POPOVER_MAX_HEIGHT = 440;

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function NotificationBell() {
  const { isAuthenticated } = useAuth();
  const {
    items,
    unreadCount,
    unreadMailCount,
    unclaimedMailCount,
    loading,
    refresh,
    markRead,
    markAllRead,
  } = useNotifications();
  const navigate = useNavigate();
  const totalUnreadBadge = unreadCount + unclaimedMailCount;

  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < DESKTOP_BREAKPOINT : false
  );
  const [coords, setCoords] = useState<PopoverCoords>({
    top: 64,
    left: VIEWPORT_PADDING,
    width: 340,
    maxHeight: POPOVER_MAX_HEIGHT,
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const computePosition = useCallback(() => {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw < DESKTOP_BREAKPOINT;
    setIsMobile(mobile);

    if (mobile || !triggerRef.current) return;

    const rect = triggerRef.current.getBoundingClientRect();
    const width = Math.min(POPOVER_MAX_WIDTH, vw - VIEWPORT_PADDING * 2);

    // Prefer right-aligned with trigger button, clamped strictly inside [12px, vw - width - 12px]
    let left = rect.right - width;
    if (left < VIEWPORT_PADDING) {
      left = VIEWPORT_PADDING;
    }
    if (left + width > vw - VIEWPORT_PADDING) {
      left = Math.max(VIEWPORT_PADDING, vw - width - VIEWPORT_PADDING);
    }

    const spaceBelow = vh - rect.bottom - VIEWPORT_PADDING * 2;
    const spaceAbove = rect.top - VIEWPORT_PADDING * 2;
    const placeBelow = spaceBelow >= 220 || spaceBelow >= spaceAbove;

    const maxHeight = Math.max(
      180,
      Math.min(POPOVER_MAX_HEIGHT, placeBelow ? spaceBelow : spaceAbove)
    );

    const top = placeBelow
      ? Math.min(rect.bottom + 8, vh - maxHeight - VIEWPORT_PADDING)
      : Math.max(VIEWPORT_PADDING, rect.top - maxHeight - 8);

    setCoords({
      top: Math.max(VIEWPORT_PADDING, top),
      left,
      width,
      maxHeight,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
  }, [open, computePosition]);

  useEffect(() => {
    if (!open) return;
    const onViewportChange = () => computePosition();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, computePosition]);

  if (!isAuthenticated) return null;

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void refresh();
    }
  };

  const handleSelectItem = async (n: NotificationItem) => {
    await markRead(n.id);
    if (n.link) {
      setOpen(false);
      navigate(n.link);
    }
  };

  const panelBody = (
    <>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">
            Thông báo{' '}
            <span className="font-mono text-xs font-medium text-ink-muted">
              ({unreadCount} chưa đọc)
            </span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Link
            to="/inbox"
            onClick={() => setOpen(false)}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-line bg-surface-muted/60 px-2 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-accent-500 hover:text-accent-600"
            title="Mở Hòm thư & Quà tặng"
          >
            <Inbox className="h-3.5 w-3.5" />
            <span>Hòm thư</span>
            {(unreadMailCount > 0 || unclaimedMailCount > 0) && (
              <span className="rounded-full bg-amber-500 px-1.5 font-mono text-[10px] font-bold text-white">
                {unclaimedMailCount || unreadMailCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => void refresh({ force: true })}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
            title="Làm mới"
            aria-label="Làm mới thông báo"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-accent-600 transition-colors hover:bg-accent-50 dark:text-accent-400 dark:hover:bg-accent-950/50"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Đọc hết
            </button>
          )}
          {isMobile && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
              aria-label="Đóng thông báo"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 divide-y divide-line/70 overflow-y-auto">
        {items.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-ink-muted">
            Chưa có thông báo mới.
          </p>
        ) : (
          items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => void handleSelectItem(n)}
              className={`flex w-full items-start justify-between gap-2.5 px-4 py-3 text-left transition-colors hover:bg-surface-muted/70 ${
                !n.is_read ? 'bg-accent-50/45 dark:bg-accent-950/25' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  {!n.is_read && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-accent-600" aria-hidden="true" />
                  )}
                  <p className="truncate text-xs font-semibold text-ink">{n.title}</p>
                </div>
                {n.body && (
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                    {n.body}
                  </p>
                )}
              </div>
              {n.link && <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted" />}
            </button>
          ))
        )}
      </div>
    </>
  );

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
        title="Thông báo"
        aria-label="Thông báo"
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Bell className="h-4 w-4" />
        {totalUnreadBadge > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold text-white">
            {totalUnreadBadge > 99 ? '99+' : totalUnreadBadge}
          </span>
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobile ? (
            <div
              className="no-print fixed inset-0 z-[95] flex items-end bg-zinc-950/55 backdrop-blur-[1px]"
              role="dialog"
              aria-modal="true"
              aria-label="Trung tâm thông báo"
              onClick={() => setOpen(false)}
            >
              <div
                ref={popoverRef}
                onClick={(e) => e.stopPropagation()}
                className="animate-sheet-up flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-line bg-surface pb-safe text-ink shadow-2xl"
              >
                <div className="flex justify-center pt-2" aria-hidden="true">
                  <div className="h-1 w-10 rounded-full bg-line-strong" />
                </div>
                {panelBody}
              </div>
            </div>
          ) : (
            <div
              ref={popoverRef}
              role="dialog"
              aria-modal="false"
              aria-label="Trung tâm thông báo"
              style={{
                position: 'fixed',
                top: `${coords.top}px`,
                left: `${coords.left}px`,
                width: `${coords.width}px`,
                maxHeight: `${coords.maxHeight}px`,
              }}
              className="no-print z-[95] flex flex-col overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-2xl"
            >
              {panelBody}
            </div>
          ),
          document.body
        )}
    </div>
  );
}
