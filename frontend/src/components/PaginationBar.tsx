import React, { useEffect, useId, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import {
  DEFAULT_PAGE_SIZES,
  buildPaginationRange,
  computePaginationState,
} from '@/hooks/usePagination';
import { formatExactNumber } from '@/lib/format';

export interface PaginationBarProps {
  page: number;
  limit: number;
  totalItems: number;
  totalPages?: number;
  onPageChange: (nextPage: number) => void;
  onLimitChange?: (nextLimit: number) => void;
  pageSizeOptions?: readonly number[];
  itemLabel?: string;
  showPageJump?: boolean;
  className?: string;
}

/**
 * Accessible full page-based pagination bar:
 * `« ‹ 1 2 3 ... N › »`, direct page jump input, page size selector (`12 / 24 / 36`), and range summary.
 */
export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  limit,
  totalItems,
  totalPages: explicitTotalPages,
  onPageChange,
  onLimitChange,
  pageSizeOptions = DEFAULT_PAGE_SIZES,
  itemLabel = 'mục',
  showPageJump = true,
  className = '',
}) => {
  const computed = useMemo(
    () => computePaginationState(page, limit, totalItems, explicitTotalPages),
    [page, limit, totalItems, explicitTotalPages]
  );

  const tokens = useMemo(
    () => buildPaginationRange(computed.page, computed.totalPages, 1),
    [computed.page, computed.totalPages]
  );

  const jumpInputId = useId();
  const [jumpInput, setJumpInput] = useState(String(computed.page));

  useEffect(() => {
    setJumpInput(String(computed.page));
  }, [computed.page]);

  if (computed.totalItems <= 0 && computed.totalPages <= 1) {
    return null;
  }

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(jumpInput.trim(), 10);
    if (!Number.isFinite(parsed)) {
      setJumpInput(String(computed.page));
      return;
    }
    const target = Math.min(computed.totalPages, Math.max(1, parsed));
    setJumpInput(String(target));
    if (target !== computed.page) {
      onPageChange(target);
    }
  };

  return (
    <nav
      aria-label="Điều hướng phân trang"
      className={`flex flex-col gap-3 rounded-2xl border border-line bg-surface px-3.5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between ${className}`}
    >
      {/* Range summary + page size selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted sm:justify-start">
        <span className="tabular-nums">
          Hiển thị{' '}
          <strong className="font-semibold text-ink">
            {formatExactNumber(computed.startItem)}–{formatExactNumber(computed.endItem)}
          </strong>{' '}
          / <strong className="font-semibold text-ink">{formatExactNumber(computed.totalItems)}</strong>{' '}
          {itemLabel}
        </span>

        {onLimitChange && pageSizeOptions.length > 0 && (
          <label className="inline-flex items-center gap-1.5">
            <span className="whitespace-nowrap">Mỗi trang:</span>
            <select
              value={computed.limit}
              onChange={(e) => onLimitChange(Number(e.target.value))}
              aria-label="Số mục hiển thị mỗi trang"
              className="input min-h-[34px] w-auto px-2 py-1 text-xs font-semibold tabular-nums"
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Page buttons + quick jump */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={!computed.hasPrev}
            onClick={() => onPageChange(1)}
            aria-label="Trang đầu"
            title="Trang đầu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink disabled:pointer-events-none disabled:opacity-40"
          >
            <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!computed.hasPrev}
            onClick={() => onPageChange(computed.page - 1)}
            aria-label="Trang trước"
            title="Trang trước"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink disabled:pointer-events-none disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          {tokens.map((tok) => {
            if (typeof tok !== 'number') {
              return (
                <span
                  key={tok}
                  aria-hidden="true"
                  className="inline-flex h-9 min-w-[28px] select-none items-center justify-center px-1 text-xs font-semibold text-ink-muted"
                >
                  …
                </span>
              );
            }
            const active = tok === computed.page;
            return (
              <button
                key={tok}
                type="button"
                onClick={() => onPageChange(tok)}
                aria-label={`Trang ${tok}`}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex h-9 min-w-[36px] items-center justify-center rounded-lg border px-2.5 text-xs font-semibold tabular-nums transition-colors ${
                  active
                    ? 'border-accent-600 bg-accent-600 text-white shadow-sm'
                    : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:bg-surface-muted hover:text-ink'
                }`}
              >
                {tok}
              </button>
            );
          })}

          <button
            type="button"
            disabled={!computed.hasNext}
            onClick={() => onPageChange(computed.page + 1)}
            aria-label="Trang sau"
            title="Trang sau"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink disabled:pointer-events-none disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!computed.hasNext}
            onClick={() => onPageChange(computed.totalPages)}
            aria-label="Trang cuối"
            title="Trang cuối"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink disabled:pointer-events-none disabled:opacity-40"
          >
            <ChevronsRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {showPageJump && computed.totalPages > 1 && (
          <form onSubmit={handleJumpSubmit} className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
            <label htmlFor={jumpInputId} className="hidden whitespace-nowrap md:inline">
              Đến trang
            </label>
            <input
              id={jumpInputId}
              type="number"
              min={1}
              max={computed.totalPages}
              value={jumpInput}
              onChange={(e) => setJumpInput(e.target.value)}
              aria-label="Nhập số trang cần đến"
              className="input h-9 w-16 px-2 text-center font-mono text-xs tabular-nums"
            />
            <span className="whitespace-nowrap font-mono text-[11px]">/ {computed.totalPages}</span>
            <button
              type="submit"
              className="btn-secondary h-9 px-2.5 text-xs font-semibold"
            >
              Đi
            </button>
          </form>
        )}
      </div>
    </nav>
  );
};
