import { useMemo, useState } from 'react';
import {
  BookOpen,
  FlaskConical,
  Maximize2,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  LabQuickQuizCard,
  sanitizeLabSlug,
  type QuickQuizQuestion,
} from '@/components/labs/LabQuickQuizCard';

interface VirtualLabSandboxProps {
  html: string;
  title?: string | null;
  source?: 'ai' | 'template_fallback' | 'library_reuse' | 'verified' | string | null;
  loading?: boolean;
  labId?: string;
  subject?: string;
  showQuickQuiz?: boolean;
}

type ViewportPreset = 'compact' | 'standard' | 'tall';

const VIEWPORT_HEIGHTS: Record<ViewportPreset, { label: string; cls: string }> = {
  compact: { label: 'Gọn', cls: 'h-[340px]' },
  standard: { label: 'Chuẩn', cls: 'h-[440px]' },
  tall: { label: 'Rộng', cls: 'h-[580px]' },
};

/**
 * Strips external script URLs and unsafe redirects while keeping
 * inline Canvas/SVG simulation scripts working cleanly.
 */
function sanitizeLabHtml(raw: string): string {
  if (!raw) return '';
  let clean = raw
    .replace(/<script\b[^>]*\bsrc\s*=\s*["'][^"']*["'][^>]*>\s*<\/script>/gi, '')
    .replace(/<script\b[^>]*\bsrc\s*=\s*[^\s>]+[^>]*>\s*<\/script>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '')
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '');

  const hasHtmlShell = /<html\b/i.test(clean);
  if (!hasHtmlShell) {
    clean = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
  html, body { margin: 0; padding: 12px; font-family: system-ui, -apple-system, sans-serif; background: #ffffff; color: #18181b; box-sizing: border-box; }
  *, *::before, *::after { box-sizing: border-box; }
  canvas, svg { max-width: 100%; height: auto; }
</style>
</head>
<body>${clean}</body>
</html>`;
  }
  return clean;
}

function buildSandboxQuiz(labTitle: string): QuickQuizQuestion[] {
  const safeTitle = labTitle.trim() || 'Mô phỏng tương tác HTML5';
  return [
    {
      id: 'sandbox-q1',
      question: `Khi khảo sát "${safeTitle}", nguyên tắc thực nghiệm khoa học nào giúp xác định đúng vai trò của một tham số?`,
      options: [
        'Thay đổi đồng thời tất cả các thanh trượt cùng lúc',
        'Giữ cố định các yếu tố còn lại và chỉ thay đổi từng biến độc lập để quan sát biến phụ thuộc',
        'Chỉ quan sát trạng thái tĩnh mà không đổi giá trị đầu vào',
        'Bỏ qua các giá trị biên (cực tiểu, cực đại)',
      ],
      answerIndex: 1,
      explanation: 'Phương pháp kiểm soát biến (giữ nguyên các yếu tố khác khi thay đổi 1 biến độc lập) giúp cô lập chính xác mối quan hệ nhân – quả.',
    },
    {
      id: 'sandbox-q2',
      question: 'Sau khi quan sát hiện tượng trên mô phỏng số, bước tiếp theo nào giúp củng cố kiến thức vững chắc nhất?',
      options: [
        'Đối chiếu số liệu đo được từ mô phỏng với công thức lí thuyết và kiểm tra ở ít nhất 2 kịch bản khác nhau',
        'Đóng ngay cửa sổ mà không ghi nhận quy luật biến thiên',
        'Chỉ ghi nhớ màu sắc hiển thị mà bỏ qua đại lượng vật lí/toán học',
        'Không cần kiểm tra trường hợp đặc biệt hoặc giá trị mặc định',
      ],
      answerIndex: 0,
      explanation: 'So sánh trực tiếp kết quả thực nghiệm số với công thức lí thuyết trên nhiều cấu hình tham số giúp kiểm chứng và hiểu sâu bản chất.',
    },
  ];
}

export function VirtualLabSandbox({
  html,
  title,
  source,
  loading = false,
  labId,
  subject = 'khoa_hoc',
  showQuickQuiz = true,
}: VirtualLabSandboxProps) {
  const [reloadKey, setReloadKey] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [viewportPreset, setViewportPreset] = useState<ViewportPreset>('standard');

  const sanitizedHtml = useMemo(() => sanitizeLabHtml(html), [html]);
  const isAi = source === 'ai';
  const isReuse = source === 'library_reuse';
  const isVerified = source === 'verified';

  const telemetry = useMemo(() => {
    const hasCanvas = /<canvas\b/i.test(sanitizedHtml);
    const hasSvg = /<svg\b/i.test(sanitizedHtml);
    const hasControls = /<(input|select|button)\b/i.test(sanitizedHtml);
    const sizeKb = Math.max(0.1, Number((sanitizedHtml.length / 1024).toFixed(1)));
    return { hasCanvas, hasSvg, hasControls, sizeKb };
  }, [sanitizedHtml]);

  const resolvedLabId = useMemo(
    () =>
      sanitizeLabSlug(
        labId || (title ? `sandbox-${title}` : 'virtual-lab-sandbox'),
        'virtual-lab-sandbox',
      ),
    [labId, title],
  );

  const quizQuestions = useMemo(
    () => buildSandboxQuiz(title || 'Mô phỏng tương tác'),
    [title],
  );

  const handleReset = () => {
    setExpanded(false);
    setViewportPreset('standard');
    setReloadKey((k) => k + 1);
  };

  return (
    <div className="space-y-4">
      <div
        className={
          expanded
            ? 'fixed inset-4 z-[80] flex flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-2xl'
            : 'overflow-hidden rounded-xl border border-line bg-surface'
        }
      >
        <div className="print-only rounded-xl border border-dashed border-line-strong p-4 text-xs text-ink-secondary">
          <strong>Mô phỏng tương tác:</strong> {title || 'Phòng thí nghiệm số MetaLearn AI'} — Mở trên phiên bản trực tuyến để thao tác trực tiếp.
        </div>
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-muted/70 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <FlaskConical className="h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
            <span className="truncate text-sm font-medium text-ink">
              {title || 'Mô phỏng tương tác'}
            </span>
            {source && (
              <span className={isReuse || isVerified ? 'badge-success' : isAi ? 'badge-accent' : 'badge-neutral'}>
                {isReuse ? (
                  <BookOpen className="h-3 w-3" />
                ) : isAi ? (
                  <Sparkles className="h-3 w-3" />
                ) : (
                  <ShieldCheck className="h-3 w-3" />
                )}
                {isReuse
                  ? 'Từ Thư viện'
                  : isVerified
                  ? 'Đã xác thực'
                  : isAi
                  ? 'Mô phỏng AI'
                  : 'Mô phỏng chuẩn'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {!expanded && (
              <div className="mr-1 flex rounded-lg border border-line bg-surface p-0.5 text-[11px]">
                {(Object.keys(VIEWPORT_HEIGHTS) as ViewportPreset[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setViewportPreset(key)}
                    className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                      viewportPreset === key
                        ? 'bg-accent-600 text-white'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {VIEWPORT_HEIGHTS[key].label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={handleReset}
              className="btn-ghost inline-flex items-center gap-1 px-2 py-1.5 text-xs"
              title="Đặt lại & tải lại mô phỏng"
              aria-label="Đặt lại mô phỏng"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Đặt lại</span>
            </button>
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="btn-ghost px-2 py-1.5"
              title={expanded ? 'Thu nhỏ' : 'Phóng to toàn màn hình'}
              aria-label={expanded ? 'Thu nhỏ' : 'Phóng to toàn màn hình'}
            >
              {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div
          className={`no-print relative w-full bg-white ${
            expanded ? 'flex-1' : VIEWPORT_HEIGHTS[viewportPreset].cls
          }`}
        >
          {loading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-surface/90 text-sm text-ink-secondary">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-line-strong border-t-accent-600" />
              <span>Đang khởi tạo mô phỏng tương tác...</span>
            </div>
          )}
          <iframe
            key={reloadKey}
            title={title || 'Mô phỏng tương tác MetaLearn AI'}
            sandbox="allow-scripts"
            srcDoc={sanitizedHtml}
            className="h-full w-full border-0 bg-white"
            referrerPolicy="no-referrer"
          />
        </div>

        {/* Live Sandbox Telemetry & Security Readout */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-muted/40 px-3.5 py-2 text-[11px] text-ink-muted">
          <div className="flex flex-wrap items-center gap-2 font-mono">
            <span className="inline-flex items-center gap-1 text-status-success">
              <ShieldCheck className="h-3.5 w-3.5" /> Sandbox cô lập
            </span>
            <span>· {telemetry.hasCanvas ? 'Canvas 2D' : telemetry.hasSvg ? 'SVG Vector' : 'HTML5 DOM'}</span>
            {telemetry.hasControls && <span>· Có điều khiển tham số</span>}
            <span>· {telemetry.sizeKb} KB</span>
          </div>
          <span>Nhấn Đặt lại để khôi phục trạng thái ban đầu của thí nghiệm</span>
        </div>
      </div>

      {showQuickQuiz && !expanded && !loading && sanitizedHtml.length > 0 && (
        <LabQuickQuizCard
          labId={resolvedLabId}
          subject={subject}
          title="Kiểm tra nhanh nhận thức thí nghiệm (+30 MLC · +40 EXP)"
          questions={quizQuestions}
        />
      )}
    </div>
  );
}
