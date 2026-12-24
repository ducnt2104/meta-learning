import { useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  FileCheck2,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { optionLetter } from '@/lib/format';
import { aiEnrichExam } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';
import { validateA50ShortAnswer } from './A50ShortAnswerInput';
import type { Question } from '@/types';
import type { ExamParseV2Metadata, QuestionBank } from '@/types/v2';
import { SECTION_SHORT_LABELS } from '@/types/v2';

export interface UnifiedImportPreview {
  metadata?: ExamParseV2Metadata;
  questions: Question[];
  warnings: string[];
  extracted_media_count: number;
  missing_fields?: string[];
  confidence?: number;
  source?: string;
}

interface ImportPreviewModalProps {
  preview: UnifiedImportPreview;
  banks: QuestionBank[];
  onClose: () => void;
  onSaveToExam: (edited: Question[], metadata?: ExamParseV2Metadata) => void;
  onSaveToBank: (bankId: string, edited: Question[]) => Promise<void>;
}

export function ImportPreviewModal({
  preview,
  banks,
  onClose,
  onSaveToExam,
  onSaveToBank,
}: ImportPreviewModalProps) {
  const toast = useToast();
  const [items, setItems] = useState<Question[]>(preview.questions || []);
  const [metadata, setMetadata] = useState<ExamParseV2Metadata>(preview.metadata || {});
  const [shortDrafts, setShortDrafts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const q of preview.questions || []) {
      if (q.question_type === 'SHORT_ANSWER') {
        map[q.id] = (q.accepted_answers || []).join('; ');
      }
    }
    return map;
  });
  const [selectedBankId, setSelectedBankId] = useState(banks[0]?.id || '');
  const [savingBank, setSavingBank] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [enrichedFields, setEnrichedFields] = useState<string[]>([]);

  const updateItem = (idx: number, patch: Partial<Question>) => {
    setItems((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  // Compute live validation warnings (missing answers, Part III > 4 chars A50)
  const liveWarnings: string[] = [...(preview.warnings || [])];
  items.forEach((q, idx) => {
    const qt = q.question_type || 'MCQ_SINGLE';
    if (qt === 'MCQ_SINGLE' && (q.correct_index === null || q.correct_index === undefined)) {
      liveWarnings.push(`Câu ${idx + 1} (Phần I): Chưa chọn đáp án đúng.`);
    }
    if (qt === 'SHORT_ANSWER') {
      const ans = q.accepted_answers || [];
      if (ans.length === 0) {
        liveWarnings.push(`Câu ${idx + 1} (Phần III): Chưa có đáp án trả lời ngắn.`);
      } else {
        for (const a of ans) {
          const check = validateA50ShortAnswer(a);
          if (!check.valid) {
            liveWarnings.push(`Câu ${idx + 1} (Phần III - "${a}"): ${check.error}`);
          }
        }
      }
    }
  });

  const partCounts = {
    PART_I: items.filter((q) => (q.section || 'PART_I') === 'PART_I').length,
    PART_II: items.filter((q) => q.section === 'PART_II').length,
    PART_III: items.filter((q) => q.section === 'PART_III').length,
    PART_IV: items.filter((q) => q.section === 'PART_IV').length,
  };

  const handleAiEnrich = async () => {
    if (items.length === 0 || enriching) return;
    setEnriching(true);
    try {
      const res = await aiEnrichExam({ metadata, questions: items });
      if (res.metadata) {
        setMetadata((prev) => ({ ...prev, ...res.metadata }));
      }
      if (Array.isArray(res.questions) && res.questions.length > 0) {
        setItems(res.questions);
        const nextDrafts: Record<string, string> = {};
        for (const q of res.questions) {
          if (q.question_type === 'SHORT_ANSWER') {
            nextDrafts[q.id] = (q.accepted_answers || []).join('; ');
          }
        }
        setShortDrafts(nextDrafts);
      }
      setEnrichedFields(Array.isArray(res.enriched_fields) ? res.enriched_fields : []);
      toast.success(
        `AI đã tự động bổ sung ${res.enriched_fields?.length || 'các'} trường còn thiếu (giữ nguyên đề & đáp án gốc)!`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tự động bổ sung bằng AI lúc này.');
    } finally {
      setEnriching(false);
    }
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
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold text-ink">
              Duyệt kết quả nhập đề ({items.length} câu hỏi)
            </h2>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="badge-accent">Phần I: {partCounts.PART_I}</span>
              <span className="badge-accent">Phần II: {partCounts.PART_II}</span>
              <span className="badge-accent">Phần III: {partCounts.PART_III}</span>
              {partCounts.PART_IV > 0 && <span className="badge-accent">Phần IV: {partCounts.PART_IV}</span>}
              {preview.extracted_media_count > 0 && (
                <span className="badge-success">
                  <ImageIcon className="h-3 w-3" /> {preview.extracted_media_count} ảnh trích xuất
                </span>
              )}
              {typeof preview.confidence === 'number' && (
                <span className="badge-neutral">
                  <CheckCircle2 className="h-3 w-3" /> Nhận diện {Math.round(preview.confidence * 100)}%
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAiEnrich}
              disabled={enriching || items.length === 0}
              className="btn-accent px-3 py-1.5 text-xs"
            >
              {enriching ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang bổ sung...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" /> ✨ AI Tự động Bổ sung phần còn thiếu
                </>
              )}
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
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Auto-filled Metadata Preview */}
          <div className="rounded-xl border border-line bg-surface-muted/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                Thông tin đề thi tự động nhận diện từ tệp
              </p>
              {enrichedFields.length > 0 && (
                <span className="badge-success text-[11px]">
                  Đã bổ sung: {enrichedFields.join(', ')}
                </span>
              )}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-4 text-xs">
              <div className="sm:col-span-2">
                <label className="label text-[11px]">Tiêu đề đề</label>
                <input
                  className="input py-1.5 text-xs"
                  value={metadata.title || ''}
                  onChange={(e) => setMetadata((m) => ({ ...m, title: e.target.value }))}
                  placeholder="Tiêu đề đề thi"
                />
              </div>
              <div>
                <label className="label text-[11px]">Môn học</label>
                <input
                  className="input py-1.5 text-xs"
                  value={metadata.subject || ''}
                  onChange={(e) => setMetadata((m) => ({ ...m, subject: e.target.value }))}
                  placeholder="Toán học"
                />
              </div>
              <div>
                <label className="label text-[11px]">Thời lượng (phút, 0 = KGH)</label>
                <input
                  type="number"
                  min={0}
                  max={600}
                  className="input py-1.5 font-mono text-xs"
                  value={metadata.duration_minutes ?? 45}
                  onChange={(e) =>
                    setMetadata((m) => ({
                      ...m,
                      duration_minutes: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <label className="label text-[11px]">Mã / Đường dẫn đề tùy chỉnh</label>
                <input
                  className="input py-1.5 font-mono text-xs"
                  value={metadata.custom_slug || ''}
                  onChange={(e) => setMetadata((m) => ({ ...m, custom_slug: e.target.value }))}
                  placeholder="Để trống để sinh mã tự động 8–12 ký tự"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="label text-[11px]">Mô tả ngắn</label>
                <input
                  className="input py-1.5 text-xs"
                  value={metadata.description || ''}
                  onChange={(e) => setMetadata((m) => ({ ...m, description: e.target.value }))}
                  placeholder="Mô tả nội dung đề thi..."
                />
              </div>
            </div>
          </div>

          {/* Warnings */}
          {liveWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-200">
              <p className="mb-1 flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Cần kiểm tra ({liveWarnings.length}):
              </p>
              <ul className="max-h-32 list-disc space-y-0.5 overflow-y-auto pl-5">
                {liveWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Question Items */}
          {items.map((q, idx) => {
            const qt = q.question_type || 'MCQ_SINGLE';
            const sec = q.section || 'PART_I';
            const shortRaw = shortDrafts[q.id] ?? (q.accepted_answers || []).join('; ');
            const shortInvalid =
              qt === 'SHORT_ANSWER' &&
              (q.accepted_answers || []).some((a) => !validateA50ShortAnswer(a).valid);

            return (
              <div key={q.id || idx} className="space-y-2.5 rounded-xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge-accent font-mono">
                      {SECTION_SHORT_LABELS[sec]} · #{idx + 1}
                    </span>
                    <span className="badge-neutral text-[11px]">
                      {q.points_centi === 0 ? 'Khảo sát (0đ)' : `${((q.points_centi ?? 25) / 100).toFixed(2)}đ`}
                    </span>
                    {q.topic_tag && <span className="badge-neutral text-[11px]">{q.topic_tag}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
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
                  <img
                    src={q.image_url}
                    alt={`Ảnh câu ${idx + 1}`}
                    className="max-h-36 rounded border border-line object-contain"
                  />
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
                              : 'border border-line-strong text-ink-secondary'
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
                        <span className="w-5 font-mono font-semibold text-ink">
                          {String.fromCharCode(97 + si)})
                        </span>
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
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-ink-muted">Đáp án chuẩn A50 (cách bằng `;`):</span>
                      <input
                        className={`input flex-1 py-1 font-mono text-xs ${
                          shortInvalid ? 'border-amber-500' : ''
                        }`}
                        value={shortRaw}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setShortDrafts((p) => ({ ...p, [q.id]: raw }));
                          updateItem(idx, {
                            accepted_answers: raw
                              .split(';')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          });
                        }}
                      />
                    </div>
                    {shortInvalid && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        Lưu ý: Phiếu A50 chuẩn Bộ GD&ĐT chỉ nhận tối đa 4 ký tự (0–9, `-` ở đầu, tối đa 1 dấu `,`).
                      </p>
                    )}
                  </div>
                )}

                {(q.hint || q.explanation) && (
                  <div className="grid gap-2 pt-1 text-[11px] text-ink-muted sm:grid-cols-2">
                    {q.hint && (
                      <p className="truncate">
                        <strong>Gợi ý:</strong> {q.hint}
                      </p>
                    )}
                    {q.explanation && (
                      <p className="truncate">
                        <strong>Lời giải:</strong> {q.explanation}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3.5">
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
                onSaveToExam(items, metadata);
                onClose();
              }}
              disabled={items.length === 0}
              className="btn-accent text-xs"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              Áp dụng {items.length} câu vào Đề thi
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
