import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Filter,
  Image as ImageIcon,
  Loader2,
  Plus,
  Rocket,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { MathText } from '@/components/MathText';
import { validateA50ShortAnswer } from '@/components/A50ShortAnswerInput';
import { useToast } from '@/contexts/ToastContext';
import { aiEnrichExamStream, checkExamCode, toFriendlyErrorMessage, uploadExamMedia } from '@/lib/api';
import {
  validateCustomExamCode,
  type AutoBuiltExamDraft,
} from '@/lib/examFileIngest';
import { createId } from '@/lib/id';
import { optionLetter } from '@/lib/format';
import type {
  CognitiveLevel,
  ExamAstMetadata,
  ExamSection,
  Question,
  QuestionBank,
  QuestionType,
  ReadingPassage,
} from '@/types';
import { COGNITIVE_LABELS, SECTION_SHORT_LABELS } from '@/types/v2';

type QuestionWithSource = Question & {
  source_line?: number;
  source_snippet?: string;
};

export interface SplitViewPublishPayload {
  metadata: ExamAstMetadata & {
    custom_slug?: string;
    shuffle_questions: boolean;
    shuffle_options: boolean;
  };
  passages: ReadingPassage[];
  questions: Question[];
}

interface ExamSplitViewInspectorProps {
  draft: AutoBuiltExamDraft;
  banks: QuestionBank[];
  onClose: () => void;
  onApplyToEditor: (payload: SplitViewPublishPayload) => void;
  onPublishNow: (payload: SplitViewPublishPayload) => Promise<void>;
  onSaveToBank?: (bankId: string, questions: Question[]) => Promise<void>;
}

const UNAMBIGUOUS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeRandomExamCode(len = 8): string {
  const bytes = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let s = '';
  for (let i = 0; i < len; i++) s += UNAMBIGUOUS[bytes[i] % UNAMBIGUOUS.length];
  return s;
}

/**
 * Pure helper to determine whether a question needs teacher review (`yellow` vs `green`).
 * Exported for unit tests and consistent badge rendering.
 */
export function evaluateQuestionConfidence(q: Question): {
  status: 'green' | 'yellow';
  reasons: string[];
} {
  const reasons = new Set<string>(Array.isArray(q.review_reasons) ? q.review_reasons : []);
  const qt = q.question_type || 'MCQ_SINGLE';

  if (!q.content || q.content.trim().length < 4) {
    reasons.add('Nội dung câu hỏi quá ngắn hoặc bị trống');
  }
  if (qt === 'MCQ_SINGLE') {
    if (!q.options || q.options.filter((o) => o.trim()).length < 2) {
      reasons.add('Thiếu phương án trắc nghiệm');
    }
    if (q.correct_index === null || q.correct_index === undefined || q.correct_index < 0) {
      reasons.add('Chưa xác định đáp án đúng');
    }
  } else if (qt === 'TRUE_FALSE_GROUP') {
    const items = q.true_false_items || [];
    if (items.length < 4) {
      reasons.add('Chưa đủ 4 mệnh đề Đúng/Sai (a, b, c, d)');
    }
  } else if (qt === 'SHORT_ANSWER') {
    const ans = q.accepted_answers || [];
    if (ans.length === 0) {
      reasons.add('Chưa có đáp án trả lời ngắn');
    } else {
      for (const a of ans) {
        const chk = validateA50ShortAnswer(a);
        if (!chk.valid && chk.error) reasons.add(chk.error);
      }
    }
  }

  // If teacher already resolved missing answer key, drop stale missing-answer warning
  if (qt === 'MCQ_SINGLE' && typeof q.correct_index === 'number' && q.correct_index >= 0) {
    for (const r of Array.from(reasons)) {
      if (/chưa.*đáp án|thiếu đáp án/i.test(r)) reasons.delete(r);
    }
  }
  if (qt === 'SHORT_ANSWER' && (q.accepted_answers || []).length > 0) {
    for (const r of Array.from(reasons)) {
      if (/chưa.*đáp án|thiếu đáp án/i.test(r)) reasons.delete(r);
    }
  }

  const list = Array.from(reasons);
  return {
    status: list.length === 0 ? 'green' : 'yellow',
    reasons: list,
  };
}

export function filterQuestionsByReviewMode<T extends Question>(
  items: readonly T[],
  onlyNeedsReview: boolean
): Array<{ question: T; originalIndex: number; confidence: { status: 'green' | 'yellow'; reasons: string[] } }> {
  const mapped = items.map((question, originalIndex) => ({
    question,
    originalIndex,
    confidence: evaluateQuestionConfidence(question),
  }));
  return onlyNeedsReview ? mapped.filter((x) => x.confidence.status === 'yellow') : mapped;
}

export function ExamSplitViewInspector({
  draft,
  banks,
  onClose,
  onApplyToEditor,
  onPublishNow,
  onSaveToBank,
}: ExamSplitViewInspectorProps) {
  const toast = useToast();
  const [metadata, setMetadata] = useState<ExamAstMetadata>(() => ({
    ...draft.metadata,
    duration_minutes: draft.metadata?.duration_minutes ?? 45,
    total_score: draft.metadata?.total_score || 10,
  }));
  const [customCode, setCustomCode] = useState(() => makeRandomExamCode(8));
  const [codeAvail, setCodeAvail] = useState<{ available: boolean; normalized: string } | null>(null);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);

  const [passages, setPassages] = useState<ReadingPassage[]>(draft.passages || []);
  const [questions, setQuestions] = useState<QuestionWithSource[]>(
    (draft.questions || []) as QuestionWithSource[]
  );
  const [onlyReview, setOnlyReview] = useState(false);
  const [showSourcePane, setShowSourcePane] = useState(true);
  const [activeQuestionIdx, setActiveQuestionIdx] = useState<number>(0);
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);

  // SSE Streaming Auto-Explain state
  const [enriching, setEnriching] = useState(false);
  const [enrichProgress, setEnrichProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const enrichAbortRef = useRef<AbortController | null>(null);

  // Publish & Bank state
  const [publishing, setPublishing] = useState(false);
  const [selectedBankId, setSelectedBankId] = useState(banks[0]?.id || '');
  const [savingBank, setSavingBank] = useState(false);

  const sourcePaneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      enrichAbortRef.current?.abort();
    };
  }, []);

  // Live custom exam code check (300ms debounce)
  const codeValidation = useMemo(() => validateCustomExamCode(customCode), [customCode]);
  useEffect(() => {
    if (!customCode.trim() || !codeValidation.valid) {
      setCodeAvail(null);
      return;
    }
    let alive = true;
    const t = window.setTimeout(async () => {
      try {
        const res = await checkExamCode(codeValidation.normalized);
        if (alive) setCodeAvail({ available: res.available, normalized: res.normalized });
      } catch {
        if (alive) setCodeAvail(null);
      }
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [customCode, codeValidation.valid, codeValidation.normalized]);

  const evaluatedList = useMemo(
    () => filterQuestionsByReviewMode(questions, false),
    [questions]
  );
  const visibleItems = useMemo(
    () => (onlyReview ? evaluatedList.filter((x) => x.confidence.status === 'yellow') : evaluatedList),
    [evaluatedList, onlyReview]
  );

  const stats = useMemo(() => {
    const yellowCount = evaluatedList.filter((x) => x.confidence.status === 'yellow').length;
    const greenCount = evaluatedList.length - yellowCount;
    const partCounts: Record<ExamSection, number> = {
      PART_I: 0,
      PART_II: 0,
      PART_III: 0,
      PART_IV: 0,
    };
    const bloomCounts: Record<CognitiveLevel, number> = {
      REMEMBER: 0,
      UNDERSTAND: 0,
      APPLY: 0,
      HIGH_APPLY: 0,
    };
    for (const q of questions) {
      const sec = (q.section || 'PART_I') as ExamSection;
      if (sec in partCounts) partCounts[sec] += 1;
      const cog = (q.cognitive_level || 'UNDERSTAND') as CognitiveLevel;
      if (cog in bloomCounts) bloomCounts[cog] += 1;
    }
    return { greenCount, yellowCount, partCounts, bloomCounts };
  }, [evaluatedList, questions]);

  const sourceLines = useMemo(
    () => (draft.combinedSourceText || '').split('\n'),
    [draft.combinedSourceText]
  );

  const jumpSourceToQuestion = (q: QuestionWithSource, idx: number) => {
    setActiveQuestionIdx(idx);
    let targetLine = typeof q.source_line === 'number' && q.source_line > 0 ? q.source_line : -1;
    if (targetLine < 0 && q.source_snippet) {
      const needle = q.source_snippet.slice(0, 24).toLowerCase();
      const found = sourceLines.findIndex((l) => l.toLowerCase().includes(needle));
      if (found >= 0) targetLine = found + 1;
    }
    if (targetLine < 0 && q.content) {
      const needle = q.content.slice(0, 24).toLowerCase();
      const found = sourceLines.findIndex((l) => l.toLowerCase().includes(needle));
      if (found >= 0) targetLine = found + 1;
    }
    if (targetLine > 0) {
      setHighlightedLine(targetLine);
      const lineEl = sourcePaneRef.current?.querySelector(`[data-source-line="${targetLine}"]`);
      if (lineEl && typeof lineEl.scrollIntoView === 'function') {
        lineEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  const updateQuestion = (origIdx: number, patch: Partial<QuestionWithSource>) => {
    setQuestions((prev) =>
      prev.map((item, i) => (i === origIdx ? { ...item, ...patch } : item))
    );
  };

  // 1-Tap SSE Streaming "Tự động bổ sung lời giải chi tiết"
  const handleStreamAutoExplain = async () => {
    if (enriching) {
      enrichAbortRef.current?.abort();
      setEnriching(false);
      return;
    }
    if (questions.length === 0) return;

    const ctrl = new AbortController();
    enrichAbortRef.current = ctrl;
    setEnriching(true);
    setEnrichProgress({ done: 0, total: questions.length });

    let enrichedCount = 0;
    try {
      await aiEnrichExamStream(
        {
          metadata: {
            title: metadata.title,
            subject: metadata.subject,
            grade_level: metadata.grade,
            duration_minutes: metadata.duration_minutes ?? 45,
          },
          questions,
        },
        (ev) => {
          if (ev.event === 'question_enriched' || ev.event === 'question') {
            const d = ev.data;
            const targetId = String(d.id || d.question_id || '');
            const targetIdx = typeof d.index === 'number' ? d.index : -1;
            enrichedCount += 1;
            setEnrichProgress((prev) => ({
              done: Math.max(prev.done + 1, enrichedCount),
              total: prev.total || questions.length,
            }));
            setQuestions((prev) =>
              prev.map((q, qi) => {
                const match = (targetId && q.id === targetId) || (targetIdx >= 0 && qi === targetIdx);
                if (!match) return q;
                return {
                  ...q,
                  explanation:
                    typeof d.explanation === 'string' && d.explanation.trim()
                      ? d.explanation.trim()
                      : q.explanation,
                  hint:
                    typeof d.hint === 'string' && d.hint.trim() ? d.hint.trim() : q.hint,
                  topic_tag:
                    typeof d.topic_tag === 'string' && d.topic_tag.trim()
                      ? d.topic_tag.trim()
                      : q.topic_tag,
                  cognitive_level:
                    typeof d.cognitive_level === 'string' &&
                    ['REMEMBER', 'UNDERSTAND', 'APPLY', 'HIGH_APPLY'].includes(d.cognitive_level)
                      ? (d.cognitive_level as CognitiveLevel)
                      : q.cognitive_level,
                  correct_index:
                    q.correct_index === null || q.correct_index === undefined
                      ? typeof d.suggested_correct_index === 'number'
                        ? d.suggested_correct_index
                        : q.correct_index
                      : q.correct_index,
                };
              })
            );
          } else if (ev.event === 'progress') {
            const completed = Number(ev.data.completed ?? ev.data.done ?? enrichedCount);
            const total = Number(ev.data.total ?? questions.length);
            setEnrichProgress({ done: completed, total });
          }
        },
        ctrl.signal
      );
      toast.success(`Đã bổ sung lời giải chi tiết & phân loại cho ${enrichedCount} câu hỏi!`);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        toast.error(toFriendlyErrorMessage(err, 'Không thể tự động bổ sung lời giải lúc này.'));
      }
    } finally {
      setEnriching(false);
      enrichAbortRef.current = null;
    }
  };

  const buildPayload = (): SplitViewPublishPayload => ({
    metadata: {
      ...metadata,
      custom_slug: codeValidation.normalized || undefined,
      shuffle_questions: shuffleQuestions,
      shuffle_options: shuffleOptions,
    },
    passages,
    questions: questions.map((q) => {
      const ev = evaluateQuestionConfidence(q);
      return { ...q, confidence: ev.status, review_reasons: ev.reasons };
    }),
  });

  // Upload any embedded local data:image/... WebP figures before publishing
  const uploadPendingMediaAndPublish = async () => {
    if (!metadata.title?.trim()) {
      toast.warning('Vui lòng nhập tiêu đề đề thi trước khi xuất bản.');
      return;
    }
    if (questions.length === 0) {
      toast.warning('Chưa có câu hỏi nào để xuất bản.');
      return;
    }
    if (customCode.trim() && !codeValidation.valid) {
      toast.warning(codeValidation.error || 'Mã phòng thi chưa hợp lệ.');
      return;
    }
    if (codeAvail && !codeAvail.available) {
      toast.warning('Mã phòng thi này đã được sử dụng. Hãy bấm Sinh mã khác.');
      return;
    }
    const invalidMcqIdx = questions.findIndex((q) => {
      const qt = q.question_type || 'MCQ_SINGLE';
      if (qt !== 'MCQ_SINGLE') return false;
      const filled = (q.options || []).filter((o) => o.trim().length > 0);
      return filled.length < 2;
    });
    if (invalidMcqIdx >= 0) {
      toast.warning(
        `Câu ${invalidMcqIdx + 1} (Trắc nghiệm) cần ít nhất 2 phương án có nội dung trước khi xuất bản.`
      );
      setActiveQuestionIdx(invalidMcqIdx);
      return;
    }

    setPublishing(true);
    try {
      const uploadedUrlMap = new Map<string, string>();
      const dataUrls = new Set<string>();
      for (const q of questions) {
        if (q.image_url?.startsWith('data:image/')) dataUrls.add(q.image_url);
        for (const u of q.media_urls || []) {
          if (u.startsWith('data:image/')) dataUrls.add(u);
        }
      }
      for (const p of passages) {
        for (const u of p.media_urls || []) {
          if (u.startsWith('data:image/')) dataUrls.add(u);
        }
      }

      if (dataUrls.size > 0 && (typeof navigator === 'undefined' || navigator.onLine)) {
        let idx = 0;
        for (const dataUrl of dataUrls) {
          idx += 1;
          try {
            const up = await uploadExamMedia({
              data_url: dataUrl,
              filename: `figure-${idx}.webp`,
            });
            if (up?.url) uploadedUrlMap.set(dataUrl, up.url);
          } catch {
            // Keep inline data_url gracefully if offline/quota hit
          }
        }
      }

      const replaceUrl = (u?: string | null) => (u ? uploadedUrlMap.get(u) || u : u);
      const base = buildPayload();
      const hydrated: SplitViewPublishPayload = {
        ...base,
        passages: base.passages.map((p) => ({
          ...p,
          media_urls: (p.media_urls || []).map((u) => replaceUrl(u) || u),
        })),
        questions: base.questions.map((q) => ({
          ...q,
          image_url: replaceUrl(q.image_url) || null,
          media_urls: (q.media_urls || []).map((u) => replaceUrl(u) || u),
        })),
      };

      await onPublishNow(hydrated);
    } catch (err) {
      toast.error(toFriendlyErrorMessage(err, 'Không thể xuất bản đề thi lúc này.'));
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col bg-canvas text-ink"
      role="dialog"
      aria-modal="true"
      aria-label="Trình duyệt đề thi tự động"
    >
      {/* Top Action Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 shadow-sm sm:px-6">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-bold text-ink">
              Kiểm duyệt đề tự động ({questions.length} câu)
            </h2>
            <span className="badge-success text-[11px]">
              <CheckCircle2 className="h-3 w-3" /> {stats.greenCount} chuẩn
            </span>
            {stats.yellowCount > 0 && (
              <span className="badge-warning text-[11px]">
                <AlertTriangle className="h-3 w-3" /> {stats.yellowCount} cần kiểm tra
              </span>
            )}
            {passages.length > 0 && (
              <span className="badge-accent text-[11px]">
                <BookOpen className="h-3 w-3" /> {passages.length} ngữ liệu
              </span>
            )}
            {draft.extractedMedia.length > 0 && (
              <span className="badge-neutral text-[11px]">
                <ImageIcon className="h-3 w-3" /> {draft.extractedMedia.length} hình ảnh
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
            <span>Phần I: {stats.partCounts.PART_I}</span>
            <span>· Phần II: {stats.partCounts.PART_II}</span>
            <span>· Phần III: {stats.partCounts.PART_III}</span>
            {stats.partCounts.PART_IV > 0 && <span>· Phần IV: {stats.partCounts.PART_IV}</span>}
            <span className="hidden sm:inline">
              | NB: {stats.bloomCounts.REMEMBER} · TH: {stats.bloomCounts.UNDERSTAND} · VD:{' '}
              {stats.bloomCounts.APPLY} · VDC: {stats.bloomCounts.HIGH_APPLY}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stats.yellowCount > 0 && (
            <button
              type="button"
              onClick={() => setOnlyReview((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                onlyReview
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              {onlyReview
                ? `Đang lọc: ${stats.yellowCount} câu cần kiểm tra`
                : `Chỉ xem ${stats.yellowCount} câu cần kiểm tra`}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleStreamAutoExplain()}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            {enriching ? (
              <>
                <Square className="h-3.5 w-3.5 text-rose-500" />
                Dừng ({enrichProgress.done}/{enrichProgress.total})
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5 text-accent-600" />
                Tự động bổ sung lời giải chi tiết
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowSourcePane((v) => !v)}
            className="btn-ghost hidden px-2.5 py-1.5 text-xs lg:inline-flex"
            title={showSourcePane ? 'Ẩn khung tài liệu gốc' : 'Hiện khung tài liệu gốc'}
          >
            {showSourcePane ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showSourcePane ? 'Ẩn bản gốc' : 'Hiện bản gốc'}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Split-View Body */}
      <div
        className={`grid min-h-0 flex-1 overflow-hidden ${
          showSourcePane ? 'lg:grid-cols-[40%_60%]' : 'grid-cols-1'
        }`}
      >
        {/* LEFT PANE: Original Extracted Document / Page Blocks with Jump-to-Line */}
        {showSourcePane && (
          <aside className="hidden min-h-0 flex-col border-r border-line bg-surface-muted/30 lg:flex">
            <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-2.5 text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-ink">
                <FileText className="h-3.5 w-3.5 text-accent-600" />
                Nội dung gốc ({draft.sourceFilenames.join(', ')})
              </span>
              <span className="text-[11px] text-ink-muted">
                Bấm câu bên phải để nhảy tới dòng gốc
              </span>
            </div>
            <div ref={sourcePaneRef} className="min-h-0 flex-1 overflow-y-auto p-4 font-mono text-xs leading-relaxed">
              {sourceLines.length === 0 || !draft.combinedSourceText.trim() ? (
                <p className="text-ink-muted">Chưa có văn bản gốc để hiển thị.</p>
              ) : (
                <div className="space-y-0.5">
                  {sourceLines.map((line, i) => {
                    const lineNum = i + 1;
                    const active = highlightedLine === lineNum;
                    return (
                      <div
                        key={lineNum}
                        data-source-line={lineNum}
                        className={`flex gap-3 rounded px-2 py-0.5 transition-colors ${
                          active
                            ? 'bg-amber-200/80 font-semibold text-zinc-950 dark:bg-amber-500/30 dark:text-amber-100'
                            : 'text-ink-secondary hover:bg-surface-muted/60'
                        }`}
                      >
                        <span className="w-8 shrink-0 select-none text-right text-[10px] text-ink-muted">
                          {lineNum}
                        </span>
                        <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                          {line || ' '}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* RIGHT PANE: Full Editable Metadata + Passages + 4 GDPT Question Cards */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-28 sm:p-6 sm:pb-28">
          <div className="mx-auto max-w-4xl space-y-5">
            {/* Auto-Filled Metadata Card */}
            <section className="card space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-ink">Thông tin đề thi & Phòng thi</h3>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-ink-secondary">
                    <input
                      type="checkbox"
                      checked={shuffleQuestions}
                      onChange={(e) => setShuffleQuestions(e.target.checked)}
                    />
                    Đảo câu hỏi
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-ink-secondary">
                    <input
                      type="checkbox"
                      checked={shuffleOptions}
                      onChange={(e) => setShuffleOptions(e.target.checked)}
                    />
                    Đảo đáp án
                  </label>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="label text-[11px]">Tên đề thi</label>
                  <input
                    className="input text-xs"
                    value={metadata.title || ''}
                    onChange={(e) => setMetadata((m) => ({ ...m, title: e.target.value }))}
                    placeholder="Đề kiểm tra giữa học kì I..."
                  />
                </div>
                <div>
                  <label className="label text-[11px]">Môn học</label>
                  <input
                    className="input text-xs"
                    value={metadata.subject || ''}
                    onChange={(e) => setMetadata((m) => ({ ...m, subject: e.target.value }))}
                    placeholder="Toán học, Vật lí..."
                  />
                </div>
                <div>
                  <label className="label text-[11px]">Đơn vị / Trường / Sở GD</label>
                  <input
                    className="input text-xs"
                    value={metadata.organization || ''}
                    onChange={(e) => setMetadata((m) => ({ ...m, organization: e.target.value }))}
                    placeholder="Sở GD&ĐT / Trường THPT..."
                  />
                </div>
                <div>
                  <label className="label text-[11px]">Năm học / Kỳ thi</label>
                  <input
                    className="input text-xs"
                    value={metadata.school_year || ''}
                    onChange={(e) => setMetadata((m) => ({ ...m, school_year: e.target.value }))}
                    placeholder="2025-2026"
                  />
                </div>
                <div>
                  <label className="label text-[11px]">Khối lớp</label>
                  <input
                    className="input text-xs"
                    value={metadata.grade || ''}
                    onChange={(e) => setMetadata((m) => ({ ...m, grade: e.target.value }))}
                    placeholder="Lớp 12"
                  />
                </div>
                <div>
                  <label className="label text-[11px]">Mã đề gốc</label>
                  <input
                    className="input font-mono text-xs"
                    value={metadata.original_code || ''}
                    onChange={(e) => setMetadata((m) => ({ ...m, original_code: e.target.value }))}
                    placeholder="101"
                  />
                </div>
                <div>
                  <label className="label text-[11px]">Thời lượng (phút)</label>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    className="input font-mono text-xs"
                    value={metadata.duration_minutes ?? 45}
                    onChange={(e) =>
                      setMetadata((m) => ({
                        ...m,
                        duration_minutes: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="label text-[11px]">Mã phòng thi (6–12 ký tự)</label>
                  <div className="flex gap-1.5">
                    <input
                      className="input font-mono text-xs uppercase"
                      value={customCode}
                      maxLength={12}
                      onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                      placeholder="Tự sinh 8 ký tự"
                    />
                    <button
                      type="button"
                      onClick={() => setCustomCode(makeRandomExamCode(8))}
                      className="btn-secondary shrink-0 px-2 text-xs"
                      title="Sinh mã ngẫu nhiên mới"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {customCode.trim() && !codeValidation.valid && (
                    <p className="mt-1 text-[10px] text-rose-600">{codeValidation.error}</p>
                  )}
                  {customCode.trim() && codeValidation.valid && codeAvail && (
                    <p
                      className={`mt-1 text-[10px] font-medium ${
                        codeAvail.available ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {codeAvail.available ? `Mã ${codeAvail.normalized} khả dụng` : 'Mã đã tồn tại'}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Shared Reading Passages Editor */}
            {passages.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                  <BookOpen className="h-4 w-4 text-accent-600" />
                  Ngữ liệu đọc hiểu dùng chung ({passages.length})
                </h3>
                {passages.map((p, pi) => (
                  <div key={p.id} className="card space-y-2 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        className="input text-xs font-semibold"
                        value={p.title || ''}
                        onChange={(e) =>
                          setPassages((prev) =>
                            prev.map((item, idx) =>
                              idx === pi ? { ...item, title: e.target.value } : item
                            )
                          )
                        }
                        placeholder={`Ngữ liệu ${pi + 1}`}
                      />
                      {Array.isArray(p.question_indices) && p.question_indices.length > 0 && (
                        <span className="badge-accent shrink-0 font-mono text-[10px]">
                          Câu {p.question_indices[0] + 1}–{p.question_indices[p.question_indices.length - 1] + 1}
                        </span>
                      )}
                    </div>
                    <textarea
                      className="input min-h-[72px] text-xs leading-relaxed"
                      value={p.content}
                      onChange={(e) =>
                        setPassages((prev) =>
                          prev.map((item, idx) =>
                            idx === pi ? { ...item, content: e.target.value } : item
                          )
                        )
                      }
                    />
                  </div>
                ))}
              </section>
            )}

            {/* Question Inspector Cards */}
            <section className="space-y-3">
              {visibleItems.length === 0 ? (
                <div className="card-muted p-8 text-center text-sm text-ink-muted">
                  {onlyReview
                    ? 'Tuyệt vời! Tất cả câu hỏi đều đạt trạng thái chuẩn (Xanh) và sẵn sàng xuất bản.'
                    : 'Chưa có câu hỏi nào được bóc tách.'}
                </div>
              ) : (
                visibleItems.map(({ question: q, originalIndex, confidence }) => {
                  const qt = (q.question_type || 'MCQ_SINGLE') as QuestionType;
                  const isActive = activeQuestionIdx === originalIndex;
                  const isYellow = confidence.status === 'yellow';
                  return (
                    <div
                      key={q.id}
                      onClick={() => jumpSourceToQuestion(q, originalIndex)}
                      className={`card cursor-pointer space-y-3 p-4 transition-colors ${
                        isActive
                          ? 'border-accent-500 ring-2 ring-accent-500/20'
                          : isYellow
                          ? 'border-amber-400/80 bg-amber-50/20 dark:border-amber-700/70 dark:bg-amber-950/15'
                          : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex h-6 items-center rounded-md bg-ink px-2 font-mono text-xs font-semibold text-ink-inverse">
                            Câu {originalIndex + 1}
                          </span>
                          <span className="badge-neutral text-[10px]">
                            {SECTION_SHORT_LABELS[(q.section || 'PART_I') as ExamSection] || 'Phần I'}
                          </span>
                          <select
                            value={q.cognitive_level || 'UNDERSTAND'}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              updateQuestion(originalIndex, {
                                cognitive_level: e.target.value as CognitiveLevel,
                              })
                            }
                            className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-[10px] font-medium text-ink"
                          >
                            {(Object.keys(COGNITIVE_LABELS) as CognitiveLevel[]).map((cg) => (
                              <option key={cg} value={cg}>
                                {COGNITIVE_LABELS[cg]}
                              </option>
                            ))}
                          </select>
                          {q.passage_id && (
                            <span className="badge-accent text-[10px]">Gắn ngữ liệu</span>
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            isYellow
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {isYellow ? (
                            <>
                              <AlertTriangle className="h-3 w-3" /> Cần kiểm tra
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-3 w-3" /> Chuẩn
                            </>
                          )}
                        </span>
                      </div>

                      {isYellow && confidence.reasons.length > 0 && (
                        <div className="rounded-lg border border-amber-300/70 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                          {confidence.reasons.join(' • ')}
                        </div>
                      )}

                      <textarea
                        className="input min-h-[58px] text-xs leading-relaxed"
                        value={q.content}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => updateQuestion(originalIndex, { content: e.target.value })}
                      />
                      {/[\\$^_]/.test(q.content) && (
                        <div className="rounded-lg border border-line bg-surface-muted/40 px-3 py-2 text-xs text-ink">
                          <MathText text={q.content} block />
                        </div>
                      )}

                      {q.image_url && (
                        <img
                          src={q.image_url}
                          alt={`Hình minh họa câu ${originalIndex + 1}`}
                          className="max-h-44 rounded-lg border border-line object-contain"
                        />
                      )}

                      {/* Part I: MCQ */}
                      {qt === 'MCQ_SINGLE' && (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {(q.options || []).map((opt, oi) => {
                            const isCorrect = q.correct_index === oi;
                            return (
                              <div
                                key={oi}
                                onClick={(e) => e.stopPropagation()}
                                className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${
                                  isCorrect
                                    ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/35'
                                    : 'border-line bg-surface'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => updateQuestion(originalIndex, { correct_index: oi })}
                                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded font-mono text-xs font-bold ${
                                    isCorrect
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-surface-muted text-ink-secondary hover:bg-accent-100'
                                  }`}
                                  title="Chọn làm đáp án đúng"
                                >
                                  {optionLetter(oi)}
                                </button>
                                <input
                                  className="w-full bg-transparent text-xs text-ink outline-none"
                                  value={opt}
                                  onChange={(e) => {
                                    const nextOpts = [...(q.options || [])];
                                    nextOpts[oi] = e.target.value;
                                    updateQuestion(originalIndex, { options: nextOpts });
                                  }}
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Part II: True/False */}
                      {qt === 'TRUE_FALSE_GROUP' && (
                        <div className="space-y-1.5">
                          {(q.true_false_items || []).map((tf, ti) => (
                            <div
                              key={tf.id || ti}
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-xs"
                            >
                              <span className="font-mono font-bold text-ink-muted">
                                {String.fromCharCode(97 + ti)})
                              </span>
                              <input
                                className="min-w-0 flex-1 bg-transparent text-ink outline-none"
                                value={tf.content}
                                onChange={(e) => {
                                  const nextTf = (q.true_false_items || []).map((item, k) =>
                                    k === ti ? { ...item, content: e.target.value } : item
                                  );
                                  updateQuestion(originalIndex, { true_false_items: nextTf });
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const nextTf = (q.true_false_items || []).map((item, k) =>
                                    k === ti ? { ...item, is_true: !item.is_true } : item
                                  );
                                  updateQuestion(originalIndex, { true_false_items: nextTf });
                                }}
                                className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                  tf.is_true
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-rose-600 text-white'
                                }`}
                              >
                                {tf.is_true ? 'Đúng' : 'Sai'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Part III: Short Answer */}
                      {qt === 'SHORT_ANSWER' && (
                        <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-2 text-xs">
                          <span className="shrink-0 font-semibold text-ink-muted">Đáp án ngắn:</span>
                          <input
                            className="input font-mono text-xs"
                            value={(q.accepted_answers || []).join('; ')}
                            onChange={(e) =>
                              updateQuestion(originalIndex, {
                                accepted_answers: e.target.value
                                  .split(';')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            placeholder="VD: 12,5; 12.5"
                          />
                        </div>
                      )}

                      {/* Part IV: Essay (Sample Answer + Rubric Criteria) */}
                      {qt === 'ESSAY' && (
                        <div onClick={(e) => e.stopPropagation()} className="space-y-2.5 rounded-xl border border-line bg-surface-muted/30 p-3 text-xs">
                          <div>
                            <label className="label text-[10px]">Đáp án mẫu / Gợi ý chấm tự luận</label>
                            <textarea
                              className="input min-h-[56px] text-xs"
                              value={q.sample_answer || ''}
                              onChange={(e) =>
                                updateQuestion(originalIndex, { sample_answer: e.target.value })
                              }
                              placeholder="Nhập hướng dẫn chấm hoặc đáp án mẫu..."
                            />
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                                Tiêu chí chấm điểm ({(q.rubric_criteria || []).length})
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateQuestion(originalIndex, {
                                    rubric_criteria: [
                                      ...(q.rubric_criteria || []),
                                      { id: createId('rub'), description: '', max_score_centi: 50 },
                                    ],
                                  })
                                }
                                className="inline-flex items-center gap-1 font-semibold text-accent-600 hover:underline"
                              >
                                <Plus className="h-3 w-3" /> Thêm tiêu chí
                              </button>
                            </div>
                            {(q.rubric_criteria || []).map((rc, ri) => (
                              <div key={rc.id || ri} className="flex items-center gap-2">
                                <input
                                  className="input flex-1 py-1 text-xs"
                                  value={rc.description}
                                  placeholder="Mô tả ý đạt điểm..."
                                  onChange={(e) => {
                                    const nextRub = (q.rubric_criteria || []).map((item, k) =>
                                      k === ri ? { ...item, description: e.target.value } : item
                                    );
                                    updateQuestion(originalIndex, { rubric_criteria: nextRub });
                                  }}
                                />
                                <input
                                  type="number"
                                  step="0.25"
                                  min="0"
                                  className="input w-20 py-1 font-mono text-xs"
                                  value={(rc.max_score_centi ?? 100) / 100}
                                  onChange={(e) => {
                                    const pts = Math.max(0, Number(e.target.value) || 0);
                                    const nextRub = (q.rubric_criteria || []).map((item, k) =>
                                      k === ri
                                        ? { ...item, max_score_centi: Math.round(pts * 100) }
                                        : item
                                    );
                                    updateQuestion(originalIndex, { rubric_criteria: nextRub });
                                  }}
                                  title="Điểm tối đa của tiêu chí"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateQuestion(originalIndex, {
                                      rubric_criteria: (q.rubric_criteria || []).filter((_, k) => k !== ri),
                                    })
                                  }
                                  className="rounded p-1 text-ink-muted hover:text-rose-600"
                                  aria-label="Xóa tiêu chí"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Detailed Explanation */}
                      <div onClick={(e) => e.stopPropagation()}>
                        <label className="label text-[10px]">Lời giải chi tiết</label>
                        <textarea
                          className="input min-h-[44px] text-xs"
                          value={q.explanation || ''}
                          onChange={(e) =>
                            updateQuestion(originalIndex, { explanation: e.target.value })
                          }
                          placeholder="Chưa có lời giải — bấm 'Tự động bổ sung lời giải chi tiết' ở thanh trên."
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Single Floating Bottom Publish CTA Bar */}
      <footer className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface/95 px-4 py-3 shadow-lg backdrop-blur sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onApplyToEditor(buildPayload())}
            className="btn-secondary text-xs"
          >
            Chỉnh sửa nâng cao
          </button>
          {onSaveToBank && banks.length > 0 && (
            <div className="hidden items-center gap-1.5 sm:flex">
              <select
                className="input w-44 py-1.5 text-xs"
                value={selectedBankId}
                onChange={(e) => setSelectedBankId(e.target.value)}
              >
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={savingBank || !selectedBankId}
                onClick={async () => {
                  if (!selectedBankId) return;
                  setSavingBank(true);
                  try {
                    await onSaveToBank(selectedBankId, questions);
                  } finally {
                    setSavingBank(false);
                  }
                }}
                className="btn-ghost text-xs"
              >
                {savingBank ? 'Đang lưu...' : 'Lưu vào Ngân hàng'}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void uploadPendingMediaAndPublish()}
          disabled={publishing || questions.length === 0}
          className="btn-accent px-5 py-2.5 text-sm font-semibold shadow-md"
        >
          {publishing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Đang xuất bản phòng thi...
            </>
          ) : (
            <>
              <Rocket className="h-4 w-4" /> Xuất Bản & Tạo Phòng Thi Ngay
            </>
          )}
        </button>
      </footer>
    </div>
  );
}
