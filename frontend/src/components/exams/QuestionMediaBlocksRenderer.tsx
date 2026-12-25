import React, { Suspense, useEffect, useId, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, GitBranch, Maximize2, X } from 'lucide-react';
import type { InteractiveGraphSpec, QuestionMediaBlock } from '@/types/v2';
import { InteractiveMindmap, parseLegacyDiagramToTree } from '@/components/InteractiveMindmap';

const LazyGraph = React.lazy(() => import('@/components/InteractiveGraphBlock'));
const LazyModel3D = React.lazy(() => import('./ExamModel3DViewer'));

const PALETTE = ['#4f46e5', '#10b981', '#f59e0b', '#ec4899', '#0ea5e9', '#8b5cf6'];

/** Lazy-loaded Mermaid.js SVG diagram renderer with graceful mindmap fallback. */
const ExamMermaidDiagram: React.FC<{ code: string; title?: string }> = ({ code, title }) => {
  const uid = useId().replace(/:/g, '_');
  const [svgHtml, setSvgHtml] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    let alive = true;
    const trimmed = (code || '').trim();
    if (!trimmed) return;
    // Detect standard Mermaid directives vs simple "A -> B -> C" arrow text
    const isMermaidSyntax = /^(flowchart|graph|sequenceDiagram|stateDiagram|classDiagram|timeline|mindmap|pie|erDiagram|gitGraph)\b/i.test(
      trimmed
    );
    if (!isMermaidSyntax) {
      setFallback(true);
      setSvgHtml(null);
      return;
    }

    setFallback(false);
    void import('mermaid')
      .then(async (m) => {
        const mermaid = m.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: document.documentElement.classList.contains('dark') ? 'dark' : 'default',
        });
        const rendered = await mermaid.render(`ml_mmd_${uid}`, trimmed);
        if (alive) setSvgHtml(rendered.svg);
      })
      .catch(() => {
        if (alive) setFallback(true);
      });

    return () => {
      alive = false;
    };
  }, [code, uid]);

  if (fallback) {
    return <InteractiveMindmap data={parseLegacyDiagramToTree(code)} title={title} height={280} />;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface p-3 shadow-sm">
      {title && (
        <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-ink">
          <GitBranch className="h-3.5 w-3.5 text-accent-600" />
          <span>{title}</span>
        </div>
      )}
      {svgHtml ? (
        <div
          className="flex justify-center overflow-x-auto py-1 [&_svg]:max-h-[340px] [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svgHtml }}
        />
      ) : (
        <div className="flex h-32 items-center justify-center text-xs text-ink-muted">
          Đang vẽ sơ đồ...
        </div>
      )}
    </div>
  );
};

interface ChartSeriesDef {
  key: string;
  label?: string;
  color?: string;
  kind?: 'bar' | 'line';
}

const ExamChartRenderer: React.FC<{ block: QuestionMediaBlock }> = ({ block }) => {
  const cfg = block.config || {};
  const chartType = String(cfg.chartType || cfg.kind || 'bar').toLowerCase();
  const unit = typeof cfg.unit === 'string' ? cfg.unit : '';
  const data = Array.isArray(cfg.data)
    ? (cfg.data as Array<Record<string, string | number>>)
    : [];
  const xKey = typeof cfg.xKey === 'string' ? cfg.xKey : 'name';
  const rawSeries = Array.isArray(cfg.series) ? (cfg.series as ChartSeriesDef[]) : [];
  const series: ChartSeriesDef[] =
    rawSeries.length > 0
      ? rawSeries
      : [{ key: 'value', label: typeof cfg.valueLabel === 'string' ? cfg.valueLabel : 'Giá trị', color: PALETTE[0] }];

  if (data.length === 0) return null;

  return (
    <div className="rounded-xl border border-line bg-surface p-3.5 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 font-bold text-ink">
          <BarChart3 className="h-4 w-4 text-accent-600" />
          {block.title || 'Biểu đồ số liệu'}
        </span>
        {unit && <span className="text-[11px] text-ink-muted">Đơn vị: {unit}</span>}
      </div>
      <div className="h-[250px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chartType === 'pie' ? (
            <PieChart>
              <Pie
                data={data}
                dataKey={series[0].key}
                nameKey={xKey}
                cx="50%"
                cy="50%"
                outerRadius={84}
                label={({ name, percent }) => `${name}: ${Math.round((percent || 0) * 100)}%`}
              >
                {data.map((_, idx) => (
                  <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          ) : chartType === 'line' ? (
            <LineChart data={data} margin={{ top: 8, right: 14, left: -8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
              <XAxis dataKey={xKey} tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {series.map((s, idx) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label || s.key}
                  stroke={s.color || PALETTE[idx % PALETTE.length]}
                  strokeWidth={2.4}
                  dot={{ r: 3.5 }}
                />
              ))}
            </LineChart>
          ) : chartType === 'area' ? (
            <AreaChart data={data} margin={{ top: 8, right: 14, left: -8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
              <XAxis dataKey={xKey} tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {series.map((s, idx) => (
                <Area
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label || s.key}
                  stroke={s.color || PALETTE[idx % PALETTE.length]}
                  fill={s.color || PALETTE[idx % PALETTE.length]}
                  fillOpacity={0.24}
                  strokeWidth={2}
                />
              ))}
            </AreaChart>
          ) : chartType === 'composed' ? (
            <ComposedChart data={data} margin={{ top: 8, right: 14, left: -8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
              <XAxis dataKey={xKey} tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {series.map((s, idx) =>
                s.kind === 'line' || idx > 0 ? (
                  <Line
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={s.label || s.key}
                    stroke={s.color || PALETTE[idx % PALETTE.length]}
                    strokeWidth={2.4}
                  />
                ) : (
                  <Bar
                    key={s.key}
                    dataKey={s.key}
                    name={s.label || s.key}
                    fill={s.color || PALETTE[idx % PALETTE.length]}
                    radius={[5, 5, 0, 0]}
                  />
                )
              )}
            </ComposedChart>
          ) : (
            <BarChart data={data} margin={{ top: 8, right: 14, left: -8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
              <XAxis dataKey={xKey} tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {series.map((s, idx) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label || s.key}
                  fill={s.color || PALETTE[idx % PALETTE.length]}
                  radius={[5, 5, 0, 0]}
                />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {block.caption && (
        <p className="mt-1.5 text-center text-[11px] italic text-ink-muted">{block.caption}</p>
      )}
    </div>
  );
};

export interface QuestionMediaBlocksRendererProps {
  blocks?: QuestionMediaBlock[] | null;
  examSafe?: boolean;
}

export const QuestionMediaBlocksRenderer: React.FC<QuestionMediaBlocksRendererProps> = ({
  blocks,
  examSafe = true,
}) => {
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; caption?: string } | null>(null);

  if (!Array.isArray(blocks) || blocks.length === 0) return null;

  return (
    <div className="space-y-3">
      {blocks.map((block) => {
        const effectiveExamSafe = examSafe || block.exam_safe === true;

        if (block.type === 'chart') {
          return <ExamChartRenderer key={block.id} block={block} />;
        }

        if (block.type === 'diagram') {
          const code =
            typeof block.config?.code === 'string'
              ? block.config.code
              : typeof block.config?.mermaid === 'string'
              ? block.config.mermaid
              : '';
          if (!code.trim()) return null;
          return (
            <div key={block.id} className="space-y-1">
              <ExamMermaidDiagram code={code} title={block.title} />
              {block.caption && (
                <p className="text-center text-[11px] italic text-ink-muted">{block.caption}</p>
              )}
            </div>
          );
        }

        if (block.type === 'graph') {
          const expr =
            typeof block.config?.expression === 'string'
              ? block.config.expression
              : typeof block.config?.expr === 'string'
              ? block.config.expr
              : '';
          if (!expr.trim()) return null;
          const graphSpec: InteractiveGraphSpec = {
            title: block.title || `Đồ thị y = ${expr}`,
            expression: expr,
            x_range: Array.isArray(block.config?.x_range)
              ? (block.config.x_range as [number, number])
              : [-5, 5],
            y_range: Array.isArray(block.config?.y_range)
              ? (block.config.y_range as [number, number])
              : [-5, 5],
            parameters: Array.isArray(block.config?.parameters)
              ? (block.config.parameters as InteractiveGraphSpec['parameters'])
              : [],
            points: effectiveExamSafe
              ? []
              : Array.isArray(block.config?.points)
              ? (block.config.points as InteractiveGraphSpec['points'])
              : [],
          };
          return (
            <div key={block.id} className="space-y-1">
              <Suspense
                fallback={
                  <div className="flex h-40 items-center justify-center rounded-xl border border-line bg-surface-muted text-xs text-ink-muted">
                    Đang tải đồ thị hàm số...
                  </div>
                }
              >
                <LazyGraph spec={graphSpec} />
              </Suspense>
              {block.caption && (
                <p className="text-center text-[11px] italic text-ink-muted">{block.caption}</p>
              )}
            </div>
          );
        }

        if (block.type === 'model3d') {
          return (
            <div key={block.id} className="space-y-1">
              <Suspense
                fallback={
                  <div className="flex h-[260px] items-center justify-center rounded-xl border border-line bg-slate-950 text-xs text-slate-300">
                    Đang tải mô hình không gian 3D...
                  </div>
                }
              >
                <LazyModel3D
                  config={block.config as Record<string, unknown>}
                  title={block.title}
                  examSafe={effectiveExamSafe}
                />
              </Suspense>
              {block.caption && (
                <p className="text-center text-[11px] italic text-ink-muted">{block.caption}</p>
              )}
            </div>
          );
        }

        if (block.type === 'image') {
          const url =
            typeof block.config?.url === 'string'
              ? block.config.url
              : typeof block.config?.src === 'string'
              ? block.config.src
              : '';
          if (!url) return null;
          return (
            <figure key={block.id} className="space-y-1">
              <button
                type="button"
                onClick={() =>
                  setLightboxUrl({ url, caption: block.caption || block.title || undefined })
                }
                className="group relative inline-block overflow-hidden rounded-xl border border-line bg-surface-muted/40"
                title="Bấm để phóng to hình ảnh"
              >
                <img
                  src={url}
                  alt={block.title || 'Hình minh họa'}
                  className="max-h-72 object-contain transition-transform group-hover:scale-[1.01]"
                  loading="lazy"
                />
                <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-slate-950/75 px-2 py-1 text-[10px] font-semibold text-white opacity-90">
                  <Maximize2 className="h-3 w-3" /> Phóng to
                </span>
              </button>
              {block.caption && (
                <figcaption className="text-[11px] italic text-ink-muted">
                  {block.caption}
                </figcaption>
              )}
            </figure>
          );
        }

        return null;
      })}

      {/* Lightbox Zoom Modal */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-[105] flex flex-col items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
            aria-label="Đóng ảnh phóng to"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl.url}
            alt={lightboxUrl.caption || 'Ảnh phóng to'}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[84vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
          />
          {lightboxUrl.caption && (
            <p className="mt-3 text-center text-xs text-slate-200">{lightboxUrl.caption}</p>
          )}
        </div>
      )}
    </div>
  );
};
