import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Clock,
  Layers,
  Loader2,
  Sparkles,
  Target,
} from 'lucide-react';
import { useToast } from '@/contexts/ToastContext';
import { createRemedialExamFromSubmission, toFriendlyErrorMessage } from '@/lib/api';
import {
  computeLocalDiagnosticReport,
  formatAvgTimePerQuestion,
  type LocalDiagnosticQuestionInput,
} from '@/lib/diagnosticGap';
import type {
  CreateRemedialExamResponse,
  DiagnosticBreakdownItem,
  DiagnosticGapReport,
} from '@/types/exams';

export interface DiagnosticGapReportCardProps {
  report?: DiagnosticGapReport | null;
  fallbackItems?: LocalDiagnosticQuestionInput[];
  timingsMs?: Record<string, number>;
  totalDurationMs?: number;
  submissionId?: string | null;
  canCreateRemedial?: boolean;
  onRemedialCreated?: (res: CreateRemedialExamResponse) => void;
  compact?: boolean;
}

function barColorClass(pct: number): string {
  if (pct >= 80) return 'bg-emerald-500';
  if (pct >= 60) return 'bg-amber-500';
  return 'bg-rose-500';
}

function pctTextClass(pct: number): string {
  if (pct >= 80) return 'text-emerald-700 dark:text-emerald-400';
  if (pct >= 60) return 'text-amber-700 dark:text-amber-300';
  return 'text-rose-700 dark:text-rose-400';
}

function BreakdownSection({
  title,
  items,
}: {
  title: string;
  items: DiagnosticBreakdownItem[];
}) {
  if (!items || items.length === 0) return null;
  return (
    <div className="space-y-2.5 rounded-xl border border-line bg-surface p-3.5">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
        {title}
      </h4>
      <div className="space-y-2.5">
        {items.map((item) => {
          const pct = Math.min(100, Math.max(0, Math.round(item.accuracy_pct || 0)));
          return (
            <div key={`${item.key}-${item.label}`} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-ink">{item.label}</span>
                <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                  {item.avg_time_ms > 0 && (
                    <span className="text-ink-muted">
                      {formatAvgTimePerQuestion(item.avg_time_ms).replace(' / câu', '')}
                    </span>
                  )}
                  <span className="text-ink-secondary">
                    {item.correct}/{item.total}
                  </span>
                  <span className={`font-bold ${pctTextClass(pct)}`}>{pct}%</span>
                </div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className={`h-full rounded-full transition-all ${barColorClass(pct)}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DiagnosticGapReportCard({
  report,
  fallbackItems,
  timingsMs,
  totalDurationMs,
  submissionId,
  canCreateRemedial = true,
  onRemedialCreated,
  compact = false,
}: DiagnosticGapReportCardProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const [creatingRemedial, setCreatingRemedial] = useState(false);

  const resolvedReport = useMemo<DiagnosticGapReport | null>(() => {
    const hasBackendData =
      report &&
      ((report.topic_breakdown && report.topic_breakdown.length > 0) ||
        (report.question_type_breakdown && report.question_type_breakdown.length > 0) ||
        (report.bloom_breakdown && report.bloom_breakdown.length > 0));
    if (hasBackendData && report) {
      return report;
    }
    if (fallbackItems && fallbackItems.length > 0) {
      return computeLocalDiagnosticReport(fallbackItems, timingsMs, totalDurationMs);
    }
    return report || null;
  }, [report, fallbackItems, timingsMs, totalDurationMs]);

  if (!resolvedReport) return null;

  const hasAnySection =
    resolvedReport.topic_breakdown.length > 0 ||
    resolvedReport.question_type_breakdown.length > 0 ||
    resolvedReport.bloom_breakdown.length > 0;
  if (!hasAnySection) return null;

  const wrongCount = Math.max(
    resolvedReport.wrong_question_ids?.length || 0,
    resolvedReport.wrong_question_indices?.length || 0
  );

  const handleCreateRemedial = async () => {
    if (!submissionId || creatingRemedial) return;
    setCreatingRemedial(true);
    try {
      const res = await createRemedialExamFromSubmission(submissionId);
      toast.success(
        `Đã tạo đề luyện tập riêng gồm ${res.question_count} câu cần củng cố!`
      );
      onRemedialCreated?.(res);
      const targetUrl =
        res.take_url || `/exam/${encodeURIComponent(res.code || res.share_code)}`;
      navigate(targetUrl);
    } catch (err) {
      toast.error(
        toFriendlyErrorMessage(err, 'Không thể tạo đề luyện riêng lúc này. Vui lòng thử lại.')
      );
    } finally {
      setCreatingRemedial(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border border-accent-200/80 bg-surface-muted/30 dark:border-accent-900/60 ${
        compact ? 'space-y-3 p-4' : 'card space-y-4 p-5 sm:p-6'
      }`}
    >
      {/* Header + 1-Click Remedial CTA */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-500/15 text-accent-600 dark:text-accent-400">
              <BarChart3 className="h-4 w-4" />
            </div>
            <h3 className={compact ? 'text-sm font-bold text-ink' : 'text-base font-bold text-ink'}>
              Phân tích lỗ hổng kiến thức sau bài thi
            </h3>
          </div>
          <p className="text-xs text-ink-muted">
            Tổng hợp độ chính xác theo chủ đề, cấu trúc 4 phần thi, mức độ nhận thức và tốc độ làm bài.
          </p>
        </div>

        {canCreateRemedial && submissionId && wrongCount > 0 && (
          <button
            type="button"
            disabled={creatingRemedial}
            onClick={() => void handleCreateRemedial()}
            className="btn-accent min-h-[38px] shrink-0 px-3.5 py-2 text-xs font-semibold shadow-sm"
          >
            {creatingRemedial ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {creatingRemedial
              ? 'Đang tạo đề luyện riêng...'
              : 'Tạo Đề Luyện Riêng Các Câu Hay Sai'}
          </button>
        )}
      </div>

      {/* KPI Summary Strip */}
      <div className="grid gap-2.5 sm:grid-cols-3">
        <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5">
          <Clock className="h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
          <div>
            <p className="text-[11px] text-ink-muted">Thời gian trung bình</p>
            <p className="font-mono text-xs font-bold text-ink">
              {formatAvgTimePerQuestion(resolvedReport.avg_time_ms)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5">
          <Target className="h-4 w-4 shrink-0 text-rose-500" />
          <div>
            <p className="text-[11px] text-ink-muted">Câu cần ôn lại</p>
            <p className="font-mono text-xs font-bold text-ink">
              {wrongCount > 0 ? `${wrongCount} câu` : 'Không có câu sai'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5">
          <Layers className="h-4 w-4 shrink-0 text-amber-500" />
          <div>
            <p className="text-[11px] text-ink-muted">Chủ đề dưới 60%</p>
            <p className="font-mono text-xs font-bold text-ink">
              {resolvedReport.weak_topics.length > 0
                ? `${resolvedReport.weak_topics.length} chủ đề`
                : 'Đạt tốt mọi chủ đề'}
            </p>
          </div>
        </div>
      </div>

      {/* Weak Topics Callout Badges (< 60%) */}
      {resolvedReport.weak_topics.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-300/70 bg-amber-50/70 px-3.5 py-2.5 text-xs dark:border-amber-800/70 dark:bg-amber-950/30">
          <span className="inline-flex items-center gap-1 font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5" /> Cần ưu tiên ôn tập (&lt; 60%):
          </span>
          {resolvedReport.weak_topics.map((topic) => (
            <span
              key={topic}
              className="rounded-full border border-rose-500/35 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300"
            >
              {topic}
            </span>
          ))}
        </div>
      )}

      {/* Breakdown Grids */}
      <div className={compact ? 'grid gap-3 md:grid-cols-2' : 'grid gap-3 lg:grid-cols-3'}>
        <BreakdownSection
          title="Theo Chủ đề"
          items={resolvedReport.topic_breakdown}
        />
        <BreakdownSection
          title="Theo Dạng bài (4 phần)"
          items={resolvedReport.question_type_breakdown}
        />
        <BreakdownSection
          title="Theo Mức độ nhận thức"
          items={resolvedReport.bloom_breakdown}
        />
      </div>
    </div>
  );
}
