import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarCheck2,
  Check,
  Cloud,
  CloudOff,
  Coins,
  Flame,
  Gem,
  Info,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEconomy, useRollingNumber } from '@/contexts/EconomyContext';
import { EconomyInfoModal } from '@/components/EconomyInfoModal';
import { playSound } from '@/effects/soundEngine';

export interface CoinWalletBadgeProps {
  className?: string;
  compact?: boolean;
  align?: 'left' | 'right';
}

export const CoinWalletBadge: React.FC<CoinWalletBadgeProps> = ({
  className = '',
  compact = false,
  align = 'right',
}) => {
  const {
    wallet,
    syncStatus,
    pendingCount,
    checkedInToday,
    streakMultiplier,
    nextCheckinReward,
    dailyCheckin,
    soundMuted,
    setSoundMuted,
    syncNow,
  } = useEconomy();

  const [open, setOpen] = useState(false);
  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [deltaFlash, setDeltaFlash] = useState<number | null>(null);
  const [syncingManual, setSyncingManual] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const prevBalanceRef = useRef<number>(wallet.balance);
  const displayBalance = useRollingNumber(wallet.balance, 480);
  const displayMlg = useRollingNumber(wallet.mlg_balance ?? 0, 480);

  // Brief floating "+delta" burst whenever balance increases
  useEffect(() => {
    const diff = wallet.balance - prevBalanceRef.current;
    prevBalanceRef.current = wallet.balance;
    if (diff > 0) {
      setDeltaFlash(diff);
      const timer = window.setTimeout(() => setDeltaFlash(null), 1350);
      return () => window.clearTimeout(timer);
    }
  }, [wallet.balance]);

  // Close popover on outside pointerdown or Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const syncMeta =
    syncStatus === 'offline'
      ? {
          dotClass: 'bg-status-danger',
          label: 'Lưu ngoại tuyến tự động',
          shortLabel: 'Ngoại tuyến',
          icon: CloudOff,
        }
      : syncStatus === 'syncing'
      ? {
          dotClass: 'bg-status-info animate-pulse',
          label: 'Đang đồng bộ đám mây...',
          shortLabel: 'Đang đồng bộ',
          icon: RefreshCw,
        }
      : syncStatus === 'pending'
      ? {
          dotClass: 'bg-status-warning',
          label: `${pendingCount} thay đổi đang chờ đồng bộ`,
          shortLabel: `Chờ (${pendingCount})`,
          icon: Cloud,
        }
      : {
          dotClass: 'bg-status-success',
          label: 'Đã đồng bộ đám mây',
          shortLabel: 'Đã đồng bộ',
          icon: Cloud,
        };

  const SyncIcon = syncMeta.icon;

  const handleCheckinClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    dailyCheckin({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
  };

  const handleToggleMute = () => {
    const nextMuted = !soundMuted;
    setSoundMuted(nextMuted);
    if (!nextMuted) {
      window.setTimeout(() => playSound('click'), 25);
    }
  };

  const handleManualSync = async () => {
    setSyncingManual(true);
    try {
      await syncNow();
    } finally {
      setSyncingManual(false);
    }
  };

  const formattedBalance = displayBalance.toLocaleString('vi-VN');

  return (
    <div ref={rootRef} className={`relative inline-flex ${className}`}>
      <button
        type="button"
        data-tour-id="header-coin-wallet"
        onClick={() => {
          playSound('click');
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Ví MetaLearn Coin: ${wallet.balance} MLC. Mở bảng nhanh`}
        className={`group relative inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-left transition-all hover:border-amber-400/70 hover:bg-surface-muted/80 active:scale-[0.98] ${
          compact ? 'px-2.5' : 'px-3.5'
        }`}
      >
        <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 via-yellow-500 to-orange-500 text-white shadow-sm">
          <Coins className="h-3.5 w-3.5" aria-hidden="true" />
          <span
            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface ${syncMeta.dotClass}`}
            title={syncMeta.label}
          />
        </span>

        <span className="flex items-baseline gap-1">
          <span className="tabular-nums text-sm font-bold tracking-tight text-ink">
            {formattedBalance}
          </span>
          {!compact && (
            <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
              MLC
            </span>
          )}
        </span>

        {!compact && (
          <span
            className="hidden items-center gap-1 border-l border-line pl-2 sm:inline-flex"
            title="Ngọc Tri Thức (MLG) — tinh thể thành tựu hiếm"
          >
            <Gem className="h-3.5 w-3.5 text-violet-500" aria-hidden="true" />
            <span className="tabular-nums text-xs font-bold text-violet-600 dark:text-violet-400">
              {displayMlg.toLocaleString('vi-VN')}
            </span>
          </span>
        )}

        {!checkedInToday && (
          <span
            className="flex h-2 w-2 shrink-0 rounded-full bg-amber-500 ring-2 ring-amber-500/25"
            title="Chưa điểm danh hôm nay"
          />
        )}

        {deltaFlash !== null && (
          <span
            key={deltaFlash}
            className="pointer-events-none absolute -top-5 right-2 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm animate-fade-in"
          >
            +{deltaFlash.toLocaleString('vi-VN')}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Ví MetaLearn Coin"
          className={`absolute top-full z-[70] mt-2 w-[296px] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-surface p-3.5 shadow-xl shadow-black/15 animate-scale-in ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          {/* Header Balance & Sync */}
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-line">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Ví MetaLearn Coin
              </p>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="tabular-nums text-2xl font-extrabold tracking-tight text-ink">
                  {formattedBalance}
                </span>
                <span className="text-xs font-bold text-amber-600 dark:text-amber-400">MLC</span>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-xs font-bold text-violet-600 dark:text-violet-400">
                <Gem className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">{displayMlg.toLocaleString('vi-VN')} MLG</span>
                <span className="text-[10px] font-normal text-ink-muted">Ngọc Tri Thức</span>
              </div>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Tổng tích lũy:{' '}
                <span className="tabular-nums font-semibold text-ink-secondary">
                  {wallet.total_earned.toLocaleString('vi-VN')} MLC
                </span>
              </p>
            </div>

            <div className="flex flex-col items-end gap-1">
              <span
                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-secondary"
                title={syncMeta.label}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${syncMeta.dotClass}`} />
                <SyncIcon
                  className={`h-3 w-3 ${
                    syncStatus === 'syncing' || syncingManual ? 'animate-spin' : ''
                  }`}
                />
                <span>{syncMeta.shortLabel}</span>
              </span>
              {syncStatus === 'pending' && (
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={syncingManual}
                  className="text-[11px] font-medium text-accent-600 hover:underline disabled:opacity-50"
                >
                  Đồng bộ ngay
                </button>
              )}
            </div>
          </div>

          {/* Daily Check-in Streak Box */}
          <div className="mt-3 rounded-xl border border-line bg-surface-muted/70 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Flame className="h-4 w-4 text-orange-500" aria-hidden="true" />
                Chuỗi {wallet.daily_streak} ngày
              </span>
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                Hệ số ×{streakMultiplier.toFixed(1)}
              </span>
            </div>

            <button
              type="button"
              onClick={handleCheckinClick}
              disabled={checkedInToday}
              className={`mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
                checkedInToday
                  ? 'cursor-default border border-status-success/30 bg-status-success/10 text-status-success'
                  : 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm hover:brightness-105 active:scale-[0.98]'
              }`}
            >
              {checkedInToday ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Đã điểm danh hôm nay
                </>
              ) : (
                <>
                  <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
                  Điểm danh nhận +{nextCheckinReward} MLC
                </>
              )}
            </button>
          </div>

          {/* Quick Actions: Economy Transparency + Shop Link + 1-Tap Sound Mute */}
          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setInfoModalOpen(true);
              }}
              className="flex min-h-[40px] items-center justify-between gap-2 rounded-xl border border-amber-300/60 bg-amber-50/70 px-3 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100/70 dark:border-amber-800/50 dark:bg-amber-950/35 dark:text-amber-300"
            >
              <span className="inline-flex items-center gap-2">
                <Info className="h-4 w-4" aria-hidden="true" />
                <span>Minh bạch giá trị & Lịch sử</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>

            <Link
              to="/shop"
              onClick={() => setOpen(false)}
              className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl bg-accent-600 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-accent-700"
            >
              <span className="inline-flex items-center gap-2">
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                <span>Mở Cửa hàng</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={handleToggleMute}
              className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
            >
              <span className="inline-flex items-center gap-2">
                {soundMuted ? (
                  <VolumeX className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4 text-accent-600" aria-hidden="true" />
                )}
                <span>Âm thanh tương tác</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  soundMuted
                    ? 'bg-surface-muted text-ink-muted'
                    : 'bg-accent-600/15 text-accent-600'
                }`}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {soundMuted ? 'Đang tắt' : 'Đang bật'}
              </span>
            </button>
          </div>
        </div>
      )}
      <EconomyInfoModal open={infoModalOpen} onClose={() => setInfoModalOpen(false)} />
    </div>
  );
};

export default CoinWalletBadge;
