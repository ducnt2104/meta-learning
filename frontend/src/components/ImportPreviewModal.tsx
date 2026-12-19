import { useState } from 'react';
import { AlertTriangle, BookMarked, CheckCircle2, FileCheck2, Image as ImageIcon, X } from 'lucide-react';
import { optionLetter } from '@/lib/format';
import type { Question } from '@/types';
import type { ImportPreviewResult, QuestionBank } from '@/types/v2';
import { SECTION_SHORT_LABELS } from '@/types/v2';

interface ImportPreviewModalProps {
  preview: ImportPreviewResult;
  banks: QuestionBank[];
  onClose: () => void;
  onSaveToExam: (edited: Question[]) => void;
  onSaveToBank: (bankId: string, edited: Question[]) => Promise<void>;
}

export function ImportPreviewModal({
  preview,
  banks,
  onClose,
  onSaveToExam,
  onSaveToBank,
}: ImportPreviewModalProps) {
  const [items, setItems] = useState<Question[]>(preview.questions);
  const [selectedBankId, setSelectedBankId] = useState(banks[0]?.id || '');
  const [savingBank, setSavingBank] = useState(false);

  const updateItem = (idx: number, patch: Partial<Question>) => {
    setItems((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const handleSaveBank = async () => {
    if (!selectedBankId) return;
    setSavingBank(true);
    try {
      await onSaveToBank(selectedBankId, items);
      onClose();
    } finally {
      setSavingBank(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4" role="dialog" aria-modal="true">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-start justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Duyệt & chỉnh sửa kết quả bóc tách ({items.length} câu)
            </h2>
            <div className="mt-1 flex flex-wrap gap-2 text-xs">
              <span className="badge-success">
                <CheckCircle2 className="h-3 w-3" /> Độ tin cậy: {Math.round(preview.confidence * 100)}%
              </span>
              <span className="badge-neutral">Nguồn: {preview.source}</span>
              <span className="badge-neutral">Đáp án nhận diện: {preview.detected_answer_key_count}</span>
              {preview.extracted_media_count > 0 && (
                <span className="badge-accent">
                  <ImageIcon className="h-3 w-3" /> {preview.extracted_media_count} ảnh trích xuất
                </span>
              )}
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {preview.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200">
              <p className="mb-1 flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Cảnh báo cần kiểm tra ({preview.warnings.length}):
              </p>
              <ul className="list-disc space-y-0.5 pl-5">
                {preview.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {items.map((q, idx) => {
            const qt = q.question_type || 'MCQ_SINGLE';
            const sec = q.section || 'PART_I';
            return (
              <div key={q.id} className="rounded-xl border border-zinc-200 p-4 space-y-2.5 dark:border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="badge-accent font-mono">{SECTION_SHORT_LABELS[sec]} · #{idx + 1}</span>
                    <span className="badge-neutral text-[10px]">{qt}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-xs text-rose-600 hover:underline"
                  >
                    Loại bỏ câu này
                  </button>
                </div>

                <textarea
                  className="input min-h-[60px] text-xs"
                  value={q.content}
                  onChange={(e) => updateItem(idx, { content: e.target.value })}
                />

                {q.image_url && (
                  <img src={q.image_url} alt={`Ảnh câu ${idx + 1}`} className="max-h-36 rounded border border-zinc-200 object-contain" />
                )}

                {qt === 'MCQ_SINGLE' && (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {(q.options || []).map((opt, oi) => (
                      <div key={oi} className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateItem(idx, { correct_index: oi })}
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded font-mono text-xs font-semibold ${
                            q.correct_index === oi
                              ? 'bg-emerald-600 text-white'
                              : 'border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {optionLetter(oi)}
                        </button>
                        <input
                          className="input py-1 text-xs"
                          value={opt}
                          onChange={(e) => {
                            const next = [...q.options];
                            next[oi] = e.target.value;
                            updateItem(idx, { options: next });
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {qt === 'TRUE_FALSE_GROUP' && (
                  <div className="space-y-1.5">
                    {(q.true_false_items || []).map((it, si) => (
                      <div key={it.id} className="flex items-center gap-2 text-xs">
                        <span className="w-5 font-mono font-semibold">{String.fromCharCode(97 + si)})</span>
                        <input
                          className="input flex-1 py-1 text-xs"
                          value={it.content}
                          onChange={(e) => {
                            const next = [...(q.true_false_items || [])];
                            next[si] = { ...it, content: e.target.value };
                            updateItem(idx, { true_false_items: next });
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...(q.true_false_items || [])];
                            next[si] = { ...it, is_true: !it.is_true };
                            updateItem(idx, { true_false_items: next });
                          }}
                          className={`w-16 rounded px-2 py-1 text-xs font-semibold ${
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
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-zinc-500">Đáp án chấp nhận (cách bằng `;`):</span>
                    <input
                      className="input flex-1 py-1 font-mono text-xs"
                      value={(q.accepted_answers || []).join('; ')}
                      onChange={(e) =>
                        updateItem(idx, {
                          accepted_answers: e.target.value
                            .split(';')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <div className="flex flex-wrap items-center gap-2">
            {banks.length > 0 && (
              <>
                <select
                  className="input w-48 py-1.5 text-xs"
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
                  onClick={handleSaveBank}
                  disabled={savingBank || !selectedBankId || items.length === 0}
                  className="btn-secondary text-xs"
                >
                  <BookMarked className="h-3.5 w-3.5" />
                  {savingBank ? 'Đang lưu...' : 'Lưu vào Ngân hàng'}
                </button>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-ghost text-xs">
              Hủy
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveToExam(items);
                onClose();
              }}
              disabled={items.length === 0}
              className="btn-accent text-xs"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              Lưu {items.length} câu vào Đề thi
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
