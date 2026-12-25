import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  BookOpenCheck,
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Globe2,
  Layers,
  List,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { MarkdownRichBlock } from '@/components/MarkdownRichBlock';
import { MermaidBlock } from '@/components/MermaidBlock';
import { QuestionMediaBlocksRenderer } from '@/components/exams/QuestionMediaBlocksRenderer';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { awardMetaLearnCoin, getUtc7DateString } from '@/contexts/EconomyContext';
import {
  api,
  explainQuestion,
  explainQuestionStream,
  getMistakesV2,
  getPublicMistakeDecks,
  reviewMistake,
  shareMistakeDeck,
} from '@/lib/api';
import { formatDateTime, optionLetter } from '@/lib/format';
import {
  fsrsBatchPrioritize,
  fsrsSchedule,
  searchIndexBuild,
  searchIndexQuery,
} from '@/lib/wasm';
import type {
  FsrsRatingPreview,
  MistakeNotebookEntry,
  SharedMistakeDeck,
  TfStatementComparison,
} from '@/types/v2';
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

interface RetryDraftState {
  mcqIndex: number | null;
  tfAnswers: Record<string, boolean>;
  shortText: string;
  essayText: string;
  submitted: boolean;
  isCorrect: boolean | null;
  scoreSummary?: string;
}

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

function safeExplanation(entry: ExtendedMistakeEntry): string {
  if (typeof entry?.explanation_snapshot === 'string' && entry.explanation_snapshot.trim()) {
    return entry.explanation_snapshot;
  }
  return entry?.question_snapshot?.explanation || '';
}

function inferSelectedMcqIndex(entry: ExtendedMistakeEntry): number | null {
  if (typeof entry.student_selected_index === 'number' && entry.student_selected_index >= 0) {
    return entry.student_selected_index;
  }
  const raw = (entry.user_wrong_answer_display || entry.last_user_answer_summary || '').trim();
  const match = raw.match(/^([A-H])(?:\.|\)|\s|$)/i);
  if (match) {
    return match[1].toUpperCase().charCodeAt(0) - 65;
  }
  return null;
}

function parseLegacyTfFromSummary(raw: string): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  const regex = /\b([a-d])\s*[.):]\s*(Đúng|Sai|Đ|S|True|False)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(raw)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2].toLowerCase();
    map[key] = val === 'đúng' || val === 'đ' || val === 'true';
  }
  return map;
}

function buildTfComparisons(entry: ExtendedMistakeEntry): TfStatementComparison[] {
  if (Array.isArray(entry.tf_comparisons) && entry.tf_comparisons.length > 0) {
    return entry.tf_comparisons.map((row, idx) => {
      const label = row.label || String.fromCharCode(97 + idx);
      const isCorrect =
        typeof row.is_correct === 'boolean'
          ? row.is_correct
          : typeof row.student_answer === 'boolean' && typeof row.correct_answer === 'boolean'
          ? row.student_answer === row.correct_answer
          : false;
      return {
        ...row,
        id: row.id || label,
        label,
        is_correct: isCorrect,
      };
    });
  }

  const rawItems = entry.question_snapshot?.true_false_items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return [];
  }

  const orderedItems =
    Array.isArray(entry.tf_sub_item_order) && entry.tf_sub_item_order.length === rawItems.length
      ? entry.tf_sub_item_order.map((idx) => rawItems[idx]).filter(Boolean)
      : rawItems;

  const studentMap = entry.student_tf_answers || {};
  const correctMap = entry.tf_correct_map || {};
  const fallbackSummaryMap = parseLegacyTfFromSummary(
    entry.user_wrong_answer_display || entry.last_user_answer_summary || ''
  );

  return orderedItems.map((item, idx) => {
    const letter = String.fromCharCode(97 + idx);
    const idKey = item.id || letter;
    const studentVal =
      typeof studentMap[idKey] === 'boolean'
        ? studentMap[idKey]
        : typeof studentMap[letter] === 'boolean'
        ? studentMap[letter]
        : typeof fallbackSummaryMap[letter] === 'boolean'
        ? fallbackSummaryMap[letter]
        : null;

    const correctVal =
      typeof correctMap[idKey] === 'boolean'
        ? correctMap[idKey]
        : typeof correctMap[letter] === 'boolean'
        ? correctMap[letter]
        : typeof item.is_true === 'boolean'
        ? item.is_true
        : null;

    return {
      id: idKey,
      label: letter,
      content: item.content,
      student_answer: studentVal,
      correct_answer: correctVal,
      is_correct:
        typeof studentVal === 'boolean' && typeof correctVal === 'boolean'
          ? studentVal === correctVal
          : false,
    };
  });
}

function safeCorrectAnswer(entry: ExtendedMistakeEntry): string {
  if (typeof entry?.correct_answer_display === 'string' && entry.correct_answer_display.trim()) {
    return entry.correct_answer_display;
  }
  const snap = entry?.question_snapshot;
  if (!snap) return '—';
  if (
    typeof snap.correct_index === 'number' &&
    Array.isArray(snap.options) &&
    snap.options[snap.correct_index]
  ) {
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
  if (typeof entry?.student_short_answer === 'string' && entry.student_short_answer.trim()) {
    return entry.student_short_answer;
  }
  if (typeof entry?.student_essay_text === 'string' && entry.student_essay_text.trim()) {
    return entry.student_essay_text;
  }
  if (typeof entry?.user_wrong_answer_display === 'string' && entry.user_wrong_answer_display.trim()) {
    return entry.user_wrong_answer_display;
  }
  return entry?.last_user_answer_summary || 'Chưa trả lời';
}

function normalizeShortAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/,/g, '.');
}

function isDueNow(entry: ExtendedMistakeEntry): boolean {
  if (entry.mastered) return false;
  if (!entry.next_review_at_ms || entry.next_review_at_ms <= 0) return true;
  return entry.next_review_at_ms <= Date.now();
}

function TfStatementComparisonList({ rows }: { rows: TfStatementComparison[] }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-ink-secondary">
        So sánh chi tiết 4 mệnh đề Đúng / Sai:
      </p>
      <div className="space-y-2">
        {rows.map((row) => {
          const hasStudent = typeof row.student_answer === 'boolean';
          const hasCorrect = typeof row.correct_answer === 'boolean';
          const matched = Boolean(hasStudent && hasCorrect && row.student_answer === row.correct_answer);
          const rowBorder = matched
            ? 'border-emerald-300/80 bg-emerald-50/45 dark:border-emerald-800/70 dark:bg-emerald-950/20'
            : 'border-rose-300/80 bg-rose-50/45 dark:border-rose-900/70 dark:bg-rose-950/20';

          return (
            <div
              key={row.id}
              className={`rounded-xl border p-3 transition-colors ${rowBorder}`}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 text-sm leading-relaxed text-ink">
                  <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-md bg-surface font-mono text-xs font-bold uppercase text-ink">
                    {row.label}
                  </span>
                  <MathText text={row.content} />
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      matched
                        ? 'border-emerald-400/70 bg-emerald-100/80 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-200'
                        : 'border-rose-400/70 bg-rose-100/80 text-rose-900 dark:border-rose-800 dark:bg-rose-950/70 dark:text-rose-200'
                    }`}
                  >
                    {matched ? (
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                    ) : (
                      <XCircle className="h-3 w-3 shrink-0" />
                    )}
                    <span>
                      Bạn chọn:{' '}
                      {hasStudent ? (row.student_answer ? 'Đúng' : 'Sai') : 'Bỏ trống'}
                    </span>
                  </span>

                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-700 dark:text-emerald-300">
                    <span>
                      Đáp án:{' '}
                      {hasCorrect ? (row.correct_answer ? 'Đúng' : 'Sai') : '—'}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MistakeNotebookPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [entries, setEntries] = useState<ExtendedMistakeEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [dueToday, setDueToday] = useState(0);
  const [masteredCount, setMasteredCount] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 15;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'flashcard' | 'community'>(() =>
    searchParams.get('tab') === 'community' ? 'community' : 'list'
  );
  const [publicDecks, setPublicDecks] = useState<SharedMistakeDeck[]>([]);
  const [loadingPublicDecks, setLoadingPublicDecks] = useState(false);

  useEffect(() => {
    if (searchParams.get('tab') === 'community') {
      setViewMode('community');
    }
  }, [searchParams]);

  useEffect(() => {
    if (viewMode !== 'community') return;
    let alive = true;
    setLoadingPublicDecks(true);
    void getPublicMistakeDecks()
      .then((res) => {
        if (!alive) return;
        const list = Array.isArray(res)
          ? res
          : Array.isArray(res?.items)
          ? res.items
          : [];
        setPublicDecks(list);
      })
      .catch((err) => {
        if (alive) {
          toast.error(
            err instanceof Error ? err.message : 'Không tải được bộ câu ôn tập cộng đồng.'
          );
          setPublicDecks([]);
        }
      })
      .finally(() => {
        if (alive) setLoadingPublicDecks(false);
      });
    return () => {
      alive = false;
    };
  }, [viewMode, toast]);
  const [subjectFilter, setSubjectFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [matchedIds, setMatchedIds] = useState<string[] | null>(null);
  const [fsrsOrderIds, setFsrsOrderIds] = useState<string[]>([]);
  const [cardPreviews, setCardPreviews] = useState<FsrsRatingPreview[]>([]);
  const [dueOnly, setDueOnly] = useState(false);
  const [showMastered, setShowMastered] = useState(false);
  const [creatingExam, setCreatingExam] = useState(false);

  // Flashcard state
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  // Inline "Làm lại câu này ngay" state per mistake id
  const [retryDrafts, setRetryDrafts] = useState<Record<string, RetryDraftState>>({});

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

  // Build <10ms WASM Vietnamese fuzzy index & FSRS-5 priority order whenever entries change
  useEffect(() => {
    let alive = true;
    const docs = entries.map((e) => ({
      id: e.id,
      question_content: safeQuestionText(e),
      content: `${safeQuestionText(e)} ${safeOptions(e).join(' ')} ${safeExplanation(e)}`,
      subject: e.subject || '',
      exam_title: e.exam_title || '',
      topic_tag: e.topic_tag || '',
      part: e.section || '',
      question_type: e.question_type || '',
      mastered: Boolean(e.mastered),
    }));
    void searchIndexBuild('wrong_questions', docs);

    const cards = entries.map((e) => ({
      id: e.id,
      stability: e.fsrs_stability ?? e.sm2_interval_days ?? 1,
      difficulty: e.fsrs_difficulty ?? 5,
      state: e.fsrs_state || (e.sm2_repetitions ? 'review' : 'new'),
      reps: e.fsrs_reps ?? e.sm2_repetitions ?? 0,
      lapses: e.fsrs_lapses ?? Math.max(0, (e.wrong_count || 1) - 1),
      last_review_ms: e.fsrs_last_review_ms ?? null,
      next_review_ms: e.next_review_at_ms ?? 0,
    }));
    void fsrsBatchPrioritize(cards, Date.now(), entries.length || 50).then((res) => {
      if (alive && Array.isArray(res?.items)) {
        setFsrsOrderIds(res.items.map((i) => i.id));
      }
    });
    return () => {
      alive = false;
    };
  }, [entries]);

  // Instant <10ms WASM fuzzy query over wrong_questions namespace
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setMatchedIds(null);
      return;
    }
    let alive = true;
    void searchIndexQuery('wrong_questions', q, {}, 200).then((res) => {
      if (alive) {
        setMatchedIds(res.results.map((r) => r.id));
      }
    });
    return () => {
      alive = false;
    };
  }, [searchQuery]);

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

  const openInlineRetry = (entry: ExtendedMistakeEntry) => {
    setRetryDrafts((prev) => ({
      ...prev,
      [entry.id]: {
        mcqIndex: null,
        tfAnswers: {},
        shortText: '',
        essayText: '',
        submitted: false,
        isCorrect: null,
      },
    }));
  };

  const closeInlineRetry = (id: string) => {
    setRetryDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const submitInlineRetry = (entry: ExtendedMistakeEntry) => {
    const draft = retryDrafts[entry.id];
    if (!draft) return;

    const qType = entry.question_type || entry.question_snapshot?.question_type || 'MCQ_SINGLE';
    const tfRows = buildTfComparisons(entry);
    const snap = entry.question_snapshot;

    if (qType === 'TRUE_FALSE_GROUP' || tfRows.length > 0) {
      let correctCount = 0;
      for (const row of tfRows) {
        if (
          typeof draft.tfAnswers[row.id] === 'boolean' &&
          typeof row.correct_answer === 'boolean' &&
          draft.tfAnswers[row.id] === row.correct_answer
        ) {
          correctCount += 1;
        }
      }
      const allRight = tfRows.length > 0 && correctCount === tfRows.length;
      setRetryDrafts((prev) => ({
        ...prev,
        [entry.id]: {
          ...draft,
          submitted: true,
          isCorrect: allRight,
          scoreSummary: `Đúng ${correctCount}/${tfRows.length} mệnh đề`,
        },
      }));
      return;
    }

    if (qType === 'SHORT_ANSWER') {
      const normUser = normalizeShortAnswer(draft.shortText);
      const accepted = (snap?.accepted_answers || []).map(normalizeShortAnswer).filter(Boolean);
      const ok = Boolean(normUser) && accepted.includes(normUser);
      setRetryDrafts((prev) => ({
        ...prev,
        [entry.id]: {
          ...draft,
          submitted: true,
          isCorrect: ok,
          scoreSummary: ok ? 'Chính xác!' : 'Chưa khớp đáp án chuẩn',
        },
      }));
      return;
    }

    if (qType === 'ESSAY') {
      setRetryDrafts((prev) => ({
        ...prev,
        [entry.id]: {
          ...draft,
          submitted: true,
          isCorrect: null,
          scoreSummary: 'Hãy đối chiếu bài viết với đáp án mẫu và tiêu chí chấm bên dưới.',
        },
      }));
      return;
    }

    // Default Part I MCQ
    const correctIdx = snap?.correct_index;
    const ok = typeof correctIdx === 'number' && draft.mcqIndex === correctIdx;
    setRetryDrafts((prev) => ({
      ...prev,
      [entry.id]: {
        ...draft,
        submitted: true,
        isCorrect: ok,
        scoreSummary: ok ? 'Chính xác!' : 'Chưa đúng — xem lại đáp án bên dưới',
      },
    }));
  };

  const handleExplainWithAi = async (entry: ExtendedMistakeEntry) => {
    if (aiLoadingId) return;
    setAiLoadingId(entry.id);
    setAiExplanations((prev) => ({ ...prev, [entry.id]: '' }));

    const snap = entry.question_snapshot;
    const qType = entry.question_type || snap?.question_type || 'MCQ_SINGLE';
    const wrongText = safeWrongAnswer(entry);
    const correctText = safeCorrectAnswer(entry);
    const tfRows = buildTfComparisons(entry);

    const payload = {
      exam_id: entry.exam_id || undefined,
      question_id: entry.question_id || entry.id,
      question_content: safeQuestionText(entry),
      question_type: qType,
      options: safeOptions(entry),
      statements:
        tfRows.length > 0
          ? tfRows.map((r) => ({
              id: r.id,
              content: r.content,
              is_true: r.correct_answer ?? undefined,
            }))
          : Array.isArray(snap?.true_false_items)
          ? snap.true_false_items
          : undefined,
      selected_index: inferSelectedMcqIndex(entry),
      correct_index: typeof snap?.correct_index === 'number' ? snap.correct_index : undefined,
      selected_statements: entry.student_tf_answers ?? undefined,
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
      const fsrsRating: 1 | 2 | 3 | 4 = quality === 1 ? 1 : quality === 3 ? 2 : quality === 4 ? 3 : 4;
      const nowMs = Date.now();
      const sched = await fsrsSchedule(
        {
          id: entry.id,
          stability: entry.fsrs_stability ?? entry.sm2_interval_days ?? 1,
          difficulty: entry.fsrs_difficulty ?? 5,
          state: entry.fsrs_state || (entry.sm2_repetitions ? 'review' : 'new'),
          reps: entry.fsrs_reps ?? entry.sm2_repetitions ?? 0,
          lapses: entry.fsrs_lapses ?? 0,
          last_review_ms: entry.fsrs_last_review_ms ?? null,
          next_review_ms: entry.next_review_at_ms ?? 0,
        },
        fsrsRating,
        nowMs
      );
      const updated = (await reviewMistake(entry.id, quality, {
        fsrs_stability: sched.stability,
        fsrs_difficulty: sched.difficulty,
        fsrs_state: sched.state,
        fsrs_reps: sched.reps,
        fsrs_lapses: sched.lapses,
        fsrs_last_review_ms: sched.last_review_ms,
        next_review_at_ms: sched.next_review_ms,
      })) as ExtendedMistakeEntry;
      setEntries((prev) =>
        prev.map((it) =>
          it.id === entry.id
            ? {
                ...it,
                ...updated,
                fsrs_stability: sched.stability,
                fsrs_difficulty: sched.difficulty,
                fsrs_state: sched.state,
                fsrs_reps: sched.reps,
                fsrs_lapses: sched.lapses,
                fsrs_last_review_ms: sched.last_review_ms,
                next_review_at_ms: sched.next_review_ms,
              }
            : it
        )
      );
      awardMetaLearnCoin({
        reason: 'mistake_review',
        idempotencyKey: `mistake_review_${entry.id}_${getUtc7DateString()}`,
        label: 'Ôn tập thẻ câu sai (+15 MLC)',
      });
      const intervalLabel =
        sched.scheduled_days >= 1 ? `${sched.scheduled_days} ngày` : 'trong hôm nay';
      const labels: Record<1 | 3 | 4 | 5, string> = {
        1: `Đã đặt lại lịch ôn — ôn lại ${intervalLabel} (Quên)`,
        3: `Hẹn ôn lại sau ${intervalLabel} (Khó)`,
        4: `Tuyệt vời! Hẹn ôn lại sau ${intervalLabel} (Nhớ tốt)`,
        5: `Xuất sắc! Giãn lịch ôn sau ${intervalLabel} (Rất dễ)`,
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

  const visibleEntries = useMemo(() => {
    if (!matchedIds) return entries;
    const rank = new Map(matchedIds.map((id, idx) => [id, idx]));
    return entries
      .filter((e) => rank.has(e.id))
      .sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
  }, [entries, matchedIds]);

  const flashcardList = useMemo(() => {
    const base = visibleEntries.filter(isDueNow);
    const list = base.length > 0 ? base : visibleEntries;
    if (fsrsOrderIds.length === 0) return list;
    const rank = new Map(fsrsOrderIds.map((id, idx) => [id, idx]));
    return [...list].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
  }, [visibleEntries, fsrsOrderIds]);

  const currentCard = flashcardList.length > 0 ? flashcardList[cardIdx % flashcardList.length] : null;

  // Compute exact FSRS-5 next-interval preview for all 4 rating buttons on the active card
  useEffect(() => {
    if (!currentCard || viewMode !== 'flashcard') {
      setCardPreviews([]);
      return;
    }
    let alive = true;
    void fsrsSchedule(
      {
        id: currentCard.id,
        stability: currentCard.fsrs_stability ?? currentCard.sm2_interval_days ?? 1,
        difficulty: currentCard.fsrs_difficulty ?? 5,
        state: currentCard.fsrs_state || (currentCard.sm2_repetitions ? 'review' : 'new'),
        reps: currentCard.fsrs_reps ?? currentCard.sm2_repetitions ?? 0,
        lapses: currentCard.fsrs_lapses ?? 0,
        last_review_ms: currentCard.fsrs_last_review_ms ?? null,
        next_review_ms: currentCard.next_review_at_ms ?? 0,
      },
      3,
      Date.now()
    ).then((res) => {
      if (alive && Array.isArray(res?.previews)) {
        setCardPreviews(res.previews);
      }
    });
    return () => {
      alive = false;
    };
  }, [currentCard?.id, viewMode]);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const publicShareUrl = sharedDeck ? `${window.location.origin}/public/mistakes/${sharedDeck.slug}` : '';

  return (
    <Layout>
      <div className="space-y-6">
        {/* Top Sub-tabs */}
        <div className="hidden flex-wrap items-center justify-between gap-3 border-b border-line pb-3 lg:flex">
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-surface-muted p-1 text-xs font-medium">
            <Link
              to="/library"
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-ink-muted transition-colors hover:text-ink"
            >
              <Box className="h-3.5 w-3.5" />
              Mô phỏng 2D/3D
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
            <h1 className="text-2xl font-bold text-ink">Sổ tay Câu Sai & Ôn tập Thông minh</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Lưu nguyên vẹn đề bài, đối chiếu từng lựa chọn hoặc mệnh đề và luyện lại ngay tại chỗ.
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
              <Share2 className="h-3.5 w-3.5" /> Chia sẻ công khai
            </button>
            <button
              type="button"
              onClick={handleCreateReviewExam}
              disabled={creatingExam || entries.length === 0}
              className="btn-accent text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {creatingExam ? 'Đang tạo đề...' : 'Tạo đề ôn câu sai'}
            </button>
          </div>
        </div>

        {/* Summary KPI Strip + SM-2 Spaced Repetition 1-3-7-14 Day Schedule Banner */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="card p-4">
            <p className="text-xs text-ink-muted">Tổng câu trong sổ tay</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">{total}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-ink-muted">Cần ôn hôm nay</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-status-warning">{dueToday}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-ink-muted">Đã hiểu vững</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-status-success">{masteredCount}</p>
          </div>
        </div>

        <div className="card flex flex-wrap items-center justify-between gap-3 border-accent-500/35 bg-gradient-to-r from-accent-500/5 via-surface to-emerald-500/5 px-4 py-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-bold text-ink">
              Lịch Ôn tập Ngắt quãng Thông minh: 1 ngày → 3 ngày → 7 ngày → 14 ngày
            </p>
            <p className="text-[11px] text-ink-muted">
              Hệ thống tự động nhắc làm lại đúng các câu từng sai vào đúng thời điểm tối ưu trước khi quên.
            </p>
          </div>
          {dueToday > 0 && (
            <button
              type="button"
              onClick={() => {
                setViewMode('flashcard');
                setCardIdx(0);
                setFlipped(false);
              }}
              className="btn-accent shrink-0 px-3.5 py-2 text-xs font-bold"
            >
              <Zap className="h-3.5 w-3.5" /> Ôn ngay {dueToday} câu đến hạn
            </button>
          )}
        </div>

        {/* Mode Switch & Filters */}
        <div className="card flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs">
          <div className="flex flex-wrap gap-1 rounded-lg bg-surface-muted p-1 font-medium">
            <button
              type="button"
              onClick={() => {
                setViewMode('list');
                setSearchParams((prev) => {
                  const p = new URLSearchParams(prev);
                  p.delete('tab');
                  return p;
                }, { replace: true });
              }}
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
                setSearchParams((prev) => {
                  const p = new URLSearchParams(prev);
                  p.delete('tab');
                  return p;
                }, { replace: true });
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                viewMode === 'flashcard' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Layers className="h-3.5 w-3.5" /> Thẻ ghi nhớ ({flashcardList.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('community');
                setSearchParams({ tab: 'community' }, { replace: true });
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                viewMode === 'community' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Globe2 className="h-3.5 w-3.5 text-accent-600" /> Bộ ôn tập cộng đồng
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm câu sai tức thì..."
                className="input w-48 py-1.5 pl-8 text-xs sm:w-56"
              />
            </div>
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
              Hiện câu đã hiểu vững
            </label>
          </div>
        </div>

        {/* Body */}
        {viewMode === 'community' ? (
          loadingPublicDecks ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="card h-36 animate-pulse bg-surface-muted/60" />
              ))}
            </div>
          ) : publicDecks.length === 0 ? (
            <EmptyState
              icon={Globe2}
              title="Chưa có bộ ôn tập công khai nào"
              description="Bạn có thể chia sẻ bộ câu sai hữu ích của riêng mình bằng nút 'Chia sẻ công khai' ở góc trên."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {publicDecks.map((deck) => (
                <article
                  key={deck.id || deck.slug}
                  className="card flex flex-col justify-between gap-3 p-4 transition-colors hover:border-accent-500"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {deck.subject && <span className="badge-accent">{deck.subject}</span>}
                      <span className="badge-neutral font-mono">
                        {deck.question_count ?? deck.questions?.length ?? 0} câu
                      </span>
                    </div>
                    <h3 className="line-clamp-2 text-sm font-bold text-ink">{deck.title}</h3>
                    {deck.description && (
                      <p className="line-clamp-2 text-xs text-ink-muted">{deck.description}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
                    <span className="truncate text-[11px] text-ink-muted">
                      {deck.author_display || deck.creator_display || 'Cộng đồng MetaLearn'}
                    </span>
                    <Link
                      to={`/public/mistake-decks/${encodeURIComponent(deck.slug)}`}
                      className="inline-flex items-center gap-1 font-semibold text-accent-600 hover:underline"
                    >
                      Mở bộ ôn <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )
        ) : loading ? (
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
            description="Hoàn thành một đề thi — các câu làm sai hoặc chưa đạt điểm tối đa sẽ tự động lưu tại đây để bạn ôn lại."
            action={
              <Link to="/join" className="btn-accent text-xs">
                Vào phòng thi luyện tập ngay
              </Link>
            }
          />
        ) : viewMode === 'flashcard' && currentCard ? (
          (() => {
            const cardTfRows = buildTfComparisons(currentCard);
            const cardOptions = safeOptions(currentCard);
            const cardSelectedIdx = inferSelectedMcqIndex(currentCard);
            const cardCorrectIdx = currentCard.question_snapshot?.correct_index;
            return (
              <div className="mx-auto max-w-3xl space-y-4">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span>
                    Thẻ {(cardIdx % flashcardList.length) + 1} / {flashcardList.length}
                  </span>
                  <span>
                    Chu kỳ ôn: {currentCard.sm2_interval_days ?? 1} ngày • Chuỗi nhớ:{' '}
                    {currentCard.correct_streak ?? 0}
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

                  {cardTfRows.length > 0 && !flipped && (
                    <div className="space-y-2">
                      {cardTfRows.map((row) => (
                        <div
                          key={row.id}
                          className="rounded-xl border border-line bg-surface-muted/40 px-3 py-2 text-sm text-ink-secondary"
                        >
                          <strong className="mr-1.5 font-mono uppercase text-ink">{row.label})</strong>
                          <MathText text={row.content} />
                        </div>
                      ))}
                    </div>
                  )}

                  {cardTfRows.length === 0 && cardOptions.length > 0 && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {cardOptions.map((opt, oi) => {
                        const isCorrectOpt = flipped && cardCorrectIdx === oi;
                        const isWrongPicked = flipped && cardSelectedIdx === oi && cardCorrectIdx !== oi;
                        return (
                          <div
                            key={oi}
                            className={`rounded-xl border px-3 py-2 text-sm ${
                              isCorrectOpt
                                ? 'border-emerald-400 bg-emerald-50/75 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                                : isWrongPicked
                                ? 'border-rose-400 bg-rose-50/75 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                                : 'border-line bg-surface-muted/40 text-ink-secondary'
                            }`}
                          >
                            <strong className="mr-1.5 font-mono text-ink">{optionLetter(oi)}.</strong>
                            <MathText text={opt} />
                          </div>
                        );
                      })}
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
                      {cardTfRows.length > 0 ? (
                        <TfStatementComparisonList rows={cardTfRows} />
                      ) : (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-sm dark:border-rose-900/60 dark:bg-rose-950/35">
                            <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                              Lần trước bạn chọn
                            </p>
                            <MathText text={safeWrongAnswer(currentCard)} block className="mt-1 font-medium text-ink" />
                          </div>
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-sm dark:border-emerald-900/60 dark:bg-emerald-950/35">
                            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                              Đáp án đúng
                            </p>
                            <MathText text={safeCorrectAnswer(currentCard)} block className="mt-1 font-medium text-ink" />
                          </div>
                        </div>
                      )}

                      {safeExplanation(currentCard) && (
                        <div className="rounded-xl border border-line bg-surface-muted/50 p-3.5 text-sm text-ink-secondary">
                          <p className="mb-1 text-xs font-semibold text-ink">Lời giải chi tiết</p>
                          <MathText text={safeExplanation(currentCard)} block />
                        </div>
                      )}

                      <div className="space-y-2">
                        <p className="text-center text-xs font-semibold text-ink-muted">
                          Đánh giá mức độ ghi nhớ (lịch ôn tập ngắt quãng thông minh):
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {(
                            [
                              {
                                q: 1 as const,
                                fsrsR: 1,
                                label: 'Quên',
                                cls: 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200',
                              },
                              {
                                q: 3 as const,
                                fsrsR: 2,
                                label: 'Khó',
                                cls: 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
                              },
                              {
                                q: 4 as const,
                                fsrsR: 3,
                                label: 'Nhớ tốt',
                                cls: 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-200',
                              },
                              {
                                q: 5 as const,
                                fsrsR: 4,
                                label: 'Rất dễ',
                                cls: 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200',
                              },
                            ] as const
                          ).map((btn) => {
                            const prev = cardPreviews.find((p) => p.rating === btn.fsrsR);
                            const hint = prev
                              ? prev.scheduled_days >= 1
                                ? `${prev.scheduled_days} ngày`
                                : 'Hôm nay'
                              : '';
                            return (
                              <button
                                key={btn.q}
                                type="button"
                                disabled={reviewingId === currentCard.id}
                                onClick={() => handleRateFlashcard(currentCard, btn.q)}
                                className={`flex flex-col items-center rounded-xl border px-3 py-2 text-xs font-semibold ${btn.cls}`}
                              >
                                <span>{btn.label}</span>
                                {hint && (
                                  <span className="mt-0.5 font-mono text-[10px] opacity-75">
                                    {hint}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
          /* LIST VIEW WITH FULL IMMUTABLE SNAPSHOTS + PER-STATEMENT DIFF + INLINE RETRY + AI EXPLAIN */
          <>
            <div className="space-y-4">
              {visibleEntries.map((entry) => {
                const snap = entry.question_snapshot;
                const qType = entry.question_type || snap?.question_type || 'MCQ_SINGLE';
                const options = safeOptions(entry);
                const tfRows = buildTfComparisons(entry);
                const selectedIdx = inferSelectedMcqIndex(entry);
                const correctIdx = typeof snap?.correct_index === 'number' ? snap.correct_index : null;
                const imgUrl = safeImageUrl(entry);
                const explanation = safeExplanation(entry);
                const aiText = aiExplanations[entry.id];
                const isAiBusy = aiLoadingId === entry.id;
                const retry = retryDrafts[entry.id];
                const isTfQuestion = qType === 'TRUE_FALSE_GROUP' || tfRows.length > 0;
                const isShortAnswer = qType === 'SHORT_ANSWER';
                const isEssay = qType === 'ESSAY';
                const rubric = Array.isArray(snap?.rubric_criteria) ? snap.rubric_criteria : [];

                return (
                  <div key={entry.id} className="card space-y-4 p-5">
                    {/* Card Metadata Header */}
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

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            retry ? closeInlineRetry(entry.id) : openInlineRetry(entry)
                          }
                          className="btn-secondary min-h-[34px] px-2.5 py-1 text-xs"
                        >
                          <Play className="h-3 w-3 text-accent-600" />
                          {retry ? 'Đóng chế độ làm lại' : 'Làm lại câu này ngay'}
                        </button>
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
                    </div>

                    {/* Full Immutable Question Content */}
                    <div className="reading-prose font-medium text-ink">
                      <MathText text={safeQuestionText(entry)} block />
                    </div>

                    {imgUrl && (
                      <img
                        src={imgUrl}
                        alt="Hình minh họa câu hỏi"
                        className="max-h-64 rounded-xl border border-line object-contain"
                        loading="lazy"
                      />
                    )}

                    {snap?.mermaid_diagram && (
                      <div className="rounded-xl border border-line bg-surface-muted/30 p-3">
                        <MermaidBlock chart={snap.mermaid_diagram} />
                      </div>
                    )}

                    {Array.isArray(snap?.media_blocks) && snap.media_blocks.length > 0 && (
                      <div className="mt-2">
                        <QuestionMediaBlocksRenderer blocks={snap.media_blocks} examSafe={false} />
                      </div>
                    )}

                    {/* Interactive Inline Retry Box */}
                    {retry ? (
                      <div className="space-y-3 rounded-2xl border-2 border-accent-400/70 bg-accent-50/30 p-4 dark:border-accent-700/70 dark:bg-accent-950/20">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-accent-700 dark:text-accent-300">
                            Chế độ luyện lại tại chỗ
                          </p>
                          <button
                            type="button"
                            onClick={() => closeInlineRetry(entry.id)}
                            className="text-xs text-ink-muted hover:text-ink"
                          >
                            Hủy
                          </button>
                        </div>

                        {isTfQuestion ? (
                          <div className="space-y-2">
                            {tfRows.map((row) => {
                              const picked = retry.tfAnswers[row.id];
                              const checked = retry.submitted;
                              const ok = checked && picked === row.correct_answer;
                              return (
                                <div
                                  key={row.id}
                                  className={`flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${
                                    checked
                                      ? ok
                                        ? 'border-emerald-400 bg-emerald-50/60 dark:border-emerald-700 dark:bg-emerald-950/30'
                                        : 'border-rose-400 bg-rose-50/60 dark:border-rose-800 dark:bg-rose-950/30'
                                      : 'border-line bg-surface'
                                  }`}
                                >
                                  <div className="min-w-0 flex-1 text-sm text-ink">
                                    <strong className="mr-1.5 font-mono uppercase">{row.label})</strong>
                                    <MathText text={row.content} />
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    {([true, false] as const).map((val) => (
                                      <button
                                        key={String(val)}
                                        type="button"
                                        disabled={retry.submitted}
                                        onClick={() =>
                                          setRetryDrafts((prev) => ({
                                            ...prev,
                                            [entry.id]: {
                                              ...prev[entry.id],
                                              tfAnswers: {
                                                ...prev[entry.id].tfAnswers,
                                                [row.id]: val,
                                              },
                                            },
                                          }))
                                        }
                                        className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                                          picked === val
                                            ? 'border-accent-600 bg-accent-600 text-white'
                                            : 'border-line bg-surface-muted/60 text-ink-secondary hover:text-ink'
                                        }`}
                                      >
                                        {val ? 'Đúng' : 'Sai'}
                                      </button>
                                    ))}
                                    {checked && typeof row.correct_answer === 'boolean' && (
                                      <span className="ml-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                        ĐA: {row.correct_answer ? 'Đúng' : 'Sai'}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : isShortAnswer ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              disabled={retry.submitted}
                              value={retry.shortText}
                              onChange={(e) =>
                                setRetryDrafts((prev) => ({
                                  ...prev,
                                  [entry.id]: { ...prev[entry.id], shortText: e.target.value },
                                }))
                              }
                              placeholder="Nhập đáp án ngắn của bạn..."
                              className="input max-w-sm font-mono text-sm"
                            />
                          </div>
                        ) : isEssay ? (
                          <textarea
                            rows={4}
                            disabled={retry.submitted}
                            value={retry.essayText}
                            onChange={(e) =>
                              setRetryDrafts((prev) => ({
                                ...prev,
                                [entry.id]: { ...prev[entry.id], essayText: e.target.value },
                              }))
                            }
                            placeholder="Trình bày lại lời giải của bạn để tự đối chiếu với đáp án mẫu..."
                            className="input text-sm"
                          />
                        ) : (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {options.map((opt, oi) => {
                              const picked = retry.mcqIndex === oi;
                              const isRight = retry.submitted && correctIdx === oi;
                              const isWrong = retry.submitted && picked && correctIdx !== oi;
                              return (
                                <button
                                  key={oi}
                                  type="button"
                                  disabled={retry.submitted}
                                  onClick={() =>
                                    setRetryDrafts((prev) => ({
                                      ...prev,
                                      [entry.id]: { ...prev[entry.id], mcqIndex: oi },
                                    }))
                                  }
                                  className={`rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
                                    isRight
                                      ? 'border-emerald-500 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                                      : isWrong
                                      ? 'border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                                      : picked
                                      ? 'border-accent-600 bg-accent-600/10 text-ink'
                                      : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                                  }`}
                                >
                                  <strong className="mr-1.5 font-mono">{optionLetter(oi)}.</strong>
                                  <MathText text={opt} />
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          {!retry.submitted ? (
                            <button
                              type="button"
                              onClick={() => submitInlineRetry(entry)}
                              className="btn-accent min-h-[36px] px-4 py-1.5 text-xs"
                            >
                              Kiểm tra đáp án
                            </button>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                                  retry.isCorrect === true
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                                    : retry.isCorrect === false
                                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                                    : 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200'
                                }`}
                              >
                                {retry.isCorrect === true ? (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                ) : retry.isCorrect === false ? (
                                  <XCircle className="h-3.5 w-3.5" />
                                ) : (
                                  <BookOpenCheck className="h-3.5 w-3.5" />
                                )}
                                {retry.scoreSummary}
                              </span>
                              {retry.isCorrect === true && (
                                <button
                                  type="button"
                                  disabled={reviewingId === entry.id}
                                  onClick={() => {
                                    void handleRateFlashcard(entry, 4);
                                    closeInlineRetry(entry.id);
                                  }}
                                  className="btn-accent min-h-[34px] px-3 py-1 text-xs"
                                >
                                  Lưu kết quả nhớ tốt (+15 MLC)
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openInlineRetry(entry)}
                                className="btn-secondary min-h-[34px] px-3 py-1 text-xs"
                              >
                                Thử lại
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* Default Snapshot Answer Comparison by Part */
                      <>
                        {isTfQuestion ? (
                          <TfStatementComparisonList rows={tfRows} />
                        ) : options.length > 0 ? (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {options.map((opt, oi) => {
                              const isCorrectOpt = correctIdx === oi;
                              const isWrongSelected = selectedIdx === oi && correctIdx !== oi;
                              const isRightSelected = selectedIdx === oi && correctIdx === oi;
                              return (
                                <div
                                  key={oi}
                                  className={`flex flex-col justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${
                                    isCorrectOpt
                                      ? 'border-emerald-400 bg-emerald-50/75 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/35 dark:text-emerald-200'
                                      : isWrongSelected
                                      ? 'border-rose-400 bg-rose-50/75 text-rose-950 dark:border-rose-800 dark:bg-rose-950/35 dark:text-rose-200'
                                      : 'border-line bg-surface-muted/40 text-ink-secondary'
                                  }`}
                                >
                                  <div>
                                    <strong className="mr-1.5 font-mono">{optionLetter(oi)}.</strong>
                                    <MathText text={opt} />
                                  </div>
                                  {(isCorrectOpt || isWrongSelected) && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {isWrongSelected && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-200/80 px-2 py-0.5 text-[10px] font-bold text-rose-900 dark:bg-rose-900/70 dark:text-rose-100">
                                          <XCircle className="h-3 w-3" /> Bạn chọn
                                        </span>
                                      )}
                                      {isRightSelected && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-200/80 px-2 py-0.5 text-[10px] font-bold text-emerald-900 dark:bg-emerald-900/70 dark:text-emerald-100">
                                          <CheckCircle2 className="h-3 w-3" /> Bạn chọn
                                        </span>
                                      )}
                                      {isCorrectOpt && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                          <CheckCircle2 className="h-3 w-3" /> Đáp án đúng
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : null}

                        {/* Part III & IV (or MCQ without matched index) side-by-side summary */}
                        {!isTfQuestion && (
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-xs dark:border-rose-900/60 dark:bg-rose-950/30">
                              <span className="font-semibold text-rose-700 dark:text-rose-300">
                                Câu trả lời của bạn:
                              </span>
                              <MathText
                                text={safeWrongAnswer(entry)}
                                block
                                className="mt-1 text-sm font-medium text-ink"
                              />
                            </div>
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                                Đáp án đúng:
                              </span>
                              <MathText
                                text={safeCorrectAnswer(entry)}
                                block
                                className="mt-1 text-sm font-medium text-ink"
                              />
                            </div>
                          </div>
                        )}

                        {isEssay && rubric.length > 0 && (
                          <div className="rounded-xl border border-line bg-surface-muted/40 p-3.5 text-xs">
                            <p className="mb-1.5 font-semibold text-ink">Tiêu chí chấm tự luận</p>
                            <ul className="space-y-1 text-ink-secondary">
                              {rubric.map((rc) => (
                                <li key={rc.id} className="flex items-start justify-between gap-2">
                                  <span>• {rc.description}</span>
                                  <span className="shrink-0 font-mono font-semibold text-accent-600">
                                    {formatCenti(rc.max_score_centi)}đ
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </>
                    )}

                    {explanation && (
                      <div className="rounded-xl border border-line bg-surface-muted/50 p-3.5 text-sm text-ink-secondary">
                        <p className="mb-1 text-xs font-semibold text-ink">Lời giải tham khảo</p>
                        <MathText text={explanation} block />
                      </div>
                    )}

                    {/* Opt-in AI Explain Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                      <p className="text-xs text-ink-muted">
                        Từ đề: <strong className="text-ink">{entry.exam_title || entry.subject || 'Đề luyện tập'}</strong>
                        {entry.last_wrong_at ? ` · ${formatDateTime(entry.last_wrong_at)}` : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to="/shop?tab=utilities"
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-muted/50 px-2.5 py-1 text-[11px] font-medium text-ink-secondary hover:border-accent-500 hover:text-accent-600"
                          title="Mở khóa thêm lượt giải thích AI Pro bằng MLC"
                        >
                          <Zap className="h-3 w-3 text-amber-500" />
                          AI Pro
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleExplainWithAi(entry)}
                          disabled={isAiBusy}
                          className="btn-secondary min-h-[36px] px-3.5 py-1.5 text-xs font-semibold"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-accent-600" />
                          {isAiBusy ? 'AI đang giải thích...' : 'Hỏi AI giải thích câu này'}
                        </button>
                      </div>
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
            className="card w-full max-w-lg space-y-4 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-ink">Chia sẻ Bộ Sổ tay Công khai</h2>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Đáp án từng làm sai và thông tin cá nhân của bạn sẽ được ẩn hoàn toàn — chỉ chia sẻ đề câu hỏi, đáp án đúng và lời giải.
              </span>
            </div>

            {sharedDeck ? (
              <div className="space-y-3">
                <p className="text-sm font-medium text-ink">Liên kết chia sẻ đã sẵn sàng:</p>
                <div className="flex items-center gap-2">
                  <input readOnly value={publicShareUrl} className="input font-mono text-xs" />
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(publicShareUrl);
                      toast.success('Đã sao chép liên kết chia sẻ!');
                    }}
                    className="btn-accent shrink-0 text-xs"
                  >
                    <Copy className="h-3.5 w-3.5" /> Chép
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleShareDeckSubmit} className="space-y-3">
                <div>
                  <label className="label">Tiêu đề bộ ôn tập</label>
                  <input
                    className="input text-sm"
                    value={shareTitle}
                    onChange={(e) => setShareTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label">Môn học</label>
                    <input
                      className="input text-sm"
                      placeholder="VD: Toán 12"
                      value={shareSubject}
                      onChange={(e) => setShareSubject(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="label">Đường dẫn tùy chọn</label>
                    <input
                      className="input font-mono text-sm"
                      placeholder="vd: on-tap-ham-so"
                      value={shareSlug}
                      onChange={(e) => setShareSlug(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label className="label">Mô tả ngắn</label>
                  <textarea
                    className="input text-sm"
                    rows={2}
                    value={shareDesc}
                    onChange={(e) => setShareDesc(e.target.value)}
                    placeholder="Ghi chú nội dung trọng tâm của bộ câu hỏi..."
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowShareModal(false)} className="btn-secondary text-xs">
                    Hủy
                  </button>
                  <button type="submit" disabled={sharing} className="btn-accent text-xs">
                    {sharing ? 'Đang tạo...' : 'Tạo liên kết công khai'}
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
