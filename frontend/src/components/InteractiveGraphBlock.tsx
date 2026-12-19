import { useEffect, useId, useRef, useState } from 'react';
import { Sliders } from 'lucide-react';
import type { InteractiveGraphSpec } from '@/types/v2';

interface InteractiveGraphBlockProps {
  spec: InteractiveGraphSpec;
  className?: string;
}

/**
 * Safe expression evaluator for mathematical functions f(x, params...)
 * WITHOUT using arbitrary eval or window access.
 */
function compileMathFn(expr: string, paramNames: string[]): ((x: number, params: Record<string, number>) => number) | null {
  const cleaned = expr
    .trim()
    .replace(/\^/g, '**')
    .replace(/(\d)(x)/gi, '$1*$2')
    .replace(/\bpi\b/gi, 'Math.PI')
    .replace(/\be\b/g, 'Math.E')
    .replace(/\b(sin|cos|tan|abs|sqrt|log|exp|floor|ceil|pow|min|max)\s*\(/gi, 'Math.$1(');

  // Strict allowlist: digits, operators, x, param names, Math.* functions, whitespace, parens, comma, dot
  const stripped = cleaned.replace(/Math\.(PI|E|sin|cos|tan|abs|sqrt|log|exp|floor|ceil|pow|min|max)/g, '');
  let check = stripped;
  for (const name of [...paramNames, 'x']) {
    if (/^[a-zA-Z]\w*$/.test(name)) {
      check = check.replace(new RegExp(`\\b${name}\\b`, 'g'), '');
    }
  }
  if (!/^[0-9+\-*/().,\s]*$/.test(check)) {
    return null;
  }

  try {
    const args = ['x', ...paramNames];
    // eslint-disable-next-line no-new-func
    const fn = new Function(...args, `try { const v = (${cleaned}); return Number.isFinite(v) ? v : NaN; } catch { return NaN; }`);
    return (x, params) => fn(x, ...paramNames.map((n) => params[n] ?? 0)) as number;
  } catch {
    return null;
  }
}

/**
 * Lazy-loaded JSXGraph interactive function plotter with real-time parameter sliders.
 */
export function InteractiveGraphBlock({ spec, className = '' }: InteractiveGraphBlockProps) {
  const rawId = useId();
  const boxId = `jxg_${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const boardRef = useRef<unknown>(null);
  const paramsRef = useRef<Record<string, number>>({});
  const [paramValues, setParamValues] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const p of spec.parameters || []) init[p.name] = p.initial;
    return init;
  });
  const [error, setError] = useState<string | null>(null);

  paramsRef.current = paramValues;

  useEffect(() => {
    let disposed = false;
    (async () => {
      try {
        const JXG = (await import('jsxgraph')).default ?? (await import('jsxgraph'));
        if (disposed) return;

        const fn = compileMathFn(
          spec.expression,
          (spec.parameters || []).map((p) => p.name)
        );
        if (!fn) {
          setError('Biểu thức đồ thị không hợp lệ hoặc chứa ký tự không được hỗ trợ.');
          return;
        }

        const [xMin, xMax] = spec.x_range?.length === 2 ? spec.x_range : [-6, 6];
        const [yMin, yMax] = spec.y_range?.length === 2 ? spec.y_range : [-6, 6];

        const board = JXG.JSXGraph.initBoard(boxId, {
          boundingbox: [xMin, yMax, xMax, yMin],
          axis: true,
          showCopyright: false,
          showNavigation: true,
          pan: { enabled: true },
          zoom: { wheel: true, needShift: false },
          grid: true,
        });
        boardRef.current = board;

        board.create(
          'functiongraph',
          [(x: number) => fn(x, paramsRef.current), xMin - 2, xMax + 2],
          { strokeColor: '#4f46e5', strokeWidth: 2.5 }
        );

        for (const pt of spec.points || []) {
          board.create('point', [pt.x, pt.y], {
            name: pt.label,
            fixed: true,
            size: 3,
            color: '#e11d48',
          });
        }
        setError(null);
      } catch {
        if (!disposed) setError('Không thể khởi tạo thư viện đồ thị tương tác JSXGraph.');
      }
    })();

    return () => {
      disposed = true;
      const b = boardRef.current as { freeBoard?: () => void } | null;
      if (b) {
        import('jsxgraph')
          .then((mod) => {
            const JXG = mod.default ?? mod;
            JXG.JSXGraph.freeBoard(b as never);
          })
          .catch(() => {});
      }
      boardRef.current = null;
    };
  }, [boxId, spec]);

  useEffect(() => {
    const b = boardRef.current as { update?: () => void } | null;
    if (b?.update) b.update();
  }, [paramValues]);

  return (
    <div className={`rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-950 ${className}`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-zinc-800 dark:text-zinc-200">
          {spec.title || `Đồ thị tương tác: y = ${spec.expression}`}
        </span>
        <span className="font-mono text-[11px] text-accent-600 dark:text-accent-400">
          y = {spec.expression}
        </span>
      </div>

      {error ? (
        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {error}
        </p>
      ) : (
        <div
          id={boxId}
          className="mx-auto h-64 w-full rounded-lg border border-zinc-100 bg-white dark:border-zinc-800"
        />
      )}

      {(spec.parameters || []).length > 0 && (
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {spec.parameters.map((p) => (
            <label key={p.name} className="flex items-center gap-2 text-xs">
              <Sliders className="h-3.5 w-3.5 shrink-0 text-accent-600 dark:text-accent-400" />
              <span className="w-16 font-mono font-semibold">
                {p.name} = {(paramValues[p.name] ?? p.initial).toFixed(2).replace(/\.00$/, '')}
              </span>
              <input
                type="range"
                min={p.min}
                max={p.max}
                step={p.step}
                value={paramValues[p.name] ?? p.initial}
                onChange={(e) =>
                  setParamValues((prev) => ({
                    ...prev,
                    [p.name]: Number(e.target.value),
                  }))
                }
                className="flex-1 accent-accent-600"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export default InteractiveGraphBlock;
