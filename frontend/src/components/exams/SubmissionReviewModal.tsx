import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  BookmarkPlus,
  CheckCircle2,
  Loader2,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import { MathText } from '@/components/MathText';
import { DiagnosticGapReportCard } from '@/components/exams/DiagnosticGapReportCard';
import { useToast } from '@/contexts/ToastContext';
import { getSubmissionReview, syncSubmissionMistakes } from '@/lib/api';
import { formatReviewAnswer } from '@/lib/examStudioHelpers';
import { formatDateTime, formatScore } from '@/lib/format';
import type { SubmissionReviewResponse } from '@/types';

type ReviewFilter = 'all' | 'wrong' | 'correct';

export function SubmissionReviewModal({
  open,
  submissionId,
  onClose,
  onMistakesSynced,
}: {
  open: boolean;
  submissionId: string | null;
  onClose: () => void;
  onMistakesSynced?: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<SubmissionReviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingIdx, setSyncingIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !submissionId) {
      setData(null);
      setError('');
      setFilter('all');
      return;
    }
    let alive = true;
    setLoading(true);
    setError('');
    void getSubmissionReview(submissionId)
      .then((res) => {
        if (alive) setData(res);
      })
      .catch((err) => {
        if (alive) {
          setError(err instanceof Error ? err.message : 'Không tải được chi tiết bài làm.');
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, submissionId]);

  const counts = useMemo(() => {
    const list = data?.question_results || [];
    const correct = list.filter((q) => q.is_correct).length;
    const wrong = list.length - correct;
    return { total: list.length, correct, wrong };
  }, [data]);

  const filtered = useMemo(() => {
    const list = data?.question_results || [];
    if (filter === 'wrong') return list.filter((q) => !q.is_correct);
    if (filter === 'correct') return list.filter((q) => q.is_correct);
    return list;
  }, [data, filter]);

  if (!open || !submissionId || typeof document === 'undefined') return null;

  const handleSyncAllWrong = async () => {
    if (!data) return;
    setSyncingAll(true);
    try {
      const res = await syncSubmissionMistakes(data.submission_id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              question_results: prev.question_results.map((q) =>
                !q.is_correct ? { ...q, in_mistake_notebook: true } : q
              ),
            }
          : prev
      );
      toast.success(
        `Đã lưu ${res.added_count} câu sai mới vào Sổ tay (${res.existing_count} câu đã có sẵn).`
      );
      onMistakesSynced?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu câu sai vào Sổ tay.');
    } finally {
      setSyncingAll(false);
    }
  };

  const handleSyncSingle = async (questionIndex: number) => {
    if (!data) return;
    setSyncingIdx(questionIndex);
    try {
      const res = await syncSubmissionMistakes(data.submission_id, [questionIndex]);
      setData((prev) =>
        prev
          ? {
              ...prev,
              question_results: prev.question_results.map((q) =>
                q.question_index === questionIndex ? { ...q, in_mistake_notebook: true } : q
              ),
            }
          : prev
      );
      toast.success(
        res.added_count > 0
          ? 'Đã lưu câu này vào Sổ tay câu sai để ôn tập ngắt quãng!'
          : 'Câu này đã có sẵn trong Sổ tay câu sai của bạn.'
      );
      onMistakesSynced?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu câu sai.');
    } finally {
      setSyncingIdx(null);
    }
  };

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/65 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Xem lại bài làm và giải thích"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="card flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden text-xs shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-ink">
              {data?.exam_title || 'Xem lại bài làm'}
            </h2>
            {data && (
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Điểm:{' '}
                <strong className="font-mono text-accent-600">
                  {data.score !== null && data.score !== undefined
                    ? `${formatScore(data.score)}/${formatScore(data.max_score || 10)}`
                    : 'Đang chấm'}
                </strong>{' '}
                · Đúng {data.correct_count}/{data.total_questions} · Nộp lúc{' '}
                {formatDateTime(data.submitted_at)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng xem lại bài làm"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filter + Bulk Sync Bar */}
        {data && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-muted/35 px-5 py-2.5">
            <div className="flex gap-1 rounded-lg bg-surface p-0.5">
              {(
                [
                  { id: 'all', label: `Tất cả (${counts.total})` },
                  { id: 'wrong', label: `Câu sai (${counts.wrong})` },
                  { id: 'correct', label: `Câu đúng (${counts.correct})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    filter === tab.id
                      ? 'bg-accent-600 text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {counts.wrong > 0 && (
              <button
                type="button"
                disabled={syncingAll}
                onClick={() => void handleSyncAllWrong()}
                className="btn-accent min-h-[32px] px-3 py-1 text-xs"
              >
                {syncingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5" />
                )}
                Lưu tất cả câu sai vào Sổ tay
              </button>
            )}
          </div>
        )}

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-ink-muted">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-accent-600" />
              Đang tải chi tiết bài làm...
            </div>
          ) : error || !data ? (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-rose-700 dark:text-rose-300">
              {error || 'Không tìm thấy bài nộp này.'}
            </p>
          ) : filtered.length === 0 ? (
            <p className="py-10 text-center text-ink-muted">
              Không có câu hỏi nào trong nhóm lọc này.
            </p>
          ) : (
            <>
              {!data.answers_hidden && (
                <DiagnosticGapReportCard
                  report={data.diagnostic_report}
                  fallbackItems={data.question_results}
                  submissionId={data.submission_id}
                  onRemedialCreated={onClose}
                  compact
                />
              )}
              {filtered.map((q) => (
              <div
                key={`${q.question_id}-${q.question_index}`}
                className={`rounded-xl border p-4 ${
                  q.is_correct
                    ? 'border-emerald-500/35 bg-emerald-500/5'
                    : 'border-rose-500/35 bg-rose-500/5'
                }`}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-ink px-2 py-0.5 font-mono text-[11px] font-bold text-ink-inverse">
                      Câu {q.question_index + 1}
                    </span>
                    <span className={q.is_correct ? 'badge-success' : 'badge-danger'}>
                      {q.is_correct ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" /> Đúng
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3 w-3" /> Sai
                        </>
                      )}
                    </span>
                  </div>

                  {!q.is_correct && (
                    <button
                      type="button"
                      disabled={q.in_mistake_notebook || syncingIdx === q.question_index}
                      onClick={() => void handleSyncSingle(q.question_index)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        q.in_mistake_notebook
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-line bg-surface text-ink-secondary hover:border-accent-500 hover:text-accent-600'
                      }`}
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      {q.in_mistake_notebook
                        ? 'Đã lưu vào Sổ tay'
                        : syncingIdx === q.question_index
                        ? 'Đang lưu...'
                        : 'Lưu câu sai vào Sổ tay'}
                    </button>
                  )}
                </div>

                <MathText text={q.content} block className="text-sm font-medium text-ink" />

                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-line bg-surface px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase text-ink-muted">Bạn chọn</p>
                    <p className="mt-0.5 text-xs font-medium text-ink">
                      {formatReviewAnswer(q.user_answer, q.options)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-line bg-surface px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase text-ink-muted">Đáp án đúng</p>
                    <p className="mt-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {data.answers_hidden
                        ? 'Đang ẩn theo cài đặt đề thi'
                        : formatReviewAnswer(q.correct_answer, q.options)}
                    </p>
                  </div>
                </div>

                {q.explanation && !data.answers_hidden && (
                  <div className="mt-2.5 rounded-lg border border-line bg-surface/80 p-3 text-xs text-ink-secondary">
                    <strong className="text-ink">Giải thích:</strong>{' '}
                    <MathText text={q.explanation} />
                  </div>
                )}
              </div>
            ))}
            </>
          )}
        </div>

        {/* Footer */}
        {data && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-muted/30 px-5 py-3">
            <button type="button" onClick={onClose} className="btn-secondary min-h-[34px] text-xs">
              Đóng
            </button>
            {data.exam_code && (
              <Link
                to={`/exam/${encodeURIComponent(data.exam_code)}`}
                onClick={onClose}
                className="btn-accent min-h-[34px] px-3.5 text-xs font-semibold"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Làm lại đề này
              </Link>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
