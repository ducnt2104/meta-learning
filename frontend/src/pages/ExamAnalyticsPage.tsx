import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Medal,
  ShieldAlert,
  BarChart3,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { EmptyState, LoadingSpinner } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { exportAnalyticsToCsv, exportAnalyticsToXlsx, triggerDownload } from '@/lib/export';
import { formatDurationSeconds, formatScore, optionLetter } from '@/lib/format';
import type { ExamAnalytics } from '@/types';

export function ExamAnalyticsPage() {
  const { id = '' } = useParams<{ id: string }>();
  const toast = useToast();
  const [data, setData] = useState<ExamAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const res = await api.get<ExamAnalytics>(`/api/exams/${id}/analytics`);
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Không tải được dữ liệu phân tích.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  const handleServerCsv = async () => {
    try {
      const blob = await api.downloadBlob(`/api/exams/${id}/export-csv`);
      triggerDownload(blob, `ket-qua-${id}.csv`);
      toast.success('Đã tải CSV từ máy chủ!');
    } catch {
      if (data) {
        exportAnalyticsToCsv(data, `ket-qua-${id}`);
        toast.info('Đã xuất CSV an toàn trực tiếp trên trình duyệt.');
      }
    }
  };

  if (loading) {
    return (
      <Layout>
        <LoadingSpinner label="Đang tổng hợp phổ điểm và phân tích câu hỏi..." />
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
            <Link to="/teacher" className="btn-primary">
              <ArrowLeft className="h-4 w-4" /> Về trang giáo viên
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

  const hardest = [...(data.item_analysis || [])]
    .map((item, idx) => ({ ...item, order: idx + 1 }))
    .sort((a, b) => a.correct_rate - b.correct_rate)
    .slice(0, 5);

  return (
    <Layout>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link to="/teacher" className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400">
              <ArrowLeft className="h-3.5 w-3.5" /> Danh sách đề thi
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
              onClick={() => exportAnalyticsToXlsx(data, `bao-cao-${id}`)}
              className="btn-primary text-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Xuất Excel (.xlsx)
            </button>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-5">
          {[
            { label: 'Tổng bài nộp', value: data.total_submissions },
            { label: 'Điểm trung bình', value: formatScore(data.mean) },
            { label: 'Trung vị (Median)', value: formatScore(data.median) },
            { label: 'Cao nhất', value: formatScore(data.max) },
            { label: 'Thấp nhất', value: formatScore(data.min) },
          ].map((k) => (
            <div key={k.label} className="card p-4">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{k.label}</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                {k.value}
              </p>
            </div>
          ))}
        </div>

        {/* Charts */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">Phổ điểm (Histogram)</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.histogram || []} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                  <XAxis dataKey="range" tick={{ fontSize: 12, fill: '#71717a' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#71717a' }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '0.75rem', color: '#fafafa', fontSize: '12px' }}
                  />
                  <Bar dataKey="count" name="Số thí sinh" fill="#2d84f5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Tỉ lệ làm đúng từng câu (Item Analysis)
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={itemChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#71717a' }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#71717a' }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '0.75rem', color: '#fafafa', fontSize: '12px' }}
                  />
                  <Bar dataKey="rate" name="Tỉ lệ đúng (%)" radius={[4, 4, 0, 0]}>
                    {itemChartData.map((entry, idx) => (
                      <Cell
                        key={idx}
                        fill={entry.rate < 40 ? '#e11d48' : entry.rate < 70 ? '#d97706' : '#059669'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Leaderboard */}
        <div className="card p-5">
          <h2 className="mb-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">Bảng xếp hạng</h2>
          {(data.leaderboard || []).length === 0 ? (
            <EmptyState icon={Medal} title="Chưa có bài nộp nào cho đề này" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-xs text-zinc-500 dark:border-zinc-800">
                    <th className="pb-2.5 pr-3">Hạng</th>
                    <th className="pb-2.5 pr-3">Họ tên</th>
                    <th className="pb-2.5 pr-3">Lớp</th>
                    <th className="pb-2.5 pr-3 text-right">Điểm</th>
                    <th className="pb-2.5 pr-3 text-right">Thời gian</th>
                    <th className="pb-2.5 text-right">Chuyển tab</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {data.leaderboard.map((row) => (
                    <tr key={row.submission_id}>
                      <td className="py-2.5 pr-3 font-mono font-semibold">
                        {row.rank <= 3 ? (
                          <span
                            className={`inline-flex items-center gap-1 ${
                              row.rank === 1
                                ? 'text-amber-500'
                                : row.rank === 2
                                ? 'text-zinc-400'
                                : 'text-orange-600'
                            }`}
                          >
                            <Medal className="h-4 w-4" /> #{row.rank}
                          </span>
                        ) : (
                          `#${row.rank}`
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-zinc-900 dark:text-zinc-100">{row.name}</td>
                      <td className="py-2.5 pr-3 text-xs text-zinc-500">{row.class_name || '—'}</td>
                      <td className="py-2.5 pr-3 text-right font-mono font-semibold tabular-nums text-accent-600 dark:text-accent-400">
                        {formatScore(row.score)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono text-xs tabular-nums text-zinc-500">
                        {formatDurationSeconds(row.time_spent_seconds || 0)}
                      </td>
                      <td className="py-2.5 text-right">
                        {row.tab_switch_count > 0 ? (
                          <span className="badge-warning font-mono">
                            <ShieldAlert className="h-3 w-3" /> {row.tab_switch_count}
                          </span>
                        ) : (
                          <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Hardest Questions */}
        {hardest.length > 0 && (
          <div className="card p-5">
            <h2 className="mb-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Top câu hỏi học sinh hay sai nhất
            </h2>
            <div className="space-y-3">
              {hardest.map((item) => (
                <div
                  key={item.question_id}
                  className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800"
                >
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
                  {item.option_counts && item.option_counts.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] font-mono text-zinc-500">
                      {item.option_counts.map((cnt, oi) => (
                        <span key={oi} className="rounded bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
                          {optionLetter(oi)}: {cnt}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
