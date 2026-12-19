import React, { Suspense } from 'react';
import { MathText } from './MathText';
import { MermaidBlock } from './MermaidBlock';
import type { InteractiveGraphSpec } from '@/types/v2';

const LazyGraph = React.lazy(() => import('./InteractiveGraphBlock'));

interface RichQuestionContentProps {
  content: string;
  imageUrl?: string | null;
  mermaidDiagram?: string | null;
  interactiveGraph?: InteractiveGraphSpec | null;
  className?: string;
}

/**
 * Renders question or explanation content with:
 * - KaTeX math (`MathText`)
 * - Extracted DOCX or uploaded image (`imageUrl`)
 * - Lazy-loaded Mermaid diagram (`mermaidDiagram`)
 * - Lazy-loaded JSXGraph interactive widget (`interactiveGraph`)
 */
export function RichQuestionContent({
  content,
  imageUrl,
  mermaidDiagram,
  interactiveGraph,
  className = '',
}: RichQuestionContentProps) {
  return (
    <div className={`space-y-3 ${className}`}>
      <MathText text={content} block />
      {imageUrl && (
        <img
          src={imageUrl}
          alt="Hình minh họa câu hỏi"
          className="max-h-72 rounded-lg border border-zinc-200 object-contain dark:border-zinc-800"
          loading="lazy"
        />
      )}
      {mermaidDiagram && mermaidDiagram.trim() && <MermaidBlock chart={mermaidDiagram} />}
      {interactiveGraph && interactiveGraph.expression && (
        <Suspense
          fallback={
            <div className="flex h-40 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
              Đang tải đồ thị tương tác...
            </div>
          }
        >
          <LazyGraph spec={interactiveGraph} />
        </Suspense>
      )}
    </div>
  );
}
