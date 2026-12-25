import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCheck,
  CheckCircle2,
  Clock,
  Coins,
  Flame,
  Gift,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MotivationLoopCard } from '@/components/MotivationLoopCard';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import { claimAllQuests, claimQuest, claimQuestMilestone, getQuests } from '@/lib/api';
import { realtimeWs } from '@/lib/ws';
import type { QuestItem, QuestMilestoneChest, QuestsResponse } from '@/types';

type QuestTab = 'daily' | 'weekly' | 'achievements';

function getNextGmt7ResetMs(mode: 'daily' | 'weekly'): number {
  const offset = 7 * 3600 * 1000;
  const nowShifted = new Date(Date.now() + offset);
  const y = nowShifted.getUTCFullYear();
  const m = nowShifted.getUTCMonth();
  const d = nowShifted.getUTCDate();
  if (mode === 'daily') {
    return Date.UTC(y, m, d + 1, 0, 0, 0) - offset;
  }
  const dayOfWeek = nowShifted.getUTCDay(); // 0=Sun, 1=Mon
  const daysUntilMonday = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
  return Date.UTC(y, m, d + daysUntilMonday, 0, 0, 0) - offset;
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const days = Math.floor(diff / 86400);
  const hrs = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  const secs = diff % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return days > 0 ? `${days}n ${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

const DEFAULT_MILESTONES: QuestMilestoneChest[] = [
  { percent: 25, reward_mlc: 25, unlocked: false, claimed: false },
  { percent: 50, reward_mlc: 40, unlocked: false, claimed: false },
  { percent: 75, reward_mlc: 60, unlocked: false, claimed: false },
  { percent: 100, reward_mlc: 100, unlocked: false, claimed: false },
];

export function QuestsPage() {
  const { refreshWallet, triggerTaskCelebration } = useEconomy();
  const toast = useToast();

  const [tab, setTab] = useState<QuestTab>('daily');
  const [data, setData] = useState<QuestsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimingAll, setClaimingAll] = useState(false);
  const [claimingChest, setClaimingChest] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadQuests = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await getQuests();
      setData(res);
    } catch (err) {
      if (!quiet) {
        toast.error(err instanceof Error ? err.message : 'Không tải được bảng Nhiệm vụ lúc này.');
      }
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadQuests(false);
    const unsub = realtimeWs.on('quest:updated', () => {
      void loadQuests(true);
    });
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      unsub();
      window.clearInterval(tick);
    };
  }, [loadQuests]);

  const dailyList = data?.daily || [];
  const weeklyList = data?.weekly || [];
  const achList = data?.achievements || [];
  const milestones = data?.milestones?.length ? data.milestones : DEFAULT_MILESTONES;

  const dailyPct = useMemo(() => {
    if (typeof data?.daily_progress_percent === 'number') return data.daily_progress_percent;
    if (dailyList.length === 0) return 0;
    const done = dailyList.filter((q) => q.completed || q.progress >= q.target).length;
    return Math.round((done / dailyList.length) * 100);
  }, [data?.daily_progress_percent, dailyList]);

  const claimableCount = useMemo(() => {
    const all = [...dailyList, ...weeklyList, ...achList];
    return all.filter((q) => !q.claimed && (q.completed || q.progress >= q.target)).length;
  }, [dailyList, weeklyList, achList]);

  const handleClaimQuest = async (q: QuestItem) => {
    if (claimingId || q.claimed) return;
    setClaimingId(q.id);
    try {
      const res = await claimQuest(q.id);
      void refreshWallet();
      triggerTaskCelebration();
      toast.success(`Đã nhận +${res.awarded_mlc ?? q.reward_mlc} MLC từ "${q.title}"!`);
      await loadQuests(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể nhận thưởng nhiệm vụ này.');
    } finally {
      setClaimingId(null);
    }
  };

  const handleClaimAll = async () => {
    if (claimingAll || claimableCount === 0) return;
    setClaimingAll(true);
    try {
      const res = await claimAllQuests();
      void refreshWallet();
      triggerTaskCelebration();
      toast.success(
        `Đã nhận toàn bộ thưởng (+${(res.total_mlc ?? 0).toLocaleString('vi-VN')} MLC)!`
      );
      await loadQuests(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể nhận tất cả lúc này.');
    } finally {
      setClaimingAll(false);
    }
  };

  const handleClaimMilestone = async (chest: QuestMilestoneChest) => {
    if (claimingChest !== null || chest.claimed || !chest.unlocked) return;
    setClaimingChest(chest.percent);
    try {
      const res = await claimQuestMilestone(chest.percent);
      void refreshWallet();
      triggerTaskCelebration();
      toast.success(
        `Mở rương mốc ${chest.percent}% thành công (+${res.awarded_mlc ?? chest.reward_mlc} MLC)!`
      );
      await loadQuests(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa thể mở rương mốc này.');
    } finally {
      setClaimingChest(null);
    }
  };

  const dailyResetTarget = data?.daily_reset_at_ms || getNextGmt7ResetMs('daily');
  const weeklyResetTarget = data?.weekly_reset_at_ms || getNextGmt7ResetMs('weekly');

  const activeList = tab === 'daily' ? dailyList : tab === 'weekly' ? weeklyList : achList;

  return (
    <Layout>
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
              <Target className="h-6 w-6 text-accent-600" />
              Nhiệm vụ & Phần thưởng
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Hoàn thành mục tiêu học tập hằng ngày, mở rương mốc điểm và tích lũy MetaLearn Coin.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={claimingAll || claimableCount === 0}
              onClick={() => void handleClaimAll()}
              className="btn-accent text-xs"
              title="Nhận toàn bộ nhiệm vụ đã hoàn thành — phần thưởng MLC & EXP tự động cộng thêm % từ Thú cưng học tập đang trang bị"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              {claimingAll ? 'Đang nhận...' : `Nhận tất cả (${claimableCount})`}
            </button>
            <button
              type="button"
              onClick={() => void loadQuests(false)}
              className="btn-secondary min-h-[36px] px-2.5 text-xs"
              aria-label="Làm mới nhiệm vụ"
              title="Đồng bộ tiến độ nhiệm vụ mới nhất"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {/* Compact Unified Motivation Loop */}
        <MotivationLoopCard compact />

        {/* Daily Progress & 4 Milestone Chests (25 / 50 / 75 / 100%) */}
        <section className="card space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-ink">
                Tiến độ nhiệm vụ ngày: <span className="font-mono text-accent-600">{dailyPct}%</span>
              </h2>
              <p className="text-xs text-ink-muted">
                Đạt mốc 25%, 50%, 75% và 100% để mở rương thưởng thêm mỗi ngày (được cộng thêm Pet Buff MLC).
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-muted/60 px-2.5 py-1 font-mono text-ink-secondary"
                title="Nhiệm vụ hằng ngày tự động làm mới vào 00:00 (GMT+7)"
              >
                <Clock className="h-3.5 w-3.5 text-accent-600" />
                Làm mới ngày: {formatCountdown(dailyResetTarget, nowMs)}
              </span>
              <span
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-muted/60 px-2.5 py-1 font-mono text-ink-secondary"
                title="Nhiệm vụ hằng tuần tự động làm mới vào 00:00 Thứ Hai (GMT+7)"
              >
                <Flame className="h-3.5 w-3.5 text-amber-500" />
                Làm mới tuần: {formatCountdown(weeklyResetTarget, nowMs)}
              </span>
            </div>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
            <div
              className="h-full rounded-full bg-gradient-to-r from-accent-500 to-amber-500 transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(0, dailyPct))}%` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {milestones.map((chest) => {
              const unlocked = chest.unlocked || dailyPct >= chest.percent;
              const canClaim = unlocked && !chest.claimed;
              return (
                <button
                  key={chest.percent}
                  type="button"
                  disabled={!canClaim || claimingChest === chest.percent}
                  onClick={() => void handleClaimMilestone(chest)}
                  title={
                    chest.claimed
                      ? `Bạn đã mở Rương mốc ${chest.percent}% hôm nay`
                      : canClaim
                      ? `Bấm để mở Rương mốc ${chest.percent}% (+${chest.reward_mlc} MLC + % Pet Buff)`
                      : `Hoàn thành ${chest.percent}% nhiệm vụ ngày để mở khóa Rương +${chest.reward_mlc} MLC`
                  }
                  className={`flex flex-col items-center gap-1.5 rounded-2xl border p-3 text-center transition-all ${
                    chest.claimed
                      ? 'border-emerald-300/60 bg-emerald-50/45 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/25 dark:text-emerald-300'
                      : canClaim
                      ? 'border-amber-400 bg-amber-50/75 text-amber-900 shadow-sm hover:scale-[1.02] dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200'
                      : 'border-line bg-surface-muted/40 text-ink-muted'
                  }`}
                >
                  <Gift
                    className={`h-6 w-6 ${
                      canClaim
                        ? 'animate-bounce text-amber-500'
                        : chest.claimed
                        ? 'text-emerald-600'
                        : 'opacity-50'
                    }`}
                  />
                  <span className="font-mono text-xs font-bold">Mốc {chest.percent}%</span>
                  <span className="font-mono text-[11px] font-semibold">
                    {chest.claimed
                      ? 'Đã mở'
                      : canClaim
                      ? `Mở +${chest.reward_mlc} MLC`
                      : `+${chest.reward_mlc} MLC`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-line pb-2">
          {(
            [
              { id: 'daily', label: `Hằng ngày (${dailyList.length})`, icon: Sparkles },
              { id: 'weekly', label: `Hằng tuần (${weeklyList.length})`, icon: Trophy },
              { id: 'achievements', label: `Thành tích (${achList.length})`, icon: Award },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  tab === t.id
                    ? 'bg-accent-600 text-white'
                    : 'bg-surface-muted/60 text-ink-secondary hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Quest Cards */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="card h-20 animate-pulse bg-surface-muted/60" />
            ))}
          </div>
        ) : activeList.length === 0 ? (
          <div className="card p-8 text-center text-xs text-ink-muted">
            Chưa có nhiệm vụ nào trong mục này.
          </div>
        ) : (
          <div className="space-y-3">
            {activeList.map((q) => {
              const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
              const done = q.completed || q.progress >= q.target;
              const canClaim = done && !q.claimed;
              return (
                <div
                  key={q.id}
                  className="card flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-ink">{q.title}</h3>
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-700 dark:text-amber-300"
                        title="MetaLearn Coin (MLC) dùng để mua vật phẩm, chăm sóc Thú cưng và mở tiện ích — được cộng thêm % từ Pet Buff"
                      >
                        <Coins className="h-3 w-3" />+{q.reward_mlc} MLC
                      </span>
                      {Boolean(q.reward_exp && q.reward_exp > 0) && (
                        <span
                          className="rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-700 dark:text-sky-300"
                          title="Điểm kinh nghiệm (EXP) tăng Cấp độ học tập và tiến hóa Thú cưng — được cộng thêm % từ Pet Buff"
                        >
                          +{q.reward_exp} EXP
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted">{q.description}</p>
                    <div className="flex items-center gap-2.5 pt-0.5">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className={`h-full rounded-full transition-all ${
                            done ? 'bg-emerald-500' : 'bg-accent-600'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-ink-secondary">
                        {Math.min(q.progress, q.target)} / {q.target}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {q.claimed ? (
                      <span className="badge-success px-3 py-1.5 text-xs">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Đã nhận
                      </span>
                    ) : canClaim ? (
                      <button
                        type="button"
                        disabled={claimingId === q.id}
                        onClick={() => void handleClaimQuest(q)}
                        className="btn-accent min-h-[38px] px-4 text-xs font-semibold"
                      >
                        <Gift className="h-3.5 w-3.5" />
                        {claimingId === q.id ? 'Đang nhận...' : 'Nhận thưởng'}
                      </button>
                    ) : q.action_link ? (
                      <Link to={q.action_link} className="btn-secondary min-h-[38px] px-3.5 text-xs">
                        Thực hiện →
                      </Link>
                    ) : (
                      <span className="badge-neutral text-xs">Đang tiến hành</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Quick Link Strip to Shop MLC Utilities & Mystery Box */}
        <section className="card flex flex-wrap items-center justify-between gap-4 border-accent-300/50 bg-accent-50/35 p-4 dark:border-accent-800/50 dark:bg-accent-950/20">
          <div className="flex items-start gap-2.5">
            <Zap className="mt-0.5 h-5 w-5 shrink-0 text-accent-600" />
            <div>
              <p className="text-sm font-bold text-ink">Tiện ích MLC & Rương Kho báu</p>
              <p className="text-xs text-ink-muted">
                Dùng MLC mở khóa Bảo vệ Chuỗi ngày, Nhân đôi thưởng 24h, gói AI Pro hoặc thử vận may tại Rương Kho báu.
              </p>
            </div>
          </div>
          <Link to="/shop?tab=utilities" className="btn-accent text-xs">
            <ShoppingBag className="h-3.5 w-3.5" />
            Mở Tiện ích Cửa hàng
          </Link>
        </section>
      </div>
    </Layout>
  );
}
