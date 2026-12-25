import React, { Suspense, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { MathText } from './MathText';
import { InteractiveMindmap, parseLegacyDiagramToTree } from './InteractiveMindmap';
import { QuestionMediaBlocksRenderer } from './exams/QuestionMediaBlocksRenderer';
import type { InteractiveGraphSpec, QuestionMediaBlock } from '@/types/v2';

const LazyGraph = React.lazy(() => import('./InteractiveGraphBlock'));

interface RichQuestionContentProps {
  content: string;
  imageUrl?: string | null;
  mermaidDiagram?: string | null;
  interactiveGraph?: InteractiveGraphSpec | null;
  mediaBlocks?: QuestionMediaBlock[] | null;
  /** True during active exam taking to lock answer overlays on 3D/graph blocks. */
  examSafe?: boolean;
  className?: string;
}

/**
 * Renders question or explanation content with math formulas, lightbox-zoomable images,
 * Mermaid/mindmap diagrams, Recharts data charts, interactive 2D graphs, and 3D models.
 */
export function RichQuestionContent({
  content,
  imageUrl,
  mermaidDiagram,
  interactiveGraph,
  mediaBlocks,
  examSafe = false,
  className = '',
}: RichQuestionContentProps) {
  const [zoomedImg, setZoomedImg] = useState(false);

  return (
    <div className={`exam-question-stem space-y-3 ${className}`}>
      <MathText text={content} block />
      {imageUrl && (
        <div>
          <button
            type="button"
            onClick={() => setZoomedImg(true)}
            className="group relative inline-block overflow-hidden rounded-lg border border-line bg-surface-muted/30"
            title="Bấm để phóng to hình ảnh"
          >
            <img
              src={imageUrl}
              alt="Hình minh họa câu hỏi"
              className="max-h-72 object-contain transition-transform group-hover:scale-[1.01]"
              loading="lazy"
            />
            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-slate-950/75 px-2 py-0.5 text-[10px] font-semibold text-white">
              <Maximize2 className="h-3 w-3" /> Phóng to
            </span>
          </button>
        </div>
      )}
      {mermaidDiagram && mermaidDiagram.trim() && (
        <InteractiveMindmap data={parseLegacyDiagramToTree(mermaidDiagram)} height={300} />
      )}
      {interactiveGraph && interactiveGraph.expression && (
        <Suspense
          fallback={
            <div className="flex h-40 items-center justify-center rounded-xl border border-line bg-surface-muted text-xs text-ink-muted">
              Đang tải đồ thị tương tác...
            </div>
          }
        >
          <LazyGraph spec={interactiveGraph} />
        </Suspense>
      )}
      {Array.isArray(mediaBlocks) && mediaBlocks.length > 0 && (
        <QuestionMediaBlocksRenderer blocks={mediaBlocks} examSafe={examSafe} />
      )}
      {zoomedImg && imageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomedImg(false)}
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setZoomedImg(false)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
            aria-label="Đóng ảnh phóng to"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={imageUrl}
            alt="Hình minh họa phóng to"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
