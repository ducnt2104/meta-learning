import type { DiagnosticBreakdownItem, DiagnosticGapReport } from '@/types/exams';

export interface LocalDiagnosticQuestionInput {
  question_id?: string;
  question_index?: number;
  is_correct: boolean;
  question_type?: string | null;
  topic_tag?: string | null;
  cognitive_level?: string | null;
  time_spent_ms?: number | null;
}

const QUESTION_TYPE_LABELS: Record<string, string> = {
  MCQ_SINGLE: 'Phần I · Trắc nghiệm 4 lựa chọn',
  TRUE_FALSE_GROUP: 'Phần II · Đúng / Sai',
  SHORT_ANSWER: 'Phần III · Trả lời ngắn',
  ESSAY: 'Phần IV · Tự luận',
};

const BLOOM_LABELS: Record<string, string> = {
  REMEMBER: 'Nhận biết (NB)',
  UNDERSTAND: 'Thông hiểu (TH)',
  APPLY: 'Vận dụng (VD)',
  HIGH_APPLY: 'Vận dụng cao (VDC)',
};

const BLOOM_ORDER = ['REMEMBER', 'UNDERSTAND', 'APPLY', 'HIGH_APPLY'];
const TYPE_ORDER = ['MCQ_SINGLE', 'TRUE_FALSE_GROUP', 'SHORT_ANSWER', 'ESSAY'];

function safeFiniteNumber(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function normalizeQuestionTypeKey(raw?: string | null): string {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'TRUE_FALSE' || upper === 'TRUE_FALSE_GROUP') return 'TRUE_FALSE_GROUP';
  if (upper === 'SHORT_ANSWER' || upper === 'SHORT') return 'SHORT_ANSWER';
  if (upper === 'ESSAY') return 'ESSAY';
  return 'MCQ_SINGLE';
}

function normalizeBloomKey(raw?: string | null): string | null {
  const upper = String(raw || '').trim().toUpperCase();
  if (!upper) return null;
  if (upper === 'REMEMBER' || upper === 'NB' || upper === 'NHAN_BIET') return 'REMEMBER';
  if (upper === 'UNDERSTAND' || upper === 'TH' || upper === 'THONG_HIEU') return 'UNDERSTAND';
  if (upper === 'APPLY' || upper === 'VD' || upper === 'VAN_DUNG') return 'APPLY';
  if (upper === 'HIGH_APPLY' || upper === 'APPLY_HIGH' || upper === 'VDC' || upper === 'VAN_DUNG_CAO') {
    return 'HIGH_APPLY';
  }
  return upper;
}

interface BucketAcc {
  key: string;
  label: string;
  correct: number;
  total: number;
  timeSumMs: number;
  timedCount: number;
}

function finalizeBuckets(
  map: Map<string, BucketAcc>,
  preferredOrder?: string[]
): DiagnosticBreakdownItem[] {
  const rows: DiagnosticBreakdownItem[] = Array.from(map.values()).map((acc) => {
    const accuracyPct =
      acc.total > 0 ? Math.round((acc.correct / acc.total) * 1000) / 10 : 0;
    const avgTimeMs =
      acc.timedCount > 0 ? Math.round(acc.timeSumMs / acc.timedCount) : 0;
    return {
      key: acc.key,
      label: acc.label,
      correct: acc.correct,
      total: acc.total,
      accuracy_pct: Math.min(100, Math.max(0, Number.isFinite(accuracyPct) ? accuracyPct : 0)),
      avg_time_ms: Number.isFinite(avgTimeMs) ? avgTimeMs : 0,
    };
  });

  if (preferredOrder && preferredOrder.length > 0) {
    rows.sort((a, b) => {
      const ia = preferredOrder.indexOf(a.key);
      const ib = preferredOrder.indexOf(b.key);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.label.localeCompare(b.label, 'vi');
    });
  } else {
    rows.sort((a, b) => a.accuracy_pct - b.accuracy_pct || b.total - a.total);
  }
  return rows;
}

/**
 * Pure, offline-capable local computation of Post-Exam Diagnostic Gap Report.
 * Guarantees finite numbers (zero NaN) across topic, 4 GDPT question types, Bloom level, and avg time.
 */
export function computeLocalDiagnosticReport(
  items: LocalDiagnosticQuestionInput[],
  timingsMs?: Record<string, number>,
  totalDurationMs?: number
): DiagnosticGapReport {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) {
    return {
      topic_breakdown: [],
      question_type_breakdown: [],
      bloom_breakdown: [],
      avg_time_ms: 0,
      total_time_ms: safeFiniteNumber(totalDurationMs),
      weak_topics: [],
      wrong_question_ids: [],
      wrong_question_indices: [],
    };
  }

  const topicMap = new Map<string, BucketAcc>();
  const typeMap = new Map<string, BucketAcc>();
  const bloomMap = new Map<string, BucketAcc>();

  const wrongIds: string[] = [];
  const wrongIndices: number[] = [];
  let sumQuestionTimeMs = 0;

  const pushBucket = (
    map: Map<string, BucketAcc>,
    key: string,
    label: string,
    isCorrect: boolean,
    qTimeMs: number
  ) => {
    const cur = map.get(key) || {
      key,
      label,
      correct: 0,
      total: 0,
      timeSumMs: 0,
      timedCount: 0,
    };
    cur.total += 1;
    if (isCorrect) cur.correct += 1;
    if (qTimeMs > 0) {
      cur.timeSumMs += qTimeMs;
      cur.timedCount += 1;
    }
    map.set(key, cur);
  };

  list.forEach((item, idx) => {
    const qId = String(item.question_id || '');
    const qIdx = typeof item.question_index === 'number' ? item.question_index : idx;
    const isCorrect = Boolean(item.is_correct);
    const rawTime =
      item.time_spent_ms !== undefined && item.time_spent_ms !== null
        ? safeFiniteNumber(item.time_spent_ms)
        : qId && timingsMs && timingsMs[qId] !== undefined
        ? safeFiniteNumber(timingsMs[qId])
        : 0;
    sumQuestionTimeMs += rawTime;

    if (!isCorrect) {
      if (qId) wrongIds.push(qId);
      wrongIndices.push(qIdx);
    }

    const topicLabel = String(item.topic_tag || '').trim() || 'Kiến thức chung';
    pushBucket(topicMap, topicLabel.toLowerCase(), topicLabel, isCorrect, rawTime);

    const qtKey = normalizeQuestionTypeKey(item.question_type);
    pushBucket(
      typeMap,
      qtKey,
      QUESTION_TYPE_LABELS[qtKey] || qtKey,
      isCorrect,
      rawTime
    );

    const bloomKey = normalizeBloomKey(item.cognitive_level);
    if (bloomKey) {
      pushBucket(
        bloomMap,
        bloomKey,
        BLOOM_LABELS[bloomKey] || bloomKey,
        isCorrect,
        rawTime
      );
    }
  });

  const resolvedTotalTimeMs =
    sumQuestionTimeMs > 0 ? sumQuestionTimeMs : safeFiniteNumber(totalDurationMs);
  const avgTimeMs =
    list.length > 0 && resolvedTotalTimeMs > 0
      ? Math.round(resolvedTotalTimeMs / list.length)
      : 0;

  const topicBreakdown = finalizeBuckets(topicMap);
  const questionTypeBreakdown = finalizeBuckets(typeMap, TYPE_ORDER);
  const bloomBreakdown = finalizeBuckets(bloomMap, BLOOM_ORDER);

  const weakTopics = topicBreakdown
    .filter((t) => t.accuracy_pct < 60 && t.total > 0)
    .map((t) => t.label);

  return {
    topic_breakdown: topicBreakdown,
    question_type_breakdown: questionTypeBreakdown,
    bloom_breakdown: bloomBreakdown,
    avg_time_ms: Number.isFinite(avgTimeMs) ? avgTimeMs : 0,
    total_time_ms: Number.isFinite(resolvedTotalTimeMs) ? resolvedTotalTimeMs : 0,
    weak_topics: weakTopics,
    wrong_question_ids: wrongIds,
    wrong_question_indices: wrongIndices,
  };
}

/**
 * Formats milliseconds into friendly Vietnamese study timing (zero technical 'ms' suffix).
 */
export function formatAvgTimePerQuestion(ms?: number | null): string {
  const safe = safeFiniteNumber(ms);
  if (safe <= 0) return 'Chưa có dữ liệu';
  const totalSec = Math.max(1, Math.round(safe / 1000));
  if (totalSec < 60) return `${totalSec} giây / câu`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return secs > 0 ? `${mins} phút ${secs} giây / câu` : `${mins} phút / câu`;
}

/**
 * Friendly Vietnamese label for proctoring violation types.
 */
export function formatProctorEventLabel(eventType: string): string {
  switch (String(eventType || '').toLowerCase()) {
    case 'visibility_hidden':
    case 'tab_switch':
      return 'Chuyển tab / Ẩn trình duyệt';
    case 'window_blur':
    case 'blur':
      return 'Rời cửa sổ làm bài';
    case 'copy_attempt':
    case 'copy':
      return 'Cố sao chép đề thi';
    case 'fullscreen_exit':
      return 'Thoát toàn màn hình';
    case 'devtools':
      return 'Mở công cụ kiểm tra';
    default:
      return 'Cảnh báo giám sát';
  }
}
