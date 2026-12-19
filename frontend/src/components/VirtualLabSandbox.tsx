import { useMemo, useState } from 'react';
import { Maximize2, Minimize2, RotateCw, FlaskConical, Sparkles, ShieldCheck, Zap } from 'lucide-react';

interface VirtualLabSandboxProps {
  html: string;
  title?: string | null;
  source?: 'ai' | 'template_fallback' | 'library_reuse' | 'verified' | string | null;
  loading?: boolean;
}

/**
 * Strip external script src URLs and dangerous base/meta redirects while keeping
 * inline Canvas/SVG simulation scripts working cleanly inside the sandboxed iframe.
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
          ? 'fixed inset-4 z-[80] flex flex-col overflow-hidden rounded-2xl border border-zinc-300 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900'
          : 'overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
      }
    >
      <div className="print-only rounded-xl border border-dashed border-zinc-400 p-4 text-xs text-zinc-700">
        <strong>Thí nghiệm tương tác:</strong> {title || 'Phòng thí nghiệm ảo MetaLearn AI'} — Vui lòng mở phiên bản trực tuyến để thao tác mô phỏng trực tiếp.
      </div>
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/80">
        <div className="flex min-w-0 items-center gap-2">
          <FlaskConical className="h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
          <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {title || 'Thí nghiệm ảo tương tác'}
          </span>
          {source && (
            <span className={isReuse || isVerified ? 'badge-success' : isAi ? 'badge-accent' : 'badge-neutral'}>
              {isReuse ? (
                <Zap className="h-3 w-3" />
              ) : isAi ? (
                <Sparkles className="h-3 w-3" />
              ) : (
                <ShieldCheck className="h-3 w-3" />
              )}
              {isReuse
                ? 'Thư viện (0 Token)'
                : isVerified
                ? 'Verified Lab'
                : isAi
                ? 'AI Generated'
                : 'Template Lab'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <span className="hidden rounded border border-zinc-200 px-2 py-0.5 font-mono text-[10px] text-zinc-500 sm:inline-flex dark:border-zinc-700 dark:text-zinc-400">
            sandboxed
          </span>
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
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white/90 text-sm text-zinc-600 dark:bg-zinc-950/90 dark:text-zinc-300">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-zinc-300 border-t-accent-600" />
            <span>Đang khởi tạo mô phỏng tương tác...</span>
          </div>
        )}
        <iframe
          key={reloadKey}
          title={title || 'Phòng thí nghiệm ảo MetaLearn AI'}
          sandbox="allow-scripts"
          srcDoc={sanitizedHtml}
          className="h-full w-full border-0 bg-white"
          referrerPolicy="no-referrer"
        />
      </div>
    </div>
  );
}
