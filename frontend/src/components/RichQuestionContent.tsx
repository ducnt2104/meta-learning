import React, { Suspense } from 'react';
import { MathText } from './MathText';
import { InteractiveMindmap, parseLegacyDiagramToTree } from './InteractiveMindmap';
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
 * Renders question or explanation content with math formulas, images,
 * interactive diagrams, and dynamic function plots.
 */
export function RichQuestionContent({
  content,
  imageUrl,
  mermaidDiagram,
  interactiveGraph,
  className = '',
}: RichQuestionContentProps) {
  return (
    <div className={`exam-question-stem space-y-3 ${className}`}>
      <MathText text={content} block />
      {imageUrl && (
        <img
          src={imageUrl}
          alt="Hình minh họa câu hỏi"
          className="max-h-72 rounded-lg border border-line object-contain"
          loading="lazy"
        />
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
    </div>
  );
}
