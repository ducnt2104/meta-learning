import type {
  ExamMasterKeyRow,
  ExamReadingPassageSummary,
  ExamVariantCode,
  ExamVariantsPreviewResponse,
  ExamVariantsResult,
} from '@/types';

const SECTION_HEADINGS: Record<string, string> = {
  PART_I: 'PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn',
  PART_II: 'PHẦN II. Câu trắc nghiệm đúng sai',
  PART_III: 'PHẦN III. Câu trắc nghiệm trả lời ngắn',
  PART_IV: 'PHẦN IV. Tự luận',
};

const SECTION_ORDER = ['PART_I', 'PART_II', 'PART_III', 'PART_IV'];

/**
 * Strictly escapes HTML special characters to prevent XSS in generated print documents.
 */
export function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface NormalizedVariantsPreview {
  exam_id: string;
  title: string;
  organization: string;
  school_year: string;
  subject: string;
  duration_minutes: number;
  codes: string[];
  variants: ExamVariantCode[];
  master_answer_key_matrix: ExamMasterKeyRow[];
  passages: ExamReadingPassageSummary[];
}

export function normalizeVariantsPreview(
  raw: ExamVariantsPreviewResponse | ExamVariantsResult,
  fallbackMeta?: {
    title?: string;
    organization?: string;
    school_year?: string;
    subject?: string;
    duration_minutes?: number;
    passages?: ExamReadingPassageSummary[];
  }
): NormalizedVariantsPreview {
  const variants = Array.isArray(raw.variants) ? raw.variants : [];
  const codes =
    Array.isArray(raw.codes) && raw.codes.length > 0
      ? raw.codes.map(String)
      : variants.map((v) => String(v.code));
  const rawMatrix = Array.isArray(raw.master_answer_key_matrix)
    ? raw.master_answer_key_matrix
    : [];

  let matrix: ExamMasterKeyRow[] = rawMatrix.map((row, idx) => ({
    question_number:
      typeof row.question_number === 'number' ? row.question_number : idx + 1,
    section: String(row.section || 'PART_I'),
    question_type: String(row.question_type || 'MCQ_SINGLE'),
    answers_by_code:
      row.answers_by_code && typeof row.answers_by_code === 'object'
        ? row.answers_by_code
        : {},
  }));

  if (matrix.length === 0 && variants.length > 0) {
    const maxLen = variants.reduce(
      (max, v) => Math.max(max, Array.isArray(v.answer_key) ? v.answer_key.length : 0),
      0
    );
    matrix = Array.from({ length: maxLen }, (_, qIdx) => {
      const first = variants[0]?.answer_key?.[qIdx];
      const byCode: Record<string, string> = {};
      for (const v of variants) {
        byCode[String(v.code)] = v.answer_key?.[qIdx]?.answer_display || '—';
      }
      return {
        question_number: qIdx + 1,
        section: String(first?.section || 'PART_I'),
        question_type: String(first?.question_type || 'MCQ_SINGLE'),
        answers_by_code: byCode,
      };
    });
  }

  const ext = raw as Partial<ExamVariantsPreviewResponse>;
  return {
    exam_id: String(raw.exam_id || ''),
    title: String(ext.title || fallbackMeta?.title || 'ĐỀ KIỂM TRA'),
    organization: String(ext.organization || fallbackMeta?.organization || ''),
    school_year: String(ext.school_year || fallbackMeta?.school_year || ''),
    subject: String(ext.subject || fallbackMeta?.subject || ''),
    duration_minutes:
      typeof ext.duration_minutes === 'number' && ext.duration_minutes > 0
        ? ext.duration_minutes
        : fallbackMeta?.duration_minutes || 45,
    codes,
    variants,
    master_answer_key_matrix: matrix,
    passages: Array.isArray(ext.passages)
      ? ext.passages
      : Array.isArray(fallbackMeta?.passages)
      ? fallbackMeta.passages
      : [],
  };
}

export interface PrintableVariantsInput {
  title: string;
  organization?: string;
  schoolYear?: string;
  subject?: string;
  durationMinutes?: number;
  codes: string[];
  variants: ExamVariantCode[];
  masterMatrix: ExamMasterKeyRow[];
  passages?: Array<{ id: string; title?: string; content: string }>;
}

/**
 * Generates an ink-saving black-and-white printable HTML document containing all N shuffled exam codes
 * (separated by `@media print` page breaks) followed by a Master Cross-Code Answer Key Matrix.
 * All dynamic strings are strictly escaped via `escapeHtml`.
 */
export function buildPrintableVariantsHtml(input: PrintableVariantsInput): string {
  const safeTitle = escapeHtml(input.title || 'ĐỀ KIỂM TRA');
  const safeOrg = escapeHtml(input.organization || 'TRƯỜNG / ĐƠN VỊ TỔ CHỨC THI');
  const safeYear = escapeHtml(input.schoolYear || '');
  const safeSubject = escapeHtml(input.subject || 'Tổng hợp');
  const durationLabel =
    input.durationMinutes && input.durationMinutes > 0
      ? `${Math.round(input.durationMinutes)} phút (không kể thời gian phát đề)`
      : 'Không giới hạn';

  const passageById = new Map<string, { id: string; title?: string; content: string }>();
  for (const p of input.passages || []) {
    if (p?.id) passageById.set(p.id, p);
  }

  const variantSectionsHtml = input.variants
    .map((variant, vIdx) => {
      const safeCode = escapeHtml(variant.code);
      const questions = Array.isArray(variant.questions) ? variant.questions : [];
      const seenSections = new Set<string>();
      const orderedSecKeys = [
        ...SECTION_ORDER.filter((sec) =>
          questions.some((q) => String(q.section || 'PART_I') === sec)
        ),
        ...Array.from(
          new Set(
            questions
              .map((q) => String(q.section || 'PART_I'))
              .filter((sec) => !SECTION_ORDER.includes(sec))
          )
        ),
      ];

      let runningNumber = 0;
      const bodyParts = orderedSecKeys
        .map((sec) => {
          if (seenSections.has(sec)) return '';
          seenSections.add(sec);
          const secQuestions = questions.filter((q) => String(q.section || 'PART_I') === sec);
          if (secQuestions.length === 0) return '';

          const renderedPassages = new Set<string>();
          const qHtml = secQuestions
            .map((q) => {
              runningNumber += 1;
              const qt = String(q.question_type || 'MCQ_SINGLE');
              let passageBlock = '';
              if (q.passage_id && !renderedPassages.has(q.passage_id)) {
                renderedPassages.add(q.passage_id);
                const p = passageById.get(q.passage_id);
                if (p) {
                  passageBlock = `<div class="passage-box">${
                    p.title ? `<div class="passage-title">${escapeHtml(p.title)}</div>` : ''
                  }<div class="passage-content">${escapeHtml(p.content).replace(/\n/g, '<br/>')}</div></div>`;
                }
              }

              let bodyOptions = '';
              if (qt === 'MCQ_SINGLE' && Array.isArray(q.options) && q.options.length > 0) {
                const cols = q.options.every((opt) => String(opt || '').length <= 28)
                  ? 'options-grid-4'
                  : 'options-grid-2';
                bodyOptions = `<div class="${cols}">${q.options
                  .map(
                    (opt, oi) =>
                      `<div class="opt-item"><strong>${String.fromCharCode(65 + oi)}.</strong> ${escapeHtml(
                        opt
                      )}</div>`
                  )
                  .join('')}</div>`;
              } else if (
                qt === 'TRUE_FALSE_GROUP' &&
                Array.isArray(q.true_false_items) &&
                q.true_false_items.length > 0
              ) {
                bodyOptions = `<div class="tf-list">${q.true_false_items
                  .map(
                    (stmt, si) =>
                      `<div class="tf-item"><strong>${String.fromCharCode(97 + si)})</strong> ${escapeHtml(
                        stmt.content
                      )}</div>`
                  )
                  .join('')}</div>`;
              } else if (qt === 'SHORT_ANSWER') {
                bodyOptions = `<div class="answer-line">Trả lời: ........................................................................</div>`;
              } else if (qt === 'ESSAY') {
                bodyOptions = `<div class="essay-lines"><div></div><div></div><div></div></div>`;
              }

              return `${passageBlock}<div class="q-item"><div class="q-stem"><strong>Câu ${runningNumber}.</strong> ${escapeHtml(
                q.content || ''
              ).replace(/\n/g, '<br/>')}</div>${bodyOptions}</div>`;
            })
            .join('');

          return `<div class="section-block"><h3 class="section-title">${escapeHtml(
            SECTION_HEADINGS[sec] || sec
          )}</h3>${qHtml}</div>`;
        })
        .join('');

      return `
        <section class="exam-sheet ${vIdx > 0 ? 'page-break' : ''}">
          <header class="exam-header">
            <div class="hdr-left">
              <div class="org-name">${safeOrg}</div>
              <div class="sub-line">ĐỀ CHÍNH THỨC${safeYear ? ` · NĂM HỌC ${safeYear}` : ''}</div>
              <div class="code-box">MÃ ĐỀ: ${safeCode}</div>
            </div>
            <div class="hdr-right">
              <div class="exam-title">${safeTitle}</div>
              <div class="exam-meta">Môn: <strong>${safeSubject}</strong></div>
              <div class="exam-meta">Thời gian làm bài: ${escapeHtml(durationLabel)}</div>
            </div>
          </header>
          <div class="student-info">
            <span>Họ và tên thí sinh: ................................................................</span>
            <span>Số báo danh: ........................</span>
          </div>
          ${bodyParts}
          <div class="end-mark">--- HẾT (MÃ ĐỀ ${safeCode}) ---</div>
        </section>`;
    })
    .join('\n');

  const safeCodes = input.codes.map((c) => escapeHtml(c));
  const masterRowsHtml = input.masterMatrix
    .map((row) => {
      const cells = input.codes
        .map((c) => `<td>${escapeHtml(row.answers_by_code?.[c] || '—')}</td>`)
        .join('');
      return `<tr><td class="num-col">${row.question_number}</td>${cells}</tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle} — Bộ ${input.codes.length} Mã Đề In Giấy</title>
  <style>
    @page { size: A4; margin: 14mm 15mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Times New Roman", Georgia, serif;
      font-size: 12pt;
      line-height: 1.45;
      color: #000000;
      background: #ffffff;
      margin: 0;
      padding: 16px;
    }
    .print-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 14px;
      margin-bottom: 18px;
      border: 1px solid #000;
      background: #fff;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 13px;
    }
    .print-btn {
      border: 1.5px solid #000;
      background: #000;
      color: #fff;
      padding: 6px 14px;
      font-weight: 600;
      cursor: pointer;
    }
    .page-break {
      page-break-before: always;
      break-before: page;
    }
    .exam-sheet {
      max-width: 190mm;
      margin: 0 auto 24px auto;
    }
    .exam-header {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      border-bottom: 1.5px solid #000;
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .hdr-left, .hdr-right {
      width: 50%;
      text-align: center;
    }
    .org-name, .exam-title {
      font-weight: bold;
      text-transform: uppercase;
      font-size: 12.5pt;
    }
    .sub-line, .exam-meta {
      font-size: 11pt;
      margin-top: 2px;
    }
    .code-box {
      display: inline-block;
      margin-top: 6px;
      padding: 2px 10px;
      border: 1.5px solid #000;
      font-weight: bold;
      font-size: 11.5pt;
    }
    .student-info {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 11.5pt;
      margin-bottom: 12px;
    }
    .section-title {
      font-size: 12pt;
      font-weight: bold;
      margin: 12px 0 6px 0;
      text-transform: uppercase;
    }
    .passage-box {
      border: 1px solid #000;
      padding: 8px 10px;
      margin: 8px 0 10px 0;
      page-break-inside: avoid;
    }
    .passage-title {
      font-weight: bold;
      margin-bottom: 4px;
    }
    .q-item {
      margin-bottom: 9px;
      page-break-inside: avoid;
    }
    .q-stem {
      margin-bottom: 4px;
    }
    .options-grid-4 {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 4px 10px;
      padding-left: 14px;
    }
    .options-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 4px 14px;
      padding-left: 14px;
    }
    .tf-list {
      padding-left: 16px;
    }
    .tf-item {
      margin: 2px 0;
    }
    .answer-line {
      padding-left: 14px;
      margin-top: 4px;
      font-style: italic;
    }
    .essay-lines div {
      border-bottom: 1px dotted #000;
      height: 22px;
      margin: 4px 0;
    }
    .end-mark {
      text-align: center;
      font-weight: bold;
      margin-top: 16px;
      font-size: 11pt;
    }
    .answer-key-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 10px;
      font-size: 11pt;
    }
    .answer-key-table th,
    .answer-key-table td {
      border: 1px solid #000;
      padding: 5px 6px;
      text-align: center;
    }
    .answer-key-table th {
      font-weight: bold;
      background: #fff;
    }
    .num-col {
      font-weight: bold;
      width: 56px;
    }
    @media print {
      body { padding: 0; }
      .print-toolbar { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <span><strong>${safeTitle}</strong> — Bộ ${input.codes.length} mã đề đen-trắng tiết kiệm mực + Bảng đáp án tổng hợp</span>
    <button type="button" class="print-btn" onclick="window.print()">In / Lưu PDF</button>
  </div>
  ${variantSectionsHtml}
  <section class="exam-sheet page-break">
    <h2 style="text-align:center; text-transform:uppercase; font-size:14pt; margin:0 0 4px 0;">
      BẢNG ĐÁP ÁN TỔNG HỢP (${input.codes.length} MÃ ĐỀ)
    </h2>
    <p style="text-align:center; margin:0 0 10px 0; font-size:11.5pt;">
      ${safeTitle}${safeSubject ? ` · Môn: ${safeSubject}` : ''}
    </p>
    <table class="answer-key-table">
      <thead>
        <tr>
          <th class="num-col">Câu</th>
          ${safeCodes.map((c) => `<th>Mã ${c}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
        ${masterRowsHtml}
      </tbody>
    </table>
  </section>
</body>
</html>`;
}
