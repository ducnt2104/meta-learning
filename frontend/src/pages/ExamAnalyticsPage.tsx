import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Filter,
  Loader2,
  PenSquare,
  Printer,
  Radio,
  RefreshCw,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Users,
  Wifi,
  WifiOff,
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
import { PaginationBar } from '@/components/PaginationBar';
import { ExamVariantExportModal } from '@/components/exams/ExamVariantExportModal';
import { SkeletonDashboard } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  api,
  buildProctorWsUrl,
  createRemedialExamFromAnalytics,
  exportExamPrint,
  getExamProctorLogs,
  toFriendlyErrorMessage,
} from '@/lib/api';
import { formatProctorEventLabel } from '@/lib/diagnosticGap';
import { exportAnalyticsToCsv, exportAnalyticsToXlsx, triggerDownload } from '@/lib/export';
import { formatDateTime, formatScore, optionLetter } from '@/lib/format';
import type { ExamAnalytics, ProctorEvent, ProctorLogsResponse, ProctorParticipant } from '@/types';
import { formatCenti } from '@/types/v2';

type AnalyticsTab = 'overview' | 'proctor_logs' | 'live_proctor';

export function ExamAnalyticsPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('overview');
  const [data, setData] = useState<ExamAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [overrideScore, setOverrideScore] = useState<Record<string, string>>({});
  const [overrideComment, setOverrideComment] = useState<Record<string, string>>({});
  const [savingOverride, setSavingOverride] = useState<string | null>(null);
  const [exportingPrint, setExportingPrint] = useState(false);
  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [creatingRemedial, setCreatingRemedial] = useState(false);

  // Proctoring Lite & Teacher Log Timeline state
  const [proctorLogs, setProctorLogs] = useState<ProctorLogsResponse | null>(null);
  const [loadingProctorLogs, setLoadingProctorLogs] = useState(false);
  const [proctorLogsError, setProctorLogsError] = useState('');
  const [proctorPage, setProctorPage] = useState(1);
  const [proctorLimit, setProctorLimit] = useState(20);
  const [selectedStudentId, setSelectedStudentId] = useState('');

  // Live Proctor WebSocket state
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [participants, setParticipants] = useState<ProctorParticipant[]>([]);
  const [liveEvents, setLiveEvents] = useState<
    Array<{ id: string; text: string; severity: 'info' | 'warn' | 'success'; at: string }>
  >([]);
  const wsRef = useRef<WebSocket | null>(null);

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

  const loadProctorLogs = useCallback(async () => {
    if (!id) return;
    setLoadingProctorLogs(true);
    setProctorLogsError('');
    try {
      const res = await getExamProctorLogs(id, {
        page: proctorPage,
        limit: proctorLimit,
        studentId: selectedStudentId || undefined,
      });
      setProctorLogs(res);
    } catch (err) {
      setProctorLogsError(
        toFriendlyErrorMessage(err, 'Không tải được nhật ký giám sát phòng thi.')
      );
    } finally {
      setLoadingProctorLogs(false);
    }
  }, [id, proctorPage, proctorLimit, selectedStudentId]);

  useEffect(() => {
    if (activeTab === 'proctor_logs') {
      void loadProctorLogs();
    }
  }, [activeTab, loadProctorLogs]);

  const handleCreateTeacherRemedial = async () => {
    if (!id || creatingRemedial) return;
    setCreatingRemedial(true);
    try {
      const res = await createRemedialExamFromAnalytics(id, 15);
      toast.success(
        `Đã tạo đề ôn tập "${res.title}" gồm ${res.question_count} câu học sinh hay sai nhất!`
      );
      navigate(res.edit_url || `/exams/${encodeURIComponent(res.exam_id)}/edit`);
    } catch (err) {
      toast.error(
        toFriendlyErrorMessage(err, 'Không thể tạo đề ôn lại câu hay sai lúc này.')
      );
    } finally {
      setCreatingRemedial(false);
    }
  };

  const handleExportExcel = async () => {
    if (!data) return;
    try {
      await exportAnalyticsToXlsx(data, `bao-cao-${data.share_code || id}`);
      toast.success('Đã xuất báo cáo Excel 3 bảng thống kê và phổ điểm!');
    } catch (err) {
      toast.error(toFriendlyErrorMessage(err, 'Không thể xuất tệp Excel lúc này.'));
    }
  };

  // Connect to Live Proctor WebSocket when Live Proctor tab is open
  const connectProctorWs = useCallback(() => {
    if (!id) return;
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setWsStatus('connecting');
    try {
      const ws = new WebSocket(buildProctorWsUrl(id, { role: 'teacher' }));
      wsRef.current = ws;

      ws.onopen = () => {
        setWsStatus('connected');
      };
      ws.onclose = () => {
        setWsStatus('disconnected');
      };
      ws.onerror = () => {
        setWsStatus('disconnected');
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ProctorEvent & {
            answered_count?: number;
            total_questions?: number;
            violation_count?: number;
            class_name?: string;
            status?: string;
          };
          const nowStr = new Date().toLocaleTimeString('vi-VN');
          const evType = String(msg.event_type || msg.type || '').toLowerCase();

          if (evType === 'snapshot' && Array.isArray(msg.participants)) {
            setParticipants(msg.participants);
            return;
          }

          const incomingPart = msg.participant || null;
          const targetAttemptId = incomingPart?.attempt_id || msg.attempt_id || '';

          if (targetAttemptId) {
            setParticipants((prev) => {
              const existingIdx = prev.findIndex((p) => p.attempt_id === targetAttemptId);
              const existing = existingIdx >= 0 ? prev[existingIdx] : null;
              const rawStatus = String(incomingPart?.status || msg.status || '').toLowerCase();
              const nextStatus =
                rawStatus ||
                (evType === 'submitted' || evType === 'submit'
                  ? 'submitted'
                  : evType === 'disconnected' || evType === 'leave'
                  ? 'disconnected'
                  : evType === 'away'
                  ? 'away'
                  : 'online');
              const updated: ProctorParticipant = {
                attempt_id: targetAttemptId,
                exam_id: incomingPart?.exam_id || msg.exam_id || existing?.exam_id,
                student_id: incomingPart?.student_id ?? existing?.student_id,
                student_name:
                  incomingPart?.student_name || msg.student_name || existing?.student_name || 'Thí sinh',
                class_name: incomingPart?.class_name || msg.class_name || existing?.class_name,
                status: nextStatus,
                answered_count:
                  incomingPart?.answered_count ?? msg.answered_count ?? existing?.answered_count ?? 0,
                total_questions:
                  incomingPart?.total_questions ?? msg.total_questions ?? existing?.total_questions ?? 0,
                violation_count:
                  incomingPart?.violation_count ??
                  msg.violation_count ??
                  (evType === 'violation'
                    ? (existing?.violation_count || 0) + 1
                    : existing?.violation_count || 0),
                last_event: incomingPart?.last_event || msg.detail || evType,
                joined_at_ms: incomingPart?.joined_at_ms ?? existing?.joined_at_ms,
                last_seen_ms: incomingPart?.last_seen_ms ?? msg.timestamp_ms ?? Date.now(),
                updated_at_ms: incomingPart?.last_seen_ms ?? msg.timestamp_ms ?? Date.now(),
              };
              if (existingIdx >= 0) {
                const clone = [...prev];
                clone[existingIdx] = updated;
                return clone;
              }
              return [updated, ...prev];
            });
          }

          const name = incomingPart?.student_name || msg.student_name || 'Thí sinh';
          if (evType === 'violation') {
            setLiveEvents((prev) => [
              {
                id: `${Date.now()}-${Math.random()}`,
                text: `${name}: ${msg.detail || 'Phát hiện chuyển tab / rời màn hình'}`,
                severity: 'warn',
                at: nowStr,
              },
              ...prev.slice(0, 39),
            ]);
          } else if (evType === 'submitted' || evType === 'submit') {
            setLiveEvents((prev) => [
              {
                id: `${Date.now()}-${Math.random()}`,
                text: `${name} đã nộp bài.`,
                severity: 'success',
                at: nowStr,
              },
              ...prev.slice(0, 39),
            ]);
          } else if (evType === 'joined' || evType === 'join') {
            setLiveEvents((prev) => [
              {
                id: `${Date.now()}-${Math.random()}`,
                text: `${name} vừa vào phòng thi.`,
                severity: 'info',
                at: nowStr,
              },
              ...prev.slice(0, 39),
            ]);
          } else if (evType === 'disconnected' || evType === 'leave') {
            setLiveEvents((prev) => [
              {
                id: `${Date.now()}-${Math.random()}`,
                text: `${name} đã ngắt kết nối khỏi phòng thi.`,
                severity: 'info',
                at: nowStr,
              },
              ...prev.slice(0, 39),
            ]);
          }
        } catch {
          // ignore malformed messages
        }
      };
    } catch {
      setWsStatus('disconnected');
    }
  }, [id]);

  useEffect(() => {
    if (activeTab !== 'live_proctor') {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      setWsStatus('disconnected');
      return;
    }
    connectProctorWs();
    return () => {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [activeTab, connectProctorWs]);

  const handleServerCsv = async () => {
    try {
      const blob = await api.downloadBlob(`/api/exams/${id}/export-csv`);
      triggerDownload(blob, `ket-qua-${data?.share_code || id}.csv`);
      toast.success('Đã tải tệp CSV kết quả!');
    } catch {
      if (data) {
        exportAnalyticsToCsv(data, `ket-qua-${data.share_code || id}`);
        toast.info('Đã xuất tệp CSV an toàn trên trình duyệt.');
      }
    }
  };

  const handleExportPrint = async (format: 'docx' | 'html') => {
    if (!id) return;
    setExportingPrint(true);
    try {
      const blob = await exportExamPrint(id, format);
      const slug = data?.share_code || id;
      if (format === 'html') {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener,noreferrer');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        triggerDownload(blob, `de-in-giay-${slug}.docx`);
      }
      toast.success('Đã xuất đề in giấy chuẩn Bộ GD&ĐT!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không xuất được đề in giấy.');
    } finally {
      setExportingPrint(false);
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
      toast.success('Đã cập nhật điểm tự luận & bảng xếp hạng!');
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

  const itemAnalysis = Array.isArray(data.item_analysis) ? data.item_analysis : [];
  const itemChartData = itemAnalysis.map((item, idx) => ({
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

  const hardest = [...itemAnalysis]
    .map((item, idx) => ({ ...item, order: idx + 1 }))
    .sort((a, b) => a.correct_rate - b.correct_rate)
    .slice(0, 6);

  const activeStudentsCount = participants.filter((p) => {
    const st = String(p.status || '').toLowerCase();
    return st === 'online' || st === 'active' || st === 'away';
  }).length;
  const alertedStudentsCount = participants.filter((p) => p.violation_count > 0).length;

  return (
    <Layout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link
              to={backPath}
              className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Quay lại
            </Link>
            <h1 className="text-2xl font-semibold text-ink">
              Phân tích khảo thí: {data.title || data.exam_title || 'Đề thi'}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setVariantModalOpen(true)}
              className="btn-accent text-xs"
            >
              <Shuffle className="h-3.5 w-3.5" /> Trộn mã & In đề
            </button>
            <button
              type="button"
              onClick={() => handleExportPrint('docx')}
              disabled={exportingPrint}
              className="btn-secondary text-xs"
            >
              <Printer className="h-3.5 w-3.5" /> Xuất đề in giấy (.docx)
            </button>
            <button type="button" onClick={handleServerCsv} className="btn-secondary text-xs">
              <Download className="h-3.5 w-3.5" /> Xuất CSV
            </button>
            <button
              type="button"
              onClick={() => void handleExportExcel()}
              className="btn-primary text-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Xuất Excel (.xlsx)
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-line">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === 'overview'
                ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <BarChart3 className="h-4 w-4" /> Thống kê & Xếp hạng
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('proctor_logs')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === 'proctor_logs'
                ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <ClipboardList className="h-4 w-4 text-amber-500" /> Giám sát & Nhật ký thi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('live_proctor')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === 'live_proctor'
                ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <Radio className="h-4 w-4 text-emerald-500" /> Giám sát phòng thi trực tiếp
          </button>
        </div>

        {activeTab === 'proctor_logs' ? (
          <div className="space-y-5">
            {/* Per-Student Proctoring Summary Table */}
            <div className="card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                    <ShieldAlert className="h-4 w-4 text-amber-500" />
                    Tổng hợp cảnh báo theo thí sinh
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Nhấn vào tên thí sinh để lọc riêng dòng thời gian sự kiện giám sát của thí sinh đó.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 text-ink-muted" />
                    <select
                      aria-label="Lọc theo thí sinh"
                      className="input min-h-[34px] py-1 text-xs"
                      value={selectedStudentId}
                      onChange={(e) => {
                        setSelectedStudentId(e.target.value);
                        setProctorPage(1);
                      }}
                    >
                      <option value="">Tất cả thí sinh</option>
                      {(proctorLogs?.student_summaries || []).map((st) => (
                        <option key={st.student_id} value={st.student_id}>
                          {st.student_name} ({st.total_violations} cảnh báo)
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={loadingProctorLogs}
                    onClick={() => void loadProctorLogs()}
                    className="btn-secondary min-h-[34px] px-3 py-1 text-xs"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingProctorLogs ? 'animate-spin' : ''}`} />
                    Làm mới
                  </button>
                </div>
              </div>

              {loadingProctorLogs && !proctorLogs ? (
                <div className="flex items-center justify-center py-10 text-xs text-ink-muted">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-accent-600" />
                  Đang tải dữ liệu giám sát...
                </div>
              ) : proctorLogsError ? (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
                  {proctorLogsError}
                </p>
              ) : !proctorLogs || proctorLogs.student_summaries.length === 0 ? (
                <EmptyState
                  icon={ShieldAlert}
                  title="Chưa ghi nhận cảnh báo giám sát nào"
                  description="Mọi thí sinh đều hoàn thành bài thi nghiêm túc hoặc đề thi chưa bật chế độ giám sát."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-ink-muted">
                        <th className="pb-2.5 pr-3 font-medium">Thí sinh</th>
                        <th className="pb-2.5 px-2 text-center font-medium">Tổng cảnh báo</th>
                        <th className="pb-2.5 px-2 text-center font-medium">Chuyển tab</th>
                        <th className="pb-2.5 px-2 text-center font-medium">Rời cửa sổ</th>
                        <th className="pb-2.5 px-2 text-center font-medium">Sao chép</th>
                        <th className="pb-2.5 px-2 text-center font-medium">Thoát toàn màn hình</th>
                        <th className="pb-2.5 pl-2 text-right font-medium">Lần gần nhất</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {proctorLogs.student_summaries.map((st) => {
                        const isSelected = selectedStudentId === st.student_id;
                        return (
                          <tr
                            key={st.student_id}
                            className={`cursor-pointer transition-colors hover:bg-surface-muted/40 ${
                              isSelected ? 'bg-accent-500/10' : ''
                            }`}
                            onClick={() => {
                              setSelectedStudentId(isSelected ? '' : st.student_id);
                              setProctorPage(1);
                            }}
                          >
                            <td className="py-2.5 pr-3 font-semibold text-ink">
                              {st.student_name}
                            </td>
                            <td className="px-2 py-2.5 text-center">
                              <span
                                className={
                                  st.total_violations >= 3
                                    ? 'badge-danger font-mono'
                                    : st.total_violations > 0
                                    ? 'badge-warning font-mono'
                                    : 'badge-success font-mono'
                                }
                              >
                                {st.total_violations}
                              </span>
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono text-ink-secondary">
                              {st.tab_switches}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono text-ink-secondary">
                              {st.blur_events}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono text-ink-secondary">
                              {st.copy_attempts}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono text-ink-secondary">
                              {st.fullscreen_exits}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono text-ink-muted">
                              {st.last_event_at ? formatDateTime(st.last_event_at) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Paginated Chronological Violation Timeline */}
            {proctorLogs && proctorLogs.total > 0 && (
              <div className="card space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-ink">
                    Nhật ký sự kiện theo thời gian ({proctorLogs.total} sự kiện)
                  </h2>
                  {selectedStudentId && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStudentId('');
                        setProctorPage(1);
                      }}
                      className="btn-ghost text-xs text-accent-600"
                    >
                      Xóa bộ lọc thí sinh
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-ink-muted">
                        <th className="pb-2 pr-3 font-medium">Thí sinh</th>
                        <th className="pb-2 pr-3 font-medium">Loại cảnh báo</th>
                        <th className="pb-2 pr-3 font-medium">Chi tiết</th>
                        <th className="pb-2 text-right font-medium">Thời điểm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {proctorLogs.items.map((log) => (
                        <tr key={log.id} className="hover:bg-surface-muted/30">
                          <td className="py-2.5 pr-3 font-semibold text-ink">
                            {log.student_name}
                            {log.class_name ? (
                              <span className="ml-1 font-normal text-ink-muted">
                                ({log.class_name})
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className="badge-warning text-[11px]">
                              {formatProctorEventLabel(log.event_type)}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 text-ink-secondary">{log.detail}</td>
                          <td className="whitespace-nowrap py-2.5 text-right font-mono text-ink-muted">
                            {formatDateTime(log.timestamp_iso)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <PaginationBar
                  page={proctorLogs.page}
                  totalPages={proctorLogs.totalPages}
                  totalItems={proctorLogs.total}
                  limit={proctorLogs.limit}
                  onPageChange={setProctorPage}
                  onLimitChange={(nextLim) => {
                    setProctorLimit(nextLim);
                    setProctorPage(1);
                  }}
                  pageSizeOptions={[10, 20, 30, 50]}
                  itemLabel="sự kiện giám sát"
                />
              </div>
            )}
          </div>
        ) : activeTab === 'live_proctor' ? (
          <div className="space-y-5">
            {/* Live Status Bar */}
            <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={
                    wsStatus === 'connected'
                      ? 'badge-success'
                      : wsStatus === 'connecting'
                      ? 'badge-warning'
                      : 'badge-danger'
                  }
                >
                  {wsStatus === 'connected' ? (
                    <>
                      <Wifi className="h-3.5 w-3.5" /> Đang kết nối trực tiếp
                    </>
                  ) : wsStatus === 'connecting' ? (
                    <>
                      <Activity className="h-3.5 w-3.5 animate-pulse" /> Đang kết nối...
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3.5 w-3.5" /> Mất kết nối
                    </>
                  )}
                </span>
                <span className="text-xs text-ink-secondary">
                  Đang làm bài: <strong className="font-mono text-ink">{activeStudentsCount}</strong>
                </span>
                <span className="text-xs text-ink-secondary">
                  Tổng trong phòng: <strong className="font-mono text-ink">{participants.length}</strong>
                </span>
                {alertedStudentsCount > 0 && (
                  <span className="badge-warning text-xs">
                    <ShieldAlert className="h-3.5 w-3.5" /> {alertedStudentsCount} thí sinh có cảnh báo
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={connectProctorWs}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Kết nối lại
              </button>
            </div>

            <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
              {/* Active Participants Table */}
              <div className="card p-5">
                <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-ink">
                  <Users className="h-4 w-4 text-accent-600" />
                  Thí sinh trong phòng thi ({participants.length})
                </h2>
                {participants.length === 0 ? (
                  <EmptyState
                    icon={Radio}
                    title="Chưa có thí sinh đang làm bài trực tuyến"
                    description="Khi học sinh bắt đầu làm bài, tiến độ từng câu và cảnh báo chuyển tab sẽ xuất hiện tức thời tại đây."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-line text-ink-muted">
                          <th className="pb-2.5 pr-3">Thí sinh</th>
                          <th className="pb-2.5 pr-3">Tiến độ</th>
                          <th className="pb-2.5 pr-3">Cảnh báo</th>
                          <th className="pb-2.5 text-right">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {participants.map((p) => {
                          const pct =
                            p.total_questions > 0
                              ? Math.min(100, Math.round((p.answered_count / p.total_questions) * 100))
                              : 0;
                          return (
                            <tr key={p.attempt_id}>
                              <td className="py-2.5 pr-3">
                                <p className="font-semibold text-ink">{p.student_name}</p>
                                {p.class_name && (
                                  <p className="text-[11px] text-ink-muted">{p.class_name}</p>
                                )}
                              </td>
                              <td className="py-2.5 pr-3">
                                <div className="flex items-center gap-2">
                                  <div className="h-2 w-24 overflow-hidden rounded-full bg-surface-muted">
                                    <div
                                      className="h-full bg-accent-600 transition-all"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                                    {p.answered_count}/{p.total_questions || '?'} ({pct}%)
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 pr-3">
                                {p.violation_count > 0 ? (
                                  <span className="badge-danger font-mono text-[11px]">
                                    <ShieldAlert className="h-3 w-3" /> {p.violation_count} lần
                                  </span>
                                ) : (
                                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                                    An toàn
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 text-right">
                                {(() => {
                                  const st = String(p.status || '').toLowerCase();
                                  if (st === 'submitted') {
                                    return <span className="badge-success text-[10px]">Đã nộp</span>;
                                  }
                                  if (st === 'disconnected') {
                                    return <span className="badge-neutral text-[10px]">Rời phòng</span>;
                                  }
                                  if (st === 'away' || st === 'idle') {
                                    return <span className="badge-warning text-[10px]">Tạm rời</span>;
                                  }
                                  return <span className="badge-accent text-[10px]">Đang làm</span>;
                                })()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Real-time Event Feed */}
              <div className="card p-5">
                <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-ink">
                  <ShieldAlert className="h-4 w-4 text-amber-500" />
                  Luồng sự kiện trực tiếp
                </h2>
                {liveEvents.length === 0 ? (
                  <p className="py-8 text-center text-xs text-ink-muted">
                    Chưa ghi nhận sự kiện mới trong phiên giám sát này.
                  </p>
                ) : (
                  <div className="max-h-96 space-y-2 overflow-y-auto pr-1 text-xs">
                    {liveEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className={`rounded-lg border px-3 py-2 ${
                          ev.severity === 'warn'
                            ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-200'
                            : ev.severity === 'success'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-200'
                            : 'border-line bg-surface-muted/50 text-ink-secondary'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>{ev.text}</span>
                          <span className="shrink-0 font-mono text-[10px] opacity-75">{ev.at}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              {[
                { label: 'Tổng bài nộp', value: data.total_submissions },
                { label: 'Điểm TB', value: formatScore(data.mean) },
                { label: 'Trung vị', value: formatScore(data.median) },
                { label: 'Cao nhất', value: formatScore(data.max) },
                { label: 'Thấp nhất', value: formatScore(data.min) },
              ].map((k) => (
                <div key={k.label} className="card p-4">
                  <p className="text-xs text-ink-muted">{k.label}</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
                    {k.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="card p-5">
                <h2 className="mb-4 text-base font-semibold text-ink">Phổ điểm</h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.histogram || []}
                      margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    >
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
                <h2 className="mb-4 text-base font-semibold text-ink">
                  Tỉ lệ làm đúng từng câu
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={itemChartData}
                      margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#71717a' }} />
                      <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#71717a' }} />
                      <Tooltip />
                      <Bar dataKey="rate" name="Tỉ lệ đúng (%)" radius={[4, 4, 0, 0]}>
                        {itemChartData.map((entry, idx) => (
                          <Cell
                            key={idx}
                            fill={
                              entry.rate < 40
                                ? '#e11d48'
                                : entry.rate < 70
                                ? '#d97706'
                                : '#059669'
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {radarData.length >= 3 && (
              <div className="card p-5">
                <h2 className="mb-4 text-base font-semibold text-ink">
                  Biểu đồ năng lực theo Chủ đề & Mức độ nhận thức (%)
                </h2>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData}>
                      <PolarGrid />
                      <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: '#71717a' }} />
                      <Radar
                        name="Tỉ lệ đạt (%)"
                        dataKey="score"
                        stroke="#4f46e5"
                        fill="#4f46e5"
                        fillOpacity={0.35}
                      />
                      <Tooltip />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {data.share_code && (
              <LeaderboardPanel
                shareCode={data.share_code}
                initialMode={data.leaderboard_mode || 'BEST_ATTEMPT'}
              />
            )}

            {essaySubmissions.length > 0 && (
              <div className="card space-y-4 p-5">
                <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                  <PenSquare className="h-4 w-4 text-accent-600" />
                  Chấm & Ghi đè điểm Tự luận ({essaySubmissions.length} bài)
                </h2>
                <div className="space-y-4">
                  {essaySubmissions.map(({ sub, qr }) => {
                    const key = `${sub.id}:${qr.question_id}`;
                    const g = qr.essay_grading;
                    const maxCenti = qr.max_points_centi || 200;
                    return (
                      <div
                        key={key}
                        className="space-y-2 rounded-xl border border-line p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-ink">
                            {sub.student_name} {sub.class_name ? `(${sub.class_name})` : ''}
                          </strong>
                          <span
                            className={g?.status === 'GRADED' ? 'badge-success' : 'badge-warning'}
                          >
                            {g?.status || 'PENDING'} · {g?.graded_by || 'AUTO'} ·{' '}
                            {formatCenti(qr.awarded_points_centi)}/{formatCenti(maxCenti)}đ
                          </span>
                        </div>
                        <p className="text-ink-secondary">
                          {qr.essay_text || '(Bài làm bằng ảnh)'}
                        </p>
                        {qr.essay_media_ids && qr.essay_media_ids.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {qr.essay_media_ids.map((mid) => (
                              <a key={mid} href={`/api/media/${mid}`} target="_blank" rel="noreferrer">
                                <img
                                  src={`/api/media/${mid}`}
                                  alt="Ảnh bài làm"
                                  className="h-24 rounded border border-line object-cover"
                                />
                              </a>
                            ))}
                          </div>
                        )}
                        {g?.notice && (
                          <p className="text-amber-700 dark:text-amber-300">{g.notice}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="number"
                            step="0.05"
                            min="0"
                            max={maxCenti / 100}
                            className="input w-24 py-1 font-mono text-xs"
                            placeholder={`0–${maxCenti / 100}`}
                            value={overrideScore[key] ?? ''}
                            onChange={(e) =>
                              setOverrideScore((p) => ({ ...p, [key]: e.target.value }))
                            }
                          />
                          <input
                            className="input min-w-[180px] flex-1 py-1 text-xs"
                            placeholder="Nhận xét giáo viên..."
                            value={overrideComment[key] ?? g?.teacher_comment ?? ''}
                            onChange={(e) =>
                              setOverrideComment((p) => ({ ...p, [key]: e.target.value }))
                            }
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
                <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                  <ShieldAlert className="h-4 w-4 text-amber-500" />
                  Nhật ký cảnh báo phòng thi ({data.cheat_logs.length})
                </h2>
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-ink-muted">
                        <th className="pb-2">Thí sinh</th>
                        <th className="pb-2">Sự kiện</th>
                        <th className="pb-2">Chi tiết</th>
                        <th className="pb-2 text-right">Thời điểm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {data.cheat_logs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-2 font-medium text-ink">{log.student_name}</td>
                          <td className="py-2 font-mono text-amber-700 dark:text-amber-300">
                            {log.event_type}
                          </td>
                          <td className="py-2 text-ink-muted">{log.detail}</td>
                          <td className="py-2 text-right font-mono text-ink-muted">
                            {formatDateTime(log.timestamp_iso)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {data.most_missed_questions && data.most_missed_questions.length > 0 ? (
              <div className="card space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-ink">
                      Top câu hỏi thí sinh sai nhiều nhất ({data.most_missed_questions.length} câu)
                    </h2>
                    <p className="text-xs text-ink-muted">
                      Xếp hạng theo tỉ lệ sai cao nhất để giáo viên tập trung chữa bài trên lớp.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={creatingRemedial}
                    onClick={() => void handleCreateTeacherRemedial()}
                    className="btn-accent min-h-[36px] px-3.5 py-1.5 text-xs font-semibold"
                  >
                    {creatingRemedial ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {creatingRemedial
                      ? 'Đang tạo đề ôn...'
                      : 'Tạo Đề Ôn Lại Top Câu Hay Sai'}
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-ink-muted">
                        <th className="pb-2 pr-3 font-medium">Câu</th>
                        <th className="pb-2 pr-3 font-medium">Nội dung câu hỏi</th>
                        <th className="pb-2 pr-3 text-center font-medium">Số lượt sai</th>
                        <th className="pb-2 text-right font-medium">Tỉ lệ sai</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {data.most_missed_questions.map((item) => {
                        const pct = Math.min(100, Math.max(0, Math.round(item.wrong_rate_pct)));
                        return (
                          <tr key={item.question_id || item.question_index}>
                            <td className="whitespace-nowrap py-3 pr-3 align-top">
                              <span className="badge-neutral font-mono">
                                Câu {item.question_index + 1}
                              </span>
                            </td>
                            <td className="max-w-md py-3 pr-3 align-top text-ink">
                              <MathText
                                text={item.question_text}
                                className="line-clamp-3 reading-prose text-xs text-ink"
                              />
                            </td>
                            <td className="whitespace-nowrap py-3 pr-3 text-center align-top font-mono font-semibold text-ink-secondary">
                              {item.wrong_count}/{item.total_attempts}
                            </td>
                            <td className="w-40 py-3 align-top text-right">
                              <div className="flex flex-col items-end gap-1">
                                <span
                                  className={
                                    pct >= 60
                                      ? 'badge-danger font-mono'
                                      : pct >= 35
                                      ? 'badge-warning font-mono'
                                      : 'badge-neutral font-mono'
                                  }
                                >
                                  {pct}% sai
                                </span>
                                <div className="h-1.5 w-28 overflow-hidden rounded-full bg-surface-muted">
                                  <div
                                    className={
                                      pct >= 60
                                        ? 'h-full bg-rose-500'
                                        : pct >= 35
                                        ? 'h-full bg-amber-500'
                                        : 'h-full bg-emerald-500'
                                    }
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : hardest.length > 0 ? (
              <div className="card p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-ink">
                    Top câu hỏi thí sinh sai nhiều nhất
                  </h2>
                  <button
                    type="button"
                    disabled={creatingRemedial}
                    onClick={() => void handleCreateTeacherRemedial()}
                    className="btn-accent min-h-[34px] px-3 py-1.5 text-xs font-semibold"
                  >
                    {creatingRemedial ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Tạo Đề Ôn Lại Top Câu Hay Sai
                  </button>
                </div>
                <div className="space-y-3">
                  {hardest.map((item) => (
                    <div
                      key={item.question_id}
                      className={`rounded-xl border p-4 ${
                        item.correct_rate < 0.4
                          ? 'border-rose-300 bg-rose-50/40 dark:border-rose-900/60 dark:bg-rose-950/20'
                          : 'border-line bg-surface'
                      }`}
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="badge-neutral font-mono">Câu {item.order}</span>
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={item.correct_rate < 0.4 ? 'badge-danger' : 'badge-warning'}
                          >
                            Đúng {Math.round(item.correct_rate * 100)}% ({item.correct_count}/
                            {item.attempt_count})
                          </span>
                          {item.most_common_wrong_index !== null && (
                            <span className="badge-neutral">
                              Sai phổ biến:{' '}
                              <strong>{optionLetter(item.most_common_wrong_index)}</strong>
                            </span>
                          )}
                        </div>
                      </div>
                      <MathText text={item.content} block className="reading-prose text-ink" />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <ExamVariantExportModal
        open={variantModalOpen}
        onClose={() => setVariantModalOpen(false)}
        examId={id}
        examTitle={data.title || data.exam_title || 'Đề thi'}
      />
    </Layout>
  );
}
