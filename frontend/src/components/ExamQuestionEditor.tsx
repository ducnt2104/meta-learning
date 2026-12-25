import { useEffect, useState } from 'react';
import { AlertTriangle, BarChart3, CheckCircle2, Eye, EyeOff, Pin, Plus, Trash2 } from 'lucide-react';
import { MathText } from './MathText';
import { RichQuestionContent } from './RichQuestionContent';
import { MediaBlockInserterModal } from './exams/MediaBlockInserterModal';
import { A50ShortAnswerInput, validateA50ShortAnswer } from './A50ShortAnswerInput';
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

function defaultCentiFor(t: QuestionType): number {
  if (t === 'TRUE_FALSE_GROUP') return 100;
  if (t === 'SHORT_ANSWER') return 50;
  if (t === 'ESSAY') return 200;
  return 25;
}

export function ExamQuestionEditor({ question, index, onChange, onDelete }: ExamQuestionEditorProps) {
  const [preview, setPreview] = useState(false);
  const [inserterOpen, setInserterOpen] = useState(false);
  const qt: QuestionType = question.question_type || 'MCQ_SINGLE';
  const pointsCenti =
    question.points_centi !== undefined && question.points_centi !== null
      ? question.points_centi
      : defaultCentiFor(qt);
  const pointsFloat = pointsCenti / 100;

  // Local text buffer for Part III accepted_answers so typing `;` and spaces never gets stripped
  const joinedAccepted = (question.accepted_answers || []).join('; ');
  const [shortAnswerRaw, setShortAnswerRaw] = useState(joinedAccepted);

  useEffect(() => {
    const parsedLocal = shortAnswerRaw
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .join('; ');
    if (parsedLocal !== joinedAccepted) {
      setShortAnswerRaw(joinedAccepted);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joinedAccepted]);

  const handleShortAnswerRawChange = (raw: string) => {
    setShortAnswerRaw(raw);
    const parsed = raw
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    onChange({ ...question, accepted_answers: parsed });
  };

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
      options:
        nextType === 'MCQ_SINGLE'
          ? question.options?.length >= 2
            ? question.options
            : ['', '', '', '']
          : question.options,
      true_false_items:
        nextType === 'TRUE_FALSE_GROUP' &&
        (!question.true_false_items || question.true_false_items.length === 0)
          ? [
              { id: 'a', content: '', is_true: true },
              { id: 'b', content: '', is_true: false },
              { id: 'c', content: '', is_true: true },
              { id: 'd', content: '', is_true: false },
            ]
          : question.true_false_items,
      accepted_answers:
        nextType === 'SHORT_ANSWER' ? question.accepted_answers || [] : question.accepted_answers,
      rubric_criteria:
        nextType === 'ESSAY' &&
        (!question.rubric_criteria || question.rubric_criteria.length === 0)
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

  // Validate Part III answers against A50 4-char rule
  const acceptedAnswers = question.accepted_answers || [];
  const primaryShortAnswer = acceptedAnswers[0] || '';
  const a50Issues = acceptedAnswers
    .map((ans) => ({ ans, check: validateA50ShortAnswer(ans) }))
    .filter((item) => !item.check.valid);

  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-7 items-center rounded-lg bg-ink px-2.5 font-mono text-xs font-semibold text-ink-inverse">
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
            <option value="ESSAY">Phần IV — Tự luận</option>
          </select>
          <select
            value={question.cognitive_level || 'UNDERSTAND'}
            onChange={(e) => {
              const cg = e.target.value as CognitiveLevel;
              const diff: Difficulty =
                cg === 'REMEMBER' ? 'easy' : cg === 'UNDERSTAND' ? 'medium' : 'hard';
              onChange({ ...question, cognitive_level: cg, difficulty: diff });
            }}
            className="rounded-lg border border-line bg-surface px-2 py-1 text-xs font-medium text-ink-secondary"
          >
            {(Object.keys(COGNITIVE_LABELS) as CognitiveLevel[]).map((cg) => (
              <option key={cg} value={cg}>
                {COGNITIVE_LABELS[cg]}
              </option>
            ))}
          </select>
          <label
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs"
            title="Nhập 0 để đặt câu khảo sát (không tính điểm)"
          >
            <span className="text-ink-muted">Điểm:</span>
            <input
              type="number"
              step="0.05"
              min="0"
              max="20"
              className="w-14 bg-transparent font-mono text-xs font-semibold text-ink outline-none tabular-nums"
              value={pointsFloat}
              onChange={(e) => {
                const rawNum = Number(e.target.value);
                const clamped = Number.isFinite(rawNum) ? Math.max(0, rawNum) : 0;
                onChange({ ...question, points_centi: Math.round(clamped * 100) });
              }}
            />
          </label>
          {pointsCenti === 0 && (
            <span className="badge-neutral text-[10px]">Khảo sát (0đ)</span>
          )}
          <input
            type="text"
            value={question.topic_tag || ''}
            onChange={(e) => onChange({ ...question, topic_tag: e.target.value })}
            placeholder="Chủ đề"
            className="hidden w-32 rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink placeholder:text-ink-muted sm:block"
          />
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            className="btn-ghost px-2.5 py-1.5 text-xs"
          >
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
        <div className="space-y-3 rounded-xl border border-line bg-surface-muted/50 p-4">
          <RichQuestionContent
            content={question.content}
            imageUrl={question.image_url}
            mermaidDiagram={question.mermaid_diagram}
            interactiveGraph={question.interactive_graph}
            mediaBlocks={question.media_blocks}
            className="exam-question-stem font-medium text-ink"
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
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200'
                        : 'border-line bg-surface text-ink-secondary'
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
            <div className="space-y-1.5 text-sm">
              {(question.true_false_items || []).map((it, si) => (
                <div
                  key={it.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2"
                >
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
            <div className="space-y-2">
              <A50ShortAnswerInput
                label="Xem trước hiển thị 4 ô A50"
                value={primaryShortAnswer}
                unit={question.unit}
                preview
                showValidation={false}
                status="correct"
                size="sm"
              />
              {acceptedAnswers.length > 1 && (
                <p className="text-xs text-ink-muted">
                  Tất cả đáp án chấp nhận:{' '}
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {acceptedAnswers.join(' | ')}
                  </span>
                </p>
              )}
            </div>
          )}
          {question.explanation && (
            <div className="rounded-lg border border-accent-200 bg-accent-50/60 p-3 text-xs text-ink-secondary dark:border-accent-900/50 dark:bg-accent-950/30">
              <strong className="mr-1 font-semibold text-ink">Giải thích:</strong>
              <MathText text={question.explanation} />
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <label className="label">Nội dung câu hỏi (hỗ trợ công thức toán `$...$`)</label>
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
                <label className="label mb-0">
                  Các phương án (chọn chữ cái = đáp án đúng · ghim để cố định khi trộn)
                </label>
                {question.options.length < 6 && (
                  <button
                    type="button"
                    onClick={addOption}
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent-600 hover:underline dark:text-accent-400"
                  >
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
                            : 'border-line bg-surface-muted text-ink-secondary'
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
                        className={`rounded p-1.5 ${
                          pinned
                            ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/50'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      {question.options.length > 2 && (
                        <button
                          type="button"
                          onClick={() => removeOption(oi)}
                          className="rounded p-1.5 text-ink-muted hover:text-rose-600"
                        >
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
                4 mệnh đề Đúng/Sai (Thang chuẩn Bộ GD&ĐT: 1/4 = 0.1đ · 2/4 = 0.25đ · 3/4 = 0.5đ · 4/4 = 1.0đ)
              </p>
              {(question.true_false_items || []).map((it, si) => (
                <div key={it.id} className="flex items-center gap-2">
                  <span className="w-5 font-mono text-xs font-bold text-ink">
                    {String.fromCharCode(97 + si)})
                  </span>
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
            <div className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-3.5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="label">
                    Đáp án chấp nhận (tối đa 4 ký tự; ngăn cách nhiều đáp án bằng `;`)
                  </label>
                  <input
                    className="input font-mono text-xs"
                    value={shortAnswerRaw}
                    onChange={(e) => handleShortAnswerRawChange(e.target.value)}
                    placeholder="Ví dụ: -2,5; -2.5"
                  />
                </div>
                <div>
                  <label className="label">Đơn vị / Sai số (ε)</label>
                  <div className="flex gap-1.5">
                    <input
                      className="input w-1/2 text-xs"
                      value={question.unit || ''}
                      onChange={(e) => onChange({ ...question, unit: e.target.value || null })}
                      placeholder="Đơn vị"
                    />
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      className="input w-1/2 font-mono text-xs"
                      value={question.numeric_tolerance ?? 0}
                      onChange={(e) =>
                        onChange({
                          ...question,
                          numeric_tolerance: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      title="Sai số số học cho phép"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <A50ShortAnswerInput
                  label="Xem trước 4 ô trả lời học sinh sẽ thấy"
                  value={primaryShortAnswer}
                  unit={question.unit}
                  preview
                  showValidation={false}
                  size="sm"
                  status={a50Issues.length > 0 ? 'wrong' : primaryShortAnswer ? 'correct' : 'default'}
                />
                {a50Issues.length > 0 && (
                  <div className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <p className="font-semibold">Định dạng chưa hợp lệ:</p>
                      {a50Issues.map((it, idx) => (
                        <p key={idx}>
                          <code className="font-mono font-bold">{it.ans}</code>: {it.check.error}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {qt === 'ESSAY' && (
            <div className="space-y-3">
              <div>
                <label className="label">Đáp án mẫu (dùng đối chiếu khi chấm)</label>
                <textarea
                  className="input min-h-[60px] text-xs"
                  value={question.sample_answer || ''}
                  onChange={(e) => onChange({ ...question, sample_answer: e.target.value })}
                  placeholder="Trình bày lời giải chuẩn..."
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="label mb-0">Biểu điểm từng ý</label>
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
                      min="0"
                      className="input w-20 py-1 font-mono text-xs"
                      value={rc.max_score_centi / 100}
                      onChange={(e) => {
                        const next = [...(question.rubric_criteria || [])];
                        const rawVal = Number(e.target.value);
                        next[ri] = {
                          ...rc,
                          max_score_centi: Math.max(0, Math.round((Number.isFinite(rawVal) ? rawVal : 0) * 100)),
                        };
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
                      className="rounded p-1 text-ink-muted hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary">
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

          {/* Visual Media Blocks Toolbar (Charts, Diagrams, Graphs, 3D Models) */}
          <div className="space-y-2 rounded-xl border border-line bg-surface-muted/30 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink">
                Khối trực quan đính kèm ({question.media_blocks?.length || 0})
              </span>
              <button
                type="button"
                onClick={() => setInserterOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-accent-500/40 bg-accent-600/10 px-3 py-1.5 text-xs font-semibold text-accent-700 transition-colors hover:bg-accent-600/20 dark:text-accent-300"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Chèn Biểu đồ / Sơ đồ / Đồ thị / Mô hình 3D
              </button>
            </div>
            {Array.isArray(question.media_blocks) && question.media_blocks.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {question.media_blocks.map((mb) => (
                  <span
                    key={mb.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink"
                  >
                    <span className="rounded bg-accent-600/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-accent-700 dark:text-accent-300">
                      {mb.type === 'chart'
                        ? 'Biểu đồ'
                        : mb.type === 'diagram'
                        ? 'Sơ đồ'
                        : mb.type === 'graph'
                        ? 'Đồ thị'
                        : mb.type === 'model3d'
                        ? '3D'
                        : 'Ảnh'}
                    </span>
                    <span className="max-w-[180px] truncate">{mb.title || mb.id}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...question,
                          media_blocks: (question.media_blocks || []).filter((x) => x.id !== mb.id),
                        })
                      }
                      className="rounded p-0.5 text-rose-500 hover:bg-rose-500/10"
                      title="Gỡ khối trực quan"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <details className="rounded-lg border border-line px-3 py-2 text-xs">
            <summary className="cursor-pointer font-medium text-ink-secondary">
              Nhúng sơ đồ tư duy hoặc Đồ thị tương tác (tùy chọn)
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Mô tả sơ đồ luồng</label>
                <textarea
                  className="input min-h-[70px] font-mono text-[11px]"
                  value={question.mermaid_diagram || ''}
                  onChange={(e) => onChange({ ...question, mermaid_diagram: e.target.value || null })}
                  placeholder={`Giả thiết -> Biến đổi -> Kết luận`}
                />
              </div>
              <div>
                <label className="label">Biểu thức hàm số tương tác (vd: `a*x^2 + b*x + c`)</label>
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

      <MediaBlockInserterModal
        open={inserterOpen}
        onClose={() => setInserterOpen(false)}
        onInsert={(block) =>
          onChange({
            ...question,
            media_blocks: [...(question.media_blocks || []), block],
          })
        }
      />
    </div>
  );
}
