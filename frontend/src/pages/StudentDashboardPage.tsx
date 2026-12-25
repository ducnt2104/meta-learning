import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  BookMarked,
  BookOpen,
  BookX,
  CalendarCheck2,
  Coins,
  Edit3,
  Eye,
  EyeOff,
  FileCheck2,
  FilePlus2,
  Flame,
  FlaskConical,
  KeyRound,
  LayoutGrid,
  MessageCircle,
  Plus,
  QrCode,
  ShoppingBag,
  Sparkles,
  Target,
  Trash2,
  User as UserIcon,
  Users,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Layout } from '@/components/Layout';
import { SkeletonDashboard } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { QrModal } from '@/components/QrModal';
import { ConfirmModal } from '@/components/ConfirmModal';
import { openHandbook } from '@/components/HandbookCornerWidget';
import { KnowledgeRadarCard } from '@/components/KnowledgeRadarCard';
import { MotivationLoopCard } from '@/components/MotivationLoopCard';
import { StudyPetWidget } from '@/components/shop/StudyPetWidget';
import { MiniAudioController } from '@/components/audio/MiniAudioController';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy, useRollingNumber } from '@/contexts/EconomyContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { AvatarRenderer, BadgeRenderer, TitleRenderer } from '@/effects/AvatarRenderer';
import { api, getExamsSummary, getQuests, saveDashboardLayout } from '@/lib/api';
import { formatDateShort, formatDateTime, formatDurationSeconds, formatScore } from '@/lib/format';
import type {
  ClassItem,
  DashboardLayoutConfig,
  DashboardWidgetId,
  Exam,
  LearningPath,
  QuestItem,
  SubmissionResult,
} from '@/types';

const DASHBOARD_LAYOUT_KEY = 'metalearn_dashboard_layout_v3';

const DEFAULT_WIDGET_ORDER: DashboardWidgetId[] = [
  'daily_pet',
  'knowledge_radar',
  'daily_quests',
  'fsrs_due',
  'mini_audio',
  'class_progress',
];

const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  daily_pet: 'Mục tiêu ngày & Thú cưng học tập',
  knowledge_radar: 'Bản đồ năng lực (Knowledge Radar)',
  daily_quests: 'Nhiệm vụ hằng ngày',
  fsrs_due: 'Lịch ôn thông minh & Hạn nộp',
  mini_audio: 'Trình phát âm thanh & Nhạc nền',
  class_progress: 'Tiến bộ điểm số & Lớp học',
};

function loadSavedDashboardLayout(): DashboardLayoutConfig {
  try {
    const raw = localStorage.getItem(DASHBOARD_LAYOUT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DashboardLayoutConfig>;
      const validOrder = (parsed.order || []).filter((id): id is DashboardWidgetId =>
        DEFAULT_WIDGET_ORDER.includes(id)
      );
      for (const id of DEFAULT_WIDGET_ORDER) {
        if (!validOrder.includes(id)) validOrder.push(id);
      }
      const hidden = (parsed.hidden || []).filter((id): id is DashboardWidgetId =>
        DEFAULT_WIDGET_ORDER.includes(id)
      );
      return { order: validOrder, hidden };
    }
  } catch {
    // ignore storage error
  }
  return { order: [...DEFAULT_WIDGET_ORDER], hidden: [] };
}

interface OverviewResponse {
  focus?: {
    total_sessions: number;
    total_effective_seconds: number;
    avg_purity_percent: number;
    streak_days: number;
  };
  mastery_by_subject?: Array<{ subject: string; avg_score: number; attempts: number }>;
  upcoming_deadlines?: Array<{
    assignment_id: string;
    class_id: string;
    class_name: string;
    title: string;
    kind: string;
    due_at: string;
    exam_share_code?: string | null;
  }>;
  sm2_due_items?: Array<{ id: string; topic: string; concept: string; interval_days: number; ease_factor: number }>;
}

export function StudentDashboardPage() {
  const { user } = useAuth();
  const { settings } = useTheme();
  const {
    wallet,
    checkedInToday,
    streakMultiplier,
    nextCheckinReward,
    dailyCheckin,
    effectToggles,
  } = useEconomy();
  const displayBalance = useRollingNumber(wallet.balance, 460);
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [submissions, setSubmissions] = useState<SubmissionResult[]>([]);
  const [paths, setPaths] = useState<LearningPath[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [myExams, setMyExams] = useState<Exam[]>([]);
  const [dailyQuests, setDailyQuests] = useState<QuestItem[]>([]);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [qrExam, setQrExam] = useState<Exam | null>(null);
  const [deleteExamTarget, setDeleteExamTarget] = useState<Exam | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [layoutCfg, setLayoutCfg] = useState<DashboardLayoutConfig>(() =>
    loadSavedDashboardLayout()
  );

  const persistLayout = (next: DashboardLayoutConfig) => {
    setLayoutCfg(next);
    try {
      localStorage.setItem(DASHBOARD_LAYOUT_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    void saveDashboardLayout(next).catch((err) => {
      console.warn('Could not persist dashboard layout remotely:', err);
    });
  };

  const toggleWidgetVisibility = (id: DashboardWidgetId) => {
    const isHidden = layoutCfg.hidden.includes(id);
    const hidden = isHidden
      ? layoutCfg.hidden.filter((x) => x !== id)
      : [...layoutCfg.hidden, id];
    persistLayout({ ...layoutCfg, hidden });
  };

  const moveWidget = (id: DashboardWidgetId, delta: -1 | 1) => {
    const idx = layoutCfg.order.indexOf(id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= layoutCfg.order.length) return;
    const order = [...layoutCfg.order];
    [order[idx], order[target]] = [order[target], order[idx]];
    persistLayout({ ...layoutCfg, order });
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [subRes, pathRes, clsRes, exRes, ovRes, qRes] = await Promise.allSettled([
        api.get<SubmissionResult[] | { submissions?: SubmissionResult[] }>('/api/submissions/mine?summary=true'),
        api.get<LearningPath[] | { paths?: LearningPath[] }>('/api/learning/paths'),
        api.get<ClassItem[] | { classes?: ClassItem[] }>('/api/classes'),
        getExamsSummary({ limit: 40, include_questions: false }),
        api.get<OverviewResponse>('/api/analytics/overview'),
        getQuests(),
      ]);
      if (subRes.status === 'fulfilled') {
        const val = subRes.value;
        setSubmissions(Array.isArray(val) ? val : val?.submissions || []);
      }
      if (pathRes.status === 'fulfilled') {
        const val = pathRes.value;
        setPaths(Array.isArray(val) ? val : val?.paths || []);
      }
      if (clsRes.status === 'fulfilled') {
        const val = clsRes.value;
        setClasses(Array.isArray(val) ? val : val?.classes || []);
      }
      if (exRes.status === 'fulfilled') {
        setMyExams(exRes.value.items);
      }
      if (ovRes.status === 'fulfilled' && ovRes.value) {
        setOverview(ovRes.value);
      }
      if (qRes.status === 'fulfilled' && Array.isArray(qRes.value?.daily)) {
        setDailyQuests(qRes.value.daily);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDeleteMyExam = async () => {
    if (!deleteExamTarget) return;
    try {
      await api.delete(`/api/exams/${deleteExamTarget.id}`);
      setMyExams((prev) => prev.filter((e) => e.id !== deleteExamTarget.id));
      toast.success('Đã xóa đề thi.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xóa đề thi.');
    } finally {
      setDeleteExamTarget(null);
    }
  };

  const handleJoinClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) return;
    setJoining(true);
    try {
      await api.post('/api/classes/join', { join_code: cleaned });
      toast.success(`Đã tham gia lớp học mã ${cleaned}.`);
      setJoinCode('');
      loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Mã lớp không hợp lệ.');
    } finally {
      setJoining(false);
    }
  };

  const chartData = [...submissions]
    .filter((s) => typeof s.score === 'number')
    .reverse()
    .map((s, idx) => ({
      label: s.submitted_at || s.created_at ? formatDateShort(s.submitted_at || s.created_at) : `Bài ${idx + 1}`,
      score: Number(s.score),
      title: s.exam_title || 'Bài thi',
    }));

  const avgScore =
    chartData.length > 0 ? chartData.reduce((a, b) => a + b.score, 0) / chartData.length : null;

  const dueReviewItems = overview?.sm2_due_items || [];
  const upcomingDeadlines = overview?.upcoming_deadlines || [];
  const masteryBySubject = overview?.mastery_by_subject || [];

  if (loading) {
    return (
      <Layout>
        <SkeletonDashboard />
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-8">
        {/* Header & Equipped Profile Identity + Quick Shortcuts */}
        <div className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-center gap-3.5">
            <Link
              to="/profile"
              className="shrink-0 transition-transform hover:scale-[1.03]"
              title="Xem Hồ sơ học tập cá nhân, cấp độ & Thú cưng"
            >
              <AvatarRenderer
                size={58}
                avatarId={wallet.equipped.avatar}
                frameId={wallet.equipped.avatar_frame}
                customAvatarUrl={wallet.equipped.custom_avatar_url}
                showFrame={effectToggles.avatarFrames}
                alt={user?.full_name || user?.username}
              />
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-bold text-ink sm:text-2xl">
                  Xin chào, {user?.full_name || user?.username}
                </h1>
                <span title="Huy hiệu cá nhân — trang bị & mở khóa thêm trong Cửa hàng MLC">
                  <BadgeRenderer badgeId={wallet.equipped.badge} size={22} />
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span title="Danh hiệu hiển thị trên Hồ sơ và Cộng đồng — sưu tầm tại Cửa hàng MLC">
                  <TitleRenderer titleId={wallet.equipped.title} size="xs" />
                </span>
                <span className="text-xs text-ink-muted">
                  Tổng quan tiến độ học tập, lịch ôn hôm nay và bài thi gần đây.
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-1.5"
              title={`Số dư MetaLearn Coin (MLC) và hệ số thưởng chuỗi ×${streakMultiplier.toFixed(1)} khi điểm danh hằng ngày`}
            >
              <Coins className="h-4 w-4 text-amber-500" />
              <div className="leading-tight">
                <p className="font-mono text-sm font-bold tabular-nums text-ink">
                  {displayBalance.toLocaleString('vi-VN')}{' '}
                  <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">MLC</span>
                </p>
                <p className="text-[10px] text-ink-muted">
                  Chuỗi {wallet.daily_streak} ngày · ×{streakMultiplier.toFixed(1)}
                </p>
              </div>
              {!checkedInToday && (
                <button
                  type="button"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    dailyCheckin({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
                  }}
                  className="ml-1 inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-600"
                >
                  <CalendarCheck2 className="h-3 w-3" /> +{nextCheckinReward}
                </button>
              )}
            </div>

            <Link to="/shop" className="btn-accent min-h-[38px] text-xs">
              <ShoppingBag className="h-3.5 w-3.5" /> Cửa hàng
            </Link>
            <button
              type="button"
              onClick={() => openHandbook()}
              className="btn-secondary min-h-[38px] text-xs"
            >
              <BookMarked className="h-3.5 w-3.5 text-accent-600" /> Sổ tay hướng dẫn
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <Link to="/library" className="btn-secondary min-h-[38px] text-xs">
              <FlaskConical className="h-3.5 w-3.5" /> Mô phỏng 2D/3D
            </Link>
            <Link to="/mistakes" className="btn-secondary min-h-[38px] text-xs">
              <BookX className="h-3.5 w-3.5" /> Sổ tay câu sai
            </Link>
            <Link to="/quests" className="btn-secondary min-h-[38px] text-xs">
              <Target className="h-3.5 w-3.5 text-amber-500" /> Nhiệm vụ
            </Link>
            <Link to="/chat" className="btn-secondary min-h-[38px] text-xs">
              <MessageCircle className="h-3.5 w-3.5 text-accent-600" /> Trò chuyện
            </Link>
            <Link to="/profile" className="btn-secondary min-h-[38px] text-xs">
              <UserIcon className="h-3.5 w-3.5" /> Hồ sơ công khai
            </Link>
            <Link to="/join" className="btn-secondary min-h-[38px] text-xs">
              <KeyRound className="h-3.5 w-3.5" /> Vào phòng thi
            </Link>
            <Link to="/learn" className="btn-accent min-h-[38px] text-xs">
              <Sparkles className="h-3.5 w-3.5" /> Học chủ đề mới
            </Link>
          </div>
          <button
            type="button"
            onClick={() => setCustomizing((v) => !v)}
            className={`btn-secondary min-h-[36px] text-xs ${
              customizing ? 'border-accent-500 text-accent-600' : ''
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            {customizing ? 'Xong tùy chỉnh' : 'Tùy chỉnh bố cục'}
          </button>
        </div>

        {/* Unified 4-Stage Motivation Loop */}
        <MotivationLoopCard />

        {/* Customizable Dashboard Widget Drawer */}
        {customizing && (
          <div className="card space-y-2.5 border-accent-300/60 bg-accent-50/30 p-4 text-xs dark:border-accent-800/60 dark:bg-accent-950/20">
            <div className="flex items-center justify-between">
              <p className="font-bold text-ink">Sắp xếp & Ẩn/Hiện các khối Bảng điều khiển</p>
              <button
                type="button"
                onClick={() => persistLayout({ order: [...DEFAULT_WIDGET_ORDER], hidden: [] })}
                className="text-[11px] font-semibold text-accent-600 hover:underline"
              >
                Khôi phục mặc định
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {layoutCfg.order.map((wid, idx) => {
                const hidden = layoutCfg.hidden.includes(wid);
                return (
                  <div
                    key={wid}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                      hidden ? 'border-dashed border-line opacity-60' : 'border-line bg-surface'
                    }`}
                  >
                    <span className="truncate font-medium text-ink">{WIDGET_LABELS[wid]}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveWidget(wid, -1)}
                        className="rounded p-1 hover:bg-surface-muted disabled:opacity-30"
                        title="Đưa lên"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === layoutCfg.order.length - 1}
                        onClick={() => moveWidget(wid, 1)}
                        className="rounded p-1 hover:bg-surface-muted disabled:opacity-30"
                        title="Đưa xuống"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleWidgetVisibility(wid)}
                        className="rounded p-1 hover:bg-surface-muted"
                        title={hidden ? 'Hiện khối' : 'Ẩn khối'}
                      >
                        {hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5 text-accent-600" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Customizable Ordered Widgets */}
        {layoutCfg.order.map((wid) => {
          if (layoutCfg.hidden.includes(wid)) return null;
          if (wid === 'daily_pet') {
            return (
              <div key={wid} className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div
                    className="card p-5"
                    title="Số ngày học liên tiếp. Duy trì chuỗi để nhân thưởng điểm danh và tiến hóa Thú cưng học tập."
                  >
                    <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <Flame className="h-3.5 w-3.5 text-secondary-500" /> Chuỗi ngày học
                    </p>
                    <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
                      {overview?.focus?.streak_days ?? wallet.daily_streak ?? 0} ngày
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      Tập trung {overview?.focus ? `${(overview.focus.total_effective_seconds / 3600).toFixed(1)} giờ` : '0.0 giờ'}
                    </p>
                  </div>
                  <div
                    className="card p-5"
                    title="Số thẻ kiến thức đến lịch ôn tập ngắt quãng hôm nay để giữ trí nhớ dài hạn."
                  >
                    <p className="text-xs text-ink-muted">Cần ôn hôm nay</p>
                    <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-accent-600">
                      {dueReviewItems.length}
                    </p>
                    <Link to="/mistakes" className="text-[11px] font-medium text-accent-600 hover:underline">
                      Mở sổ tay ôn tập →
                    </Link>
                  </div>
                  <div
                    className="card p-5"
                    title="Điểm trung bình trên thang 10 của các bài thi đã công bố điểm."
                  >
                    <p className="text-xs text-ink-muted">Điểm trung bình</p>
                    <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-status-success">
                      {avgScore !== null ? formatScore(avgScore) : '—'}
                    </p>
                    <p className="text-[11px] text-ink-muted">{submissions.length} bài thi đã nộp</p>
                  </div>
                  <div
                    className="card p-5"
                    title="Tổng số lớp học trực tuyến bạn đang tham gia hoặc quản lý."
                  >
                    <p className="text-xs text-ink-muted">Lớp học đang tham gia</p>
                    <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">{classes.length}</p>
                    <Link to="/classes" className="text-[11px] font-medium text-accent-600 hover:underline">
                      Xem danh sách lớp →
                    </Link>
                  </div>
                </div>
                <StudyPetWidget variant="compact" />
              </div>
            );
          }
          if (wid === 'knowledge_radar') {
            return <KnowledgeRadarCard key={wid} fallbackMastery={masteryBySubject} />;
          }
          if (wid === 'daily_quests') {
            return (
              <section key={wid} className="card space-y-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                    <Target className="h-4 w-4 text-amber-500" />
                    Nhiệm vụ hằng ngày
                  </h2>
                  <Link to="/quests" className="text-xs font-semibold text-accent-600 hover:underline">
                    Mở tất cả & Rương thưởng →
                  </Link>
                </div>
                {dailyQuests.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    Mở mục Nhiệm vụ để xem mục tiêu ngày hôm nay và nhận thêm MetaLearn Coin.
                  </p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {dailyQuests.slice(0, 3).map((q) => {
                      const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
                      return (
                        <Link
                          key={q.id}
                          to="/quests"
                          className="rounded-xl border border-line bg-surface-muted/35 p-3 text-xs transition-colors hover:border-accent-500"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <p className="truncate font-semibold text-ink">{q.title}</p>
                            <span className="shrink-0 font-mono text-[11px] font-bold text-amber-600">
                              +{q.reward_mlc} MLC
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                            <div className="h-full rounded-full bg-accent-600" style={{ width: `${pct}%` }} />
                          </div>
                          <p className="mt-1 font-mono text-[10px] text-ink-muted">
                            {Math.min(q.progress, q.target)} / {q.target} {q.claimed ? '· Đã nhận' : ''}
                          </p>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          }
          if (wid === 'mini_audio') {
            return (
              <section key={wid} className="card p-4">
                <MiniAudioController variant="inline" />
              </section>
            );
          }
          if (wid === 'fsrs_due') {
            return (
              (upcomingDeadlines.length > 0 || dueReviewItems.length > 0 || masteryBySubject.length > 0) && (
                <div key={wid} className="grid gap-4 lg:grid-cols-3">
                  <div className="card space-y-2.5 p-4">
                    <h2 className="text-sm font-semibold text-ink">Hạn nộp sắp tới ({upcomingDeadlines.length})</h2>
                    {upcomingDeadlines.length === 0 ? (
                      <p className="text-xs text-ink-muted">Chưa có bài tập nào sắp đến hạn.</p>
                    ) : (
                      upcomingDeadlines.slice(0, 5).map((d) => (
                        <Link
                          key={d.assignment_id}
                          to={d.exam_share_code ? `/exam/${d.exam_share_code}` : `/classes/${d.class_id}`}
                          className="block rounded-lg border border-line p-2.5 text-xs hover:border-accent-500"
                        >
                          <p className="font-semibold text-ink">{d.title}</p>
                          <p className="text-[11px] text-ink-muted">
                            {d.class_name} • Hạn: {formatDateTime(d.due_at)}
                          </p>
                        </Link>
                      ))
                    )}
                  </div>
                  <div className="card space-y-2.5 p-4">
                    <h2 className="text-sm font-semibold text-ink">Kết quả theo môn học</h2>
                    {masteryBySubject.length === 0 ? (
                      <p className="text-xs text-ink-muted">Hoàn thành thêm bài thi để xem thống kê theo môn.</p>
                    ) : (
                      masteryBySubject.map((m) => (
                        <div key={m.subject} className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="text-ink-secondary">{m.subject}</span>
                            <span className="font-mono font-semibold tabular-nums text-ink">
                              {m.avg_score}/10 ({m.attempts} bài)
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-surface-muted">
                            <div
                              className="h-1.5 rounded-full bg-accent-600"
                              style={{ width: `${Math.min(100, m.avg_score * 10)}%` }}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="card space-y-2.5 p-4">
                    <h2 className="text-sm font-semibold text-ink">Ôn tập đến hạn hôm nay ({dueReviewItems.length})</h2>
                    {dueReviewItems.length === 0 ? (
                      <p className="text-xs text-ink-muted">Bạn đã hoàn thành hết thẻ cần ôn hôm nay.</p>
                    ) : (
                      dueReviewItems.slice(0, 4).map((it) => (
                        <div key={it.id} className="space-y-1.5 rounded-lg border border-line p-2.5 text-xs">
                          <p className="font-semibold text-ink">
                            {it.concept} <span className="font-normal text-ink-muted">({it.topic})</span>
                          </p>
                          <div className="flex gap-1.5">
                            {[
                              { q: 1, label: 'Chưa nhớ' },
                              { q: 3, label: 'Tạm nhớ' },
                              { q: 5, label: 'Đã thuộc' },
                            ].map((btn) => (
                              <button
                                key={btn.q}
                                type="button"
                                onClick={async () => {
                                  try {
                                    await api.post(`/api/analytics/sm2/${it.id}/review`, { quality: btn.q });
                                    toast.success(`Đã cập nhật lịch ôn "${it.concept}".`);
                                    loadData();
                                  } catch {
                                    toast.error('Chưa thể cập nhật trạng thái ôn tập.');
                                  }
                                }}
                                className="rounded border border-line px-2 py-0.5 text-[11px] text-ink-secondary hover:bg-surface-muted hover:text-ink"
                              >
                                {btn.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )
            );
          }
          if (wid === 'class_progress') {
            return (
              <div key={wid} className="grid gap-6 lg:grid-cols-[1fr_320px]">
                <div className="card p-5">
                  <h2 className="text-base font-semibold text-ink">Tiến bộ điểm số theo thời gian</h2>
                  {chartData.length > 0 ? (
                    <div className="mt-4 h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--color-border))" />
                          <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'rgb(var(--color-text-muted))' }} />
                          <YAxis domain={[0, 10]} tick={{ fontSize: 12, fill: 'rgb(var(--color-text-muted))' }} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'rgb(var(--color-surface))',
                              borderColor: 'rgb(var(--color-border))',
                              borderRadius: '0.75rem',
                              color: 'rgb(var(--color-text))',
                              fontSize: '12px',
                            }}
                          />
                          <Line
                            type="monotone"
                            dataKey="score"
                            name="Điểm"
                            stroke="rgb(var(--accent-600))"
                            strokeWidth={2.5}
                            dot={{ r: 4, fill: 'rgb(var(--accent-600))' }}
                            isAnimationActive={!settings.lowSpecMode}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="mt-4">
                      <EmptyState
                        icon={FileCheck2}
                        title="Chưa có dữ liệu điểm số"
                        description="Hoàn thành một đề thi có công bố điểm để biểu đồ tiến bộ tự động hiển thị."
                        action={
                          <Link to="/join" className="btn-accent text-xs">
                            Vào phòng thi ngay
                          </Link>
                        }
                      />
                    </div>
                  )}
                </div>

                <div className="card flex flex-col justify-between p-5">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                      <Users className="h-4 w-4 text-accent-600" />
                      Tham gia lớp học
                    </h2>
                    <p className="mt-1 text-xs text-ink-muted">Nhập mã mời do giáo viên cung cấp.</p>
                    <form onSubmit={handleJoinClass} className="mt-3 flex min-w-0 gap-2">
                      <input
                        className="input min-w-0 flex-1 font-mono uppercase tracking-wider"
                        placeholder="Nhập mã lớp..."
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      />
                      <button type="submit" disabled={joining} className="btn-accent shrink-0 px-3 text-xs">
                        <Plus className="h-4 w-4" />
                      </button>
                    </form>

                    <div className="mt-5 space-y-2">
                      <p className="text-xs font-medium text-ink-muted">Lớp của tôi ({classes.length})</p>
                      {classes.length === 0 ? (
                        <p className="text-xs text-ink-muted">Bạn chưa tham gia lớp học nào.</p>
                      ) : (
                        classes.map((cls) => (
                          <Link
                            key={cls.id}
                            to={`/classes/${cls.id}`}
                            className="flex items-center justify-between rounded-lg border border-line bg-surface-muted/40 px-3 py-2 text-xs hover:border-accent-500"
                          >
                            <span className="truncate font-medium text-ink">{cls.name}</span>
                            <span className="font-mono text-ink-muted">{cls.join_code}</span>
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          }
          return null;
        })}

        {/* My Self-Created Exams */}
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink">Đề thi tôi tự tạo ({myExams.length})</h2>
              <p className="text-xs text-ink-muted">Tạo đề tự luyện hoặc chia sẻ mã phòng cho nhóm bạn cùng ôn.</p>
            </div>
            <Link to="/exams/new" className="btn-accent min-h-[36px] text-xs">
              <FilePlus2 className="h-3.5 w-3.5" /> Tạo đề mới
            </Link>
          </div>
          {myExams.length === 0 ? (
            <EmptyState
              icon={FilePlus2}
              title="Bạn chưa tự tạo đề nào"
              description="Tạo nhanh bộ câu hỏi ôn tập cá nhân hoặc xuất từ sổ tay câu sai."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {myExams.map((ex) => (
                <div
                  key={ex.id}
                  className="flex flex-col justify-between rounded-xl border border-line bg-surface-muted/40 p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-sm font-semibold text-ink">{ex.title}</p>
                      <span className="shrink-0 rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink-secondary">
                        {ex.share_code}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      {ex.question_count ?? ex.questions?.length ?? 0} câu •{' '}
                      {ex.duration_minutes ? `${ex.duration_minutes} phút` : 'Không giới hạn'}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Link to={`/exam/${ex.share_code}`} className="btn-accent min-h-[32px] px-2.5 py-1 text-[11px]">
                      Làm bài
                    </Link>
                    <button
                      type="button"
                      onClick={() => setQrExam(ex)}
                      className="btn-secondary min-h-[32px] px-2 py-1 text-[11px]"
                      title="Chia sẻ mã & QR"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                    </button>
                    <Link
                      to={`/exams/${ex.id}/edit`}
                      className="btn-secondary min-h-[32px] px-2 py-1 text-[11px]"
                      title="Sửa đề"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      to={`/exams/${ex.id}/analytics`}
                      className="btn-secondary min-h-[32px] px-2 py-1 text-[11px]"
                      title="Phân tích kết quả"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => setDeleteExamTarget(ex)}
                      className="btn-secondary ml-auto min-h-[32px] px-2 py-1 text-[11px] text-status-danger"
                      title="Xóa đề"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Submissions & Saved Paths */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold text-ink">Lịch sử nộp bài gần đây</h2>
            {submissions.length === 0 ? (
              <EmptyState icon={FileCheck2} title="Chưa có bài nộp nào" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-ink-muted">
                      <th className="pb-2 font-medium">Đề thi</th>
                      <th className="pb-2 font-medium text-right">Điểm</th>
                      <th className="pb-2 font-medium text-right">Thời gian</th>
                      <th className="pb-2 font-medium text-right">Ngày nộp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {submissions.slice(0, 10).map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-3 font-medium text-ink">
                          {s.exam_title || s.share_code || 'Bài thi'}
                        </td>
                        <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-accent-600">
                          {s.score !== null ? formatScore(s.score) : 'Ẩn'}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-ink-muted">
                          {formatDurationSeconds(s.time_spent_seconds || 0)}
                        </td>
                        <td className="py-2.5 text-right text-ink-muted">
                          {formatDateTime(s.submitted_at || s.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">Lộ trình học thích ứng</h2>
              <Link to="/learn" className="text-xs font-medium text-accent-600 hover:underline">
                Xem tất cả
              </Link>
            </div>
            {paths.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title="Chưa có lộ trình học"
                description="Tạo lộ trình cá nhân hóa đầu tiên để theo dõi tiến độ từng chuyên đề."
                action={
                  <Link to="/learn" className="btn-accent text-xs">
                    Tạo lộ trình ngay
                  </Link>
                }
              />
            ) : (
              <div className="space-y-2.5">
                {paths.slice(0, 6).map((p) => {
                  const total = p.modules?.length || 0;
                  const done = p.modules?.filter((m) => m.completed || m.status === 'completed').length || 0;
                  const pct = total > 0 ? Math.round((done / total) * 100) : p.progress_percent || 0;
                  return (
                    <Link
                      key={p.id}
                      to={`/learn/${p.id}`}
                      className="flex items-center justify-between rounded-xl border border-line p-3.5 transition-colors hover:border-accent-500"
                    >
                      <div className="min-w-0 pr-3">
                        <p className="truncate text-sm font-medium text-ink">{p.topic}</p>
                        <p className="text-xs text-ink-muted">
                          {done}/{total} bài • {pct}%
                        </p>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-ink-muted" />
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <QrModal
        open={!!qrExam}
        title={qrExam?.title || ''}
        shareCode={qrExam?.share_code || ''}
        url={qrExam ? `${window.location.origin}/exam/${qrExam.share_code}` : ''}
        onClose={() => setQrExam(null)}
      />

      <ConfirmModal
        open={!!deleteExamTarget}
        title="Xóa đề thi tự tạo?"
        description={`Bạn có chắc muốn xóa đề "${deleteExamTarget?.title}"? Lịch sử bài nộp của đề này cũng sẽ bị xóa.`}
        confirmLabel="Xóa đề"
        destructive
        onClose={() => setDeleteExamTarget(null)}
        onConfirm={handleDeleteMyExam}
      />
    </Layout>
  );
}
