import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  CheckCircle2,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Shuffle,
  Table2,
  WifiOff,
  X,
} from 'lucide-react';
import { useToast } from '@/contexts/ToastContext';
import {
  exportExamVariantsBlob,
  previewExamVariantsJson,
  toFriendlyErrorMessage,
} from '@/lib/api';
import { triggerDownload } from '@/lib/export';
import {
  buildPrintableVariantsHtml,
  normalizeVariantsPreview,
  type NormalizedVariantsPreview,
} from '@/lib/printableVariants';
import { generateExamVariants } from '@/lib/wasm';
import type { ExamReadingPassageSummary, ExamShuffleInput } from '@/types';

export interface ExamVariantExportModalProps {
  open: boolean;
  onClose: () => void;
  examId?: string;
  examTitle: string;
  organization?: string;
  schoolYear?: string;
  subject?: string;
  durationMinutes?: number;
  passages?: ExamReadingPassageSummary[];
  /** Optional local exam snapshot enabling offline preview & B&W HTML print fallback */
  localExam?: ExamShuffleInput | null;
}

const PRESET_COUNTS = [4, 6, 8] as const;

export function ExamVariantExportModal({
  open,
  onClose,
  examId,
  examTitle,
  organization,
  schoolYear,
  subject,
  durationMinutes,
  passages,
  localExam,
}: ExamVariantExportModalProps) {
  const toast = useToast();
  const [count, setCount] = useState<number>(4);
  const [startCode, setStartCode] = useState<number>(101);
  const [preview, setPreview] = useState<NormalizedVariantsPreview | null>(null);
  const [previewSource, setPreviewSource] = useState<'server' | 'local' | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [busyAction, setBusyAction] = useState<'docx' | 'zip' | 'html' | null>(null);
  const [activeCodeTab, setActiveCodeTab] = useState<'matrix' | string>('matrix');

  const safeCount = Math.max(2, Math.min(8, Math.floor(count || 4)));
  const safeStart = Math.max(100, Math.min(999, Math.floor(startCode || 101)));

  const buildLocalPreview = useCallback(async (): Promise<NormalizedVariantsPreview | null> => {
    if (!localExam || !Array.isArray(localExam.questions) || localExam.questions.length === 0) {
      return null;
    }
    const localRes = await generateExamVariants(localExam, safeCount, safeStart, {
      shuffle_questions: true,
      shuffle_options: true,
      shuffle_true_false_items: false,
      keep_sections_ordered: true,
      keep_passages_contiguous: true,
    });
    return normalizeVariantsPreview(localRes, {
      title: examTitle,
      organization,
      school_year: schoolYear,
      subject,
      duration_minutes: durationMinutes,
      passages,
    });
  }, [localExam, safeCount, safeStart, examTitle, organization, schoolYear, subject, durationMinutes, passages]);

  const loadPreview = useCallback(async () => {
    setLoadingPreview(true);
    setPreviewError('');
    try {
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (examId && online) {
        try {
          const res = await previewExamVariantsJson(examId, safeCount, safeStart);
          setPreview(
            normalizeVariantsPreview(res, {
              title: examTitle,
              organization,
              school_year: schoolYear,
              subject,
              duration_minutes: durationMinutes,
              passages,
            })
          );
          setPreviewSource('server');
          return;
        } catch (err) {
          const fallback = await buildLocalPreview();
          if (fallback) {
            setPreview(fallback);
            setPreviewSource('local');
            return;
          }
          throw err;
        }
      }

      const fallback = await buildLocalPreview();
      if (fallback) {
        setPreview(fallback);
        setPreviewSource('local');
      } else {
        setPreview(null);
        setPreviewSource(null);
        setPreviewError(
          examId
            ? 'Không có kết nối mạng để tải bản xem trước bộ mã đề.'
            : 'Vui lòng lưu hoặc thêm ít nhất 1 câu hỏi trước khi trộn mã đề.'
        );
      }
    } catch (err) {
      setPreview(null);
      setPreviewSource(null);
      setPreviewError(
        toFriendlyErrorMessage(err, 'Không thể tạo bản xem trước bộ mã đề lúc này.')
      );
    } finally {
      setLoadingPreview(false);
    }
  }, [
    examId,
    safeCount,
    safeStart,
    examTitle,
    organization,
    schoolYear,
    subject,
    durationMinutes,
    passages,
    buildLocalPreview,
  ]);

  useEffect(() => {
    if (!open) {
      setActiveCodeTab('matrix');
      return;
    }
    const timer = window.setTimeout(() => {
      void loadPreview();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, loadPreview]);

  if (!open || typeof document === 'undefined') return null;

  const openHtmlBlobInPrintTab = (htmlBlob: Blob) => {
    const url = URL.createObjectURL(htmlBlob);
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      triggerDownload(htmlBlob, `bo-de-in-giay-${safeCount}-ma-${safeStart}.html`);
      toast.info('Trình duyệt chặn cửa sổ bật lên — tệp in giấy HTML đã được tải xuống.');
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const handleExportDocx = async () => {
    if (!examId) {
      toast.warning('Vui lòng lưu đề thi trước khi xuất tệp Word (.docx).');
      return;
    }
    setBusyAction('docx');
    try {
      const blob = await exportExamVariantsBlob(examId, safeCount, safeStart, 'docx');
      triggerDownload(blob, `bo-de-tron-${safeCount}-ma-${safeStart}.docx`);
      toast.success(`Đã xuất tệp Word gồm ${safeCount} mã đề và Bảng đáp án tổng hợp!`);
    } catch (err) {
      toast.error(toFriendlyErrorMessage(err, 'Không thể xuất tệp Word trộn mã lúc này.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportZip = async () => {
    if (!examId) {
      toast.warning('Vui lòng lưu đề thi trước khi tải bộ tệp ZIP.');
      return;
    }
    setBusyAction('zip');
    try {
      const blob = await exportExamVariantsBlob(examId, safeCount, safeStart, 'zip');
      triggerDownload(blob, `bo-de-tron-${safeCount}-ma-${safeStart}.zip`);
      toast.success(`Đã tải bộ ZIP gồm ${safeCount} mã đề riêng biệt và Bảng đáp án!`);
    } catch (err) {
      toast.error(toFriendlyErrorMessage(err, 'Không thể tải bộ tệp ZIP lúc này.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrintBwHtml = async () => {
    setBusyAction('html');
    try {
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (examId && online) {
        try {
          const blob = await exportExamVariantsBlob(examId, safeCount, safeStart, 'html');
          openHtmlBlobInPrintTab(blob);
          toast.success(`Đã mở bản in đen-trắng ${safeCount} mã đề!`);
          return;
        } catch {
          // fall through to offline/local B&W generator
        }
      }

      const targetPreview = preview || (await buildLocalPreview());
      if (!targetPreview || targetPreview.variants.length === 0) {
        toast.error('Chưa đủ dữ liệu câu hỏi để tạo bản in giấy đen-trắng.');
        return;
      }
      const html = buildPrintableVariantsHtml({
        title: targetPreview.title,
        organization: targetPreview.organization,
        schoolYear: targetPreview.school_year,
        subject: targetPreview.subject,
        durationMinutes: targetPreview.duration_minutes,
        codes: targetPreview.codes,
        variants: targetPreview.variants,
        masterMatrix: targetPreview.master_answer_key_matrix,
        passages: targetPreview.passages,
      });
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      openHtmlBlobInPrintTab(blob);
      toast.success(`Đã tạo bản in đen-trắng ${targetPreview.codes.length} mã đề trên máy!`);
    } catch (err) {
      toast.error(toFriendlyErrorMessage(err, 'Không thể mở bản in đen-trắng lúc này.'));
    } finally {
      setBusyAction(null);
    }
  };

  const activeVariant =
    activeCodeTab !== 'matrix'
      ? preview?.variants.find((v) => String(v.code) === activeCodeTab) || null
      : null;

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[96] flex items-center justify-center bg-zinc-950/65 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Trộn mã đề và xuất bản in giấy"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="card flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden text-xs shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-500/15 text-accent-600 dark:text-accent-400">
                <Shuffle className="h-4 w-4" />
              </div>
              <h2 className="truncate text-base font-bold text-ink">
                Trộn mã đề & In giấy đen-trắng
              </h2>
            </div>
            <p className="mt-1 truncate text-xs text-ink-muted">
              {examTitle || 'Đề thi'} · Giữ nguyên nhóm bài đọc hiểu, trộn thứ tự câu & đáp án nhất quán.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng cửa sổ trộn mã đề"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Config + Export Actions */}
        <div className="space-y-3 border-b border-line bg-surface-muted/35 px-5 py-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-4">
              {/* Variant count chips + exact input */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-ink-secondary">
                  Số mã đề cần tạo (2 – 8 mã)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {PRESET_COUNTS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCount(preset)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        safeCount === preset
                          ? 'border-accent-600 bg-accent-600 text-white'
                          : 'border-line bg-surface text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {preset} mã đề
                    </button>
                  ))}
                  <input
                    type="number"
                    min={2}
                    max={8}
                    value={count}
                    onChange={(e) => {
                      const val = Number.parseInt(e.target.value, 10);
                      if (!Number.isNaN(val)) setCount(Math.max(2, Math.min(8, val)));
                    }}
                    aria-label="Số mã đề tùy chọn"
                    className="input w-16 py-1.5 text-center font-mono text-xs font-bold"
                  />
                </div>
              </div>

              {/* Start code */}
              <div className="space-y-1.5">
                <label
                  htmlFor="variant-start-code"
                  className="block text-[11px] font-semibold text-ink-secondary"
                >
                  Mã đề bắt đầu
                </label>
                <input
                  id="variant-start-code"
                  type="number"
                  min={100}
                  max={999}
                  value={startCode}
                  onChange={(e) => {
                    const val = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(val)) setStartCode(val);
                  }}
                  className="input w-24 py-1.5 font-mono text-xs font-bold"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={loadingPreview}
              onClick={() => void loadPreview()}
              className="btn-secondary min-h-[34px] px-3 py-1.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingPreview ? 'animate-spin' : ''}`} />
              Cập nhật xem trước
            </button>
          </div>

          {/* 3 Export Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busyAction !== null || !examId}
              onClick={() => void handleExportDocx()}
              className="btn-accent min-h-[38px] px-3.5 py-2 text-xs font-semibold"
              title={!examId ? 'Lưu đề thi trước để xuất DOCX' : undefined}
            >
              {busyAction === 'docx' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              Xuất DOCX Trộn Mã (Đen-Trắng Tiết Kiệm Mực)
            </button>

            <button
              type="button"
              disabled={busyAction !== null || !examId}
              onClick={() => void handleExportZip()}
              className="btn-secondary min-h-[38px] px-3.5 py-2 text-xs font-semibold"
              title={!examId ? 'Lưu đề thi trước để tải bộ ZIP' : undefined}
            >
              {busyAction === 'zip' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Archive className="h-3.5 w-3.5" />
              )}
              Tải Bộ ZIP Từng Mã Đề Riêng (.zip)
            </button>

            <button
              type="button"
              disabled={busyAction !== null || (!examId && !preview)}
              onClick={() => void handlePrintBwHtml()}
              className="btn-secondary min-h-[38px] px-3.5 py-2 text-xs font-semibold"
            >
              {busyAction === 'html' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Printer className="h-3.5 w-3.5" />
              )}
              In / Xuất PDF Đen-Trắng Trực Tiếp
            </button>
          </div>

          {previewSource === 'local' && (
            <p className="inline-flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              Đang xem trước và tạo bản in đen-trắng trực tiếp trên thiết bị của bạn.
            </p>
          )}
        </div>

        {/* Live Interactive Preview Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
          {loadingPreview ? (
            <div className="flex items-center justify-center py-12 text-ink-muted">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-accent-600" />
              Đang tạo {safeCount} mã đề ({safeStart} – {safeStart + safeCount - 1}) và Bảng đáp án tổng hợp...
            </div>
          ) : previewError || !preview ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-rose-700 dark:text-rose-300">
              {previewError || 'Chưa có dữ liệu xem trước cho bộ mã đề.'}
            </div>
          ) : (
            <>
              {/* Preview View Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface-muted/50 p-1">
                  <button
                    type="button"
                    onClick={() => setActiveCodeTab('matrix')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                      activeCodeTab === 'matrix'
                        ? 'bg-accent-600 text-white'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Table2 className="h-3.5 w-3.5" /> Bảng Đáp Án Tổng Hợp
                  </button>
                  {preview.codes.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setActiveCodeTab(code)}
                      className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                        activeCodeTab === code
                          ? 'bg-surface text-ink shadow-sm'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Mã {code}
                    </button>
                  ))}
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {preview.codes.length} mã đề · {preview.master_answer_key_matrix.length} câu hỏi
                </span>
              </div>

              {activeCodeTab === 'matrix' ? (
                <div className="overflow-x-auto rounded-xl border border-line">
                  <table className="w-full text-center text-xs">
                    <thead>
                      <tr className="border-b border-line bg-surface-muted/60 text-ink">
                        <th className="sticky left-0 bg-surface-muted/95 px-3 py-2.5 text-left font-bold">
                          Câu
                        </th>
                        {preview.codes.map((c) => (
                          <th key={c} className="whitespace-nowrap px-3 py-2.5 font-mono font-bold">
                            Mã {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {preview.master_answer_key_matrix.map((row) => (
                        <tr key={row.question_number} className="hover:bg-surface-muted/30">
                          <td className="sticky left-0 bg-surface px-3 py-2 text-left font-mono font-semibold text-ink">
                            Câu {row.question_number}
                          </td>
                          {preview.codes.map((c) => (
                            <td
                              key={c}
                              className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-accent-700 dark:text-accent-300"
                            >
                              {row.answers_by_code?.[c] || '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : activeVariant ? (
                <div className="space-y-2.5">
                  <p className="text-xs text-ink-muted">
                    Xem nhanh thứ tự câu hỏi đã trộn cho{' '}
                    <strong className="font-mono text-ink">Mã đề {activeVariant.code}</strong>:
                  </p>
                  <div className="space-y-2">
                    {activeVariant.questions.slice(0, 12).map((q, idx) => (
                      <div
                        key={`${activeVariant.code}-${q.id}-${idx}`}
                        className="rounded-xl border border-line bg-surface p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-ink">Câu {idx + 1}</span>
                          <span className="badge-success font-mono text-[10px]">
                            Đáp án: {activeVariant.answer_key?.[idx]?.answer_display || '—'}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-ink-secondary">
                          {q.content || '(Nội dung câu hỏi)'}
                        </p>
                      </div>
                    ))}
                    {activeVariant.questions.length > 12 && (
                      <p className="text-center text-[11px] text-ink-muted">
                        Hiển thị 12/{activeVariant.questions.length} câu đầu. Tải DOCX / ZIP hoặc bấm In để xem đầy đủ.
                      </p>
                    )}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-line bg-surface-muted/30 px-5 py-3">
          <p className="text-[11px] text-ink-muted">
            Mẹo: Chọn in đen-trắng 2 mặt khổ A4 để tiết kiệm mực và giấy in.
          </p>
          <button type="button" onClick={onClose} className="btn-secondary min-h-[34px] text-xs">
            Đóng
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
