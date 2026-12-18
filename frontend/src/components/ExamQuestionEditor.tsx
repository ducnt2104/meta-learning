import { useState } from 'react';
import { Trash2, Eye, EyeOff, Plus, CheckCircle2 } from 'lucide-react';
import { MathText } from './MathText';
import { optionLetter } from '@/lib/format';
import type { Difficulty, Question } from '@/types';

interface ExamQuestionEditorProps {
  question: Question;
  index: number;
  onChange: (updated: Question) => void;
  onDelete: () => void;
}

export function ExamQuestionEditor({ question, index, onChange, onDelete }: ExamQuestionEditorProps) {
  const [preview, setPreview] = useState(false);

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
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 items-center rounded-lg bg-zinc-900 px-2.5 font-mono text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
            Câu {index + 1}
          </span>
          <select
            value={question.difficulty || 'medium'}
            onChange={(e) => onChange({ ...question, difficulty: e.target.value as Difficulty })}
            className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
          >
            <option value="easy">Cơ bản</option>
            <option value="medium">Thông hiểu</option>
            <option value="hard">Vận dụng</option>
          </select>
          <input
            type="text"
            value={question.topic_tag || ''}
            onChange={(e) => onChange({ ...question, topic_tag: e.target.value })}
            placeholder="Chủ đề (vd: Định luật Ôm)"
            className="hidden rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-700 placeholder:text-zinc-400 sm:block dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
          />
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setPreview((p) => !p)} className="btn-ghost px-2.5 py-1.5 text-xs">
            {preview ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {preview ? 'Sửa' : 'Xem trước KaTeX'}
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
          <MathText text={question.content} block className="text-sm font-medium text-zinc-900 dark:text-zinc-100" />
          {question.image_url && (
            <img
              src={question.image_url}
              alt={`Minh họa câu ${index + 1}`}
              className="max-h-56 rounded-lg border border-zinc-200 object-contain dark:border-zinc-800"
            />
          )}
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
                  {isCorrect && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />}
                </div>
              );
            })}
          </div>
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
            <label className="label">Nội dung câu hỏi (hỗ trợ LaTeX $...$ và $$...$$)</label>
            <textarea
              className="input min-h-[76px] resize-y"
              value={question.content}
              onChange={(e) => onChange({ ...question, content: e.target.value })}
              placeholder="Ví dụ: Cho hàm số $y = x^2 - 4x + 3$. Tọa độ đỉnh của parabol là?"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="label mb-0">Các phương án (chọn nút tròn để đánh dấu đáp án đúng)</label>
              {question.options.length < 6 && (
                <button type="button" onClick={addOption} className="inline-flex items-center gap-1 text-xs font-medium text-accent-600 hover:underline dark:text-accent-400">
                  <Plus className="h-3.5 w-3.5" /> Thêm phương án
                </button>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {question.options.map((opt, oi) => {
                const isCorrect = question.correct_index === oi;
                return (
                  <div key={oi} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onChange({ ...question, correct_index: oi })}
                      title={`Đánh dấu ${optionLetter(oi)} là đáp án đúng`}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors ${
                        isCorrect
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                      }`}
                    >
                      {optionLetter(oi)}
                    </button>
                    <input
                      className="input py-2"
                      value={opt}
                      onChange={(e) => updateOption(oi, e.target.value)}
                      placeholder={`Nội dung phương án ${optionLetter(oi)}`}
                    />
                    {question.options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeOption(oi)}
                        className="rounded p-1.5 text-zinc-400 hover:text-rose-600"
                        title="Xóa phương án"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Lời giải / Giải thích (tùy chọn)</label>
              <input
                className="input"
                value={question.explanation || ''}
                onChange={(e) => onChange({ ...question, explanation: e.target.value })}
                placeholder="Gợi ý bước giải hiển thị sau khi nộp bài..."
              />
            </div>
            <div>
              <label className="label">Ảnh minh họa URL / Data URL (tùy chọn)</label>
              <input
                className="input"
                value={question.image_url || ''}
                onChange={(e) => onChange({ ...question, image_url: e.target.value })}
                placeholder="https://... hoặc data:image/..."
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
