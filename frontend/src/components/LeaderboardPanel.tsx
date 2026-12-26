import { useCallback, useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Coins, Crown, Loader2, Medal, RotateCcw, Search, ShieldAlert, Trophy } from 'lucide-react';
import { useGraphics } from '@/contexts/GraphicsContext';
import { api, buildExamGuestHeaders, loadGuestExamToken } from '@/lib/api';
import { formatDurationSeconds, formatScore } from '@/lib/format';
import type { ExamBountyPool } from '@/types';
import type {
  ExamLeaderboardEntry,
  ExamLeaderboardResponse,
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
  bountyPool?: ExamBountyPool | null;
}

function getMetricScore(row: ExamLeaderboardEntry, criterion: LeaderboardCriterion): number {
  if (criterion === 'first') return row.first_score ?? row.score;
  if (criterion === 'latest') return row.latest_score ?? row.score;
  return row.highest_score ?? row.score;
}

function getMetricDuration(row: ExamLeaderboardEntry, criterion: LeaderboardCriterion): number {
  if (criterion === 'first') return row.first_duration_seconds ?? row.time_spent_seconds;
  if (criterion === 'latest') return row.latest_duration_seconds ?? row.time_spent_seconds;
  return row.highest_duration_seconds ?? row.time_spent_seconds;
}

export function LeaderboardPanel({
  shareCode,
  initialMode,
  allowModeSwitch = true,
  bountyPool,
}: LeaderboardPanelProps) {
  const { tier } = useGraphics();
  const [data, setData] = useState<ExamLeaderboardResponse | null>(null);
  const [entries, setEntries] = useState<ExamLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [overrideMode, setOverrideMode] = useState<LeaderboardMode | ''>('');
  const [classFilter, setClassFilter] = useState('');
  const [search, setSearch] = useState('');

  const scrollParentRef = useRef<HTMLDivElement | null>(null);

  const fetchPage = useCallback(
    async (cursor?: string | null) => {
      if (!shareCode) return;
      if (cursor) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError('');
      }
      try {
        const qs = new URLSearchParams();
        if (overrideMode) qs.set('mode', overrideMode);
        if (classFilter) qs.set('class', classFilter);
        if (search.trim()) qs.set('q', search.trim());
        qs.set('limit', '100');
        if (cursor) qs.set('cursor', cursor);

        const guestToken = loadGuestExamToken(shareCode);
        const res = await api.get<ExamLeaderboardResponse>(
          `/api/public/exams/${encodeURIComponent(shareCode)}/leaderboard?${qs.toString()}`,
          { headers: buildExamGuestHeaders(guestToken) }
        );
        setData(res);
        setEntries((prev) => (cursor ? [...prev, ...(res.entries || [])] : res.entries || []));
      } catch (err) {
        if (!cursor) {
          setError(err instanceof Error ? err.message : 'Không tải được bảng xếp hạng.');
          setData(null);
          setEntries([]);
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [shareCode, overrideMode, classFilter, search]
  );

  useEffect(() => {
    const t = setTimeout(() => void fetchPage(null), 180);
    return () => clearTimeout(t);
  }, [fetchPage]);

  const effectiveOrder = normalizePriorityOrder(data?.priority_order);
  const tieLabel =
    LEADERBOARD_TIE_BREAKER_LABELS[data?.tie_breaker || 'duration_asc'] ||
    'Thời gian làm ngắn hơn';
  const useVirtual = entries.length >= 50;

  const rowVirtualizer = useVirtualizer({
    count: useVirtual ? entries.length : 0,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 46,
    overscan: 8,
  });

  const renderRankBadge = (rank: number) => {
    if (rank === 1) {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-xs font-bold ${
            tier === 1
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              : 'bg-amber-500/20 text-amber-600 ring-1 ring-amber-400/60 dark:text-amber-300'
          }`}
        >
          {tier >= 2 ? <Crown className="h-3.5 w-3.5 text-amber-500" /> : null}
          #1
        </span>
      );
    }
    if (rank === 2) {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-xs font-bold ${
            tier === 1
              ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
              : 'bg-slate-400/20 text-slate-600 ring-1 ring-slate-400/50 dark:text-slate-300'
          }`}
        >
          {tier >= 2 ? <Medal className="h-3.5 w-3.5 text-slate-400" /> : null}
          #2
        </span>
      );
    }
    if (rank === 3) {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-xs font-bold ${
            tier === 1
              ? 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300'
              : 'bg-orange-500/20 text-orange-600 ring-1 ring-orange-400/50 dark:text-orange-300'
          }`}
        >
          {tier >= 2 ? <Medal className="h-3.5 w-3.5 text-orange-500" /> : null}
          #3
        </span>
      );
    }
    return <span className="font-mono font-bold tabular-nums text-ink">#{rank}</span>;
  };

  const getRowClassName = (row: ExamLeaderboardEntry) => {
    const base = row.is_viewer ? 'bg-accent-50/50 font-semibold dark:bg-accent-950/30' : '';
    if (tier === 1) return base;
    if (row.rank === 1) return `ml-rank-top1 ${base}`;
    if (row.rank === 2) return `ml-rank-top2 ${base}`;
    if (row.rank === 3) return `ml-rank-top3 ${base}`;
    return base;
  };

  const renderRowCells = (row: ExamLeaderboardEntry) => (
    <>
      <td className="py-2.5 pr-3">{renderRankBadge(row.rank)}</td>
      <td className="py-2.5 pr-3 text-ink">
        <span className="font-medium">{row.name}</span>
        {row.is_viewer && <span className="badge-accent ml-1.5 py-0 text-[10px]">Bạn</span>}
        {row.is_guest && (
          <span className="ml-1.5 rounded-full border border-line bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
            Khách
          </span>
        )}
        {row.sub_exam_code && (
          <span className="ml-1.5 font-mono text-[10px] text-ink-muted">
            #{row.sub_exam_code}
          </span>
        )}
      </td>
      <td className="py-2.5 pr-3 text-ink-muted">{row.class_name || '—'}</td>
      {effectiveOrder.map((crit, idx) => {
        const isPrimary = idx === 0;
        const metricScore = getMetricScore(row, crit);
        const metricDur = getMetricDuration(row, crit);
        return (
          <td
            key={crit}
            className={`px-2.5 py-2.5 text-right font-mono tabular-nums ${
              isPrimary
                ? 'bg-accent-50/60 font-bold text-accent-700 dark:bg-accent-950/40 dark:text-accent-300'
                : 'text-ink-secondary'
            }`}
            title={`Thời gian lượt ${LEADERBOARD_CRITERION_LABELS[crit]}: ${formatDurationSeconds(metricDur)}`}
          >
            {formatScore(metricScore)}
            {isPrimary && (
              <span className="text-[10px] font-normal text-ink-muted">
                /{formatScore((row.max_score_centi || 1000) / 100)}
              </span>
            )}
          </td>
        );
      })}
      <td className="px-2 py-2.5 text-right font-mono tabular-nums text-ink-muted">
        {formatDurationSeconds(row.time_spent_seconds)}
      </td>
      <td className="px-2 py-2.5 text-right font-mono tabular-nums text-ink-muted">
        {row.attempt_count || 1}
      </td>
      <td className="px-2 py-2.5 text-right">
        {row.status === 'PENDING_MANUAL_REVIEW' ? (
          <span className="badge-warning text-[10px]">Chờ chấm</span>
        ) : row.status === 'GRADING_AI' || row.status === 'PENDING_AI' ? (
          <span className="badge-accent text-[10px]">Đang chấm</span>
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
    </>
  );

  return (
    <div className="card space-y-4 p-5">
      {bountyPool && (bountyPool.enabled || bountyPool.total_funded > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-50/75 px-3.5 py-2.5 text-xs dark:border-amber-700/60 dark:bg-amber-950/35">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <Coins className="h-4 w-4 shrink-0 text-amber-500" />
            <span>
              <strong>Quỹ thưởng đề thi:</strong>{' '}
              <span className="font-mono font-bold">
                {bountyPool.remaining_balance.toLocaleString('vi-VN')} /{' '}
                {bountyPool.total_funded.toLocaleString('vi-VN')} MLC
              </span>
              {bountyPool.top1_milestone_reward > 0 && bountyPool.status === 'ACTIVE' && (
                <>
                  {' '}
                  · Chạm Top 1 nhận ngay{' '}
                  <strong className="font-mono">
                    +{bountyPool.top1_milestone_reward.toLocaleString('vi-VN')} MLC
                  </strong>
                </>
              )}
            </span>
          </div>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              bountyPool.status === 'ACTIVE'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-surface-muted text-ink-muted'
            }`}
          >
            {bountyPool.status === 'ACTIVE'
              ? 'Đang mở thưởng'
              : bountyPool.status === 'SETTLED'
              ? 'Đã chốt thưởng'
              : 'Đã hoàn quỹ'}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-amber-500" />
          <div>
            <h2 className="text-base font-semibold text-ink">
              Bảng xếp hạng (3 chỉ số · Đồng hạng 1-2-2-4)
            </h2>
            <p className="text-xs text-ink-muted">
              Thứ tự ưu tiên:{' '}
              <strong className="text-ink-secondary">
                {effectiveOrder
                  .map((c, i) => `${i + 1}.${LEADERBOARD_CRITERION_LABELS[c]}`)
                  .join(' → ')}
              </strong>{' '}
              · Khi bằng điểm: {tieLabel}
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
                Theo cấu hình GV
                {initialMode
                  ? ` (${LEADERBOARD_MODE_LABELS[criterionToLegacyMode(effectiveOrder[0])]})`
                  : ''}
              </option>
              {(['BEST_ATTEMPT', 'FIRST_ATTEMPT', 'LATEST_ATTEMPT'] as LeaderboardMode[]).map(
                (m) => (
                  <option key={m} value={m}>
                    Xem ưu tiên #1: {LEADERBOARD_MODE_LABELS[m]}
                  </option>
                )
              )}
            </select>
            {overrideMode && (
              <button
                type="button"
                onClick={() => setOverrideMode('')}
                className="btn-ghost p-1.5 text-ink-muted"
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
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" />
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
        <p className="py-6 text-center text-xs text-ink-muted">Đang tải bảng xếp hạng...</p>
      ) : error ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
          {error}
        </p>
      ) : entries.length === 0 ? (
        <p className="py-6 text-center text-xs text-ink-muted">
          Chưa có thí sinh phù hợp trên bảng xếp hạng.
        </p>
      ) : (
        <div
          ref={scrollParentRef}
          className={`overflow-x-auto ${useVirtual ? 'max-h-[480px] overflow-y-auto' : ''}`}
        >
          <table className="w-full text-left text-xs">
            <thead className={useVirtual ? 'sticky top-0 z-10 bg-surface' : ''}>
              <tr className="border-b border-line text-ink-muted">
                <th className="pb-2.5 pr-3">Hạng</th>
                <th className="pb-2.5 pr-3">Thí sinh</th>
                <th className="pb-2.5 pr-3">Lớp</th>
                {effectiveOrder.map((crit, idx) => {
                  const isPrimary = idx === 0;
                  return (
                    <th
                      key={crit}
                      className={`whitespace-nowrap px-2.5 pb-2.5 text-right ${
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
                              : 'bg-surface-muted text-ink-secondary'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span>{LEADERBOARD_CRITERION_LABELS[crit]}</span>
                      </span>
                    </th>
                  );
                })}
                <th className="whitespace-nowrap px-2 pb-2.5 text-right">Thời gian (#1)</th>
                <th className="whitespace-nowrap px-2 pb-2.5 text-right">Lượt</th>
                <th className="whitespace-nowrap px-2 pb-2.5 text-right">Trạng thái</th>
                <th className="whitespace-nowrap pb-2.5 pl-2 text-right">Cảnh báo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {useVirtual ? (
                <>
                  {rowVirtualizer.getVirtualItems().length > 0 &&
                    rowVirtualizer.getVirtualItems()[0].start > 0 && (
                      <tr>
                        <td
                          colSpan={10}
                          style={{ height: rowVirtualizer.getVirtualItems()[0].start }}
                        />
                      </tr>
                    )}
                  {rowVirtualizer.getVirtualItems().map((vRow) => {
                    const row = entries[vRow.index];
                    if (!row) return null;
                    return (
                      <tr
                        key={`${row.submission_id}-${row.rank}-${vRow.index}`}
                        className={getRowClassName(row)}
                      >
                        {renderRowCells(row)}
                      </tr>
                    );
                  })}
                  {rowVirtualizer.getVirtualItems().length > 0 && (
                    <tr>
                      <td
                        colSpan={10}
                        style={{
                          height: Math.max(
                            0,
                            rowVirtualizer.getTotalSize() -
                              rowVirtualizer.getVirtualItems()[
                                rowVirtualizer.getVirtualItems().length - 1
                              ].end
                          ),
                        }}
                      />
                    </tr>
                  )}
                </>
              ) : (
                entries.map((row) => (
                  <tr
                    key={`${row.submission_id}-${row.rank}`}
                    className={getRowClassName(row)}
                  >
                    {renderRowCells(row)}
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {data?.has_more && data.next_cursor && (
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void fetchPage(data.next_cursor)}
                className="btn-secondary text-xs"
              >
                {loadingMore ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                Tải thêm thí sinh ({entries.length}/{data.total_participants})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
