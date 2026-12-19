import { useCallback, useEffect, useState } from 'react';
import { Medal, RotateCcw, Search, ShieldAlert, Trophy } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDurationSeconds, formatScore } from '@/lib/format';
import type {
  AzotaLeaderboardEntry,
  AzotaLeaderboardResponse,
  LeaderboardCriterion,
  LeaderboardMode,
} from '@/types/v2';
import {
  criterionToLegacyMode,
  LEADERBOARD_CRITERION_LABELS,
  LEADERBOARD_MODE_LABELS,
  LEADERBOARD_TIE_BREAKER_LABELS,
  normalizePriorityOrder,
} from '@/types/v2';

interface LeaderboardPanelProps {
  shareCode: string;
  initialMode?: LeaderboardMode;
  allowModeSwitch?: boolean;
}

function getMetricScore(row: AzotaLeaderboardEntry, criterion: LeaderboardCriterion): number {
  if (criterion === 'first') return row.first_score ?? row.score;
  if (criterion === 'latest') return row.latest_score ?? row.score;
  return row.highest_score ?? row.score;
}

function getMetricDuration(row: AzotaLeaderboardEntry, criterion: LeaderboardCriterion): number {
  if (criterion === 'first') return row.first_duration_seconds ?? row.time_spent_seconds;
  if (criterion === 'latest') return row.latest_duration_seconds ?? row.time_spent_seconds;
  return row.highest_duration_seconds ?? row.time_spent_seconds;
}

export function LeaderboardPanel({
  shareCode,
  initialMode,
  allowModeSwitch = true,
}: LeaderboardPanelProps) {
  const [data, setData] = useState<AzotaLeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Empty string means "use teacher-configured priority order from server"
  const [overrideMode, setOverrideMode] = useState<LeaderboardMode | ''>('');
  const [classFilter, setClassFilter] = useState('');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    if (!shareCode) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (overrideMode) qs.set('mode', overrideMode);
      if (classFilter) qs.set('class', classFilter);
      if (search.trim()) qs.set('q', search.trim());
      const res = await api.get<AzotaLeaderboardResponse>(
        `/api/public/exams/${shareCode.toUpperCase()}/leaderboard?${qs.toString()}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được bảng xếp hạng.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [shareCode, overrideMode, classFilter, search]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const effectiveOrder = normalizePriorityOrder(data?.priority_order);
  const tieLabel =
    LEADERBOARD_TIE_BREAKER_LABELS[data?.tie_breaker || 'duration_asc'] ||
    'Thời gian làm ngắn hơn';

  return (
    <div className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-amber-500" />
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Bảng xếp hạng Azota (3 chỉ số gộp · Đồng hạng 1-2-2-4)
            </h2>
            <p className="text-[11px] text-zinc-500">
              Thứ tự ưu tiên:{' '}
              <strong className="text-zinc-700 dark:text-zinc-300">
                {effectiveOrder.map((c, i) => `${i + 1}.${LEADERBOARD_CRITERION_LABELS[c]}`).join(' → ')}
              </strong>{' '}
              · Hòa cả 3: {tieLabel}
              {data?.viewer_rank ? ` · Hạng của bạn: #${data.viewer_rank}` : ''}
            </p>
          </div>
        </div>
        {allowModeSwitch && (
          <div className="flex items-center gap-1.5">
            <select
              className="input w-auto py-1.5 text-xs"
              value={overrideMode}
              onChange={(e) => setOverrideMode(e.target.value as LeaderboardMode | '')}
              title="Xem thử theo thứ tự ưu tiên khác"
            >
              <option value="">
                Theo cấu hình GV{initialMode ? ` (${LEADERBOARD_MODE_LABELS[criterionToLegacyMode(effectiveOrder[0])]})` : ''}
              </option>
              {(['BEST_ATTEMPT', 'FIRST_ATTEMPT', 'LATEST_ATTEMPT'] as LeaderboardMode[]).map((m) => (
                <option key={m} value={m}>
                  Xem ưu tiên #1: {LEADERBOARD_MODE_LABELS[m]}
                </option>
              ))}
            </select>
            {overrideMode && (
              <button
                type="button"
                onClick={() => setOverrideMode('')}
                className="btn-ghost p-1.5 text-zinc-500"
                title="Đặt lại theo cấu hình giáo viên"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400" />
          <input
            className="input py-1.5 pl-8 text-xs"
            placeholder="Tìm theo tên thí sinh hoặc lớp..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {(data?.available_classes || []).length > 0 && (
          <select
            className="input w-auto py-1.5 text-xs"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
          >
            <option value="">Tất cả lớp</option>
            {data!.available_classes.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <p className="py-6 text-center text-xs text-zinc-500">Đang tính xếp hạng 3 chỉ số từ máy chủ...</p>
      ) : error ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
          {error}
        </p>
      ) : !data || data.entries.length === 0 ? (
        <p className="py-6 text-center text-xs text-zinc-500">Chưa có thí sinh phù hợp trên bảng xếp hạng.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800">
                <th className="pb-2.5 pr-3">Hạng</th>
                <th className="pb-2.5 pr-3">Thí sinh</th>
                <th className="pb-2.5 pr-3">Lớp</th>
                {effectiveOrder.map((crit, idx) => {
                  const isPrimary = idx === 0;
                  return (
                    <th
                      key={crit}
                      className={`pb-2.5 px-2.5 text-right whitespace-nowrap ${
                        isPrimary
                          ? 'rounded-t-lg bg-accent-50/80 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                          : ''
                      }`}
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        <span
                          className={`inline-flex h-4 w-4 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                            isPrimary
                              ? 'bg-accent-600 text-white'
                              : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-200'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span>{LEADERBOARD_CRITERION_LABELS[crit]}</span>
                      </span>
                    </th>
                  );
                })}
                <th className="pb-2.5 px-2 text-right whitespace-nowrap">Thời gian (#1)</th>
                <th className="pb-2.5 px-2 text-right whitespace-nowrap">Lượt</th>
                <th className="pb-2.5 px-2 text-right whitespace-nowrap">Trạng thái</th>
                <th className="pb-2.5 pl-2 text-right whitespace-nowrap">Vi phạm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {data.entries.map((row) => (
                <tr
                  key={`${row.submission_id}-${row.rank}`}
                  className={row.is_viewer ? 'bg-accent-50/50 font-semibold dark:bg-accent-950/30' : ''}
                >
                  <td className="py-2.5 pr-3 font-mono font-bold tabular-nums">
                    {row.rank <= 3 ? (
                      <span
                        className={`inline-flex items-center gap-1 ${
                          row.rank === 1
                            ? 'text-amber-500'
                            : row.rank === 2
                            ? 'text-zinc-400'
                            : 'text-orange-600'
                        }`}
                      >
                        <Medal className="h-4 w-4" /> #{row.rank}
                      </span>
                    ) : (
                      `#${row.rank}`
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-zinc-900 dark:text-zinc-100">
                    {row.name}
                    {row.is_viewer && (
                      <span className="ml-1.5 badge-accent py-0 text-[10px]">Bạn</span>
                    )}
                    {row.sub_exam_code && (
                      <span className="ml-1.5 font-mono text-[10px] text-zinc-400">#{row.sub_exam_code}</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-zinc-500">{row.class_name || '—'}</td>
                  {effectiveOrder.map((crit, idx) => {
                    const isPrimary = idx === 0;
                    const metricScore = getMetricScore(row, crit);
                    const metricDur = getMetricDuration(row, crit);
                    return (
                      <td
                        key={crit}
                        className={`py-2.5 px-2.5 text-right font-mono tabular-nums ${
                          isPrimary
                            ? 'bg-accent-50/60 font-bold text-accent-700 dark:bg-accent-950/40 dark:text-accent-300'
                            : 'text-zinc-600 dark:text-zinc-300'
                        }`}
                        title={`Thời gian lượt ${LEADERBOARD_CRITERION_LABELS[crit]}: ${formatDurationSeconds(metricDur)}`}
                      >
                        {formatScore(metricScore)}
                        {isPrimary && (
                          <span className="text-[10px] font-normal text-zinc-400">
                            /{formatScore((row.max_score_centi || 1000) / 100)}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-500">
                    {formatDurationSeconds(row.time_spent_seconds)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-500">
                    {row.attempt_count || 1}
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    {row.status === 'PENDING_MANUAL_REVIEW' ? (
                      <span className="badge-warning text-[10px]">Chờ chấm</span>
                    ) : row.status === 'GRADING_AI' || row.status === 'PENDING_AI' ? (
                      <span className="badge-accent text-[10px]">AI đang chấm</span>
                    ) : (
                      <span className="badge-success text-[10px]">Đã chấm</span>
                    )}
                  </td>
                  <td className="py-2.5 pl-2 text-right">
                    {row.tab_switch_count > 0 ? (
                      <span className="badge-warning font-mono text-[10px]">
                        <ShieldAlert className="h-3 w-3" /> {row.tab_switch_count}
                      </span>
                    ) : (
                      <span className="font-mono text-emerald-600 dark:text-emerald-400">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
