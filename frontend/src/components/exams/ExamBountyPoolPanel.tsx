import { useState } from 'react';
import { Award, CheckCircle2, Coins, Loader2, Lock, ShieldCheck, Trophy } from 'lucide-react';
import { settleExamBounty } from '@/lib/api';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import type { ExamBountyPool } from '@/types';

interface ExamBountyPoolPanelProps {
  examId?: string;
  value: ExamBountyPool;
  lockedFunded: number;
  onChange: (next: ExamBountyPool) => void;
  onSettled?: () => void;
}

export const DEFAULT_EXAM_BOUNTY_POOL: ExamBountyPool = {
  enabled: false,
  total_funded: 0,
  remaining_balance: 0,
  status: 'NONE',
  top1_milestone_reward: 0,
  one_time_per_user: true,
  jackpot_splits_pct: [100, 0, 0],
};

const SPLIT_PRESETS: Array<{ label: string; splits: [number, number, number] }> = [
  { label: '100% cho Top 1', splits: [100, 0, 0] },
  { label: '60 / 25 / 15%', splits: [60, 25, 15] },
  { label: '50 / 30 / 20%', splits: [50, 30, 20] },
];

export function ExamBountyPoolPanel({
  examId,
  value,
  lockedFunded,
  onChange,
  onSettled,
}: ExamBountyPoolPanelProps) {
  const { wallet, syncNow } = useEconomy();
  const toast = useToast();
  const [settling, setSettling] = useState(false);

  const isSettled = value.status === 'SETTLED' || value.status === 'SETTLING' || value.status === 'REFUNDED';
  const additionalNeeded = Math.max(0, (value.total_funded || 0) - lockedFunded);
  const splitSum =
    (value.jackpot_splits_pct[0] || 0) +
    (value.jackpot_splits_pct[1] || 0) +
    (value.jackpot_splits_pct[2] || 0);
  const insufficientBalance = value.enabled && additionalNeeded > wallet.balance;

  const updateSplit = (idx: 0 | 1 | 2, raw: number) => {
    const next: [number, number, number] = [...value.jackpot_splits_pct] as [number, number, number];
    next[idx] = Math.max(0, Math.min(100, Math.round(raw || 0)));
    onChange({ ...value, jackpot_splits_pct: next });
  };

  const handleSettleNow = async () => {
    if (!examId) return;
    setSettling(true);
    try {
      const res = await settleExamBounty(examId, true);
      await syncNow();
      if (res.already_settled) {
        toast.info('Quỹ thưởng đề thi này đã được quyết toán trước đó.');
      } else if (res.refunded_to_creator_mlc > 0) {
        toast.success(
          `Đã đóng đề và hoàn trả ${res.refunded_to_creator_mlc.toLocaleString('vi-VN')} MLC về ví của bạn (chưa có thí sinh đăng nhập hợp lệ).`
        );
      } else {
        toast.success(
          `Đã đóng đề & giải ngân ${res.total_disbursed_mlc.toLocaleString('vi-VN')} MLC cho Top xuất sắc nhất!`
        );
      }
      onChange({
        ...value,
        status: 'SETTLED',
        remaining_balance: 0,
        settlement_summary: res.payouts,
      });
      onSettled?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể chốt thưởng lúc này.');
    } finally {
      setSettling(false);
    }
  };

  return (
    <div className="rounded-xl border border-amber-400/45 bg-amber-50/40 p-4 text-xs dark:border-amber-800/60 dark:bg-amber-950/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-ink">
          <Coins className="h-4 w-4 text-amber-500" />
          <span>Quỹ thưởng MLC (Tùy chọn)</span>
          {value.status === 'ACTIVE' && (
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
              Đang hoạt động · Còn {value.remaining_balance.toLocaleString('vi-VN')} MLC
            </span>
          )}
          {value.status === 'SETTLED' && (
            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink-muted">
              Đã quyết toán
            </span>
          )}
        </div>

        {!isSettled && (
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
            <input
              type="checkbox"
              checked={value.enabled}
              disabled={lockedFunded > 0}
              onChange={(e) => {
                const enabled = e.target.checked;
                onChange({
                  ...value,
                  enabled,
                  total_funded: enabled ? Math.max(lockedFunded, value.total_funded || 500) : lockedFunded,
                });
              }}
              className="h-4 w-4 accent-amber-500"
            />
            <span>{lockedFunded > 0 ? 'Đã khóa quỹ thưởng' : 'Bật Quỹ thưởng cho đề thi'}</span>
          </label>
        )}
      </div>

      <p className="mt-1 text-[11px] text-ink-muted">
        Tạo động lực thi đua bằng MLC thật từ ví của bạn (số dư hiện tại:{' '}
        <strong className="font-mono text-ink">{wallet.balance.toLocaleString('vi-VN')} MLC</strong>).
        Tiền quỹ được ký quỹ an toàn và chỉ trao cho tài khoản đã đăng nhập.
      </p>

      {(value.enabled || lockedFunded > 0) && (
        <div className="mt-3.5 space-y-3.5 border-t border-amber-300/40 pt-3.5 dark:border-amber-800/40">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-ink">
                Tổng Quỹ thưởng nạp (MLC)
              </label>
              <input
                type="number"
                min={Math.max(50, lockedFunded)}
                step={50}
                disabled={isSettled}
                className={`input py-1.5 font-mono text-xs ${
                  insufficientBalance ? 'border-rose-500' : ''
                }`}
                value={value.total_funded}
                onChange={(e) =>
                  onChange({
                    ...value,
                    total_funded: Math.max(lockedFunded, Math.floor(Number(e.target.value) || 0)),
                  })
                }
              />
              {lockedFunded > 0 && (
                <p className="mt-1 flex items-center gap-1 text-[10px] text-ink-muted">
                  <Lock className="h-3 w-3" /> Đã ký quỹ {lockedFunded.toLocaleString('vi-VN')} MLC (chỉ được nạp thêm, không được giảm).
                </p>
              )}
              {insufficientBalance && (
                <p className="mt-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                  Cần thêm {additionalNeeded.toLocaleString('vi-VN')} MLC (số dư ví không đủ).
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block font-semibold text-ink">
                Thưởng mốc chạm Top 1 tức thì (MLC)
              </label>
              <input
                type="number"
                min={0}
                max={value.total_funded}
                step={10}
                disabled={isSettled}
                className="input py-1.5 font-mono text-xs"
                value={value.top1_milestone_reward}
                onChange={(e) =>
                  onChange({
                    ...value,
                    top1_milestone_reward: Math.max(
                      0,
                      Math.min(value.total_funded, Math.floor(Number(e.target.value) || 0))
                    ),
                  })
                }
              />
              <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-ink-secondary">
                <input
                  type="checkbox"
                  disabled={isSettled}
                  checked={value.one_time_per_user}
                  onChange={(e) => onChange({ ...value, one_time_per_user: e.target.checked })}
                  className="h-3.5 w-3.5 accent-amber-500"
                />
                <span>Chỉ cần chạm Top 1 một lần mỗi tài khoản</span>
              </label>
            </div>
          </div>

          {/* Mode 2: Final Jackpot Splits */}
          <div className="space-y-2 rounded-lg border border-line bg-surface p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-ink">
                <Trophy className="h-3.5 w-3.5 text-amber-500" />
                Chia toàn bộ phần dư Chung cuộc khi đóng đề (%)
              </span>
              {!isSettled && (
                <div className="flex flex-wrap gap-1">
                  {SPLIT_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => onChange({ ...value, jackpot_splits_pct: p.splits })}
                      className="rounded-md border border-line bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink-secondary hover:border-amber-500 hover:text-ink"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['Top 1 (%)', 'Top 2 (%)', 'Top 3 (%)'] as const).map((lbl, idx) => (
                <div key={lbl}>
                  <label className="mb-0.5 block text-[11px] text-ink-muted">{lbl}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    disabled={isSettled}
                    className="input py-1 font-mono text-xs"
                    value={value.jackpot_splits_pct[idx as 0 | 1 | 2]}
                    onChange={(e) => updateSplit(idx as 0 | 1 | 2, Number(e.target.value))}
                  />
                </div>
              ))}
            </div>
            {splitSum !== 100 && (
              <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                Tổng tỷ lệ hiện là {splitSum}% — phải đúng bằng 100%.
              </p>
            )}
            <p className="flex items-center gap-1 text-[10px] text-ink-muted">
              <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-600" />
              Nếu đến giờ đóng đề chưa có thí sinh đăng nhập nào, hệ thống tự động hoàn trả 100% phần dư về ví của bạn.
            </p>
          </div>

          {/* Manual Close & Settle Button for Active Existing Exam */}
          {examId && value.status === 'ACTIVE' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/50 bg-amber-500/10 p-3">
              <div>
                <p className="font-semibold text-ink">Chốt giải thưởng ngay bây giờ?</p>
                <p className="text-[11px] text-ink-muted">
                  Đóng đề thi lập tức và chia toàn bộ{' '}
                  <strong className="font-mono">
                    {value.remaining_balance.toLocaleString('vi-VN')} MLC
                  </strong>{' '}
                  còn lại cho Top xuất sắc nhất.
                </p>
              </div>
              <button
                type="button"
                disabled={settling}
                onClick={() => void handleSettleNow()}
                className="btn-accent text-xs"
              >
                {settling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Award className="h-3.5 w-3.5" />
                )}
                Đóng đề & Chốt thưởng
              </button>
            </div>
          )}

          {value.settlement_summary && value.settlement_summary.length > 0 && (
            <div className="space-y-1 rounded-lg border border-line bg-surface p-3">
              <p className="flex items-center gap-1 font-semibold text-ink">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Lịch sử chi thưởng quỹ
              </p>
              {value.settlement_summary.map((rec) => (
                <div
                  key={rec.idempotency_key}
                  className="flex items-center justify-between border-t border-line/60 pt-1 text-[11px]"
                >
                  <span className="text-ink-secondary">
                    {rec.rank > 0 ? `Hạng #${rec.rank}` : 'Hoàn quỹ'} ·{' '}
                    <strong className="text-ink">{rec.display_name}</strong>
                  </span>
                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                    +{rec.amount_mlc.toLocaleString('vi-VN')} MLC
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
