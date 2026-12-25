import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Clock,
  FileText,
  Layers,
  Loader2,
  Play,
  Star,
  Users,
  X,
} from 'lucide-react';
import { MathText } from '@/components/MathText';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { getPublicExamPreview, rateExam, toggleExamBookmark } from '@/lib/api';
import {
  examDifficultyLabel,
  sanitizePreviewSampleQuestion,
} from '@/lib/examStudioHelpers';
import type { PublicExamPreview } from '@/types';

const QTYPE_LABEL: Record<string, string> = {
  MCQ_SINGLE: 'Trắc nghiệm',
  TRUE_FALSE_GROUP: 'Đúng / Sai',
  SHORT_ANSWER: 'Trả lời ngắn',
  ESSAY: 'Tự luận',
};

export function ExamPreviewModal({
  open,
  examId,
  onClose,
  onStatsUpdated,
}: {
  open: boolean;
  examId: string | null;
  onClose: () => void;
  onStatsUpdated?: (patch: {
    id: string;
    is_bookmarked?: boolean;
    bookmark_count?: number;
    rating_avg?: number;
    rating_count?: number;
  }) => void;
}) {
  const { isAuthenticated } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [preview, setPreview] = useState<PublicExamPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hoverStar, setHoverStar] = useState(0);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);

  useEffect(() => {
    if (!open || !examId) {
      setPreview(null);
      setError('');
      return;
    }
    let alive = true;
    setLoading(true);
    setError('');
    void getPublicExamPreview(examId)
      .then((res) => {
        if (!alive) return;
        const safeSamples = Array.isArray(res.sample_questions)
          ? res.sample_questions
              .slice(0, 3)
              .map((q, idx) =>
                sanitizePreviewSampleQuestion(q as unknown as Record<string, unknown>, idx)
              )
          : [];
        setPreview({
          ...res,
          sample_questions: safeSamples,
        });
      })
      .catch((err) => {
        if (alive) {
          setError(err instanceof Error ? err.message : 'Không tải được bản xem trước đề thi.');
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, examId]);

  if (!open || !examId || typeof document === 'undefined') return null;

  const handleBookmark = async () => {
    if (!preview) return;
    if (!isAuthenticated) {
      toast.info('Vui lòng đăng nhập để lưu đề thi yêu thích.');
      navigate('/login');
      return;
    }
    setBookmarkBusy(true);
    try {
      const res = await toggleExamBookmark(preview.id, !preview.is_bookmarked);
      setPreview((prev) =>
        prev
          ? {
              ...prev,
              is_bookmarked: res.is_bookmarked,
              bookmark_count: res.bookmark_count,
            }
          : prev
      );
      onStatsUpdated?.({
        id: preview.id,
        is_bookmarked: res.is_bookmarked,
        bookmark_count: res.bookmark_count,
      });
      toast.success(res.is_bookmarked ? 'Đã lưu đề vào danh sách yêu thích.' : 'Đã bỏ lưu đề.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái lưu.');
    } finally {
      setBookmarkBusy(false);
    }
  };

  const handleRate = async (stars: number) => {
    if (!preview) return;
    if (!isAuthenticated) {
      toast.info('Vui lòng đăng nhập để đánh giá đề thi.');
      navigate('/login');
      return;
    }
    setRatingBusy(true);
    try {
      const res = await rateExam(preview.id, stars);
      setPreview((prev) =>
        prev
          ? {
              ...prev,
              my_rating: res.my_rating,
              rating_avg: res.rating_avg,
              rating_count: res.rating_count,
            }
          : prev
      );
      onStatsUpdated?.({
        id: preview.id,
        rating_avg: res.rating_avg,
        rating_count: res.rating_count,
      });
      toast.success(`Cảm ơn bạn đã đánh giá ${stars} sao cho đề thi!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gửi đánh giá lúc này.');
    } finally {
      setRatingBusy(false);
    }
  };

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/65 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Xem trước cấu trúc đề thi"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden text-xs shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-ink">
              {preview?.title || 'Xem trước đề thi'}
            </h2>
            {preview && (
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Tác giả: <strong>{preview.creator_name}</strong> · Mã đề:{' '}
                <code className="font-mono font-semibold text-ink">{preview.code}</code>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng xem trước"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-ink-muted">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-accent-600" />
              Đang tải cấu trúc đề thi...
            </div>
          ) : error || !preview ? (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-rose-700 dark:text-rose-300">
              {error || 'Không tìm thấy đề thi.'}
            </p>
          ) : (
            <>
              {/* Badges + Meta */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {preview.subject && <span className="badge-accent">{preview.subject}</span>}
                  {preview.grade && <span className="badge-neutral">{preview.grade}</span>}
                  {preview.chapter && <span className="badge-neutral">{preview.chapter}</span>}
                  <span className="badge-neutral">{examDifficultyLabel(preview.difficulty)}</span>
                </div>

                {preview.description && (
                  <p className="text-sm leading-relaxed text-ink-secondary">{preview.description}</p>
                )}

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                    <p className="flex items-center gap-1 text-[11px] text-ink-muted">
                      <Clock className="h-3.5 w-3.5 text-accent-600" /> Thời lượng
                    </p>
                    <p className="mt-1 font-mono text-sm font-bold text-ink">
                      {preview.duration_minutes} phút
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                    <p className="flex items-center gap-1 text-[11px] text-ink-muted">
                      <FileText className="h-3.5 w-3.5 text-emerald-600" /> Số câu hỏi
                    </p>
                    <p className="mt-1 font-mono text-sm font-bold text-ink">
                      {preview.question_count} câu
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                    <p className="flex items-center gap-1 text-[11px] text-ink-muted">
                      <Users className="h-3.5 w-3.5 text-sky-600" /> Lượt làm
                    </p>
                    <p className="mt-1 font-mono text-sm font-bold text-ink">
                      {preview.attempts_count.toLocaleString('vi-VN')}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                    <p className="flex items-center gap-1 text-[11px] text-ink-muted">
                      <Star className="h-3.5 w-3.5 text-amber-500" /> Đánh giá
                    </p>
                    <p className="mt-1 font-mono text-sm font-bold text-ink">
                      {preview.rating_count > 0
                        ? `${preview.rating_avg.toFixed(1)} (${preview.rating_count})`
                        : 'Chưa có'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Structure Breakdown (part_counts) */}
              <div className="space-y-2 rounded-xl border border-line bg-surface-muted/30 p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-secondary">
                  <Layers className="h-3.5 w-3.5 text-accent-600" />
                  Cấu trúc đề thi
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: 'Trắc nghiệm', count: preview.part_counts?.mcq ?? 0 },
                    { label: 'Đúng / Sai', count: preview.part_counts?.true_false ?? 0 },
                    { label: 'Trả lời ngắn', count: preview.part_counts?.short_answer ?? 0 },
                    { label: 'Tự luận', count: preview.part_counts?.essay ?? 0 },
                  ].map((part) => (
                    <div
                      key={part.label}
                      className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-2"
                    >
                      <span className="text-ink-secondary">{part.label}</span>
                      <span className="font-mono font-bold text-ink">{part.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sanitized Sample Questions (strictly NO answers) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-ink-secondary">
                    Câu hỏi minh họa (không hiển thị đáp án)
                  </h3>
                  <span className="text-[11px] text-ink-muted">
                    {preview.sample_questions.length}/{preview.question_count} câu
                  </span>
                </div>
                {preview.sample_questions.length === 0 ? (
                  <p className="rounded-xl border border-line bg-surface-muted/30 p-3 text-ink-muted">
                    Chưa có câu hỏi minh họa cho đề thi này.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {preview.sample_questions.map((q, idx) => (
                      <div
                        key={`${q.index}-${idx}`}
                        className="rounded-xl border border-line bg-surface p-3.5"
                      >
                        <div className="mb-1.5 flex items-center gap-2">
                          <span className="rounded bg-ink px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink-inverse">
                            Câu {q.index + 1}
                          </span>
                          <span className="badge-neutral text-[10px]">
                            {QTYPE_LABEL[q.question_type] || q.question_type}
                          </span>
                        </div>
                        <MathText text={q.content} block className="text-sm text-ink" />
                        {q.options && q.options.length > 0 && (
                          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                            {q.options.map((opt, oi) => (
                              <div
                                key={oi}
                                className="rounded-lg border border-line bg-surface-muted/40 px-2.5 py-1.5 text-xs text-ink-secondary"
                              >
                                <strong className="mr-1 font-mono text-ink">
                                  {String.fromCharCode(65 + oi)}.
                                </strong>
                                <MathText text={opt} />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Interactive Rating Widget */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/35 p-3.5">
                <div>
                  <p className="font-semibold text-ink">Đánh giá chất lượng đề thi</p>
                  <p className="text-[11px] text-ink-muted">
                    {preview.my_rating
                      ? `Bạn đã chấm ${preview.my_rating}/5 sao.`
                      : 'Nhấn chọn số sao để đánh giá giúp cộng đồng.'}
                  </p>
                </div>
                <div className="flex items-center gap-1" onMouseLeave={() => setHoverStar(0)}>
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = star <= (hoverStar || preview.my_rating || 0);
                    return (
                      <button
                        key={star}
                        type="button"
                        disabled={ratingBusy}
                        onMouseEnter={() => setHoverStar(star)}
                        onClick={() => void handleRate(star)}
                        className="rounded-lg p-1 transition-transform hover:scale-110 disabled:opacity-50"
                        aria-label={`Đánh giá ${star} sao`}
                      >
                        <Star
                          className={`h-5 w-5 ${
                            active
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-ink-muted/60 hover:text-amber-400'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        {preview && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-muted/30 px-5 py-3.5">
            <button
              type="button"
              disabled={bookmarkBusy}
              onClick={() => void handleBookmark()}
              className={`btn-secondary min-h-[36px] text-xs ${
                preview.is_bookmarked
                  ? 'border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  : ''
              }`}
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${preview.is_bookmarked ? 'fill-amber-500 text-amber-500' : ''}`}
              />
              {preview.is_bookmarked ? 'Đã lưu' : 'Lưu đề'} ({preview.bookmark_count})
            </button>

            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className="btn-secondary min-h-[36px] text-xs">
                Đóng
              </button>
              <Link
                to={`/exam/${encodeURIComponent(preview.code)}`}
                onClick={onClose}
                className="btn-accent min-h-[36px] px-4 text-xs font-semibold"
              >
                <Play className="h-3.5 w-3.5" /> Bắt đầu thi ngay
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
