import type { UserRole, Difficulty } from '@/types';

export function formatDurationSeconds(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatDateShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
  }).format(d);
}

export function formatScore(score: number | null | undefined): string {
  if (score === null || score === undefined || Number.isNaN(score)) return '—';
  return Number(score).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

export function roleLabel(role?: UserRole | string): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return 'Quản trị cấp cao';
    case 'ADMIN':
      return 'Quản trị viên';
    case 'MODERATOR':
      return 'Kiểm duyệt viên';
    case 'TEACHER':
      return 'Giáo viên';
    case 'STUDENT':
      return 'Học sinh';
    default:
      return 'Thành viên';
  }
}

export function difficultyLabel(d?: Difficulty | string): string {
  switch (d) {
    case 'easy':
      return 'Cơ bản';
    case 'medium':
      return 'Thông hiểu';
    case 'hard':
      return 'Vận dụng';
    default:
      return 'Thông hiểu';
  }
}

export function optionLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

export function getInitials(name?: string): string {
  if (!name) return 'ML';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

const VI_INT_FORMATTER = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

/**
 * Formats an exact integer with Vietnamese thousands separators (e.g. `10.003.940`) for tooltips/detail labels.
 */
export function formatExactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '0';
  return VI_INT_FORMATTER.format(Math.trunc(value));
}

/**
 * Formats large numbers compactly (e.g. `12.5K`, `10M`, `1.2B`) while keeping values < 1,000 exact.
 * Pair with `formatExactNumber(n)` inside `title` tooltips for full precision.
 */
export function formatCompactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (abs < 1000) {
    return `${sign}${Math.trunc(abs)}`;
  }

  const formatUnit = (scaled: number, suffix: string): string => {
    const rounded = Math.round(scaled * 10) / 10;
    const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(/\.0$/, '');
    return `${sign}${text}${suffix}`;
  };

  if (abs < 999_950) {
    return formatUnit(abs / 1_000, 'K');
  }
  if (abs < 999_950_000) {
    return formatUnit(abs / 1_000_000, 'M');
  }
  return formatUnit(abs / 1_000_000_000, 'B');
}

export interface RpgLevelInfo {
  level: number;
  exp: number;
  levelExpStart: number;
  nextLevelExp: number;
  expInLevel: number;
  expNeededInLevel: number;
  progressPct: number;
}

const RPG_BASE_STEP_EXP = 250;

/**
 * Nonlinear quadratic RPG level curve:
 * - Level L starts at `125 * L * (L - 1)` EXP (L1: 0, L2: 250, L3: 750, L4: 1500, ...).
 * - Each subsequent level requires `250 * L` additional EXP.
 * - 10,000,000 EXP maps cleanly to Lv.283 instead of linear Lv.40001.
 */
export function computeRpgLevel(rawExp: number | null | undefined): RpgLevelInfo {
  const exp =
    rawExp !== null && rawExp !== undefined && Number.isFinite(rawExp)
      ? Math.max(0, Math.floor(rawExp))
      : 0;

  const level = Math.max(
    1,
    Math.floor((Math.sqrt(1 + (8 * exp) / RPG_BASE_STEP_EXP) - 1) / 2) + 1
  );
  const levelExpStart = (RPG_BASE_STEP_EXP * level * (level - 1)) / 2;
  const nextLevelExp = (RPG_BASE_STEP_EXP * (level + 1) * level) / 2;
  const expInLevel = Math.max(0, exp - levelExpStart);
  const expNeededInLevel = Math.max(RPG_BASE_STEP_EXP, nextLevelExp - levelExpStart);
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round((expInLevel / expNeededInLevel) * 1000) / 10)
  );

  return {
    level,
    exp,
    levelExpStart,
    nextLevelExp,
    expInLevel,
    expNeededInLevel,
    progressPct,
  };
}
