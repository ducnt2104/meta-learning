import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  BookX,
  Database,
  Edit3,
  FileCheck2,
  FilePlus2,
  KeyRound,
  Plus,
  QrCode,
  Sparkles,
  Trash2,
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
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { formatDateShort, formatDateTime, formatDurationSeconds, formatScore } from '@/lib/format';
import type { ClassItem, Exam, LearningPath, SubmissionResult } from '@/types';

export function StudentDashboardPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [submissions, setSubmissions] = useState<SubmissionResult[]>([]);
  const [paths, setPaths] = useState<LearningPath[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [myExams, setMyExams] = useState<Exam[]>([]);
  const [overview, setOverview] = useState<{
    focus: { total_sessions: number; total_effective_seconds: number; avg_purity_percent: number; streak_days: number };
    mastery_by_subject: Array<{ subject: string; avg_score: number; attempts: number }>;
    upcoming_deadlines: Array<{ assignment_id: string; class_id: string; class_name: string; title: string; kind: string; due_at: string; exam_share_code?: string | null }>;
    sm2_due_items: Array<{ id: string; topic: string; concept: string; interval_days: number; ease_factor: number }>;
  } | null>(null);
  const [qrExam, setQrExam] = useState<Exam | null>(null);
  const [deleteExamTarget, setDeleteExamTarget] = useState<Exam | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [subRes, pathRes, clsRes, exRes, ovRes] = await Promise.allSettled([
        api.get<SubmissionResult[] | { submissions?: SubmissionResult[] }>('/api/submissions/mine'),
        api.get<LearningPath[] | { paths?: LearningPath[] }>('/api/learning/paths'),
        api.get<ClassItem[] | { classes?: ClassItem[] }>('/api/classes'),
        api.get<Exam[] | { exams?: Exam[] }>('/api/exams'),
        api.get<NonNullable<typeof overview>>('/api/analytics/overview'),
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
        const val = exRes.value;
        setMyExams(Array.isArray(val) ? val : val?.exams || []);
      }
      if (ovRes.status === 'fulfilled' && ovRes.value) {
        setOverview(ovRes.value);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const handleDeleteMyExam = async () => {
    if (!deleteExamTarget) return;
    try {
      await api.delete(`/api/exams/${deleteExamTarget.id}`);
      setMyExams((prev) => prev.filter((e) => e.id !== deleteExamTarget.id));
      toast.success('Đã xóa đề thi');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xóa đề thi');
    } finally {
      setDeleteExamTarget(null);
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleJoinClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) return;
    setJoining(true);
    try {
      await api.post('/api/classes/join', { join_code: cleaned });
      toast.success(`Đã tham gia lớp học với mã ${cleaned}!`);
      setJoinCode('');
      loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Mã lớp không hợp lệ');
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
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Xin chào, {user?.full_name || user?.username}
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Theo dõi điểm số, lớp học đã tham gia và các lộ trình học thích ứng AI.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/mistakes" className="btn-secondary text-xs">
              <BookX className="h-3.5 w-3.5" /> Sổ tay câu sai
            </Link>
            <Link to="/banks" className="btn-secondary text-xs">
              <Database className="h-3.5 w-3.5" /> Ngân hàng & Ma trận
            </Link>
            <Link to="/exams/new" className="btn-secondary text-xs">
              <FilePlus2 className="h-3.5 w-3.5" /> Tạo đề mới
            </Link>
            <Link to="/join" className="btn-secondary text-xs">
              <KeyRound className="h-3.5 w-3.5" /> Nhập mã thi
            </Link>
            <Link to="/learn" className="btn-accent text-xs">
              <Sparkles className="h-3.5 w-3.5" /> Học chủ đề mới
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card p-5">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Giờ tập trung thực</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {overview ? `${(overview.focus.total_effective_seconds / 3600).toFixed(1)}h` : '0.0h'}
            </p>
            <p className="text-[11px] text-zinc-400">
              Purity {overview?.focus.avg_purity_percent ?? 0}% • Streak {overview?.focus.streak_days ?? 0} ngày
            </p>
          </div>
          <div className="card p-5">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Điểm trung bình</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-accent-600 dark:text-accent-400">
              {avgScore !== null ? formatScore(avgScore) : '—'}
            </p>
            <p className="text-[11px] text-zinc-400">{submissions.length} bài thi đã nộp</p>
          </div>
          <div className="card p-5">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Lộ trình AI đã lưu</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{paths.length}</p>
          </div>
          <div className="card p-5">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Lớp học đang tham gia</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{classes.length}</p>
            <Link to="/classes" className="text-[11px] font-medium text-accent-600 hover:underline dark:text-accent-400">
              Mở Lớp học LMS →
            </Link>
          </div>
        </div>

        {/* Real Deadlines, Mastery & SM-2 Spaced Repetition */}
        {overview && (overview.upcoming_deadlines.length > 0 || overview.sm2_due_items.length > 0 || overview.mastery_by_subject.length > 0) && (
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="card p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Hạn nộp sắp tới ({overview.upcoming_deadlines.length})</h3>
              {overview.upcoming_deadlines.length === 0 ? (
                <p className="text-xs text-zinc-500">Không có bài tập trễ hay sắp đến hạn.</p>
              ) : (
                overview.upcoming_deadlines.slice(0, 5).map((d) => (
                  <Link key={d.assignment_id} to={d.exam_share_code ? `/exam/${d.exam_share_code}` : `/classes/${d.class_id}`} className="block rounded-lg border border-zinc-200 p-2.5 text-xs hover:border-accent-400 dark:border-zinc-800">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">{d.title}</p>
                    <p className="text-[11px] text-zinc-500">{d.class_name} • Hạn: {formatDateTime(d.due_at)}</p>
                  </Link>
                ))
              )}
            </div>

            <div className="card p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Năng lực theo môn (thật)</h3>
              {overview.mastery_by_subject.length === 0 ? (
                <p className="text-xs text-zinc-500">Làm thêm bài thi để hiển thị biểu đồ năng lực.</p>
              ) : (
                overview.mastery_by_subject.map((m) => (
                  <div key={m.subject} className="space-y-1 text-xs">
                    <div className="flex justify-between"><span>{m.subject}</span><span className="font-mono font-semibold">{m.avg_score}/10 ({m.attempts} bài)</span></div>
                    <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800">
                      <div className="h-1.5 rounded-full bg-accent-600" style={{ width: `${Math.min(100, m.avg_score * 10)}%` }} />
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="card p-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Ôn tập ngắt quãng SM-2 ({overview.sm2_due_items.length})</h3>
              {overview.sm2_due_items.length === 0 ? (
                <p className="text-xs text-zinc-500">Chưa có thẻ kiến thức nào đến hạn ôn.</p>
              ) : (
                overview.sm2_due_items.slice(0, 4).map((it) => (
                  <div key={it.id} className="rounded-lg border border-zinc-200 p-2.5 text-xs space-y-1.5 dark:border-zinc-800">
                    <p className="font-semibold">{it.concept} <span className="font-normal text-zinc-400">({it.topic})</span></p>
                    <div className="flex gap-1">
                      {[1, 3, 5].map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={async () => {
                            await api.post(`/api/analytics/sm2/${it.id}/review`, { quality: q });
                            toast.success(`Đã cập nhật lịch ôn SM-2 cho "${it.concept}"!`);
                            loadData();
                          }}
                          className="rounded border border-zinc-300 px-2 py-0.5 text-[10px] hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                        >
                          {q === 1 ? 'Quên' : q === 3 ? 'Tạm nhớ' : 'Rất thuộc'}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Progress Chart & Join Class */}
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="card p-5">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Tiến bộ điểm số theo thời gian</h2>
            {chartData.length > 0 ? (
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#71717a' }} />
                    <YAxis domain={[0, 10]} tick={{ fontSize: 12, fill: '#71717a' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#18181b',
                        borderColor: '#27272a',
                        borderRadius: '0.75rem',
                        color: '#fafafa',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="score"
                      name="Điểm"
                      stroke="#2d84f5"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#2d84f5' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="mt-4">
                <EmptyState
                  icon={FileCheck2}
                  title="Chưa có dữ liệu điểm số"
                  description="Hoàn thành một đề thi có công bố điểm để biểu đồ tiến bộ được vẽ tự động."
                />
              </div>
            )}
          </div>

          <div className="card flex flex-col justify-between p-5">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                <Users className="h-4 w-4 text-accent-600 dark:text-accent-400" />
                Tham gia lớp học
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Nhập mã lớp (6 ký tự) do giáo viên cung cấp.
              </p>
              <form onSubmit={handleJoinClass} className="mt-3 flex gap-2">
                <input
                  className="input font-mono uppercase tracking-wider"
                  placeholder="CLS123"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                />
                <button type="submit" disabled={joining} className="btn-primary shrink-0 px-3 text-xs">
                  <Plus className="h-4 w-4" />
                </button>
              </form>

              <div className="mt-5 space-y-2">
                <p className="text-xs font-medium text-zinc-500">Lớp của tôi ({classes.length})</p>
                {classes.length === 0 ? (
                  <p className="text-xs italic text-zinc-400">Bạn chưa tham gia lớp học nào.</p>
                ) : (
                  classes.map((cls) => (
                    <div
                      key={cls.id}
                      className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <span className="truncate font-medium">{cls.name}</span>
                      <span className="font-mono text-zinc-500">{cls.join_code}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* My Created Exams (Student Self-Creation) */}
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Đề thi tôi tự tạo ({myExams.length})
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Tự tạo đề luyện tập riêng tư hoặc chia sẻ mã phòng cho bạn bè thi đua kèm bảng xếp hạng.
              </p>
            </div>
            <Link to="/exams/new" className="btn-primary text-xs">
              <FilePlus2 className="h-3.5 w-3.5" /> Tạo đề mới
            </Link>
          </div>
          {myExams.length === 0 ? (
            <EmptyState
              icon={FilePlus2}
              title="Bạn chưa tự tạo đề nào"
              description="Nhấn “Tạo đề mới” hoặc mở “Sổ tay câu sai” để tạo nhanh đề ôn tập cá nhân."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {myExams.map((ex) => (
                <div
                  key={ex.id}
                  className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-950/50"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {ex.title}
                      </p>
                      <span className="shrink-0 rounded bg-zinc-200/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                        {ex.share_code}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">
                      {(ex.question_count ?? ex.questions?.length ?? 0)} câu • {ex.duration_minutes} phút •{' '}
                      {ex.exam_mode === 'PRACTICE' ? 'Luyện tập' : 'Phòng thi'}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Link to={`/exam/${ex.share_code}`} className="btn-accent px-2.5 py-1 text-[11px]">
                      Làm bài
                    </Link>
                    <button
                      type="button"
                      onClick={() => setQrExam(ex)}
                      className="btn-secondary px-2 py-1 text-[11px]"
                      title="Chia sẻ mã & QR"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                    </button>
                    <Link
                      to={`/exams/${ex.id}/edit`}
                      className="btn-secondary px-2 py-1 text-[11px]"
                      title="Sửa đề"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      to={`/exams/${ex.id}/analytics`}
                      className="btn-secondary px-2 py-1 text-[11px]"
                      title="Phân tích & BXH"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => setDeleteExamTarget(ex)}
                      className="btn-secondary ml-auto px-2 py-1 text-[11px] text-rose-600 hover:text-rose-700 dark:text-rose-400"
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
            <h2 className="mb-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">Lịch sử nộp bài gần đây</h2>
            {submissions.length === 0 ? (
              <EmptyState icon={FileCheck2} title="Chưa có bài nộp nào" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800">
                      <th className="pb-2 font-medium">Đề thi</th>
                      <th className="pb-2 font-medium text-right">Điểm</th>
                      <th className="pb-2 font-medium text-right">Thời gian</th>
                      <th className="pb-2 font-medium text-right">Ngày nộp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                    {submissions.slice(0, 10).map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-3 font-medium text-zinc-900 dark:text-zinc-100">
                          {s.exam_title || s.share_code || 'Bài thi'}
                        </td>
                        <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-accent-600 dark:text-accent-400">
                          {s.score !== null ? formatScore(s.score) : 'Ẩn'}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-zinc-500">
                          {formatDurationSeconds(s.time_spent_seconds || 0)}
                        </td>
                        <td className="py-2.5 text-right text-zinc-500">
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
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Lộ trình học thích ứng</h2>
              <Link to="/learn" className="text-xs font-medium text-accent-600 hover:underline dark:text-accent-400">
                Xem tất cả
              </Link>
            </div>
            {paths.length === 0 ? (
              <EmptyState icon={BookOpen} title="Chưa có lộ trình học" />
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
                      className="flex items-center justify-between rounded-xl border border-zinc-200 p-3.5 transition-colors hover:border-accent-400 dark:border-zinc-800 dark:hover:border-accent-700"
                    >
                      <div className="min-w-0 pr-3">
                        <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{p.topic}</p>
                        <p className="text-xs text-zinc-500">
                          {done}/{total} module • {pct}%
                        </p>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-zinc-400" />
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
        description={`Bạn có chắc chắn muốn xóa đề "${deleteExamTarget?.title}"? Toàn bộ lịch sử bài nộp của đề này cũng sẽ bị xóa.`}
        confirmLabel="Xóa đề"
        destructive
        onClose={() => setDeleteExamTarget(null)}
        onConfirm={handleDeleteMyExam}
      />
    </Layout>
  );
}
