import type {
  CanonicalExamVisibility,
  ExamPreviewSampleQuestion,
  MyExamStudioItem,
  SpacedRepetitionCard,
} from '@/types';

export type DurationBucketId = 'all' | 'under_15' | '15_45' | '45_90' | 'over_90';

export interface DurationBucketBounds {
  durationMin?: number;
  durationMax?: number;
}

export const DURATION_BUCKET_OPTIONS: Array<{ id: DurationBucketId; label: string }> = [
  { id: 'all', label: 'Mọi thời lượng' },
  { id: 'under_15', label: 'Dưới 15 phút' },
  { id: '15_45', label: '15 – 45 phút' },
  { id: '45_90', label: '45 – 90 phút' },
  { id: 'over_90', label: 'Trên 90 phút' },
];

export function resolveDurationBucketBounds(bucket: DurationBucketId): DurationBucketBounds {
  switch (bucket) {
    case 'under_15':
      return { durationMax: 15 };
    case '15_45':
      return { durationMin: 15, durationMax: 45 };
    case '45_90':
      return { durationMin: 45, durationMax: 90 };
    case 'over_90':
      return { durationMin: 90 };
    default:
      return {};
  }
}

export function matchesDurationBucket(durationMinutes: number, bucket: DurationBucketId): boolean {
  const { durationMin, durationMax } = resolveDurationBucketBounds(bucket);
  if (typeof durationMin === 'number' && durationMinutes < durationMin) return false;
  if (typeof durationMax === 'number' && durationMinutes > durationMax) return false;
  return true;
}

/**
 * Normalizes backend visibility values and aliases (`PUBLIC` -> `PUBLIC_COMMUNITY`,
 * `UNLISTED` -> `LINK_ONLY`, `CLASSROOM` -> `CLASS_ASSIGNED`, `PRIVATE` -> `PRIVATE`).
 */
export function normalizeExamVisibility(raw?: string | null): CanonicalExamVisibility {
  const upper = (raw || '').trim().toUpperCase();
  if (upper === 'PUBLIC' || upper === 'PUBLIC_COMMUNITY') return 'PUBLIC_COMMUNITY';
  if (upper === 'UNLISTED' || upper === 'LINK_ONLY') return 'LINK_ONLY';
  if (upper === 'CLASSROOM' || upper === 'CLASS_ASSIGNED') return 'CLASS_ASSIGNED';
  return 'PRIVATE';
}

export function examVisibilityLabel(raw?: string | null): string {
  const norm = normalizeExamVisibility(raw);
  switch (norm) {
    case 'PUBLIC_COMMUNITY':
      return 'Công khai';
    case 'LINK_ONLY':
      return 'Chỉ có link';
    case 'CLASS_ASSIGNED':
      return 'Gán vào lớp';
    default:
      return 'Riêng tư';
  }
}

export function examDifficultyLabel(raw?: string | null): string {
  const lower = (raw || '').trim().toLowerCase();
  if (lower === 'easy') return 'Cơ bản';
  if (lower === 'medium') return 'Trung bình';
  if (lower === 'hard') return 'Nâng cao';
  if (lower === 'mixed') return 'Tổng hợp';
  return raw ? raw : 'Trung bình';
}

/**
 * Defensive frontend preview sanitizer ensuring answer keys, explanations, and correctness
 * flags are strictly stripped even if an unexpected payload ever contains extra keys.
 */
export function sanitizePreviewSampleQuestion(
  raw: Record<string, unknown>,
  fallbackIndex = 0
): ExamPreviewSampleQuestion {
  const index =
    typeof raw.index === 'number' && Number.isFinite(raw.index)
      ? Math.max(0, Math.floor(raw.index))
      : fallbackIndex;
  const question_type =
    typeof raw.question_type === 'string' && raw.question_type.trim()
      ? raw.question_type.trim()
      : 'MCQ_SINGLE';
  const content = typeof raw.content === 'string' ? raw.content : '';
  const options = Array.isArray(raw.options)
    ? raw.options
        .map((opt) => {
          if (typeof opt === 'string') return opt;
          if (opt && typeof opt === 'object' && typeof (opt as Record<string, unknown>).content === 'string') {
            return String((opt as Record<string, unknown>).content);
          }
          return '';
        })
        .filter((s) => s.length > 0)
    : undefined;

  return {
    index,
    question_type,
    content,
    ...(options && options.length > 0 ? { options } : {}),
  };
}

/**
 * Extracts a clean share code or custom slug from either a raw code or a pasted `/exam/<slug>` URL.
 */
export function extractExamCodeFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/exam\/([^/?#\s]+)/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return trimmed.replace(/\s+/g, '-');
}

/**
 * Pure soft-delete / trash list helpers for My Exam Studio.
 */
export function removeExamFromList(
  items: MyExamStudioItem[],
  examId: string
): MyExamStudioItem[] {
  return items.filter((it) => it.id !== examId);
}

export function markExamSoftDeleted(
  items: MyExamStudioItem[],
  examId: string,
  deletedAtIso: string
): MyExamStudioItem[] {
  return items.map((it) =>
    it.id === examId ? { ...it, deleted_at: deletedAtIso } : it
  );
}

export function markExamRestored(
  items: MyExamStudioItem[],
  examId: string
): MyExamStudioItem[] {
  return items.map((it) =>
    it.id === examId ? { ...it, deleted_at: null } : it
  );
}

export function isExamInTrash(item: Pick<MyExamStudioItem, 'deleted_at'>): boolean {
  return Boolean(item.deleted_at && item.deleted_at.trim().length > 0);
}

/**
 * Spaced Repetition (SM-2) Interactive Session state machine.
 */
export interface SpacedSessionState {
  cards: SpacedRepetitionCard[];
  currentIndex: number;
  revealed: boolean;
  reviewedCount: number;
  recalledCount: number;
  againCount: number;
  completed: boolean;
}

export function createSpacedSession(cards: SpacedRepetitionCard[]): SpacedSessionState {
  return {
    cards,
    currentIndex: 0,
    revealed: false,
    reviewedCount: 0,
    recalledCount: 0,
    againCount: 0,
    completed: cards.length === 0,
  };
}

export function revealSpacedCard(state: SpacedSessionState): SpacedSessionState {
  if (state.completed || state.revealed) return state;
  return { ...state, revealed: true };
}

export function advanceSpacedSession(
  state: SpacedSessionState,
  quality: number
): SpacedSessionState {
  if (state.completed) return state;
  const clampedQ = Math.max(0, Math.min(5, Math.round(quality)));
  const isRecalled = clampedQ >= 3;
  const nextIndex = state.currentIndex + 1;
  const done = nextIndex >= state.cards.length;

  return {
    ...state,
    currentIndex: done ? state.cards.length : nextIndex,
    revealed: false,
    reviewedCount: state.reviewedCount + 1,
    recalledCount: state.recalledCount + (isRecalled ? 1 : 0),
    againCount: state.againCount + (isRecalled ? 0 : 1),
    completed: done,
  };
}

/**
 * Formats heterogeneous backend answer payloads (MCQ index, string, boolean map, array) cleanly.
 */
export function formatReviewAnswer(value: unknown, options?: string[]): string {
  if (value === null || value === undefined || value === '') return '(Bỏ trống)';
  if (typeof value === 'number' && Number.isInteger(value)) {
    const letter = String.fromCharCode(65 + Math.max(0, value));
    const optText = options && options[value] ? `: ${options[value]}` : '';
    return `${letter}${optText}`;
  }
  if (typeof value === 'boolean') {
    return value ? 'Đúng' : 'Sai';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((v) => formatReviewAnswer(v, options)).join(' | ');
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return '(Bỏ trống)';
    return entries
      .map(([k, v], idx) => {
        const label = k.length <= 2 ? k.toUpperCase() : String.fromCharCode(97 + idx);
        const valStr = typeof v === 'boolean' ? (v ? 'Đúng' : 'Sai') : String(v ?? '—');
        return `${label}) ${valStr}`;
      })
      .join(' · ');
  }
  return String(value);
}
