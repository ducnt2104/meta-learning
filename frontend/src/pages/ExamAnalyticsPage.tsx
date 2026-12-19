import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  Download,
  FileSpreadsheet,
  PenSquare,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { LeaderboardPanel } from '@/components/LeaderboardPanel';
import { SkeletonDashboard } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { exportAnalyticsToCsv, exportAnalyticsToXlsx, triggerDownload } from '@/lib/export';
import { formatDateTime, formatScore, optionLetter } from '@/lib/format';
import type { ExamAnalytics } from '@/types';
import { formatCenti } from '@/types/v2';

export function ExamAnalyticsPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<ExamAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [overrideScore, setOverrideScore] = useState<Record<string, string>>({});
  const [overrideComment, setOverrideComment] = useState<Record<string, string>>({});
  const [savingOverride, setSavingOverride] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await api.get<ExamAnalytics>(`/api/exams/${id}/analytics`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu phân tích.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleServerCsv = async () => {
    try {
      const blob = await api.downloadBlob(`/api/exams/${id}/export-csv`);
      triggerDownload(blob, `ket-qua-${data?.share_code || id}.csv`);
      toast.success('Đã tải CSV từ máy chủ!');
    } catch {
      if (data) {
        exportAnalyticsToCsv(data, `ket-qua-${data.share_code || id}`);
        toast.info('Đã xuất CSV an toàn trực tiếp trên trình duyệt.');
      }
    }
  };

  const handleOverride = async (submissionId: string, questionId: string, maxCenti: number) => {
    const key = `${submissionId}:${questionId}`;
    const raw = overrideScore[key];
    const scoreNum = Number(raw);
    if (Number.isNaN(scoreNum) || scoreNum < 0 || scoreNum > maxCenti / 100) {
      toast.warning(`Nhập điểm hợp lệ trong khoảng 0 đến ${maxCenti / 100}.`);
      return;
    }
    setSavingOverride(key);
    try {
      await api.post(`/api/submissions/${submissionId}/questions/${questionId}/override`, {
        manual_override_score: scoreNum,
        teacher_comment: overrideComment[key] || '',
      });
      toast.success('Đã ghi đè điểm tự luận & cập nhật bảng xếp hạng!');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không ghi đè được điểm.');
    } finally {
      setSavingOverride(null);
    }
  };

  const backPath = user?.role === 'STUDENT' ? '/dashboard' : '/teacher';

  if (loading) {
    return (
      <Layout>
        <SkeletonDashboard />
      </Layout>
    );
  }

  if (error || !data) {
    return (
      <Layout>
        <EmptyState
          icon={BarChart3}
          title="Chưa thể hiển thị phân tích"
          description={error || 'Không tìm thấy đề thi.'}
          action={
            <Link to={backPath} className="btn-primary">
              <ArrowLeft className="h-4 w-4" /> Quay lại
            </Link>
          }
        />
      </Layout>
    );
  }

  const itemChartData = (data.item_analysis || []).map((item, idx) => ({
    label: `C${idx + 1}`,
    rate: Math.round((item.correct_rate || 0) * 100),
    content: item.content,
  }));

  const radarData = (
    data.topic_breakdown && data.topic_breakdown.length > 0
      ? data.topic_breakdown
      : data.cognitive_breakdown || []
  ).map((b) => ({
    subject: b.label,
    score: b.percent,
  }));

  const essaySubmissions = (data.submissions || []).flatMap((sub) =>
    (sub.question_results || [])
      .filter((qr) => qr.question_type === 'ESSAY')
      .map((qr) => ({ sub, qr }))
  );

  const hardest = [...(data.item_analysis || [])]
    .map((item, idx) => ({ ...item, order: idx + 1 }))
    .sort((a, b) => a.correct_rate - b.correct_rate)
    .slice(0, 5);

  return (
    <Layout>
      <div className="space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link to={backPath} className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400">
              <ArrowLeft className="h-3.5 w-3.5" /> Quay lại
            </Link>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Phân tích khảo thí: {data.title || data.exam_title || 'Đề thi'}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handleServerCsv} className="btn-secondary text-xs">
              <Download className="h-3.5 w-3.5" /> Xuất CSV
            </button>
            <button
              type="button"
              onClick={() => exportAnalyticsToXlsx(data, `bao-cao-${data.share_code || id}`)}
              className="btn-primary text-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Xuất Excel (.xlsx)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {[
            { label: 'Tổng bài nộp', value: data.total_submissions },
            { label: 'Điểm TB', value: formatScore(data.mean) },
            { label: 'Trung vị', value: formatScore(data.median) },
            { label: 'Cao nhất', value: formatScore(data.max) },
            { label: 'Thấp nhất', value: formatScore(data.min) },
          ].map((k) => (
            <div key={k.label} className="card p-4">
              <p className="text-xs text-zinc-500">{k.label}</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{k.value}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold">Phổ điểm (Histogram)</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.histogram || []} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                  <XAxis dataKey="range" tick={{ fontSize: 12, fill: '#71717a' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#71717a' }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Số thí sinh" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold">Tỉ lệ làm đúng từng câu (Item Analysis)</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={itemChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#71717a' }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#71717a' }} />
                  <Tooltip />
                  <Bar dataKey="rate" name="Tỉ lệ đúng (%)" radius={[4, 4, 0, 0]}>
                    {itemChartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.rate < 40 ? '#e11d48' : entry.rate < 70 ? '#d97706' : '#059669'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {radarData.length >= 3 && (
          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold">Radar năng lực theo Chủ đề & Mức độ nhận thức (%)</h2>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData}>
                  <PolarGrid />
                  <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: '#71717a' }} />
                  <Radar name="Tỷ lệ đạt (%)" dataKey="score" stroke="#4f46e5" fill="#4f46e5" fillOpacity={0.35} />
                  <Tooltip />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {data.share_code && (
          <LeaderboardPanel shareCode={data.share_code} initialMode={data.leaderboard_mode || 'BEST_ATTEMPT'} />
        )}

        {essaySubmissions.length > 0 && (
          <div className="card space-y-4 p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <PenSquare className="h-4 w-4 text-accent-600" />
              Chấm & Ghi đè điểm Tự luận ({essaySubmissions.length} bài)
            </h2>
            <div className="space-y-4">
              {essaySubmissions.map(({ sub, qr }) => {
                const key = `${sub.id}:${qr.question_id}`;
                const g = qr.essay_grading;
                const maxCenti = qr.max_points_centi || 200;
                return (
                  <div key={key} className="space-y-2 rounded-xl border border-zinc-200 p-4 text-xs dark:border-zinc-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>
                        {sub.student_name} {sub.class_name ? `(${sub.class_name})` : ''}
                      </strong>
                      <span className={g?.status === 'GRADED' ? 'badge-success' : 'badge-warning'}>
                        {g?.status || 'PENDING'} · {g?.graded_by || 'AUTO'} · {formatCenti(qr.awarded_points_centi)}/{formatCenti(maxCenti)}đ
                      </span>
                    </div>
                    <p className="text-zinc-700 dark:text-zinc-300">{qr.essay_text || '(Bài làm bằng ảnh)'}</p>
                    {qr.essay_media_ids && qr.essay_media_ids.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {qr.essay_media_ids.map((mid) => (
                          <a key={mid} href={`/api/media/${mid}`} target="_blank" rel="noreferrer">
                            <img src={`/api/media/${mid}`} alt="Ảnh bài làm" className="h-24 rounded border object-cover" />
                          </a>
                        ))}
                      </div>
                    )}
                    {g?.notice && <p className="text-amber-700 dark:text-amber-300">{g.notice}</p>}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        max={maxCenti / 100}
                        className="input w-24 py-1 font-mono text-xs"
                        placeholder={`0–${maxCenti / 100}`}
                        value={overrideScore[key] ?? ''}
                        onChange={(e) => setOverrideScore((p) => ({ ...p, [key]: e.target.value }))}
                      />
                      <input
                        className="input min-w-[180px] flex-1 py-1 text-xs"
                        placeholder="Nhận xét giáo viên..."
                        value={overrideComment[key] ?? g?.teacher_comment ?? ''}
                        onChange={(e) => setOverrideComment((p) => ({ ...p, [key]: e.target.value }))}
                      />
                      <button
                        type="button"
                        onClick={() => handleOverride(sub.id, qr.question_id, maxCenti)}
                        disabled={savingOverride === key}
                        className="btn-accent py-1 text-xs"
                      >
                        {savingOverride === key ? 'Đang lưu...' : 'Ghi đè điểm'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {data.cheat_logs && data.cheat_logs.length > 0 && (
          <div className="card space-y-3 p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <ShieldAlert className="h-4 w-4 text-amber-500" />
              Nhật ký vi phạm phòng thi ({data.cheat_logs.length})
            </h2>
            <div className="max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800">
                    <th className="pb-2">Thí sinh</th>
                    <th className="pb-2">Sự kiện</th>
                    <th className="pb-2">Chi tiết</th>
                    <th className="pb-2 text-right">Thời điểm</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {data.cheat_logs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 font-medium">{log.student_name}</td>
                      <td className="py-2 font-mono text-amber-700 dark:text-amber-300">{log.event_type}</td>
                      <td className="py-2 text-zinc-500">{log.detail}</td>
                      <td className="py-2 text-right font-mono text-zinc-500">{formatDateTime(log.timestamp_iso)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {hardest.length > 0 && (
          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold">Top câu hỏi học sinh hay sai nhất</h2>
            <div className="space-y-3">
              {hardest.map((item) => (
                <div key={item.question_id} className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="badge-neutral font-mono">Câu {item.order}</span>
                    <div className="flex items-center gap-2 text-xs">
                      <span className={item.correct_rate < 0.4 ? 'badge-danger' : 'badge-warning'}>
                        Đúng {Math.round(item.correct_rate * 100)}% ({item.correct_count}/{item.attempt_count})
                      </span>
                      {item.most_common_wrong_index !== null && (
                        <span className="badge-neutral">
                          Sai phổ biến: <strong>{optionLetter(item.most_common_wrong_index)}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                  <MathText text={item.content} block className="text-sm text-zinc-800 dark:text-zinc-200" />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
