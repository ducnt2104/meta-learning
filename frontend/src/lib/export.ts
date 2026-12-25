import type { ExamAnalytics } from '@/types';

/** Neutralize Excel formula injection (=, +, -, @, tab, CR) */
export function sanitizeSpreadsheetCell(value: unknown): string {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvCell(value: unknown): string {
  const safe = sanitizeSpreadsheetCell(value);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export interface ScoreDistributionBucket {
  range: string;
  count: number;
  percentage: number;
}

export interface GradebookStatsSummary {
  totalCount: number;
  average: number;
  median: number;
  max: number;
  min: number;
  passCount: number;
  passRatePct: number;
  excellentCount: number;
  excellentRatePct: number;
  distribution: ScoreDistributionBucket[];
}

const SCORE_BUCKET_SPECS: Array<{
  range: string;
  matches: (score: number) => boolean;
}> = [
  { range: '0–2', matches: (s) => s < 2 },
  { range: '2–4', matches: (s) => s >= 2 && s < 4 },
  { range: '4–5', matches: (s) => s >= 4 && s < 5 },
  { range: '5–6.5', matches: (s) => s >= 5 && s < 6.5 },
  { range: '6.5–8', matches: (s) => s >= 6.5 && s < 8 },
  { range: '8–9', matches: (s) => s >= 8 && s < 9 },
  { range: '9–10', matches: (s) => s >= 9 },
];

function round2(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function round1(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

/**
 * Pure statistics & 7-bin score distribution builder shared by Classroom Gradebook & Exam Analytics Excel exports.
 * Guarantees finite numbers (zero NaN) and `sum(distribution[i].count) === totalCount`.
 */
export function buildGradebookSummaryAndDistribution(
  rawScores: number[]
): GradebookStatsSummary {
  const scores = (Array.isArray(rawScores) ? rawScores : [])
    .filter((n) => typeof n === 'number' && Number.isFinite(n))
    .sort((a, b) => a - b);

  const totalCount = scores.length;
  if (totalCount === 0) {
    return {
      totalCount: 0,
      average: 0,
      median: 0,
      max: 0,
      min: 0,
      passCount: 0,
      passRatePct: 0,
      excellentCount: 0,
      excellentRatePct: 0,
      distribution: SCORE_BUCKET_SPECS.map((b) => ({
        range: b.range,
        count: 0,
        percentage: 0,
      })),
    };
  }

  const sum = scores.reduce((acc, s) => acc + s, 0);
  const average = round2(sum / totalCount);
  const mid = Math.floor(totalCount / 2);
  const median = round2(
    totalCount % 2 === 1 ? scores[mid] : (scores[mid - 1] + scores[mid]) / 2
  );
  const min = round2(scores[0]);
  const max = round2(scores[totalCount - 1]);

  let passCount = 0;
  let excellentCount = 0;
  const counts = SCORE_BUCKET_SPECS.map(() => 0);

  for (const s of scores) {
    if (s >= 5.0) passCount += 1;
    if (s >= 8.0) excellentCount += 1;
    const idx = SCORE_BUCKET_SPECS.findIndex((b) => b.matches(s));
    if (idx >= 0) {
      counts[idx] += 1;
    } else {
      counts[counts.length - 1] += 1;
    }
  }

  return {
    totalCount,
    average,
    median,
    max,
    min,
    passCount,
    passRatePct: round1((passCount / totalCount) * 100),
    excellentCount,
    excellentRatePct: round1((excellentCount / totalCount) * 100),
    distribution: SCORE_BUCKET_SPECS.map((b, i) => ({
      range: b.range,
      count: counts[i],
      percentage: round1((counts[i] / totalCount) * 100),
    })),
  };
}

function buildSummarySheetRows(stats: GradebookStatsSummary, extraRows?: Array<{ 'Chỉ số': string; 'Giá trị': string | number }>) {
  return [
    ...(extraRows || []),
    { 'Chỉ số': 'Sĩ số / Tổng bài có điểm', 'Giá trị': stats.totalCount },
    { 'Chỉ số': 'Điểm trung bình', 'Giá trị': stats.average },
    { 'Chỉ số': 'Trung vị', 'Giá trị': stats.median },
    { 'Chỉ số': 'Điểm cao nhất', 'Giá trị': stats.max },
    { 'Chỉ số': 'Điểm thấp nhất', 'Giá trị': stats.min },
    { 'Chỉ số': 'Số lượng Đạt (>= 5.0)', 'Giá trị': stats.passCount },
    { 'Chỉ số': 'Tỷ lệ Đạt (>= 5.0) (%)', 'Giá trị': `${stats.passRatePct}%` },
    { 'Chỉ số': 'Số lượng Giỏi (>= 8.0)', 'Giá trị': stats.excellentCount },
    { 'Chỉ số': 'Tỷ lệ Giỏi (>= 8.0) (%)', 'Giá trị': `${stats.excellentRatePct}%` },
  ];
}

function buildDistributionSheetRows(stats: GradebookStatsSummary) {
  return stats.distribution.map((b) => ({
    'Khoảng điểm': b.range,
    'Số lượng': b.count,
    'Tỷ lệ (%)': `${b.percentage}%`,
  }));
}

export function exportAnalyticsToCsv(analytics: ExamAnalytics, filenameBase = 'ket-qua-thi'): void {
  const header = [
    'Hạng',
    'Họ tên',
    'Lớp',
    'Điểm ưu tiên',
    'Cao nhất',
    'Đầu tiên',
    'Gần nhất',
    'Thời gian (giây)',
    'Số lần chuyển tab',
    'Thời gian nộp',
  ];
  const rows = analytics.leaderboard.map((row) => [
    row.rank,
    row.name,
    row.class_name || '',
    row.score,
    row.highest_score ?? row.score,
    row.first_score ?? row.score,
    row.latest_score ?? row.score,
    row.time_spent_seconds,
    row.tab_switch_count,
    row.submitted_at || '',
  ]);
  const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `${filenameBase}.csv`);
}

/**
 * Multi-sheet production Excel export for Exam Analytics (dynamic `xlsx` import — 0 bytes in index.js).
 * Writes 3 core sheets: `Bảng điểm chi tiết`, `Tổng quan & Thống kê`, `Phổ điểm` (+ `Phân tích câu hỏi`).
 */
export async function exportAnalyticsToXlsx(
  analytics: ExamAnalytics,
  filenameBase = 'ket-qua-thi'
): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const lbRows = analytics.leaderboard.map((row) => ({
    Hạng: row.rank,
    'Họ tên': sanitizeSpreadsheetCell(row.name),
    Lớp: sanitizeSpreadsheetCell(row.class_name || ''),
    'Điểm ưu tiên': row.score,
    'Cao nhất': row.highest_score ?? row.score,
    'Đầu tiên': row.first_score ?? row.score,
    'Gần nhất': row.latest_score ?? row.score,
    'Thời gian (giây)': row.time_spent_seconds,
    'Chuyển tab': row.tab_switch_count,
    'Nộp lúc': sanitizeSpreadsheetCell(row.submitted_at || ''),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(lbRows),
    'Bảng điểm chi tiết'
  );

  const scores = analytics.leaderboard
    .map((r) => r.score)
    .filter((s) => typeof s === 'number' && Number.isFinite(s));
  const stats = buildGradebookSummaryAndDistribution(scores);
  const summaryRows = buildSummarySheetRows(stats, [
    { 'Chỉ số': 'Tổng bài nộp', 'Giá trị': analytics.total_submissions },
  ]);
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(summaryRows),
    'Tổng quan & Thống kê'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(buildDistributionSheetRows(stats)),
    'Phổ điểm'
  );

  if (Array.isArray(analytics.item_analysis) && analytics.item_analysis.length > 0) {
    const itemRows = analytics.item_analysis.map((item, idx) => ({
      Câu: idx + 1,
      'Nội dung': sanitizeSpreadsheetCell(item.content),
      'Số đúng': item.correct_count,
      'Tổng làm': item.attempt_count,
      'Tỉ lệ đúng (%)': Math.round(item.correct_rate * 1000) / 10,
      'Phương án sai phổ biến':
        item.most_common_wrong_index !== null
          ? String.fromCharCode(65 + item.most_common_wrong_index)
          : '—',
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(itemRows),
      'Phân tích câu hỏi'
    );
  }

  XLSX.writeFile(wb, `${filenameBase}.xlsx`);
}

/**
 * Multi-sheet production Excel export for Classroom Gradebook (dynamic `xlsx` import — 0 bytes in index.js).
 * Writes 3 structured sheets: `Bảng điểm chi tiết`, `Tổng quan & Thống kê`, `Phổ điểm`.
 */
export async function exportGradebookToXlsx(params: {
  detailRows: Array<Record<string, string | number>>;
  studentAverageScores: number[];
  totalStudents: number;
  className?: string;
  filenameBase: string;
  xlsxMod?: typeof import('xlsx');
}): Promise<void> {
  const XLSX = params.xlsxMod || (await import('xlsx'));
  const wb = XLSX.utils.book_new();

  const sanitizedDetails = params.detailRows.map((row) => {
    const out: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = typeof v === 'number' ? v : sanitizeSpreadsheetCell(v);
    }
    return out;
  });

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(sanitizedDetails),
    'Bảng điểm chi tiết'
  );

  const stats = buildGradebookSummaryAndDistribution(params.studentAverageScores);
  const summaryRows = buildSummarySheetRows(stats, [
    ...(params.className
      ? [{ 'Chỉ số': 'Lớp học', 'Giá trị': sanitizeSpreadsheetCell(params.className) }]
      : []),
    { 'Chỉ số': 'Tổng sĩ số lớp', 'Giá trị': params.totalStudents },
  ]);
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(summaryRows),
    'Tổng quan & Thống kê'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(buildDistributionSheetRows(stats)),
    'Phổ điểm'
  );

  XLSX.writeFile(wb, `${params.filenameBase}.xlsx`);
}

export async function readSpreadsheetAsCsv(file: File): Promise<string> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    return file.text();
  }
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return '';
  return XLSX.utils.sheet_to_csv(wb.Sheets[firstSheet]);
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
