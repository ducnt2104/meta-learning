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
  const orderedSections: ExamSection[] = [...(sectionOrder && sectionOrder.length > 0 ? sectionOrder : defaultSections)];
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
        <p className="text-xs font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
          Phiếu trả lời A50
        </p>
        <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
          {answeredCount}/{questions.length}
        </span>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-500">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm border border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-950" />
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
          <div key={section} className="space-y-2 border-t border-zinc-200 pt-2.5 first:border-t-0 first:pt-0 dark:border-zinc-800">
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
                  const dispSel = origSel !== undefined && q.option_order ? q.option_order.indexOf(origSel) : origSel;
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
                          : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                      } ${idx === focusedIdx ? 'ring-2 ring-accent-500/70' : ''}`}
                    >
                      <span>{displayNumber(localIdx, idx)}{letter ? `:${letter}` : ''}</span>
                      {flagged && <Bookmark className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 fill-amber-500 text-amber-500" />}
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
                          : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between font-mono font-semibold">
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
                                  : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800'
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

            {(section === 'PART_III' || section === 'PART_IV') && (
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
                          : 'border-zinc-200 bg-white text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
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
