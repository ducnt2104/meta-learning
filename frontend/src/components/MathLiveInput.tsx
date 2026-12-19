import { useEffect, useRef, useState } from 'react';
import { Sigma } from 'lucide-react';

interface MathLiveInputProps {
  value: string;
  onChange: (latex: string) => void;
  placeholder?: string;
  compact?: boolean;
}

/**
 * Lazy-loaded MathLive visual math editor (`<math-field>`).
 * Dynamically imports `mathlive` only when the user opens the visual editor,
 * keeping the main exam bundle lightweight.
 */
export function MathLiveInput({ value, onChange, placeholder = 'Nhập công thức toán...', compact = false }: MathLiveInputProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mfRef = useRef<HTMLElement & { value?: string } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await import('mathlive');
        if (!active || !hostRef.current) return;
        const el = document.createElement('math-field') as HTMLElement & { value?: string };
        el.value = value || '';
        el.setAttribute('aria-label', placeholder);
        el.style.width = '100%';
        el.style.minHeight = compact ? '40px' : '56px';
        el.style.padding = '8px 12px';
        el.style.borderRadius = '8px';
        el.style.border = '1px solid rgb(212 212 216)';
        el.style.fontSize = compact ? '14px' : '16px';
        el.style.background = 'var(--ml-bg, transparent)';

        el.addEventListener('input', () => {
          onChange(el.value || '');
        });

        hostRef.current.innerHTML = '';
        hostRef.current.appendChild(el);
        mfRef.current = el;
        setLoaded(true);
      } catch {
        if (active) setLoadFailed(true);
      }
    })();

    return () => {
      active = false;
      mfRef.current = null;
    };
    // Mount once lazily
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mfRef.current && mfRef.current.value !== value) {
      mfRef.current.value = value || '';
    }
  }, [value]);

  if (loadFailed) {
    return (
      <input
        className="input font-mono text-xs"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
        <Sigma className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
        <span>{loaded ? 'Trình soạn công thức MathLive (hỗ trợ bàn phím ảo)' : 'Đang nạp MathLive...'}</span>
      </div>
      <div
        ref={hostRef}
        className="rounded-lg bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100"
      />
    </div>
  );
}
export default MathLiveInput;
