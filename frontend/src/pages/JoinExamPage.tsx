import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookMarked,
  Clock,
  FilePlus2,
  History,
  KeyRound,
  ShieldCheck,
  Timer,
  WifiOff,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { EmptyState, LoadingSpinner } from '@/components/EmptyState';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { getLocalSubmissions } from '@/lib/indexedDb';
import { formatDateTime, formatDurationSeconds, formatScore } from '@/lib/format';
import type { LocalSubmissionRecord, SubmissionResult } from '@/types';

type JoinTab = 'enter' | 'history';

function extractExamCodeFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Allow pasting full URL like https://.../exam/my-custom-slug
  const match = trimmed.match(/\/exam\/([^/?#\s]+)/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return trimmed.replace(/\s+/g, '-');
}

export function JoinExamPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, isAuthenticated } = useAuth();
  const initialTab: JoinTab = searchParams.get('tab') === 'history' ? 'history' : 'enter';
  const [activeTab, setActiveTab] = useState<JoinTab>(initialTab);

  useEffect(() => {
    const nextTab: JoinTab = searchParams.get('tab') === 'history' ? 'history' : 'enter';
    setActiveTab(nextTab);
  }, [searchParams]);

  const switchTab = (tab: JoinTab) => {
    setActiveTab(tab);
    if (tab === 'history') {
      setSearchParams({ tab: 'history' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  // History state
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [serverHistory, setServerHistory] = useState<SubmissionResult[]>([]);
  const [localHistory, setLocalHistory] = useState<LocalSubmissionRecord[]>([]);

  const isTeacherOrAdmin = user?.role === 'TEACHER' || user?.role === 'ADMIN';

  useEffect(() => {
    if (activeTab !== 'history') return;
    let active = true;
    setLoadingHistory(true);
    (async () => {
      try {
        const local = await getLocalSubmissions();
        if (active) setLocalHistory(Array.isArray(local) ? local : []);
        if (isAuthenticated) {
          const res = await api.get<SubmissionResult[] | { items?: SubmissionResult[] }>(
            '/api/submissions/me'
          );
          if (active) {
            const list = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : [];
            setServerHistory(list);
          }
        }
      } catch {
        // Fallback silently to local records
      } finally {
        if (active) setLoadingHistory(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeTab, isAuthenticated]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractExamCodeFromInput(code);
    if (cleaned.length < 2) {
      setError('Vui lòng nhập mã đề thi hoặc đường dẫn phòng thi hợp lệ.');
      return;
    }
    setError('');
    navigate(`/exam/${encodeURIComponent(cleaned)}`);
  };

  const combinedHistory =
    serverHistory.length > 0
      ? serverHistory.map((s) => ({
          id: s.submission_id || s.id,
          title: s.exam_title || s.share_code || 'Bài kiểm tra',
          share_code: s.share_code || '',
          score: s.score,
          total_questions: s.total_questions,
          time_spent_seconds: s.time_spent_seconds,
          submitted_at: s.submitted_at || s.created_at || '',
        }))
      : localHistory.map((s) => ({
          id: s.id,
          title: s.exam_title || s.share_code || 'Bài kiểm tra',
          share_code: s.share_code || '',
          score: s.score,
          total_questions: s.total_questions,
          time_spent_seconds: s.time_spent_seconds,
          submitted_at: s.submitted_at,
        }));

  return (
    <Layout>
      <div className="mx-auto max-w-3xl space-y-6 py-4">
        {/* Header + Role Shortcuts */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-ink">Phòng thi & Đề thi</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Nhập mã đề chuẩn, đường dẫn tùy chỉnh hoặc xem lại lịch sử làm bài.
            </p>
          </div>
          {isTeacherOrAdmin && (
            <div className="flex flex-wrap gap-2">
              <Link to="/exams/new" className="btn-accent text-xs">
                <FilePlus2 className="h-3.5 w-3.5" /> Tạo đề & Nhập file
              </Link>
              <Link to="/banks" className="btn-secondary text-xs">
                <BookMarked className="h-3.5 w-3.5" /> Ngân hàng & Ma trận
              </Link>
            </div>
          )}
        </div>

        {/* Clean Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-line">
          <button
            type="button"
            onClick={() => switchTab('enter')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === 'enter'
                ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <KeyRound className="h-4 w-4" /> Vào phòng thi
          </button>
          <button
            type="button"
            onClick={() => switchTab('history')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === 'history'
                ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <History className="h-4 w-4" /> Lịch sử làm bài
          </button>
        </div>

        {activeTab === 'enter' ? (
          <div className="card p-6 sm:p-8">
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-surface-muted text-ink">
              <KeyRound className="h-6 w-6" />
            </div>

            <h2 className="text-xl font-semibold text-ink">Tham gia phòng thi trực tuyến</h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              Nhập mã phòng thi do giáo viên chia sẻ hoặc dán trực tiếp đường dẫn phòng thi.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label className="label" htmlFor="share-code-input">
                  Mã đề thi hoặc đường dẫn tùy chỉnh
                </label>
                <input
                  id="share-code-input"
                  data-tour-id="exam-code-input"
                  className="input py-3 text-center font-mono text-lg font-semibold tracking-wide"
                  placeholder="Ví dụ: K7M9P2X4Q8 hoặc de-thi-thu-toan-12-2026"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (error) setError('');
                  }}
                  autoFocus
                />
              </div>

              {error && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {error}
                </p>
              )}

              <button type="submit" className="btn-accent w-full py-2.5">
                Vào phòng thi
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-8 grid gap-3 border-t border-line pt-6 text-xs text-ink-muted sm:grid-cols-3">
              <div className="flex items-start gap-2">
                <Timer className="mt-0.5 h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
                <span>Đồng hồ đồng bộ trực tiếp từ máy chủ</span>
              </div>
              <div className="flex items-start gap-2">
                <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>Tự lưu nháp liên tục, chống mất bài khi rớt mạng</span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>Chấm điểm tự động & xem đáp án ngay sau khi nộp</span>
              </div>
            </div>
          </div>
        ) : loadingHistory ? (
          <LoadingSpinner label="Đang tải lịch sử làm bài..." />
        ) : combinedHistory.length === 0 ? (
          <EmptyState
            icon={History}
            title="Chưa có lịch sử làm bài"
            description="Nhập mã phòng thi và hoàn thành bài kiểm tra đầu tiên để theo dõi kết quả tại đây."
            action={
              <button
                type="button"
                onClick={() => switchTab('enter')}
                className="btn-accent text-xs"
              >
                <KeyRound className="h-3.5 w-3.5" /> Nhập mã phòng thi
              </button>
            }
          />
        ) : (
          <div className="space-y-3">
            {combinedHistory.map((item) => (
              <div
                key={item.id}
                className="card flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-ink">{item.title}</h3>
                    {item.share_code && (
                      <span className="badge-accent font-mono text-[11px]">{item.share_code}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {formatDurationSeconds(item.time_spent_seconds || 0)}
                    </span>
                    <span>{item.total_questions} câu</span>
                    <span>{formatDateTime(item.submitted_at)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-[11px] text-ink-muted">Điểm</p>
                    <p className="font-mono text-lg font-bold tabular-nums text-accent-600 dark:text-accent-400">
                      {item.score !== null && item.score !== undefined
                        ? formatScore(item.score)
                        : '—'}
                    </p>
                  </div>
                  {item.share_code && (
                    <Link
                      to={`/exam/${encodeURIComponent(item.share_code)}`}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      Mở phòng
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
