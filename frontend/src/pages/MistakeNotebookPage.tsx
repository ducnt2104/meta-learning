import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BookOpenCheck,
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Layers,
  List,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { MarkdownRichBlock } from '@/components/MarkdownRichBlock';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { awardMetaLearnCoin, getUtc7DateString } from '@/contexts/EconomyContext';
import {
  api,
  explainQuestion,
  explainQuestionStream,
  getMistakesV2,
  reviewMistake,
  shareMistakeDeck,
} from '@/lib/api';
import { formatDateTime, optionLetter } from '@/lib/format';
import type { MistakeNotebookEntry, SharedMistakeDeck } from '@/types/v2';
import { COGNITIVE_LABELS, formatCenti, SECTION_SHORT_LABELS } from '@/types/v2';

type ExtendedMistakeEntry = MistakeNotebookEntry & {
  question_image_url?: string | null;
  options_snapshot?: string[];
  correct_answer_display?: string;
  user_wrong_answer_display?: string;
  explanation_snapshot?: string;
  sm2_ease_factor?: number;
  sm2_interval_days?: number;
  sm2_repetitions?: number;
};

function safeQuestionText(entry: ExtendedMistakeEntry): string {
  const snap = entry?.question_snapshot;
  if (snap && typeof snap.content === 'string' && snap.content.trim()) {
    return snap.content;
  }
  return 'Nội dung câu hỏi đang được đồng bộ lại.';
}

function safeOptions(entry: ExtendedMistakeEntry): string[] {
  if (Array.isArray(entry?.options_snapshot) && entry.options_snapshot.length > 0) {
    return entry.options_snapshot;
  }
  const snap = entry?.question_snapshot;
  if (snap && Array.isArray(snap.options)) {
    return snap.options;
  }
  return [];
}

function safeImageUrl(entry: ExtendedMistakeEntry): string | null {
  return entry?.question_image_url || entry?.question_snapshot?.image_url || null;
}

function safeCorrectAnswer(entry: ExtendedMistakeEntry): string {
  if (typeof entry?.correct_answer_display === 'string' && entry.correct_answer_display.trim()) {
    return entry.correct_answer_display;
  }
  const snap = entry?.question_snapshot;
  if (!snap) return '—';
  if (typeof snap.correct_index === 'number' && Array.isArray(snap.options) && snap.options[snap.correct_index]) {
    return `${optionLetter(snap.correct_index)}. ${snap.options[snap.correct_index]}`;
  }
  if (Array.isArray(snap.accepted_answers) && snap.accepted_answers.length > 0) {
    return snap.accepted_answers.join(' / ');
  }
  if (Array.isArray(snap.true_false_items) && snap.true_false_items.length > 0) {
    return snap.true_false_items
      .map((it, i) => `${String.fromCharCode(97 + i)}) ${it.is_true ? 'Đúng' : 'Sai'}`)
      .join(' • ');
  }
  if (snap.sample_answer) return snap.sample_answer;
  return '—';
}

function safeWrongAnswer(entry: ExtendedMistakeEntry): string {
  if (typeof entry?.user_wrong_answer_display === 'string' && entry.user_wrong_answer_display.trim()) {
    return entry.user_wrong_answer_display;
  }
  return entry?.last_user_answer_summary || 'Chưa trả lời';
}

function safeExplanation(entry: ExtendedMistakeEntry): string {
  if (typeof entry?.explanation_snapshot === 'string' && entry.explanation_snapshot.trim()) {
    return entry.explanation_snapshot;
  }
  return entry?.question_snapshot?.explanation || '';
}

function isDueNow(entry: ExtendedMistakeEntry): boolean {
  if (entry.mastered) return false;
  if (!entry.next_review_at_ms || entry.next_review_at_ms <= 0) return true;
  return entry.next_review_at_ms <= Date.now();
}

export function MistakeNotebookPage() {
  const toast = useToast();
  const navigate = useNavigate();

  const [entries, setEntries] = useState<ExtendedMistakeEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [dueToday, setDueToday] = useState(0);
  const [masteredCount, setMasteredCount] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 15;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'flashcard'>('list');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [dueOnly, setDueOnly] = useState(false);
  const [showMastered, setShowMastered] = useState(false);
  const [creatingExam, setCreatingExam] = useState(false);

  // Flashcard state
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  // Opt-in AI Explanation per question
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>({});
  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);

  // Public Share Modal
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareTitle, setShareTitle] = useState('');
  const [shareDesc, setShareDesc] = useState('');
  const [shareSubject, setShareSubject] = useState('');
  const [shareSlug, setShareSlug] = useState('');
  const [sharing, setSharing] = useState(false);
  const [sharedDeck, setSharedDeck] = useState<SharedMistakeDeck | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await getMistakesV2({
        page,
        limit,
        subject: subjectFilter || undefined,
        due_only: dueOnly || undefined,
        mastered: showMastered ? undefined : false,
      });

      const list: ExtendedMistakeEntry[] = Array.isArray(res)
        ? (res as unknown as ExtendedMistakeEntry[])
        : Array.isArray(res?.items)
        ? (res.items as ExtendedMistakeEntry[])
        : [];

      const safeList = list.filter((x): x is ExtendedMistakeEntry => Boolean(x && typeof x === 'object' && x.id));
      setEntries(safeList);
      setTotal(typeof res?.total === 'number' ? res.total : safeList.length);
      setDueToday(typeof res?.due_today === 'number' ? res.due_today : safeList.filter(isDueNow).length);
      setMasteredCount(
        typeof res?.mastered_count === 'number'
          ? res.mastered_count
          : safeList.filter((x) => Boolean(x.mastered)).length
      );
    } catch (err) {
      setEntries([]);
      setLoadError(err instanceof Error ? err.message : 'Không tải được Sổ tay câu sai. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  }, [page, limit, subjectFilter, dueOnly, showMastered]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
    setCardIdx(0);
    setFlipped(false);
  }, [subjectFilter, dueOnly, showMastered]);

  const handleToggleMastered = async (id: string) => {
    try {
      await api.post(`/api/mistakes/${encodeURIComponent(id)}/toggle-mastered`);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được trạng thái.');
    }
  };

  const handleCreateReviewExam = async () => {
    setCreatingExam(true);
    try {
      const exam = await api.post<{ share_code: string }>('/api/mistakes/create-review-exam', {
        limit: 20,
      });
      toast.success('Đã tạo đề luyện lại các câu từng sai!');
      navigate(`/exam/${exam.share_code}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa có câu sai nào để tạo đề.');
    } finally {
      setCreatingExam(false);
    }
  };

  const handleExplainWithAi = async (entry: ExtendedMistakeEntry) => {
    if (aiLoadingId) return;
    setAiLoadingId(entry.id);
    setAiExplanations((prev) => ({ ...prev, [entry.id]: '' }));

    const snap = entry.question_snapshot;
    const qType = entry.question_type || snap?.question_type || 'MCQ_SINGLE';
    const wrongText = safeWrongAnswer(entry);
    const correctText = safeCorrectAnswer(entry);

    const payload = {
      exam_id: entry.exam_id || undefined,
      question_id: entry.question_id || entry.id,
      question_content: safeQuestionText(entry),
      question_type: qType,
      options: safeOptions(entry),
      statements: Array.isArray(snap?.true_false_items) ? snap.true_false_items : undefined,
      correct_index: typeof snap?.correct_index === 'number' ? snap.correct_index : undefined,
      accepted_answers: Array.isArray(snap?.accepted_answers) ? snap.accepted_answers : undefined,
      user_short_answer: qType === 'SHORT_ANSWER' ? wrongText : undefined,
      essay_text: qType === 'ESSAY' ? wrongText : undefined,
      sample_answer: snap?.sample_answer ?? undefined,
      user_answer: wrongText,
      correct_answer: correctText,
      subject: entry.subject || undefined,
    };

    try {
      let acc = '';
      await explainQuestionStream(payload, (ev) => {
        let txt = '';
        try {
          const obj = JSON.parse(ev.data) as Record<string, unknown>;
          txt = String(
            obj.delta || obj.chunk || obj.text || obj.explanation || obj.explanation_markdown || ''
          );
        } catch {
          txt = ev.data;
        }
        if (txt) {
          acc += txt;
          setAiExplanations((prev) => ({ ...prev, [entry.id]: acc }));
        }
      });

      if (!acc.trim()) {
        const res = await explainQuestion(payload);
        setAiExplanations((prev) => ({
          ...prev,
          [entry.id]:
            res.explanation ||
            res.explanation_markdown ||
            'AI chưa tạo được lời giải cho câu hỏi này.',
        }));
      }
    } catch {
      try {
        const res = await explainQuestion(payload);
        setAiExplanations((prev) => ({
          ...prev,
          [entry.id]:
            res.explanation ||
            res.explanation_markdown ||
            'AI chưa tạo được lời giải cho câu hỏi này.',
        }));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Không thể nhờ AI giải thích lúc này.');
      }
    } finally {
      setAiLoadingId(null);
    }
  };

  const handleRateFlashcard = async (entry: ExtendedMistakeEntry, quality: 1 | 3 | 4 | 5) => {
    setReviewingId(entry.id);
    try {
      const updated = (await reviewMistake(entry.id, quality)) as ExtendedMistakeEntry;
      setEntries((prev) => prev.map((it) => (it.id === entry.id ? { ...it, ...updated } : it)));
      awardMetaLearnCoin({
        reason: 'mistake_review',
        idempotencyKey: `mistake_review_${entry.id}_${getUtc7DateString()}`,
        label: 'Ôn tập thẻ câu sai (+15 MLC)',
      });
      const labels: Record<1 | 3 | 4 | 5, string> = {
        1: 'Đã đặt lại lịch ôn sớm (Quên)',
        3: 'Đã cập nhật lịch lặp lại (Khó)',
        4: 'Tuyệt vời! Đã giãn lịch ôn tập (Nhớ tốt)',
        5: 'Xuất sắc! Đã ghi nhận thành thạo (Rất dễ)',
      };
      toast.success(labels[quality]);
      setFlipped(false);
      setCardIdx((idx) => (idx + 1 < flashcardList.length ? idx + 1 : 0));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không lưu được kết quả ôn tập.');
    } finally {
      setReviewingId(null);
    }
  };

  const handleShareDeckSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareTitle.trim()) return;
    setSharing(true);
    try {
      const deck = await shareMistakeDeck({
        title: shareTitle.trim(),
        description: shareDesc.trim() || undefined,
        subject: shareSubject.trim() || subjectFilter || undefined,
        custom_slug: shareSlug.trim() || undefined,
        mistake_ids: entries.map((x) => x.id),
      });
      setSharedDeck(deck);
      toast.success('Đã tạo bộ Sổ tay chia sẻ công khai!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tạo liên kết chia sẻ.');
    } finally {
      setSharing(false);
    }
  };

  const subjects = useMemo(() => {
    const s = new Set<string>();
    for (const e of entries) {
      if (e.subject) s.add(e.subject);
    }
    return Array.from(s).sort();
  }, [entries]);

  const flashcardList = useMemo(() => {
    const due = entries.filter(isDueNow);
    return due.length > 0 ? due : entries;
  }, [entries]);

  const currentCard = flashcardList.length > 0 ? flashcardList[cardIdx % flashcardList.length] : null;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const publicShareUrl = sharedDeck ? `${window.location.origin}/public/mistakes/${sharedDeck.slug}` : '';

  return (
    <Layout>
      <div className="space-y-6">
        {/* Top Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-surface-muted p-1 text-xs font-medium">
            <Link
              to="/library"
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-ink-muted transition-colors hover:text-ink"
            >
              <Box className="h-3.5 w-3.5" />
              Thư viện 2D/3D
            </Link>
            <Link
              to="/learn"
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-ink-muted transition-colors hover:text-ink"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Học thích ứng AI
            </Link>
            <Link
              to="/mistakes"
              className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-3.5 py-2 text-ink shadow-sm"
            >
              <BookOpenCheck className="h-3.5 w-3.5 text-accent-600" />
              Sổ tay câu sai
            </Link>
          </div>
        </div>

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-ink">Sổ tay Câu Sai & Lặp lại Thông minh</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Lưu giữ nguyên vẹn câu hỏi từng sai, ôn tập bằng thẻ ghi nhớ ngắt quãng và chia sẻ bộ câu hay với bạn bè.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSharedDeck(null);
                setShareTitle(`Bộ câu ôn tập cần lưu ý${subjectFilter ? ` — ${subjectFilter}` : ''}`);
                setShowShareModal(true);
              }}
              disabled={entries.length === 0}
              className="btn-secondary text-xs"
            >
              <Share2 className="h-3.5 w-3.5" /> Chia sẻ Bộ Sổ tay Công khai
            </button>
            <button
              type="button"
              onClick={handleCreateReviewExam}
              disabled={creatingExam || entries.length === 0}
              className="btn-accent text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {creatingExam ? 'Đang tạo đề...' : 'Tạo đề ôn lại các câu sai'}
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="card p-4">
            <p className="text-xs text-ink-muted">Tổng câu trong sổ tay</p>
            <p className="mt-1 font-mono text-2xl font-bold text-ink tabular-nums">{total}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-ink-muted">Cần ôn hôm nay</p>
            <p className="mt-1 font-mono text-2xl font-bold text-status-warning tabular-nums">{dueToday}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-ink-muted">Đã hiểu vững</p>
            <p className="mt-1 font-mono text-2xl font-bold text-status-success tabular-nums">{masteredCount}</p>
          </div>
        </div>

        {/* Mode Switch & Filters */}
        <div className="card flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs">
          <div className="flex gap-1 rounded-lg bg-surface-muted p-1 font-medium">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                viewMode === 'list' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <List className="h-3.5 w-3.5" /> Danh sách chi tiết
            </button>
            <button
              type="button"
              data-tour-id="mistake-flashcard-btn"
              onClick={() => {
                setViewMode('flashcard');
                setCardIdx(0);
                setFlipped(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                viewMode === 'flashcard' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Layers className="h-3.5 w-3.5" /> Ôn tập Flashcard ({flashcardList.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {subjects.length > 0 && (
              <select
                className="input w-auto py-1.5 text-xs"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
              >
                <option value="">Tất cả môn học</option>
                {subjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            )}
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-ink-secondary">
              <input type="checkbox" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} />
              Chỉ câu đến hạn ôn
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-ink-secondary">
              <input type="checkbox" checked={showMastered} onChange={(e) => setShowMastered(e.target.checked)} />
              Hiện câu đã thành thạo
            </label>
          </div>
        </div>

        {/* Body */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card h-32 animate-pulse bg-surface-muted/60" />
            ))}
          </div>
        ) : loadError ? (
          <div className="card flex flex-col items-center justify-center gap-3 border-rose-300 bg-rose-50/40 p-8 text-center dark:border-rose-900/60 dark:bg-rose-950/20">
            <AlertCircle className="h-8 w-8 text-status-danger" />
            <div>
              <h3 className="text-base font-semibold text-ink">Không thể tải Sổ tay câu sai</h3>
              <p className="mt-1 text-xs text-ink-muted">{loadError}</p>
            </div>
            <button type="button" onClick={load} className="btn-accent text-xs">
              <RefreshCw className="h-3.5 w-3.5" /> Thử tải lại
            </button>
          </div>
        ) : entries.length === 0 ? (
          <EmptyState
            icon={BookOpenCheck}
            title="Sổ tay đang trống!"
            description="Hoàn thành một đề thi — các câu làm sai hoặc chưa đạt điểm tối đa sẽ tự động được lưu giữ chi tiết tại đây để bạn ôn tập."
            action={
              <Link to="/join" className="btn-accent text-xs">
                Vào phòng thi luyện tập ngay
              </Link>
            }
          />
        ) : viewMode === 'flashcard' && currentCard ? (
          /* FLASHCARD SM-2 STUDY MODE */
          <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>
                Thẻ {(cardIdx % flashcardList.length) + 1} / {flashcardList.length}
              </span>
              <span>
                Chu kỳ hiện tại: {currentCard.sm2_interval_days ?? 1} ngày • Chuỗi nhớ: {currentCard.correct_streak ?? 0}
              </span>
            </div>

            <div className="card space-y-5 p-6">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="badge-accent font-mono">
                  {SECTION_SHORT_LABELS[currentCard.section] || 'Câu hỏi'}
                </span>
                <span className="badge-neutral">
                  {COGNITIVE_LABELS[currentCard.cognitive_level] || 'Ôn tập'}
                </span>
                {currentCard.subject && <span className="badge-neutral">{currentCard.subject}</span>}
                <span className="badge-danger">Sai {currentCard.wrong_count || 1} lần</span>
              </div>

              <div className="reading-prose font-medium text-ink">
                <MathText text={safeQuestionText(currentCard)} block />
              </div>

              {safeImageUrl(currentCard) && (
                <img
                  src={safeImageUrl(currentCard)!}
                  alt="Hình minh họa câu hỏi"
                  className="max-h-64 rounded-xl border border-line object-contain"
                />
              )}

              {safeOptions(currentCard).length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {safeOptions(currentCard).map((opt, oi) => (
                    <div key={oi} className="rounded-xl border border-line bg-surface-muted/40 px-3 py-2 text-sm text-ink-secondary">
                      <strong className="mr-1.5 font-mono text-ink">{optionLetter(oi)}.</strong>
                      <MathText text={opt} />
                    </div>
                  ))}
                </div>
              )}

              {!flipped ? (
                <div className="border-t border-line pt-4 text-center">
                  <button type="button" onClick={() => setFlipped(true)} className="btn-accent px-6">
                    Lật thẻ xem đáp án & lời giải
                  </button>
                </div>
              ) : (
                <div className="space-y-4 border-t border-line pt-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-sm dark:border-rose-900/60 dark:bg-rose-950/35">
                      <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">Lần trước bạn chọn</p>
                      <MathText text={safeWrongAnswer(currentCard)} block className="mt-1 font-medium text-ink" />
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-sm dark:border-emerald-900/60 dark:bg-emerald-950/35">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Đáp án đúng</p>
                      <MathText text={safeCorrectAnswer(currentCard)} block className="mt-1 font-medium text-ink" />
                    </div>
                  </div>

                  {safeExplanation(currentCard) && (
                    <div className="rounded-xl border border-line bg-surface-muted/50 p-3.5 text-sm text-ink-secondary">
                      <p className="mb-1 text-xs font-semibold text-ink">Lời giải chi tiết</p>
                      <MathText text={safeExplanation(currentCard)} block />
                    </div>
                  )}

                  <div className="space-y-2">
                    <p className="text-center text-xs font-semibold text-ink-muted">
                      Đánh giá mức độ ghi nhớ của bạn để hệ thống lên lịch lặp lại thông minh:
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <button
                        type="button"
                        disabled={reviewingId === currentCard.id}
                        onClick={() => handleRateFlashcard(currentCard, 1)}
                        className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
                      >
                        Quên
                      </button>
                      <button
                        type="button"
                        disabled={reviewingId === currentCard.id}
                        onClick={() => handleRateFlashcard(currentCard, 3)}
                        className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
                      >
                        Khó
                      </button>
                      <button
                        type="button"
                        disabled={reviewingId === currentCard.id}
                        onClick={() => handleRateFlashcard(currentCard, 4)}
                        className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-200"
                      >
                        Nhớ tốt
                      </button>
                      <button
                        type="button"
                        disabled={reviewingId === currentCard.id}
                        onClick={() => handleRateFlashcard(currentCard, 5)}
                        className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
                      >
                        Rất dễ
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* LIST VIEW WITH IMMUTABLE SNAPSHOTS + OPT-IN AI EXPLAIN */
          <>
            <div className="space-y-4">
              {entries.map((entry) => {
                const options = safeOptions(entry);
                const imgUrl = safeImageUrl(entry);
                const explanation = safeExplanation(entry);
                const aiText = aiExplanations[entry.id];
                const isAiBusy = aiLoadingId === entry.id;

                return (
                  <div key={entry.id} className="card space-y-3.5 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="badge-accent font-mono">
                          {SECTION_SHORT_LABELS[entry.section] || 'Câu hỏi'}
                        </span>
                        <span className="badge-neutral">
                          {COGNITIVE_LABELS[entry.cognitive_level] || 'Ôn tập'}
                        </span>
                        {entry.subject && <span className="badge-neutral">{entry.subject}</span>}
                        <span className="badge-danger">Sai {entry.wrong_count || 1} lần</span>
                        <span className="badge-neutral font-mono">
                          {formatCenti(entry.last_score_centi)}/{formatCenti(entry.max_score_centi)}đ
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleMastered(entry.id)}
                        className={`btn-secondary min-h-[34px] px-2.5 py-1 text-xs ${
                          entry.mastered ? 'text-status-success' : ''
                        }`}
                      >
                        {entry.mastered ? (
                          <>
                            <RotateCcw className="h-3 w-3" /> Đánh dấu ôn lại
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3 w-3" /> Đã hiểu vững
                          </>
                        )}
                      </button>
                    </div>

                    <div className="reading-prose font-medium text-ink">
                      <MathText text={safeQuestionText(entry)} block />
                    </div>

                    {imgUrl && (
                      <img
                        src={imgUrl}
                        alt="Hình minh họa câu hỏi"
                        className="max-h-60 rounded-xl border border-line object-contain"
                        loading="lazy"
                      />
                    )}

                    {options.length > 0 && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {options.map((opt, oi) => {
                          const isCorrectOpt = entry.question_snapshot?.correct_index === oi;
                          return (
                            <div
                              key={oi}
                              className={`rounded-lg border px-3 py-2 text-sm ${
                                isCorrectOpt
                                  ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                                  : 'border-line bg-surface-muted/40 text-ink-secondary'
                              }`}
                            >
                              <strong className="mr-1.5 font-mono">{optionLetter(oi)}.</strong>
                              <MathText text={opt} />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-xs dark:border-rose-900/60 dark:bg-rose-950/30">
                        <span className="font-semibold text-rose-700 dark:text-rose-300">Câu trả lời của bạn:</span>
                        <MathText text={safeWrongAnswer(entry)} block className="mt-1 text-sm font-medium text-ink" />
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300">Đáp án đúng:</span>
                        <MathText text={safeCorrectAnswer(entry)} block className="mt-1 text-sm font-medium text-ink" />
                      </div>
                    </div>

                    {explanation && (
                      <div className="rounded-xl border border-line bg-surface-muted/50 p-3.5 text-sm text-ink-secondary">
                        <p className="mb-1 text-xs font-semibold text-ink">Lời giải tham khảo</p>
                        <MathText text={explanation} block />
                      </div>
                    )}

                    {/* Opt-in AI Explain Button */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                      <p className="text-xs text-ink-muted">
                        Từ đề: <strong className="text-ink">{entry.exam_title || entry.subject || 'Đề luyện tập'}</strong>
                        {entry.last_wrong_at ? ` · ${formatDateTime(entry.last_wrong_at)}` : ''}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleExplainWithAi(entry)}
                        disabled={isAiBusy}
                        className="btn-secondary min-h-[34px] px-3 py-1 text-xs"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-accent-600" />
                        {isAiBusy ? 'AI đang giải thích...' : '✨ Hỏi AI giải thích câu này'}
                      </button>
                    </div>

                    {aiText !== undefined && (aiText || isAiBusy) && (
                      <div className="rounded-xl border border-accent-200 bg-accent-50/40 p-4 dark:border-accent-900/60 dark:bg-accent-950/25">
                        <p className="mb-2 text-xs font-semibold text-accent-700 dark:text-accent-300">
                          Giải thích chi tiết từ AI:
                        </p>
                        {aiText ? (
                          <MarkdownRichBlock markdown={aiText} />
                        ) : (
                          <p className="text-xs text-ink-muted">Đang phân tích lỗi sai và viết lời giải...</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-xs text-ink-muted">
                <span>
                  Trang {page}/{totalPages} ({total} câu)
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="btn-secondary min-h-[34px] px-2.5 text-xs"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Trước
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="btn-secondary min-h-[34px] px-2.5 text-xs"
                  >
                    Sau <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Share Public Mistake Deck Modal */}
      {showShareModal && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/55 p-4"
          onClick={() => setShowShareModal(false)}
        >
          <div
            className="w-full max-w-lg space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-ink">Chia sẻ Bộ Sổ tay Công khai</h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Tạo liên kết đẹp để chia sẻ các câu hỏi hay cần lưu ý cho bạn học hoặc lớp học.
                </p>
              </div>
              <button type="button" onClick={() => setShowShareModal(false)} className="rounded p-1 text-ink-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong>Bảo vệ quyền riêng tư:</strong> Toàn bộ điểm số cá nhân, số lần làm sai và đáp án bạn từng chọn sai sẽ được ẩn hoàn toàn khỏi liên kết công khai.
              </span>
            </div>

            {sharedDeck ? (
              <div className="space-y-3 rounded-xl border border-line bg-surface-muted/50 p-4 text-xs">
                <p className="font-semibold text-status-success">Liên kết chia sẻ đã sẵn sàng!</p>
                <div className="flex items-center gap-2">
                  <input className="input flex-1 font-mono text-xs" value={publicShareUrl} readOnly />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(publicShareUrl);
                      toast.success('Đã sao chép liên kết chia sẻ!');
                    }}
                    className="btn-accent min-h-[38px] text-xs"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </button>
                </div>
                <div className="flex justify-end">
                  <button type="button" onClick={() => setShowShareModal(false)} className="btn-secondary text-xs">
                    Hoàn tất
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleShareDeckSubmit} className="space-y-3">
                <div>
                  <label className="label">Tiêu đề bộ câu hỏi *</label>
                  <input
                    className="input"
                    value={shareTitle}
                    onChange={(e) => setShareTitle(e.target.value)}
                    placeholder="Ví dụ: Top câu dễ nhầm Chương Dao động cơ"
                    required
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label">Môn học</label>
                    <input
                      className="input"
                      value={shareSubject}
                      onChange={(e) => setShareSubject(e.target.value)}
                      placeholder="Toán học, Vật lí..."
                    />
                  </div>
                  <div>
                    <label className="label">Đường dẫn tùy chỉnh (không giới hạn độ dài)</label>
                    <input
                      className="input font-mono text-xs"
                      value={shareSlug}
                      onChange={(e) => setShareSlug(e.target.value)}
                      placeholder="bo-cau-hay-vat-ly-12"
                    />
                  </div>
                </div>
                <div>
                  <label className="label">Mô tả ngắn</label>
                  <textarea
                    className="input min-h-[68px]"
                    value={shareDesc}
                    onChange={(e) => setShareDesc(e.target.value)}
                    placeholder="Ghi chú ngắn cho người nhận bộ câu ôn tập..."
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowShareModal(false)} className="btn-secondary">
                    Hủy
                  </button>
                  <button type="submit" disabled={sharing} className="btn-accent">
                    <Share2 className="h-4 w-4" />
                    {sharing ? 'Đang tạo link...' : 'Tạo liên kết chia sẻ'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </Layout>
  );
}
