import { useMemo } from 'react';
import { BarChart3, BookmarkPlus, Clock, Loader2 } from 'lucide-react';
import type { Question, SubmissionDetail } from '@/types';
import type { ExamSection } from '@/types/v2';
import { SECTION_SHORT_LABELS } from '@/types/v2';

interface PostExamSectionAnalyticsProps {
  details: SubmissionDetail[];
  questions: Question[];
  timingsMs: Record<string, number>;
  wrongCount: number;
  canSaveMistakes: boolean;
  savingAllMistakes: boolean;
  onSaveAllWrong: () => void;
}

interface PartStat {
  section: ExamSection;
  label: string;
  total: number;
  correct: number;
  accuracyPct: number;
  avgSec: number;
}

const ORDERED_PARTS: ExamSection[] = ['PART_I', 'PART_II', 'PART_III', 'PART_IV'];

function inferSection(d: SubmissionDetail, q?: Question): ExamSection {
  if (d.section) return d.section;
  if (q?.section) return q.section;
  const qt = d.question_type || q?.question_type || 'MCQ_SINGLE';
  if (qt === 'TRUE_FALSE_GROUP') return 'PART_II';
  if (qt === 'SHORT_ANSWER') return 'PART_III';
  if (qt === 'ESSAY') return 'PART_IV';
  return 'PART_I';
}

/**
 * Instant lightweight pure-SVG post-exam analytics comparing Accuracy (%) and Average Speed (s/question)
 * across Exam Parts I, II, III, IV, with a 1-click "Lưu tất cả câu sai vào Sổ câu sai" CTA.
 */
export function PostExamSectionAnalytics({
  details,
  questions,
  timingsMs,
  wrongCount,
  canSaveMistakes,
  savingAllMistakes,
  onSaveAllWrong,
}: PostExamSectionAnalyticsProps) {
  const partStats = useMemo<PartStat[]>(() => {
    const qMap = new Map<string, Question>();
    for (const q of questions) qMap.set(q.id, q);

    const grouped = new Map<
      ExamSection,
      { total: number; correct: number; totalMs: number; timedCount: number }
    >();
    for (const sec of ORDERED_PARTS) {
      grouped.set(sec, { total: 0, correct: 0, totalMs: 0, timedCount: 0 });
    }

    for (const d of details) {
      const sec = inferSection(d, qMap.get(d.question_id));
      const bucket = grouped.get(sec)!;
      bucket.total += 1;
      if (d.is_correct) bucket.correct += 1;
      const ms = d.time_spent_ms ?? timingsMs[d.question_id] ?? 0;
      if (ms > 0) {
        bucket.totalMs += ms;
        bucket.timedCount += 1;
      }
    }

    return ORDERED_PARTS.map((sec) => {
      const b = grouped.get(sec)!;
      const accuracyPct = b.total > 0 ? Math.round((b.correct / b.total) * 100) : 0;
      const avgSec =
        b.timedCount > 0 ? Math.round((b.totalMs / b.timedCount / 1000) * 10) / 10 : 0;
      return {
        section: sec,
        label: SECTION_SHORT_LABELS[sec],
        total: b.total,
        correct: b.correct,
        accuracyPct,
        avgSec,
      };
    }).filter((row) => row.total > 0);
  }, [details, questions, timingsMs]);

  if (partStats.length === 0) return null;

  const maxAvgSec = Math.max(10, ...partStats.map((p) => p.avgSec));

  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <BarChart3 className="h-4 w-4 text-accent-600" />
            Phân tích tốc độ & độ chính xác theo từng Phần
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            So sánh tỉ lệ làm đúng (%) và thời gian trung bình mỗi câu (giây/câu) ở từng phần thi.
          </p>
        </div>

        {wrongCount > 0 && canSaveMistakes && (
          <button
            type="button"
            disabled={savingAllMistakes}
            onClick={onSaveAllWrong}
            className="btn-accent text-xs"
          >
            {savingAllMistakes ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <BookmarkPlus className="h-3.5 w-3.5" />
            )}
            Lưu tất cả câu sai vào Sổ câu sai ({wrongCount})
          </button>
        )}
      </div>

      {/* Lightweight Dual-Metric Inline SVG Bar Chart (0 external charting bundle) */}
      <div className="overflow-x-auto rounded-xl border border-line bg-surface-muted/35 p-3">
        <svg
          viewBox={`0 0 ${Math.max(360, partStats.length * 140)} 170`}
          className="h-44 w-full min-w-[320px]"
          role="img"
          aria-label="Biểu đồ so sánh độ chính xác và tốc độ trung bình theo từng phần thi"
        >
          {/* Reference gridlines */}
          {[0, 50, 100].map((pct) => {
            const y = 126 - (pct / 100) * 96;
            return (
              <g key={pct}>
                <line
                  x1={16}
                  y1={y}
                  x2={Math.max(344, partStats.length * 140 - 16)}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.12}
                  strokeDasharray="3 3"
                />
                <text
                  x={18}
                  y={y - 3}
                  fontSize="9"
                  fill="currentColor"
                  opacity={0.55}
                >
                  {pct}%
                </text>
              </g>
            );
          })}

          {partStats.map((part, idx) => {
            const colW = Math.max(360, partStats.length * 140) / partStats.length;
            const cx = idx * colW + colW / 2;
            const accH = Math.max(4, (part.accuracyPct / 100) * 96);
            const spdH = Math.max(4, (part.avgSec / maxAvgSec) * 96);
            return (
              <g key={part.section}>
                {/* Accuracy bar */}
                <rect
                  x={cx - 28}
                  y={126 - accH}
                  width={24}
                  height={accH}
                  rx={5}
                  fill="#10b981"
                />
                <text
                  x={cx - 16}
                  y={122 - accH}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  fill="#059669"
                >
                  {part.accuracyPct}%
                </text>

                {/* Speed bar */}
                <rect
                  x={cx + 4}
                  y={126 - spdH}
                  width={24}
                  height={spdH}
                  rx={5}
                  fill="#6366f1"
                />
                <text
                  x={cx + 16}
                  y={122 - spdH}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  fill="#4f46e5"
                >
                  {part.avgSec > 0 ? `${part.avgSec}s` : '—'}
                </text>

                {/* X-axis label */}
                <text
                  x={cx}
                  y={144}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="600"
                  fill="currentColor"
                >
                  {part.label}
                </text>
                <text
                  x={cx}
                  y={159}
                  textAnchor="middle"
                  fontSize="9.5"
                  fill="currentColor"
                  opacity={0.65}
                >
                  {part.correct}/{part.total} đúng
                </text>
              </g>
            );
          })}
        </svg>

        <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            Độ chính xác (%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" />
            <Clock className="h-3 w-3" /> Tốc độ trung bình (giây/câu)
          </span>
        </div>
      </div>
    </section>
  );
}
