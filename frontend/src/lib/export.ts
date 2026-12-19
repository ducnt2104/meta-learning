import * as XLSX from 'xlsx';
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

export function exportAnalyticsToXlsx(analytics: ExamAnalytics, filenameBase = 'ket-qua-thi'): void {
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
  const wsLb = XLSX.utils.json_to_sheet(lbRows);
  XLSX.utils.book_append_sheet(wb, wsLb, 'Bang diem');

  const summaryRows = [
    { 'Chỉ số': 'Tổng bài nộp', 'Giá trị': analytics.total_submissions },
    { 'Chỉ số': 'Điểm trung bình', 'Giá trị': analytics.mean },
    { 'Chỉ số': 'Trung vị', 'Giá trị': analytics.median },
    { 'Chỉ số': 'Cao nhất', 'Giá trị': analytics.max },
    { 'Chỉ số': 'Thấp nhất', 'Giá trị': analytics.min },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Tong quan');

  const itemRows = analytics.item_analysis.map((item, idx) => ({
    Câu: idx + 1,
    'Nội dung': sanitizeSpreadsheetCell(item.content),
    'Số đúng': item.correct_count,
    'Tổng làm': item.attempt_count,
    'Tỉ lệ đúng (%)': Math.round(item.correct_rate * 1000) / 10,
    'Phương án sai phổ biến':
      item.most_common_wrong_index !== null ? String.fromCharCode(65 + item.most_common_wrong_index) : '—',
  }));
  const wsItems = XLSX.utils.json_to_sheet(itemRows);
  XLSX.utils.book_append_sheet(wb, wsItems, 'Phan tich cau hoi');

  XLSX.writeFile(wb, `${filenameBase}.xlsx`);
}

export async function readSpreadsheetAsCsv(file: File): Promise<string> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    return file.text();
  }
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
