import { useMemo, useState } from 'react';
import { Maximize2, Minimize2, RotateCw, FlaskConical, Sparkles, ShieldCheck, BookOpen } from 'lucide-react';

interface VirtualLabSandboxProps {
  html: string;
  title?: string | null;
  source?: 'ai' | 'template_fallback' | 'library_reuse' | 'verified' | string | null;
  loading?: boolean;
}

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

export function VirtualLabSandbox({ html, title, source, loading = false }: VirtualLabSandboxProps) {
  const [reloadKey, setReloadKey] = useState(0);
  const [expanded, setExpanded] = useState(false);

  const sanitizedHtml = useMemo(() => sanitizeLabHtml(html), [html]);
  const isAi = source === 'ai';
  const isReuse = source === 'library_reuse';
  const isVerified = source === 'verified';

  return (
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

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="btn-ghost px-2 py-1.5"
            title="Tải lại mô phỏng"
            aria-label="Tải lại mô phỏng"
          >
            <RotateCw className="h-4 w-4" />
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

      <div className={`no-print relative w-full bg-white ${expanded ? 'flex-1' : 'h-[440px]'}`}>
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
    </div>
  );
}
