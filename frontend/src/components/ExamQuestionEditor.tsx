import { useState } from 'react';
import { Trash2, Eye, EyeOff, Plus, CheckCircle2, Pin } from 'lucide-react';
import { MathText } from './MathText';
import { RichQuestionContent } from './RichQuestionContent';
import { optionLetter } from '@/lib/format';
import { createId } from '@/lib/id';
import type { CognitiveLevel, Difficulty, ExamSection, Question, QuestionType } from '@/types';
import { COGNITIVE_LABELS } from '@/types/v2';

interface ExamQuestionEditorProps {
  question: Question;
  index: number;
  onChange: (updated: Question) => void;
  onDelete: () => void;
}

export function ExamQuestionEditor({ question, index, onChange, onDelete }: ExamQuestionEditorProps) {
  const [preview, setPreview] = useState(false);
  const qt: QuestionType = question.question_type || 'MCQ_SINGLE';
  const pointsFloat = ((question.points_centi ?? defaultCentiFor(qt)) / 100);

  function defaultCentiFor(t: QuestionType): number {
    if (t === 'TRUE_FALSE_GROUP') return 100;
    if (t === 'SHORT_ANSWER') return 50;
    if (t === 'ESSAY') return 200;
    return 25;
  }

  const handleTypeChange = (nextType: QuestionType) => {
    const secMap: Record<QuestionType, ExamSection> = {
      MCQ_SINGLE: 'PART_I',
      TRUE_FALSE_GROUP: 'PART_II',
      SHORT_ANSWER: 'PART_III',
      ESSAY: 'PART_IV',
    };
    onChange({
      ...question,
      question_type: nextType,
      section: secMap[nextType],
      points_centi: defaultCentiFor(nextType),
      options: nextType === 'MCQ_SINGLE' ? (question.options?.length >= 2 ? question.options : ['', '', '', '']) : question.options,
      true_false_items:
        nextType === 'TRUE_FALSE_GROUP' && (!question.true_false_items || question.true_false_items.length === 0)
          ? [
              { id: 'a', content: '', is_true: true },
              { id: 'b', content: '', is_true: false },
              { id: 'c', content: '', is_true: true },
              { id: 'd', content: '', is_true: false },
            ]
          : question.true_false_items,
      accepted_answers: nextType === 'SHORT_ANSWER' ? question.accepted_answers || [] : question.accepted_answers,
      rubric_criteria:
        nextType === 'ESSAY' && (!question.rubric_criteria || question.rubric_criteria.length === 0)
          ? [{ id: createId('rub'), description: 'Trình bày lập luận đúng', max_score_centi: 100 }]
          : question.rubric_criteria,
      allow_essay_images: nextType === 'ESSAY' ? true : question.allow_essay_images,
    });
  };

  const togglePin = (optIdx: number) => {
    const pins = new Set(question.pinned_option_indices || []);
    if (pins.has(optIdx)) pins.delete(optIdx);
    else pins.add(optIdx);
    onChange({ ...question, pinned_option_indices: Array.from(pins) });
  };

  const updateOption = (optIdx: number, val: string) => {
    const next = [...question.options];
    next[optIdx] = val;
    onChange({ ...question, options: next });
  };

  const addOption = () => {
    if (question.options.length >= 6) return;
    onChange({ ...question, options: [...question.options, ''] });
  };

  const removeOption = (optIdx: number) => {
    if (question.options.length <= 2) return;
    const next = question.options.filter((_, i) => i !== optIdx);
    let nextCorrect = question.correct_index ?? 0;
    if (nextCorrect === optIdx) nextCorrect = 0;
    else if (nextCorrect > optIdx) nextCorrect -= 1;
    onChange({ ...question, options: next, correct_index: nextCorrect });
  };

  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-7 items-center rounded-lg bg-zinc-900 px-2.5 font-mono text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
            Câu {index + 1}
          </span>
          <select
            value={qt}
            onChange={(e) => handleTypeChange(e.target.value as QuestionType)}
            className="rounded-lg border border-accent-200 bg-accent-50 px-2 py-1 text-xs font-semibold text-accent-700 dark:border-accent-800 dark:bg-accent-950/60 dark:text-accent-300"
          >
            <option value="MCQ_SINGLE">Phần I — Trắc nghiệm A/B/C/D</option>
            <option value="TRUE_FALSE_GROUP">Phần II — Đúng/Sai (a/b/c/d)</option>
            <option value="SHORT_ANSWER">Phần III — Trả lời ngắn</option>
            <option value="ESSAY">Phần IV — Tự luận (AI chấm)</option>
          </select>
          <select
            value={question.cognitive_level || 'UNDERSTAND'}
            onChange={(e) => {
              const cg = e.target.value as CognitiveLevel;
              const diff: Difficulty = cg === 'REMEMBER' ? 'easy' : cg === 'UNDERSTAND' ? 'medium' : 'hard';
              onChange({ ...question, cognitive_level: cg, difficulty: diff });
            }}
            className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
          >
            {(Object.keys(COGNITIVE_LABELS) as CognitiveLevel[]).map((cg) => (
              <option key={cg} value={cg}>
                {COGNITIVE_LABELS[cg]}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-xs dark:border-zinc-700">
            <span className="text-zinc-500">Điểm:</span>
            <input
              type="number"
              step="0.05"
              min="0.05"
              max="20"
              className="w-14 bg-transparent font-mono text-xs font-semibold outline-none tabular-nums"
              value={pointsFloat}
              onChange={(e) => {
                const v = Math.max(0.05, Number(e.target.value) || 0.25);
                onChange({ ...question, points_centi: Math.round(v * 100) });
              }}
            />
          </label>
          <input
            type="text"
            value={question.topic_tag || ''}
            onChange={(e) => onChange({ ...question, topic_tag: e.target.value })}
            placeholder="Chủ đề"
            className="hidden w-32 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs placeholder:text-zinc-400 sm:block dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
          />
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setPreview((p) => !p)} className="btn-ghost px-2.5 py-1.5 text-xs">
            {preview ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {preview ? 'Sửa' : 'Xem trước'}
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="btn-ghost px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            aria-label="Xóa câu hỏi"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {preview ? (
        <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
          <RichQuestionContent
            content={question.content}
            imageUrl={question.image_url}
            mermaidDiagram={question.mermaid_diagram}
            interactiveGraph={question.interactive_graph}
            className="text-sm font-medium text-zinc-900 dark:text-zinc-100"
          />
          {qt === 'MCQ_SINGLE' && (
            <div className="grid gap-2 sm:grid-cols-2">
              {question.options.map((opt, oi) => {
                const isCorrect = question.correct_index === oi;
                return (
                  <div
                    key={oi}
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                      isCorrect
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                        : 'border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
                    }`}
                  >
                    <span className="font-mono text-xs font-semibold">{optionLetter(oi)}.</span>
                    <MathText text={opt} className="min-w-0 flex-1" />
                    {isCorrect && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
                  </div>
                );
              })}
            </div>
          )}
          {qt === 'TRUE_FALSE_GROUP' && (
            <div className="space-y-1.5 text-xs">
              {(question.true_false_items || []).map((it, si) => (
                <div key={it.id} className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                  <span>
                    <strong className="mr-1 font-mono">{String.fromCharCode(97 + si)})</strong>
                    <MathText text={it.content} />
                  </span>
                  <span className={it.is_true ? 'badge-success' : 'badge-danger'}>
                    {it.is_true ? 'Đúng' : 'Sai'}
                  </span>
                </div>
              ))}
            </div>
          )}
          {qt === 'SHORT_ANSWER' && (
            <div className="text-xs">
              Đáp án chấp nhận:{' '}
              <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                {(question.accepted_answers || []).join(' | ') || '(Chưa đặt)'}
              </span>
            </div>
          )}
          {question.explanation && (
            <div className="rounded-lg border border-accent-200 bg-accent-50/60 p-3 text-xs text-zinc-700 dark:border-accent-900/50 dark:bg-accent-950/30 dark:text-zinc-300">
              <strong className="mr-1 font-semibold">Giải thích:</strong>
              <MathText text={question.explanation} />
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <label className="label">Nội dung câu hỏi (Markdown + LaTeX `$...$`)</label>
            <textarea
              className="input min-h-[76px] resize-y"
              value={question.content}
              onChange={(e) => onChange({ ...question, content: e.target.value })}
              placeholder="Ví dụ: Cho hàm số $y = x^2 - 4x + 3$. Tọa độ đỉnh của parabol là?"
            />
          </div>

          {qt === 'MCQ_SINGLE' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="label mb-0">Các phương án (chọn chữ cái = đáp án đúng · ghim để cố định khi trộn)</label>
                {question.options.length < 6 && (
                  <button type="button" onClick={addOption} className="inline-flex items-center gap-1 text-xs font-medium text-accent-600 hover:underline dark:text-accent-400">
                    <Plus className="h-3.5 w-3.5" /> Thêm phương án
                  </button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {question.options.map((opt, oi) => {
                  const isCorrect = question.correct_index === oi;
                  const pinned = (question.pinned_option_indices || []).includes(oi);
                  return (
                    <div key={oi} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChange({ ...question, correct_index: oi })}
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-semibold ${
                          isCorrect
                            ? 'border-emerald-500 bg-emerald-600 text-white'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                        }`}
                      >
                        {optionLetter(oi)}
                      </button>
                      <input
                        className="input py-2"
                        value={opt}
                        onChange={(e) => updateOption(oi, e.target.value)}
                        placeholder={`Phương án ${optionLetter(oi)}`}
                      />
                      <button
                        type="button"
                        onClick={() => togglePin(oi)}
                        title={pinned ? 'Bỏ ghim vị trí' : 'Ghim cố định vị trí khi trộn đề'}
                        className={`rounded p-1.5 ${pinned ? 'text-amber-600 bg-amber-50 dark:bg-amber-950/50' : 'text-zinc-400 hover:text-zinc-700'}`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      {question.options.length > 2 && (
                        <button type="button" onClick={() => removeOption(oi)} className="rounded p-1.5 text-zinc-400 hover:text-rose-600">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {qt === 'TRUE_FALSE_GROUP' && (
            <div className="space-y-2">
              <p className="label mb-0">
                4 mệnh đề Đúng/Sai (Thang Bộ GD&ĐT mặc định: 1/4 = 0.1đ · 2/4 = 0.25đ · 3/4 = 0.5đ · 4/4 = 1.0đ)
              </p>
              {(question.true_false_items || []).map((it, si) => (
                <div key={it.id} className="flex items-center gap-2">
                  <span className="w-5 font-mono text-xs font-bold">{String.fromCharCode(97 + si)})</span>
                  <input
                    className="input flex-1 py-1.5 text-xs"
                    value={it.content}
                    onChange={(e) => {
                      const next = [...(question.true_false_items || [])];
                      next[si] = { ...it, content: e.target.value };
                      onChange({ ...question, true_false_items: next });
                    }}
                    placeholder={`Nội dung mệnh đề ${String.fromCharCode(97 + si)}...`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...(question.true_false_items || [])];
                      next[si] = { ...it, is_true: !it.is_true };
                      onChange({ ...question, true_false_items: next });
                    }}
                    className={`w-16 rounded-lg px-2 py-1.5 text-xs font-semibold ${
                      it.is_true ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {it.is_true ? 'Đúng' : 'Sai'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {qt === 'SHORT_ANSWER' && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="label">Đáp án chấp nhận (nhiều đáp án cách nhau bởi `;`, chấp nhận dấu `,` hoặc `.`)</label>
                <input
                  className="input font-mono text-xs"
                  value={(question.accepted_answers || []).join('; ')}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      accepted_answers: e.target.value
                        .split(';')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Ví dụ: 12,5; 12.5"
                />
              </div>
              <div>
                <label className="label">Sai số số học (ε)</label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  className="input font-mono text-xs"
                  value={question.numeric_tolerance ?? 0}
                  onChange={(e) => onChange({ ...question, numeric_tolerance: Math.max(0, Number(e.target.value) || 0) })}
                />
              </div>
            </div>
          )}

          {qt === 'ESSAY' && (
            <div className="space-y-3">
              <div>
                <label className="label">Đáp án mẫu (dùng cho AI đối chiếu khi chấm)</label>
                <textarea
                  className="input min-h-[60px] text-xs"
                  value={question.sample_answer || ''}
                  onChange={(e) => onChange({ ...question, sample_answer: e.target.value })}
                  placeholder="Trình bày lời giải chuẩn..."
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="label mb-0">Biểu điểm Rubric từng ý</label>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...question,
                        rubric_criteria: [
                          ...(question.rubric_criteria || []),
                          { id: createId('rub'), description: '', max_score_centi: 50 },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent-600 hover:underline"
                  >
                    <Plus className="h-3 w-3" /> Thêm tiêu chí
                  </button>
                </div>
                {(question.rubric_criteria || []).map((rc, ri) => (
                  <div key={rc.id} className="flex items-center gap-2">
                    <input
                      className="input flex-1 py-1 text-xs"
                      value={rc.description}
                      onChange={(e) => {
                        const next = [...(question.rubric_criteria || [])];
                        next[ri] = { ...rc, description: e.target.value };
                        onChange({ ...question, rubric_criteria: next });
                      }}
                      placeholder="VD: Thiết lập đúng phương trình..."
                    />
                    <input
                      type="number"
                      step="0.05"
                      min="0.05"
                      className="input w-20 py-1 font-mono text-xs"
                      value={rc.max_score_centi / 100}
                      onChange={(e) => {
                        const next = [...(question.rubric_criteria || [])];
                        next[ri] = { ...rc, max_score_centi: Math.max(5, Math.round((Number(e.target.value) || 0.25) * 100)) };
                        onChange({ ...question, rubric_criteria: next });
                      }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...question,
                          rubric_criteria: (question.rubric_criteria || []).filter((_, i) => i !== ri),
                        })
                      }
                      className="rounded p-1 text-zinc-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <label className="inline-flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={question.allow_essay_images !== false}
                  onChange={(e) => onChange({ ...question, allow_essay_images: e.target.checked })}
                />
                Cho phép thí sinh tải ảnh chụp bài làm viết tay
              </label>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Lời giải / Giải thích</label>
              <input
                className="input text-xs"
                value={question.explanation || ''}
                onChange={(e) => onChange({ ...question, explanation: e.target.value })}
                placeholder="Hiển thị khi được phép xem lại..."
              />
            </div>
            <div>
              <label className="label">Gợi ý (chỉ hiện ở chế độ Luyện tập)</label>
              <input
                className="input text-xs"
                value={question.hint || ''}
                onChange={(e) => onChange({ ...question, hint: e.target.value })}
                placeholder="Gợi ý hướng tư duy..."
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Ảnh minh họa URL (`/api/media/...` hoặc https)</label>
              <input
                className="input text-xs"
                value={question.image_url || ''}
                onChange={(e) => onChange({ ...question, image_url: e.target.value || null })}
              />
            </div>
            <div>
              <label className="label">Chương / Bài học</label>
              <input
                className="input text-xs"
                value={question.chapter || ''}
                onChange={(e) => onChange({ ...question, chapter: e.target.value })}
                placeholder="VD: Hàm số & Đồ thị"
              />
            </div>
          </div>

          <details className="rounded-lg border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800">
            <summary className="cursor-pointer font-medium text-zinc-600 dark:text-zinc-400">
              Nhúng sơ đồ Mermaid hoặc Đồ thị tương tác JSXGraph (tùy chọn)
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Mã Mermaid</label>
                <textarea
                  className="input min-h-[70px] font-mono text-[11px]"
                  value={question.mermaid_diagram || ''}
                  onChange={(e) => onChange({ ...question, mermaid_diagram: e.target.value || null })}
                  placeholder={`flowchart LR\n  A[Giả thiết] --> B[Kết luận]`}
                />
              </div>
              <div>
                <label className="label">Hàm số JSXGraph (vd: `a*x^2 + b*x + c`)</label>
                <input
                  className="input font-mono text-[11px]"
                  value={question.interactive_graph?.expression || ''}
                  onChange={(e) => {
                    const expr = e.target.value;
                    if (!expr.trim()) {
                      onChange({ ...question, interactive_graph: null });
                    } else {
                      onChange({
                        ...question,
                        interactive_graph: {
                          title: question.interactive_graph?.title || `Khảo sát y = ${expr}`,
                          expression: expr,
                          x_range: question.interactive_graph?.x_range || [-5, 5],
                          y_range: question.interactive_graph?.y_range || [-5, 5],
                          parameters: expr.includes('a')
                            ? [{ name: 'a', min: -3, max: 3, step: 0.25, initial: 1 }]
                            : [],
                          points: question.interactive_graph?.points || [],
                        },
                      });
                    }
                  }}
                  placeholder="a*x^2 - 2*x"
                />
              </div>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
