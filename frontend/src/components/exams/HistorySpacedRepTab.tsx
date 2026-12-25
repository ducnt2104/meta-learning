import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Brain,
  Clock,
  Eye,
  History,
  KeyRound,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { EmptyState, LoadingSpinner } from '@/components/EmptyState';
import { PaginationBar } from '@/components/PaginationBar';
import { SpacedRepetitionRunner } from './SpacedRepetitionRunner';
import { SubmissionReviewModal } from './SubmissionReviewModal';
import { useAuth } from '@/contexts/AuthContext';
import { usePagination } from '@/hooks/usePagination';
import { getMySubmissionsPage, getSpacedRepetitionSession } from '@/lib/api';
import { getLocalSubmissions } from '@/lib/indexedDb';
import { formatDateTime, formatDurationSeconds, formatScore } from '@/lib/format';
import type { LocalSubmissionRecord, SubmissionResult } from '@/types';

interface UnifiedHistoryRow {
  id: string;
  isServer: boolean;
  title: string;
  share_code: string;
  score: number | null;
  total_questions: number;
  time_spent_seconds: number;
  submitted_at: string;
}

export function HistorySpacedRepTab({
  onJumpToCode,
}: {
  onJumpToCode: () => void;
}) {
  const { isAuthenticated } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [dueCount, setDueCount] = useState(0);
  const [totalMistakes, setTotalMistakes] = useState(0);
  const [spacedOpen, setSpacedOpen] = useState(() => searchParams.get('spaced') === '1');
  const [reviewSubmissionId, setReviewSubmissionId] = useState<string | null>(null);

  const [rows, setRows] = useState<UnifiedHistoryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const pagination = usePagination({
    totalItems: total,
    defaultLimit: 12,
    isLoading: loading,
    syncUrl: true,
    pageParam: 'page',
    limitParam: 'limit',
  });

  // Open spaced repetition runner automatically when `?spaced=1` is present
  useEffect(() => {
    if (searchParams.get('spaced') === '1' && isAuthenticated) {
      setSpacedOpen(true);
    }
  }, [searchParams, isAuthenticated]);

  const loadSpacedSummary = useCallback(async () => {
    if (!isAuthenticated) {
      setDueCount(0);
      setTotalMistakes(0);
      return;
    }
    try {
      const res = await getSpacedRepetitionSession(1);
      setDueCount(typeof res.due_count === 'number' ? res.due_count : 0);
      setTotalMistakes(typeof res.total_mistakes === 'number' ? res.total_mistakes : 0);
    } catch {
      // keep previous summary
    }
  }, [isAuthenticated]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      if (isAuthenticated) {
        const pageRes = await getMySubmissionsPage(pagination.page, pagination.limit);
        const mapped: UnifiedHistoryRow[] = pageRes.items.map((s: SubmissionResult) => ({
          id: s.submission_id || s.id,
          isServer: true,
          title: s.exam_title || s.share_code || 'Bài kiểm tra',
          share_code: s.share_code || '',
          score: s.score,
          total_questions: s.total_questions,
          time_spent_seconds: s.time_spent_seconds,
          submitted_at: s.submitted_at || s.created_at || '',
        }));
        setRows(mapped);
        setTotal(pageRes.total);
      } else {
        const local = await getLocalSubmissions();
        const safe = Array.isArray(local) ? local : [];
        const start = (pagination.page - 1) * pagination.limit;
        const sliced = safe.slice(start, start + pagination.limit).map((s: LocalSubmissionRecord) => ({
          id: s.id,
          isServer: false,
          title: s.exam_title || s.share_code || 'Bài kiểm tra',
          share_code: s.share_code || '',
          score: s.score,
          total_questions: s.total_questions,
          time_spent_seconds: s.time_spent_seconds,
          submitted_at: s.submitted_at,
        }));
        setRows(sliced);
        setTotal(safe.length);
      }
    } catch {
      const local = await getLocalSubmissions().catch(() => []);
      const safe = Array.isArray(local) ? local : [];
      setRows(
        safe.map((s: LocalSubmissionRecord) => ({
          id: s.id,
          isServer: false,
          title: s.exam_title || s.share_code || 'Bài kiểm tra',
          share_code: s.share_code || '',
          score: s.score,
          total_questions: s.total_questions,
          time_spent_seconds: s.time_spent_seconds,
          submitted_at: s.submitted_at,
        }))
      );
      setTotal(safe.length);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, pagination.page, pagination.limit]);

  useEffect(() => {
    void loadSpacedSummary();
    void loadHistory();
  }, [loadSpacedSummary, loadHistory]);

  const handleCloseSpaced = () => {
    setSpacedOpen(false);
    void loadSpacedSummary();
    if (searchParams.has('spaced')) {
      const next = new URLSearchParams(searchParams);
      next.delete('spaced');
      setSearchParams(next, { replace: true });
    }
  };

  return (
    <div className="space-y-5">
      {/* Spaced Repetition Highlight Card */}
      <div className="card relative overflow-hidden border-accent-500/35 bg-gradient-to-r from-accent-600/10 via-surface to-emerald-500/10 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-600 text-white shadow-sm">
              <Brain className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-ink">
                  Phiên Ôn tập Ngắt quãng (Spaced Repetition)
                </h2>
                {isAuthenticated && dueCount > 0 && (
                  <span className="rounded-full bg-rose-600 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                    {dueCount} câu đến hạn
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-secondary">
                {isAuthenticated
                  ? `Bạn đang có ${dueCount} câu sai đến hạn ôn lại trên tổng số ${totalMistakes} câu trong Sổ tay câu sai.`
                  : 'Đăng nhập để đồng bộ câu sai từ mọi bài thi và ôn tập thông minh theo thuật toán SM-2.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={() => setSpacedOpen(true)}
                  className="btn-accent min-h-[38px] px-4 text-xs font-semibold"
                >
                  <Sparkles className="h-4 w-4" /> Bắt đầu ôn câu sai ngay
                </button>
                <Link to="/mistakes" className="btn-secondary min-h-[38px] px-3.5 text-xs">
                  <BookOpen className="h-3.5 w-3.5" /> Mở Sổ tay đầy đủ
                </Link>
              </>
            ) : (
              <Link to="/login" className="btn-accent min-h-[38px] px-4 text-xs font-semibold">
                Đăng nhập để ôn tập
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Submission History List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-ink">
            Lịch sử bài thi đã nộp ({total})
          </h3>
        </div>

        {loading ? (
          <LoadingSpinner label="Đang tải lịch sử làm bài..." />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={History}
            title="Chưa có lịch sử làm bài"
            description="Hoàn thành bài kiểm tra đầu tiên từ Kho Đề Công khai hoặc bằng mã phòng thi để xem lại đáp án và lưu câu sai tại đây."
            action={
              <button type="button" onClick={onJumpToCode} className="btn-accent text-xs">
                <KeyRound className="h-3.5 w-3.5" /> Nhập mã phòng thi
              </button>
            }
          />
        ) : (
          <div className="space-y-3">
            {rows.map((item) => (
              <div
                key={item.id}
                className="card flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="truncate text-sm font-semibold text-ink">{item.title}</h4>
                    {item.share_code && (
                      <span className="badge-accent font-mono text-[11px]">
                        {item.share_code}
                      </span>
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

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="pr-1 text-right">
                    <p className="text-[10px] text-ink-muted">Điểm</p>
                    <p className="font-mono text-lg font-bold tabular-nums text-accent-600 dark:text-accent-400">
                      {item.score !== null && item.score !== undefined
                        ? formatScore(item.score)
                        : '—'}
                    </p>
                  </div>

                  {item.isServer && (
                    <button
                      type="button"
                      onClick={() => setReviewSubmissionId(item.id)}
                      className="btn-secondary min-h-[34px] px-3 py-1.5 text-xs"
                    >
                      <Eye className="h-3.5 w-3.5" /> Xem lại bài & giải thích
                    </button>
                  )}

                  {item.share_code && (
                    <Link
                      to={`/exam/${encodeURIComponent(item.share_code)}`}
                      className="btn-accent min-h-[34px] px-3 py-1.5 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Làm lại đề
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {total > 0 && (
          <PaginationBar
            page={pagination.page}
            totalPages={pagination.totalPages}
            totalItems={total}
            limit={pagination.limit}
            onPageChange={pagination.setPage}
            onLimitChange={pagination.setLimit}
            itemLabel="bài nộp"
          />
        )}
      </div>

      <SubmissionReviewModal
        open={Boolean(reviewSubmissionId)}
        submissionId={reviewSubmissionId}
        onClose={() => setReviewSubmissionId(null)}
        onMistakesSynced={() => void loadSpacedSummary()}
      />

      <SpacedRepetitionRunner
        open={spacedOpen}
        onClose={handleCloseSpaced}
        onCompleted={() => void loadSpacedSummary()}
      />
    </div>
  );
}
