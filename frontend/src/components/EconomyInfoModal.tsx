import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  Coins,
  Gem,
  Info,
  Loader2,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  X,
} from 'lucide-react';
import { getEconomyInfo } from '@/lib/api';
import { formatDateTime, formatExactNumber } from '@/lib/format';
import type { EconomyInfoResponse } from '@/types';

export interface EconomyInfoModalProps {
  open: boolean;
  onClose: () => void;
}

const REASON_LABELS: Record<string, string> = {
  daily_checkin: 'Điểm danh hằng ngày',
  exam_submit: 'Hoàn thành bài thi',
  exam_high_score: 'Điểm cao bài thi (≥80%)',
  complete_module: 'Hoàn thành học phần',
  pomodoro_complete: 'Phiên tập trung 25 phút',
  mistake_review: 'Ôn tập Sổ tay câu sai',
  practice_combo: 'Chuỗi trả lời đúng',
  lab_challenge: 'Thử thách mô phỏng 2D/3D',
  quest_reward: 'Nhận thưởng nhiệm vụ',
  quest_milestone: 'Mở rương mốc ngày',
  giftcode_redeem: 'Đổi mã quà tặng',
  mail_reward: 'Nhận quà hòm thư',
  shop_purchase: 'Mua vật phẩm Cửa hàng',
  mystery_box: 'Mở rương kho báu',
  cosmetic_upgrade: 'Nâng cấp bậc vật phẩm',
  group_space_upgrade: 'Đóng góp nâng cấp Nhóm học',
  admin_adjustment: 'Điều chỉnh từ Quản trị viên',
  economy_rebase: 'Chuẩn hóa mặt bằng giá trị Xu',
};

export const EconomyInfoModal: React.FC<EconomyInfoModalProps> = ({ open, onClose }) => {
  const [data, setData] = useState<EconomyInfoResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'overview' | 'ledger'>('overview');

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    void getEconomyInfo()
      .then((res) => {
        if (alive) setData(res);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      alive = false;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const dailyEarned = data?.user_status?.daily_mlc_earned ?? 0;
  const dailyCap = data?.user_status?.daily_mlc_cap ?? 600;
  const dailyPct = Math.min(100, Math.round((dailyEarned / Math.max(1, dailyCap)) * 100));

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[96] flex items-end justify-center bg-zinc-950/60 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Bảng minh bạch giá trị Xu và Ngọc Tri Thức"
      onClick={onClose}
    >
      <div
        className="animate-scale-in flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-surface text-ink shadow-2xl sm:max-w-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Info className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">
                Bảng Minh bạch Giá trị Đồng tiền
              </h2>
              <p className="text-xs text-ink-muted">
                Quy chuẩn Xu Học tập (MLC), Ngọc Tri Thức (MLG) & lịch sử biến động số dư
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng bảng minh bạch"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex items-center gap-2 border-b border-line bg-surface-muted/40 px-5 py-2">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'overview'
                ? 'bg-accent-600 text-white'
                : 'text-ink-secondary hover:bg-surface hover:text-ink'
            }`}
          >
            Quy chuẩn & Nguồn kiếm
          </button>
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'ledger'
                ? 'bg-accent-600 text-white'
                : 'text-ink-secondary hover:bg-surface hover:text-ink'
            }`}
          >
            Lịch sử biến động ({data?.recent_ledger?.length ?? 0})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading && !data ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang tải thông tin kinh tế...
            </div>
          ) : tab === 'overview' ? (
            <div className="space-y-4">
              {/* Benchmark Banner */}
              <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 p-3.5 dark:border-amber-800/60 dark:bg-amber-950/30">
                <p className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                  <Sparkles className="h-4 w-4" />
                  Định chuẩn giá trị rõ ràng
                </p>
                <p className="mt-1 text-sm font-semibold text-ink">
                  {data?.benchmark ||
                    '100 MLC ≈ 1 bài luyện tập/đề thi đạt chuẩn hoặc 1 phiên học tập trung 25 phút'}
                </p>
              </div>

              {/* Current User Balance & Daily Cap Meter */}
              {data?.user_status && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                        <Coins className="h-4 w-4" /> Xu Học tập (MLC)
                      </span>
                      <span className="font-mono text-base font-extrabold tabular-nums text-ink">
                        {formatExactNumber(data.user_status.mlc_balance)} MLC
                      </span>
                    </div>
                    <div className="mt-2.5 space-y-1">
                      <div className="flex justify-between text-[11px] text-ink-muted">
                        <span>Hạn mức tác vụ lặp hôm nay</span>
                        <span className="font-mono font-semibold text-ink">
                          {dailyEarned}/{dailyCap} MLC
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all"
                          style={{ width: `${dailyPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-line bg-surface-muted/40 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-600 dark:text-violet-400">
                        <Gem className="h-4 w-4" /> Ngọc Tri Thức (MLG)
                      </span>
                      <span className="font-mono text-base font-extrabold tabular-nums text-ink">
                        {formatExactNumber(data.user_status.mlg_balance)} MLG
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] text-ink-muted">
                      Tiền tệ thành tựu hiếm — chỉ nhận từ chuỗi 7/14/30 ngày, 100% nhiệm vụ ngày, giải đấu và sự kiện.
                    </p>
                  </div>
                </div>
              )}

              {/* Dual Currency Breakdown */}
              <div className="grid gap-3 sm:grid-cols-2">
                {(data?.currencies || []).map((cur) => (
                  <div
                    key={cur.code}
                    className="space-y-2.5 rounded-xl border border-line bg-surface p-3.5"
                  >
                    <div className="flex items-center gap-2">
                      {cur.code === 'MLG' ? (
                        <Gem className="h-4 w-4 text-violet-500" />
                      ) : (
                        <Coins className="h-4 w-4 text-amber-500" />
                      )}
                      <h3 className="text-xs font-bold text-ink">{cur.name}</h3>
                    </div>
                    <p className="text-[11px] leading-relaxed text-ink-muted">{cur.description}</p>
                    <div>
                      <p className="text-[11px] font-semibold text-ink">Nguồn kiếm hợp lệ:</p>
                      <ul className="mt-1 space-y-1 text-[11px] text-ink-secondary">
                        {cur.sources.map((s) => (
                          <li key={s.label} className="flex items-start justify-between gap-2">
                            <span>• {s.label}</span>
                            <span className="shrink-0 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                              {s.amount}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-ink">Cách sử dụng:</p>
                      <ul className="mt-1 space-y-0.5 text-[11px] text-ink-muted">
                        {cur.uses.map((u) => (
                          <li key={u}>• {u}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ))}
              </div>

              {/* Anti-Inflation Rules */}
              <div className="rounded-xl border border-line bg-surface-muted/35 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Cơ chế Chống lạm phát & Công bằng học tập
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {(data?.anti_inflation?.diminishing_returns || []).map((step) => (
                    <div
                      key={step.attempt}
                      className="rounded-lg border border-line bg-surface p-2.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className="text-ink">Lần {step.attempt}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                            step.percent === 100
                              ? 'bg-emerald-500/15 text-emerald-600'
                              : step.percent === 25
                              ? 'bg-amber-500/15 text-amber-600'
                              : 'bg-zinc-500/15 text-ink-muted'
                          }`}
                        >
                          {step.percent}%
                        </span>
                      </div>
                      <p className="mt-1 text-ink-muted">{step.label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {!data?.recent_ledger?.length ? (
                <div className="rounded-xl border border-dashed border-line py-10 text-center text-xs text-ink-muted">
                  Chưa có giao dịch biến động số dư gần đây.
                </div>
              ) : (
                data.recent_ledger.map((row) => {
                  const isPositive = row.delta_mlc > 0 || row.delta_mlg > 0;
                  return (
                    <div
                      key={row.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            isPositive
                              ? 'bg-emerald-500/15 text-emerald-600'
                              : 'bg-rose-500/15 text-rose-600'
                          }`}
                        >
                          {isPositive ? (
                            <ArrowUpRight className="h-4 w-4" />
                          ) : (
                            <ArrowDownRight className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink">
                            {REASON_LABELS[row.reason] || row.reason}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                            <span>{formatDateTime(row.created_at)}</span>
                            {typeof row.diminishing_factor === 'number' &&
                              row.diminishing_factor < 1 && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                  <TrendingDown className="h-3 w-3" />
                                  {Math.round(row.diminishing_factor * 100)}%
                                </span>
                              )}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono">
                        {row.delta_mlc !== 0 && (
                          <p
                            className={`text-xs font-bold tabular-nums ${
                              row.delta_mlc > 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {row.delta_mlc > 0 ? '+' : ''}
                            {formatExactNumber(row.delta_mlc)} MLC
                          </p>
                        )}
                        {row.delta_mlg !== 0 && (
                          <p
                            className={`text-xs font-bold tabular-nums ${
                              row.delta_mlg > 0 ? 'text-violet-600' : 'text-rose-600'
                            }`}
                          >
                            {row.delta_mlg > 0 ? '+' : ''}
                            {formatExactNumber(row.delta_mlg)} MLG
                          </p>
                        )}
                        <p className="text-[10px] text-ink-muted tabular-nums">
                          Sau GD: {formatExactNumber(row.balance_mlc_after)} MLC
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
