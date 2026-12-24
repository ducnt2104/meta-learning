import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2, Layers, Sparkles, XCircle } from 'lucide-react';
import { validateExamScoring } from '@/lib/wasm';
import type {
  ExamScoringValidationResult,
  ExamSection,
  Question,
  SectionScoringConfig,
  SectionScoringMode,
} from '@/types';
import { formatMilli, SECTION_SHORT_LABELS } from '@/types/v2';

const SECTIONS: ExamSection[] = ['PART_I', 'PART_II', 'PART_III', 'PART_IV'];

const SECTION_DESCRIPTIONS: Record<ExamSection, string> = {
  PART_I: 'Trắc nghiệm 4 lựa chọn',
  PART_II: 'Đúng / Sai (4 mệnh đề)',
  PART_III: 'Trả lời ngắn',
  PART_IV: 'Tự luận',
};

function pointsToMilli(raw: string): number {
  const cleaned = raw.replace(/,/g, '.').trim();
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 1000);
}

function milliToInputString(milli: number | undefined): string {
  if (milli === undefined || !Number.isFinite(milli)) return '0';
  return formatMilli(milli);
}

export interface SectionScoringPanelProps {
  title?: string;
  subtitle?: string;
  value: SectionScoringConfig;
  onChange: (next: SectionScoringConfig, validation?: ExamScoringValidationResult) => void;
  sectionCounts: Record<ExamSection, number>;
  questions?: Question[];
  onApplyToQuestions?: (perQuestionPointsMilli: Record<string, number>) => void;
  compact?: boolean;
}

export function SectionScoringPanel({
  title = 'Cấu hình tính điểm theo Phần (Chính xác tới 0.001đ)',
  subtitle = 'Chọn nhập tổng điểm từng phần hoặc đơn giá mỗi câu theo phần cùng thang bậc Đúng/Sai Phần II.',
  value,
  onChange,
  sectionCounts,
  questions,
  onApplyToQuestions,
  compact = false,
}: SectionScoringPanelProps) {
  const [validation, setValidation] = useState<ExamScoringValidationResult | null>(null);

  const normalizedConfig = useMemo<SectionScoringConfig>(() => {
    const tiers =
      Array.isArray(value.tf_tiers_milli) && value.tf_tiers_milli.length === 5
        ? value.tf_tiers_milli
        : ([0, 100, 250, 500, 1000] as [number, number, number, number, number]);
    return {
      mode: value.mode === 'per_section_total' ? 'per_section_total' : 'per_question_by_part',
      section_totals_milli: value.section_totals_milli || {},
      per_question_milli: value.per_question_milli || {},
      tf_tiers_milli: tiers,
    };
  }, [value]);

  const questionSlimKey = useMemo(
    () =>
      (questions || [])
        .map((q) => `${q.id}:${q.section || 'PART_I'}:${q.points_centi ?? ''}`)
        .join('|'),
    [questions]
  );

  // Live WASM validation (zero floating-point drift, i64 millipoints x1000)
  useEffect(() => {
    let active = true;
    void validateExamScoring({
      mode: normalizedConfig.mode,
      section_counts: sectionCounts,
      questions: questions?.map((q) => ({
        id: q.id,
        section: q.section || 'PART_I',
        question_type: q.question_type,
        points_centi: q.points_centi ?? null,
      })),
      section_totals_milli: normalizedConfig.section_totals_milli,
      per_question_milli: normalizedConfig.per_question_milli,
      tf_tiers_milli: normalizedConfig.tf_tiers_milli,
    }).then((res) => {
      if (!active) return;
      setValidation(res);
    });
    return () => {
      active = false;
    };
  }, [
    normalizedConfig,
    sectionCounts.PART_I,
    sectionCounts.PART_II,
    sectionCounts.PART_III,
    sectionCounts.PART_IV,
    questionSlimKey,
  ]);

  const setMode = (mode: SectionScoringMode) => {
    onChange({ ...normalizedConfig, mode }, validation ?? undefined);
  };

  const setSectionTotal = (sec: ExamSection, rawPoints: string) => {
    const milli = pointsToMilli(rawPoints);
    const next: SectionScoringConfig = {
      ...normalizedConfig,
      section_totals_milli: {
        ...normalizedConfig.section_totals_milli,
        [sec]: milli,
      },
    };
    onChange(next, validation ?? undefined);
  };

  const setPerQuestion = (sec: ExamSection, rawPoints: string) => {
    const milli = pointsToMilli(rawPoints);
    const nextTiers: [number, number, number, number, number] = [
      ...normalizedConfig.tf_tiers_milli,
    ];
    // Keep 4/4 tier synced when teacher edits Part II per-question score
    if (sec === 'PART_II' && milli > 0 && nextTiers[4] > 0 && nextTiers[4] !== milli) {
      const ratio = milli / nextTiers[4];
      nextTiers[1] = Math.round(nextTiers[1] * ratio);
      nextTiers[2] = Math.round(nextTiers[2] * ratio);
      nextTiers[3] = Math.round(nextTiers[3] * ratio);
      nextTiers[4] = milli;
    }
    const next: SectionScoringConfig = {
      ...normalizedConfig,
      per_question_milli: {
        ...normalizedConfig.per_question_milli,
        [sec]: milli,
      },
      tf_tiers_milli: nextTiers,
    };
    onChange(next, validation ?? undefined);
  };

  const setTfTier = (idx: 0 | 1 | 2 | 3 | 4, rawPoints: string) => {
    const milli = pointsToMilli(rawPoints);
    const nextTiers: [number, number, number, number, number] = [
      ...normalizedConfig.tf_tiers_milli,
    ];
    nextTiers[idx] = milli;
    const nextPerQ =
      idx === 4
        ? { ...normalizedConfig.per_question_milli, PART_II: milli }
        : normalizedConfig.per_question_milli;
    onChange(
      {
        ...normalizedConfig,
        per_question_milli: nextPerQ,
        tf_tiers_milli: nextTiers,
      },
      validation ?? undefined
    );
  };

  const applyStandardPreset = () => {
    onChange({
      mode: 'per_question_by_part',
      section_totals_milli: {
        PART_I: sectionCounts.PART_I * 250,
        PART_II: sectionCounts.PART_II * 1000,
        PART_III: sectionCounts.PART_III * 500,
        PART_IV: sectionCounts.PART_IV * 1000,
      },
      per_question_milli: {
        PART_I: 250,
        PART_II: 1000,
        PART_III: 500,
        PART_IV: 1000,
      },
      tf_tiers_milli: [0, 100, 250, 500, 1000],
    });
  };

  const applyEvenTenPreset = () => {
    const activeSecs = SECTIONS.filter((s) => sectionCounts[s] > 0);
    const totalQ = activeSecs.reduce((acc, s) => acc + sectionCounts[s], 0);
    const totals: Partial<Record<ExamSection, number>> = {
      PART_I: 0,
      PART_II: 0,
      PART_III: 0,
      PART_IV: 0,
    };
    if (totalQ > 0) {
      let distributed = 0;
      activeSecs.forEach((sec, idx) => {
        if (idx === activeSecs.length - 1) {
          totals[sec] = Math.max(0, 10000 - distributed);
        } else {
          const share = Math.round((10000 * sectionCounts[sec]) / totalQ);
          totals[sec] = share;
          distributed += share;
        }
      });
    } else {
      totals.PART_I = 3000;
      totals.PART_II = 4000;
      totals.PART_III = 3000;
    }
    onChange({
      ...normalizedConfig,
      mode: 'per_section_total',
      section_totals_milli: totals,
    });
  };

  const breakdownBySection = useMemo(() => {
    const map = new Map<ExamSection, ExamScoringValidationResult['sections'][number]>();
    for (const s of validation?.sections || []) {
      map.set(s.section, s);
    }
    return map;
  }, [validation]);

  return (
    <div
      className={`space-y-4 rounded-xl border border-line bg-surface-muted/35 text-xs ${
        compact ? 'p-3.5' : 'p-4 sm:p-5'
      }`}
    >
      {/* Header + Live Total Score Badge */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Calculator className="mt-0.5 h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
          <div>
            <p className="text-sm font-semibold text-ink">{title}</p>
            {subtitle && <p className="mt-0.5 text-[11px] text-ink-muted">{subtitle}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs font-bold tabular-nums ${
              validation?.valid === false
                ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
            }`}
          >
            {validation?.valid === false ? (
              <XCircle className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>Tổng điểm: {validation ? validation.total_max_display : '—'} đ</span>
            <span className="text-[10px] font-normal opacity-80">
              ({validation?.total_questions ?? 0} câu)
            </span>
          </div>
        </div>
      </div>

      {/* Mode Switch + Quick Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1">
          <button
            type="button"
            onClick={() => setMode('per_section_total')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
              normalizedConfig.mode === 'per_section_total'
                ? 'bg-accent-600 text-white shadow-sm'
                : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Chế độ 1: Tổng điểm từng Phần
          </button>
          <button
            type="button"
            onClick={() => setMode('per_question_by_part')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
              normalizedConfig.mode === 'per_question_by_part'
                ? 'bg-accent-600 text-white shadow-sm'
                : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
            }`}
          >
            <Calculator className="h-3.5 w-3.5" />
            Chế độ 2: Điểm từng câu theo Phần
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={applyStandardPreset}
            className="btn-secondary min-h-[32px] px-2.5 py-1 text-[11px]"
            title="Phần I: 0.25đ · Phần II: 1.0đ (0.1/0.25/0.5/1.0) · Phần III: 0.5đ · Phần IV: 1.0đ"
          >
            <Sparkles className="h-3 w-3 text-accent-600" />
            Mẫu chuẩn 0.25 / 1.0 / 0.5
          </button>
          <button
            type="button"
            onClick={applyEvenTenPreset}
            className="btn-secondary min-h-[32px] px-2.5 py-1 text-[11px]"
          >
            Chia theo thang 10đ
          </button>
        </div>
      </div>

      {/* Per-Part Inputs Grid */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {SECTIONS.map((sec) => {
          const count = sectionCounts[sec] || 0;
          const info = breakdownBySection.get(sec);
          const inputVal =
            normalizedConfig.mode === 'per_section_total'
              ? milliToInputString(normalizedConfig.section_totals_milli?.[sec] ?? 0)
              : milliToInputString(
                  sec === 'PART_II' && normalizedConfig.per_question_milli?.PART_II === undefined
                    ? normalizedConfig.tf_tiers_milli[4]
                    : normalizedConfig.per_question_milli?.[sec] ?? 0
                );

          return (
            <div
              key={sec}
              className={`rounded-xl border p-3 transition-colors ${
                count > 0
                  ? 'border-line bg-surface'
                  : 'border-dashed border-line/80 bg-surface/50 opacity-80'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold text-ink">{SECTION_SHORT_LABELS[sec]}</span>
                <span className="rounded-full bg-surface-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-secondary">
                  {count} câu
                </span>
              </div>
              <p className="mt-0.5 text-[10px] text-ink-muted">{SECTION_DESCRIPTIONS[sec]}</p>

              <label className="mt-2 block">
                <span className="mb-1 block text-[10px] font-medium text-ink-secondary">
                  {normalizedConfig.mode === 'per_section_total'
                    ? 'Tổng điểm cả phần'
                    : sec === 'PART_IV'
                    ? 'Điểm/câu (0 = giữ điểm riêng)'
                    : 'Điểm mỗi câu'}
                </span>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1000"
                  className="input py-1.5 font-mono text-xs font-semibold"
                  value={inputVal}
                  onChange={(e) =>
                    normalizedConfig.mode === 'per_section_total'
                      ? setSectionTotal(sec, e.target.value)
                      : setPerQuestion(sec, e.target.value)
                  }
                />
              </label>

              {/* Computed live breakdown */}
              <div className="mt-2 flex items-center justify-between border-t border-line/70 pt-1.5 font-mono text-[10px] text-ink-muted">
                {normalizedConfig.mode === 'per_section_total' ? (
                  <>
                    <span>Mỗi câu:</span>
                    <strong className="text-ink">
                      {count > 0 && info
                        ? info.has_remainder
                          ? `${formatMilli(info.per_question_base_milli)}–${formatMilli(info.per_question_max_milli)}đ`
                          : `${formatMilli(info.per_question_base_milli)}đ`
                        : '—'}
                    </strong>
                  </>
                ) : (
                  <>
                    <span>Tổng phần:</span>
                    <strong className="text-ink">
                      {info ? `${info.section_total_display}đ` : '0đ'}
                    </strong>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Visible Inline Part II Tiered Scoring Thresholds (no longer hidden inside <details>) */}
      <div className="rounded-xl border border-line bg-surface p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-ink">
              Thang điểm bậc thang Phần II Đúng/Sai (tùy chỉnh theo số ý đúng)
            </p>
            <p className="text-[11px] text-ink-muted">
              Mặc định: 1 ý = 0.1đ · 2 ý = 0.25đ · 3 ý = 0.5đ · 4 ý = 1.0đ. Tự tỉ lệ khi đổi điểm câu Phần II.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...normalizedConfig,
                tf_tiers_milli: [0, 100, 250, 500, 1000],
              })
            }
            className="text-[11px] font-semibold text-accent-600 hover:underline"
          >
            Khôi phục chuẩn 0 / 0.1 / 0.25 / 0.5 / 1.0
          </button>
        </div>

        <div className="grid grid-cols-5 gap-2">
          {([0, 1, 2, 3, 4] as const).map((cnt) => (
            <label key={cnt} className="space-y-1 text-center">
              <span className="block text-[10px] font-semibold text-ink-secondary">
                Đúng {cnt}/4 ý
              </span>
              <input
                type="number"
                step="0.05"
                min="0"
                max="100"
                className="input px-1.5 py-1 text-center font-mono text-xs font-semibold"
                value={milliToInputString(normalizedConfig.tf_tiers_milli[cnt])}
                onChange={(e) => setTfTier(cnt, e.target.value)}
              />
            </label>
          ))}
        </div>
      </div>

      {/* Validation Errors & Warnings + Optional Sync Button */}
      {(validation?.errors?.length || validation?.warnings?.length || onApplyToQuestions) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            {validation?.errors?.map((err, i) => (
              <p
                key={`err-${i}`}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400"
              >
                <XCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{err.message}</span>
              </p>
            ))}
            {validation?.warnings?.map((warn, i) => (
              <p
                key={`warn-${i}`}
                className="inline-flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{warn.message}</span>
              </p>
            ))}
          </div>

          {onApplyToQuestions && validation && Object.keys(validation.per_question_points_milli).length > 0 && (
            <button
              type="button"
              onClick={() => onApplyToQuestions(validation.per_question_points_milli)}
              className="btn-secondary min-h-[34px] shrink-0 px-3 py-1 text-xs font-semibold"
            >
              Đồng bộ điểm xuống {validation.total_questions} câu hỏi
            </button>
          )}
        </div>
      )}
    </div>
  );
}
