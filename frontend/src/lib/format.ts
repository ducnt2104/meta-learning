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
    case 'ADMIN':
      return 'Quản trị viên';
    case 'TEACHER':
      return 'Giáo viên';
    case 'STUDENT':
      return 'Học sinh';
    default:
      return 'Khách';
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
