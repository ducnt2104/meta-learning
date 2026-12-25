import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Coins,
  FlaskConical,
  Heart,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { BadgeRenderer, TitleRenderer } from '@/effects/AvatarRenderer';
import { getMotivationSummary, type MotivationSummaryResponse } from '@/lib/api';
import { formatCompactNumber, formatExactNumber } from '@/lib/format';
import { buildMotivationMetrics } from '@/lib/motivationHelpers';

export interface MotivationLoopCardProps {
  compact?: boolean;
}

export function MotivationLoopCard({ compact = false }: MotivationLoopCardProps) {
  const { isAuthenticated } = useAuth();
  const { wallet } = useEconomy();
  const [summary, setSummary] = useState<MotivationSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) {
      setSummary(null);
      return;
    }
    let alive = true;
    setLoading(true);
    void getMotivationSummary()
      .then((res) => {
        if (alive) setSummary(res);
      })
      .catch((err) => {
        console.warn('Motivation summary fallback to local wallet:', err);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [isAuthenticated]);

  const metrics = useMemo(
    () => buildMotivationMetrics(summary, wallet),
    [summary, wallet]
  );

  return (
    <section
      aria-label="Vòng lặp động lực học tập MetaLearn"
      className="card space-y-4 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink sm:text-base">
            <Sparkles className="h-4 w-4 shrink-0 text-accent-600" />
            Vòng lặp Tiến bộ MetaLearn
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Học thực hành → Nhận EXP & MLC (cộng Pet Buff) → Nâng cấp Thú cưng & Tủ đồ → Tỏa sáng Cộng đồng.
          </p>
        </div>
        {loading && (
          <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[10px] font-medium text-ink-muted">
            Đang đồng bộ...
          </span>
        )}
      </div>

      {/* 4-Stage Visual Progression Loop */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Stage 1: Học & Thực hành */}
        <div className="flex flex-col justify-between rounded-xl border border-line bg-surface-muted/35 p-3.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
                  <FlaskConical className="h-3.5 w-3.5" />
                </span>
                1. Học & Thực hành
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 pt-1 text-center">
              <div
                className="rounded-lg bg-surface px-1.5 py-1.5"
                title="Số thí nghiệm mô phỏng 2D/3D đã vượt qua kiểm tra nhanh (+30 MLC & +40 EXP mỗi mô phỏng)"
              >
                <p className="font-mono text-sm font-bold tabular-nums text-sky-600 dark:text-sky-400">
                  {metrics.labsCompletedCount}
                </p>
                <p className="text-[10px] text-ink-muted">Mô phỏng</p>
              </div>
              <div
                className="rounded-lg bg-surface px-1.5 py-1.5"
                title="Tổng số đề thi đã hoàn thành và nộp bài"
              >
                <p className="font-mono text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {metrics.examsCompletedCount}
                </p>
                <p className="text-[10px] text-ink-muted">Đề thi</p>
              </div>
              <div
                className="rounded-lg bg-surface px-1.5 py-1.5"
                title="Số câu sai đến lịch ôn tập ngắt quãng FSRS hôm nay"
              >
                <p className="font-mono text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {metrics.mistakesDueCount}
                </p>
                <p className="text-[10px] text-ink-muted">Cần ôn</p>
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line/70 pt-2.5">
            <Link
              to="/library"
              className="inline-flex min-h-[30px] flex-1 items-center justify-center gap-1 rounded-lg bg-surface px-2 py-1 text-[11px] font-semibold text-accent-600 hover:bg-accent-50 dark:hover:bg-accent-950/50"
            >
              Mô phỏng <ArrowRight className="h-3 w-3" />
            </Link>
            <Link
              to="/exams?tab=history&spaced=1"
              className="inline-flex min-h-[30px] flex-1 items-center justify-center gap-1 rounded-lg bg-surface px-2 py-1 text-[11px] font-semibold text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40"
            >
              Ôn câu sai <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {/* Stage 2: Tích lũy EXP & MLC */}
        <div className="flex flex-col justify-between rounded-xl border border-line bg-surface-muted/35 p-3.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  <Coins className="h-3.5 w-3.5" />
                </span>
                2. EXP & MLC
              </span>
              <span
                className="font-mono text-xs font-bold text-accent-600"
                title={`${formatExactNumber(metrics.levelInfo.exp)} EXP (${metrics.levelInfo.progressPct.toFixed(0)}% lên Lv.${metrics.levelInfo.level + 1})`}
              >
                Lv.{metrics.levelInfo.level}
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span title={`${formatExactNumber(metrics.levelInfo.exp)} EXP`}>
                  {formatCompactNumber(metrics.levelInfo.exp)} EXP
                </span>
                <span
                  className="font-mono font-semibold text-amber-600 dark:text-amber-400"
                  title={`Số dư hiện tại: ${formatExactNumber(metrics.mlcBalance)} MLC`}
                >
                  {formatCompactNumber(metrics.mlcBalance)} MLC
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-accent-500 to-amber-500 transition-all duration-300"
                  style={{ width: `${metrics.levelInfo.progressPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300"
                title="Hiệu ứng cộng thêm từ Thú cưng đang trang bị khi nhận thưởng nhiệm vụ, thí nghiệm và bài thi"
              >
                <Trophy className="h-3 w-3" />+{metrics.petMlcBonusPct}% MLC · +{metrics.petExpBonusPct}% EXP
              </span>
              {metrics.questsClaimableCount > 0 && (
                <span className="rounded-full bg-amber-500 px-2 py-0.5 font-bold text-white">
                  {metrics.questsClaimableCount} thưởng chờ nhận
                </span>
              )}
            </div>
          </div>

          <div className="mt-3 border-t border-line/70 pt-2.5">
            <Link
              to="/quests"
              className="inline-flex min-h-[30px] w-full items-center justify-center gap-1 rounded-lg bg-surface px-2.5 py-1 text-[11px] font-semibold text-accent-600 hover:bg-accent-50 dark:hover:bg-accent-950/50"
            >
              <Target className="h-3.5 w-3.5" />
              {metrics.questsClaimableCount > 0
                ? `Nhận ${metrics.questsClaimableCount} nhiệm vụ`
                : `Nhiệm vụ ngày (${metrics.questsCompletedToday}/${metrics.questsTotalToday || 6})`}
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {/* Stage 3: Nâng cấp Thú cưng & Tủ đồ */}
        <div className="flex flex-col justify-between rounded-xl border border-line bg-surface-muted/35 p-3.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400">
                  <Heart className="h-3.5 w-3.5" />
                </span>
                3. Thú cưng & Tủ đồ
              </span>
              <span
                className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] font-bold text-ink-secondary"
                title="Giai đoạn tiến hóa hiện tại của Thú cưng học tập (tối đa Giai đoạn 4)"
              >
                Gđ {metrics.petStage}/4
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="truncate font-medium text-ink">{metrics.petName}</span>
                <span
                  className="shrink-0 font-mono text-ink-muted"
                  title={`Đã sở hữu ${formatExactNumber(metrics.ownedItemsCount)} trên tổng ${formatExactNumber(metrics.totalCatalogCount)} vật phẩm Cửa hàng`}
                >
                  {metrics.ownedItemsCount}/{metrics.totalCatalogCount}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full rounded-full bg-rose-500 transition-all duration-300"
                  style={{ width: `${Math.max(metrics.ownedCatalogPct, metrics.ownedItemsCount > 0 ? 3 : 0)}%` }}
                />
              </div>
              {metrics.petStreakShield && (
                <p
                  className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
                  title="Khiên bảo vệ chuỗi giúp giữ chuỗi ngày học khi bạn lỡ quên 1 ngày"
                >
                  <ShieldCheck className="h-3 w-3" /> Có Khiên giữ chuỗi
                </p>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line/70 pt-2.5">
            <Link
              to="/shop"
              className="inline-flex min-h-[30px] flex-1 items-center justify-center gap-1 rounded-lg bg-surface px-2 py-1 text-[11px] font-semibold text-accent-600 hover:bg-accent-50 dark:hover:bg-accent-950/50"
            >
              Cửa hàng <ArrowRight className="h-3 w-3" />
            </Link>
            <Link
              to="/profile"
              className="inline-flex min-h-[30px] flex-1 items-center justify-center gap-1 rounded-lg bg-surface px-2 py-1 text-[11px] font-semibold text-ink-secondary hover:bg-surface-muted hover:text-ink"
            >
              Hồ sơ <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {/* Stage 4: Tỏa sáng Cộng đồng */}
        <div className="flex flex-col justify-between rounded-xl border border-line bg-surface-muted/35 p-3.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                  <Users className="h-3.5 w-3.5" />
                </span>
                4. Cộng đồng
              </span>
              <span
                className="font-mono text-[11px] font-bold text-ink-secondary"
                title="Số lớp học bạn đang tham gia hoặc giảng dạy"
              >
                {metrics.joinedClassesCount} lớp
              </span>
            </div>

            <div
              className="rounded-lg border border-line/70 bg-surface px-2.5 py-2"
              title="Danh hiệu và Huy hiệu hiển thị cạnh tên bạn trong Phòng Chat, Lớp học và Hồ sơ công khai — mở khóa tại Cửa hàng MLC"
            >
              <p className="mb-1 text-[10px] text-ink-muted">Danh xưng đang hiển thị:</p>
              <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                <div className="min-w-0 truncate">
                  <TitleRenderer titleId={wallet.equipped.title} size="xs" />
                </div>
                <BadgeRenderer badgeId={wallet.equipped.badge} size={18} />
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line/70 pt-2.5">
            <Link
              to="/community"
              className="inline-flex min-h-[30px] flex-1 items-center justify-center gap-1 rounded-lg bg-surface px-2 py-1 text-[11px] font-semibold text-accent-600 hover:bg-accent-50 dark:hover:bg-accent-950/50"
            >
              Khám phá <ArrowRight className="h-3 w-3" />
            </Link>
            <Link
              to="/chat"
              className="inline-flex min-h-[30px] flex-1 items-center justify-center gap-1 rounded-lg bg-surface px-2 py-1 text-[11px] font-semibold text-ink-secondary hover:bg-surface-muted hover:text-ink"
            >
              Phòng Chat <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* Next Suggested Real Actions */}
      {!compact && metrics.nextActions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <span className="text-[11px] font-semibold text-ink-muted">Gợi ý bước tiếp theo:</span>
          {metrics.nextActions.map((act) => (
            <Link
              key={act.id}
              to={act.href}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-line bg-surface-muted/50 px-3 py-1 text-xs font-medium text-ink transition-colors hover:border-accent-500 hover:text-accent-600"
            >
              <span className="truncate">{act.label}</span>
              {act.reward_hint && (
                <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  {act.reward_hint}
                </span>
              )}
              <ArrowRight className="h-3 w-3 shrink-0 text-accent-600" />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
