import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Gift,
  Loader2,
  Package,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { ApiError, redeemGiftcode } from '@/lib/api';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import type { MailRewards } from '@/types';

export interface GiftcodeRedeemModalProps {
  open: boolean;
  onClose: () => void;
  onRedeemed?: (rewards: MailRewards) => void;
}

function mapGiftcodeError(err: unknown): string {
  if (err instanceof ApiError) {
    const code = (err.code || '').toUpperCase();
    if (code === 'RATE_LIMITED' || err.status === 429) {
      return 'Bạn nhập mã quá nhanh. Vui lòng đợi một lát rồi thử lại.';
    }
    if (code === 'ALREADY_CLAIMED' || code === 'ALREADY_REDEEMED') {
      return 'Bạn đã sử dụng mã quà tặng này trước đó.';
    }
    if (code === 'EXPIRED' || code === 'CODE_EXPIRED') {
      return 'Mã quà tặng đã hết hạn sử dụng.';
    }
    if (code === 'NOT_STARTED') {
      return 'Mã quà tặng chưa tới thời gian kích hoạt.';
    }
    if (code === 'MAX_USES_REACHED' || code === 'OUT_OF_STOCK') {
      return 'Mã quà tặng đã hết lượt quy đổi.';
    }
    if (code === 'INVALID_CODE' || err.status === 404) {
      return 'Mã quà tặng không tồn tại hoặc đã bị tắt.';
    }
    return err.message;
  }
  return err instanceof Error ? err.message : 'Không thể đổi mã quà tặng lúc này.';
}

export function GiftcodeRedeemModal({ open, onClose, onRedeemed }: GiftcodeRedeemModalProps) {
  const { refreshWallet, triggerTaskCelebration } = useEconomy();
  const toast = useToast();

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [claimedRewards, setClaimedRewards] = useState<MailRewards | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setClaimedRewards(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (cleaned.length < 3) {
      setErrorMsg('Vui lòng nhập mã quà tặng hợp lệ (tối thiểu 3 ký tự).');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await redeemGiftcode(cleaned);
      setClaimedRewards(res.rewards || {});
      setCode('');
      void refreshWallet();
      triggerTaskCelebration();
      toast.success(res.message || 'Đổi mã quà tặng thành công!');
      onRedeemed?.(res.rewards || {});
    } catch (err) {
      setErrorMsg(mapGiftcodeError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[95] flex items-end justify-center bg-zinc-950/60 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Nhập mã quà tặng Giftcode"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up w-full rounded-t-2xl border border-line bg-surface p-5 pb-safe text-ink shadow-2xl sm:max-w-md sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">Nhập mã quà tặng</h2>
              <p className="text-xs text-ink-muted">
                Nhận MetaLearn Coin, vật phẩm Cửa hàng và lượt tăng tốc AI
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng hộp nhập Giftcode"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {claimedRewards ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-emerald-300/70 bg-emerald-50/70 p-4 text-center dark:border-emerald-800/70 dark:bg-emerald-950/35">
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600 dark:text-emerald-400" />
              <p className="mt-2 text-sm font-bold text-ink">Đã nhận quà thành công!</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs">
                {Boolean(claimedRewards.mlc && claimedRewards.mlc > 0) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1 font-mono font-bold text-amber-700 dark:text-amber-300">
                    <Coins className="h-3.5 w-3.5" />+
                    {claimedRewards.mlc!.toLocaleString('vi-VN')} MLC
                  </span>
                )}
                {Boolean(claimedRewards.exp && claimedRewards.exp > 0) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-3 py-1 font-mono font-bold text-sky-700 dark:text-sky-300">
                    <Sparkles className="h-3.5 w-3.5" />+{claimedRewards.exp} EXP
                  </span>
                )}
                {Boolean(claimedRewards.ai_boost && claimedRewards.ai_boost > 0) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-3 py-1 font-mono font-bold text-violet-700 dark:text-violet-300">
                    <Zap className="h-3.5 w-3.5" />+{claimedRewards.ai_boost} AI Boost
                  </span>
                )}
                {Array.isArray(claimedRewards.items) && claimedRewards.items.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent-500/15 px-3 py-1 font-semibold text-accent-700 dark:text-accent-300">
                    <Package className="h-3.5 w-3.5" />
                    {claimedRewards.items.length} vật phẩm mới
                  </span>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClaimedRewards(null)}
                className="btn-secondary text-xs"
              >
                Nhập mã khác
              </button>
              <button type="button" onClick={onClose} className="btn-accent text-xs">
                Hoàn tất
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="giftcode-input" className="label">
                Mã Giftcode
              </label>
              <input
                id="giftcode-input"
                type="text"
                autoFocus
                autoComplete="off"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="VD: METALEARN2026"
                className="input py-2.5 text-center font-mono text-base font-bold uppercase tracking-widest"
              />
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/35 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={onClose} className="btn-secondary text-xs">
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting || !code.trim()}
                className="btn-accent min-h-[38px] px-4 text-xs"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang kiểm tra...
                  </>
                ) : (
                  <>
                    <Gift className="h-3.5 w-3.5" /> Đổi mã ngay
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
