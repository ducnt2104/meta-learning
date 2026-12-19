import { useEffect, useId, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';

interface MermaidBlockProps {
  chart: string;
  className?: string;
}

export function MermaidBlock({ chart, className = '' }: MermaidBlockProps) {
  const { isDark } = useTheme();
  const rawId = useId();
  const elementId = `mmd_${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!chart?.trim()) return;

    (async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: isDark ? 'dark' : 'default',
          fontFamily: 'Inter, system-ui, sans-serif',
        });
        const uniqueId = `${elementId}_${Date.now()}`;
        const { svg: rendered } = await mermaid.render(uniqueId, chart.trim());
        if (active) {
          setSvg(rendered);
          setError(null);
        }
      } catch {
        if (active) {
          setError('Không thể kết xuất sơ đồ Mermaid từ dữ liệu hiện tại.');
          setSvg('');
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [chart, isDark, elementId]);

  if (error) {
    return (
      <div className={`rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30 ${className}`}>
        <div className="mb-2 flex items-center gap-2 text-xs font-medium text-amber-800 dark:text-amber-300">
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
        <pre className="overflow-x-auto rounded-lg bg-white p-3 font-mono text-xs text-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
          {chart}
        </pre>
      </div>
    );
  }

  if (!svg) {
    return (
      <div className={`flex h-32 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50 ${className}`}>
        Đang dựng sơ đồ minh họa...
      </div>
    );
  }

  return (
    <div
      className={`mermaid-wrap overflow-x-auto rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950 [&_svg]:mx-auto [&_svg]:max-w-full ${className}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
