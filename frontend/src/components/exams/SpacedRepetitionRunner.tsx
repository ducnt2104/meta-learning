import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Brain,
  CheckCircle2,
  Eye,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { MathText } from '@/components/MathText';
import { useToast } from '@/contexts/ToastContext';
import { getSpacedRepetitionSession, submitMistakeReview } from '@/lib/api';
import {
  advanceSpacedSession,
  createSpacedSession,
  formatReviewAnswer,
  revealSpacedCard,
  type SpacedSessionState,
} from '@/lib/examStudioHelpers';

const RATING_BUTTONS: Array<{
  quality: number;
  label: string;
  hint: string;
  cls: string;
}> = [
  {
    quality: 1,
    label: 'Quên',
    hint: 'Ôn lại sớm',
    cls: 'border-rose-500/40 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300',
  },
  {
    quality: 3,
    label: 'Khó',
    hint: 'Nhớ lờ mờ',
    cls: 'border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300',
  },
  {
    quality: 4,
    label: 'Tốt',
    hint: 'Nhớ chính xác',
    cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300',
  },
  {
    quality: 5,
    label: 'Dễ',
    hint: 'Thành thạo',
    cls: 'border-accent-500/40 bg-accent-500/10 text-accent-700 hover:bg-accent-500/20 dark:text-accent-300',
  },
];

export function SpacedRepetitionRunner({
  open,
  subject,
  onClose,
  onCompleted,
}: {
  open: boolean;
  subject?: string;
  onClose: () => void;
  onCompleted?: () => void;
}) {
  const toast = useToast();
  const [session, setSession] = useState<SpacedSessionState>(() => createSpacedSession([]));
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadSession = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getSpacedRepetitionSession(15, subject || undefined);
      setSession(createSpacedSession(Array.isArray(res.items) ? res.items : []));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được phiên ôn tập ngắt quãng.');
      setSession(createSpacedSession([]));
    } finally {
      setLoading(false);
    }
  }, [subject]);

  useEffect(() => {
    if (open) {
      void loadSession();
    }
  }, [open, loadSession]);

  if (!open || typeof document === 'undefined') return null;

  const currentCard = !session.completed ? session.cards[session.currentIndex] : null;
  const totalCards = session.cards.length;
  const progressPct =
    totalCards > 0 ? Math.min(100, Math.round((session.reviewedCount / totalCards) * 100)) : 0;

  const handleRateCard = async (quality: number) => {
    if (!currentCard || submitting) return;
    const cardId = currentCard.mistake_id || currentCard.id;
    setSubmitting(true);
    try {
      await submitMistakeReview(cardId, quality);
      const next = advanceSpacedSession(session, quality);
      setSession(next);
      if (next.completed) {
        onCompleted?.();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không lưu được kết quả ôn tập.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (session.reviewedCount > 0) {
      onCompleted?.();
    }
    onClose();
  };

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/65 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Phiên ôn tập ngắt quãng câu sai"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-600/15 text-accent-600">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">Ôn tập ngắt quãng thông minh</h2>
              <p className="text-[11px] text-ink-muted">
                {totalCards > 0
                  ? `Tiến độ: ${session.reviewedCount}/${totalCards} thẻ`
                  : 'Tự động ưu tiên các câu sai đến hạn'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng phiên ôn tập"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Progress Bar */}
        {totalCards > 0 && (
          <div className="h-1.5 w-full bg-surface-muted">
            <div
              className="h-full bg-accent-600 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex items-center justify-center py-14 text-ink-muted">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-accent-600" />
              Đang chuẩn bị thẻ ôn tập...
            </div>
          ) : error ? (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-rose-700 dark:text-rose-300">
              {error}
            </p>
          ) : totalCards === 0 ? (
            <div className="flex flex-col items-center justify-center space-y-3 py-12 text-center">
              <Sparkles className="h-10 w-10 text-emerald-500" />
              <h3 className="text-base font-bold text-ink">Chưa có câu sai nào cần ôn lúc này!</h3>
              <p className="max-w-md text-xs text-ink-muted">
                Khi làm đề thi, bạn có thể bấm &ldquo;Lưu câu sai vào Sổ tay&rdquo; để hệ thống lập lịch ôn tập ngắt quãng tự động.
              </p>
              <button type="button" onClick={onClose} className="btn-accent text-xs">
                Quay lại Phòng thi
              </button>
            </div>
          ) : session.completed ? (
            <div className="flex flex-col items-center justify-center space-y-4 py-10 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-ink">Hoàn thành phiên ôn tập!</h3>
                <p className="mt-1 text-xs text-ink-muted">
                  Lịch ôn tiếp theo của từng thẻ đã được cập nhật theo đường cong ghi nhớ cá nhân.
                </p>
              </div>
              <div className="grid w-full max-w-sm grid-cols-3 gap-2">
                <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                  <p className="text-[11px] text-ink-muted">Đã ôn</p>
                  <p className="font-mono text-lg font-bold text-ink">{session.reviewedCount}</p>
                </div>
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Nhớ tốt</p>
                  <p className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-300">
                    {session.recalledCount}
                  </p>
                </div>
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
                  <p className="text-[11px] text-rose-700 dark:text-rose-300">Cần ôn lại</p>
                  <p className="font-mono text-lg font-bold text-rose-700 dark:text-rose-300">
                    {session.againCount}
                  </p>
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void loadSession()}
                  className="btn-secondary text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Ôn thêm lượt mới
                </button>
                <button type="button" onClick={onClose} className="btn-accent text-xs">
                  Hoàn tất
                </button>
              </div>
            </div>
          ) : currentCard ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-ink px-2 py-0.5 font-mono text-[11px] font-bold text-ink-inverse">
                    Thẻ {session.currentIndex + 1}/{totalCards}
                  </span>
                  {currentCard.subject && (
                    <span className="badge-accent">{currentCard.subject}</span>
                  )}
                  {currentCard.chapter && (
                    <span className="badge-neutral">{currentCard.chapter}</span>
                  )}
                </div>
                {typeof currentCard.wrong_count === 'number' && currentCard.wrong_count > 0 && (
                  <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    Từng sai {currentCard.wrong_count} lần
                  </span>
                )}
              </div>

              <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
                <MathText
                  text={currentCard.question_content}
                  block
                  className="text-sm font-medium leading-relaxed text-ink"
                />
                {currentCard.options && currentCard.options.length > 0 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {currentCard.options.map((opt, oi) => (
                      <div
                        key={oi}
                        className="rounded-xl border border-line bg-surface-muted/40 px-3 py-2 text-xs text-ink-secondary"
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

              {!session.revealed ? (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setSession((prev) => revealSpacedCard(prev))}
                    className="btn-accent min-h-[42px] px-6 text-xs font-semibold"
                  >
                    <Eye className="h-4 w-4" /> Hiện đáp án & giải thích
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                      Đáp án chính xác
                    </p>
                    <div className="text-sm font-semibold text-ink">
                      <MathText
                        text={
                          currentCard.correct_answer_display ||
                          formatReviewAnswer(currentCard.correct_answer, currentCard.options)
                        }
                      />
                    </div>
                    {currentCard.explanation && (
                      <div className="border-t border-emerald-500/20 pt-2 text-xs text-ink-secondary">
                        <strong className="text-ink">Giải thích:</strong>{' '}
                        <MathText text={currentCard.explanation} />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="text-center text-xs font-semibold text-ink-secondary">
                      Mức độ ghi nhớ của bạn cho câu này?
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {RATING_BUTTONS.map((btn) => (
                        <button
                          key={btn.quality}
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleRateCard(btn.quality)}
                          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border px-3 py-2.5 text-center transition-colors disabled:opacity-50 ${btn.cls}`}
                        >
                          <span className="text-xs font-bold">
                            {btn.label} [{btn.quality}]
                          </span>
                          <span className="text-[10px] opacity-80">{btn.hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
