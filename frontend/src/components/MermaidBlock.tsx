import { useMemo } from 'react';
import { InteractiveMindmap, parseLegacyDiagramToTree } from './InteractiveMindmap';

interface MermaidBlockProps {
  chart: string;
  title?: string;
  className?: string;
}

/**
 * Legacy diagram compatibility adapter: converts text diagram definitions
 * into a deterministic interactive SVG mindmap with zero syntax errors.
 */
export function MermaidBlock({ chart, title, className = '' }: MermaidBlockProps) {
  const tree = useMemo(() => parseLegacyDiagramToTree(chart || ''), [chart]);

  if (!chart?.trim()) return null;

  return <InteractiveMindmap data={tree} title={title} height={360} className={className} />;
}

export default MermaidBlock;
