import { Bookmark, CheckCircle2 } from 'lucide-react';
import { optionLetter } from '@/lib/format';
import type { AttemptAnswerState, ExamSection, Question } from '@/types';
import { SECTION_SHORT_LABELS } from '@/types/v2';

interface A50AnswerSheetProps {
  questions: Question[];
  answerState: AttemptAnswerState;
  flaggedMap: Record<string, boolean>;
  focusedIdx: number;
  sectionOrder?: ExamSection[];
  hideGroupTitles?: boolean;
  restartNumberingPerPart?: boolean;
  onJump: (globalIdx: number) => void;
  onSubmit: () => void;
  submitting: boolean;
}

export function isQuestionAnswered(q: Question, state: AttemptAnswerState): boolean {
  const qt = q.question_type || 'MCQ_SINGLE';
  if (qt === 'MCQ_SINGLE') {
    return state.mcq[q.id] !== undefined;
  }
  if (qt === 'TRUE_FALSE_GROUP') {
    const map = state.tf[q.id] || {};
    const total = q.true_false_items?.length || 4;
    return Object.keys(map).length >= total;
  }
  if (qt === 'SHORT_ANSWER') {
    return Boolean(state.short[q.id]?.trim());
  }
  return Boolean(state.essayText[q.id]?.trim()) || (state.essayMedia[q.id]?.length || 0) > 0;
}

export function A50AnswerSheet({
  questions,
  answerState,
  flaggedMap,
  focusedIdx,
  sectionOrder,
  hideGroupTitles = false,
  restartNumberingPerPart = false,
  onJump,
  onSubmit,
  submitting,
}: A50AnswerSheetProps) {
  const defaultSections: ExamSection[] = ['PART_I', 'PART_II', 'PART_III', 'PART_IV'];
  const orderedSections: ExamSection[] = [
    ...(sectionOrder && sectionOrder.length > 0 ? sectionOrder : defaultSections),
  ];
  for (const s of defaultSections) {
    if (!orderedSections.includes(s)) orderedSections.push(s);
  }
  const grouped = orderedSections
    .map((sec) => ({
      section: sec,
      items: questions
        .map((q, idx) => ({ q, idx }))
        .filter(({ q }) => (q.section || 'PART_I') === sec),
    }))
    .filter((g) => g.items.length > 0);

  const answeredCount = questions.filter((q) => isQuestionAnswered(q, answerState)).length;
  const displayNumber = (localIdx: number, globalIdx: number) =>
    restartNumberingPerPart ? localIdx + 1 : globalIdx + 1;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-wide text-ink-secondary">
          Phiếu trả lời A50
        </p>
        <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
          {answeredCount}/{questions.length}
        </span>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm border border-line-strong bg-surface" />
          Chưa làm
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
          Đã làm
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
          Gắn cờ
        </span>
      </div>

      <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
        {grouped.map(({ section, items }) => (
          <div
            key={section}
            className="space-y-2 border-t border-line pt-2.5 first:border-t-0 first:pt-0"
          >
            {!hideGroupTitles && (
              <p className="text-[11px] font-semibold uppercase tracking-wide text-accent-700 dark:text-accent-300">
                {SECTION_SHORT_LABELS[section]} ({items.length})
              </p>
            )}

            {section === 'PART_I' && (
              <div className="grid grid-cols-5 gap-1.5">
                {items.map(({ q, idx }, localIdx) => {
                  const done = isQuestionAnswered(q, answerState);
                  const flagged = Boolean(flaggedMap[q.id]);
                  const origSel = answerState.mcq[q.id];
                  const dispSel =
                    origSel !== undefined && q.option_order
                      ? q.option_order.indexOf(origSel)
                      : origSel;
                  const letter = dispSel !== undefined && dispSel >= 0 ? optionLetter(dispSel) : '';
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onJump(idx)}
                      className={`relative flex h-9 flex-col items-center justify-center rounded-lg border font-mono text-[11px] font-semibold transition-colors ${
                        flagged
                          ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : done
                          ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-line bg-surface text-ink-secondary hover:border-line-strong'
                      } ${idx === focusedIdx ? 'ring-2 ring-accent-500/70' : ''}`}
                    >
                      <span>
                        {displayNumber(localIdx, idx)}
                        {letter ? `:${letter}` : ''}
                      </span>
                      {flagged && (
                        <Bookmark className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {section === 'PART_II' && (
              <div className="space-y-1.5">
                {items.map(({ q, idx }, localIdx) => {
                  const tfMap = answerState.tf[q.id] || {};
                  const flagged = Boolean(flaggedMap[q.id]);
                  const subItems = q.true_false_items || [];
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onJump(idx)}
                      className={`w-full rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors ${
                        flagged
                          ? 'border-amber-400 bg-amber-50/70 dark:border-amber-700 dark:bg-amber-950/40'
                          : idx === focusedIdx
                          ? 'border-accent-500 bg-accent-50/40 dark:bg-accent-950/30'
                          : 'border-line bg-surface'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between font-mono font-semibold text-ink">
                        <span>Câu {displayNumber(localIdx, idx)}</span>
                        {flagged && <Bookmark className="h-3 w-3 fill-amber-500 text-amber-500" />}
                      </div>
                      <div className="grid grid-cols-4 gap-1 text-center font-mono text-[10px]">
                        {subItems.map((it, si) => {
                          const val = tfMap[it.id];
                          const lbl = String.fromCharCode(97 + si);
                          return (
                            <span
                              key={it.id}
                              className={`rounded px-1 py-0.5 ${
                                val === true
                                  ? 'bg-emerald-500 text-white'
                                  : val === false
                                  ? 'bg-rose-500 text-white'
                                  : 'bg-surface-muted text-ink-muted'
                              }`}
                            >
                              {lbl}:{val === true ? 'Đ' : val === false ? 'S' : '·'}
                            </span>
                          );
                        })}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {section === 'PART_III' && (
              <div className="grid grid-cols-2 gap-1.5">
                {items.map(({ q, idx }, localIdx) => {
                  const val = (answerState.short[q.id] || '').trim().replace(/\./g, ',').slice(0, 4);
                  const done = Boolean(val);
                  const flagged = Boolean(flaggedMap[q.id]);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onJump(idx)}
                      className={`relative flex items-center justify-between rounded-lg border px-2 py-1.5 font-mono text-[11px] transition-colors ${
                        flagged
                          ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : done
                          ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-line bg-surface text-ink-secondary'
                      } ${idx === focusedIdx ? 'ring-2 ring-accent-500/70' : ''}`}
                    >
                      <span className="font-semibold">C{displayNumber(localIdx, idx)}</span>
                      <span className="tracking-widest font-bold">{val || '____'}</span>
                      {flagged && (
                        <Bookmark className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {section === 'PART_IV' && (
              <div className="grid grid-cols-4 gap-1.5">
                {items.map(({ q, idx }, localIdx) => {
                  const done = isQuestionAnswered(q, answerState);
                  const flagged = Boolean(flaggedMap[q.id]);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onJump(idx)}
                      className={`flex h-9 items-center justify-center gap-0.5 rounded-lg border font-mono text-[11px] font-semibold transition-colors ${
                        flagged
                          ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : done
                          ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-line bg-surface text-ink-secondary'
                      } ${idx === focusedIdx ? 'ring-2 ring-accent-500/70' : ''}`}
                    >
                      {displayNumber(localIdx, idx)}
                      {done && !flagged && <CheckCircle2 className="h-3 w-3" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={onSubmit}
        className="btn-accent w-full text-xs"
        disabled={submitting}
      >
        Nộp bài ({answeredCount}/{questions.length})
      </button>
    </div>
  );
}
