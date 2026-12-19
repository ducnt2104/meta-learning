import { MathText } from './MathText';
import { MermaidBlock } from './MermaidBlock';
import { Info, Lightbulb } from 'lucide-react';
import type { ModuleContentBlock } from '@/types';

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'marker',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'title',
  'desc',
]);

function sanitizeSvgToDataUrl(raw: string): string | null {
  if (!raw || typeof DOMParser === 'undefined') return null;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(raw, 'image/svg+xml');
    if (doc.querySelector('parsererror')) return null;
    const root = doc.documentElement;
    if (!root || root.tagName.toLowerCase() !== 'svg') return null;

    const cleanNode = (el: Element) => {
      for (const child of Array.from(el.children)) {
        const tag = child.tagName.toLowerCase();
        if (!ALLOWED_SVG_TAGS.has(tag)) {
          child.remove();
          continue;
        }
        cleanNode(child);
      }
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (name.startsWith('on') || name === 'style' && /url\s*\(|expression\s*\(/i.test(val)) {
          el.removeAttribute(attr.name);
          continue;
        }
        if ((name === 'href' || name === 'xlink:href') && !val.startsWith('#')) {
          el.removeAttribute(attr.name);
        }
      }
    };

    cleanNode(root);
    if (!root.getAttribute('xmlns')) {
      root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    const serialized = new XMLSerializer().serializeToString(root);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;
  } catch {
    return null;
  }
}

export function ModuleBlockRenderer({ block }: { block: ModuleContentBlock }) {
  if (block.type === 'mermaid') {
    return (
      <div className="space-y-2">
        {block.title && <h4 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">{block.title}</h4>}
        <MermaidBlock chart={block.content} />
      </div>
    );
  }

  if (block.type === 'svg') {
    const safeUrl = sanitizeSvgToDataUrl(block.content);
    if (!safeUrl) {
      return (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
          Không thể hiển thị hình minh họa SVG không hợp lệ.
        </div>
      );
    }
    return (
      <div className="space-y-2">
        {block.title && <h4 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">{block.title}</h4>}
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800">
          <img
            src={safeUrl}
            alt={block.title || 'Hình minh họa SVG'}
            className="mx-auto max-w-full"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        </div>
      </div>
    );
  }

  if (block.type === 'formula') {
    const formulaText = block.content.includes('$') ? block.content : `$$${block.content}$$`;
    return (
      <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
        {block.title && <p className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">{block.title}</p>}
        <MathText text={formulaText} block className="text-zinc-900 dark:text-zinc-100" />
      </div>
    );
  }

  if (block.type === 'callout') {
    return (
      <div className="flex gap-3 rounded-xl border border-accent-200 bg-accent-50/60 p-4 dark:border-accent-900/60 dark:bg-accent-950/30">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
        <div className="min-w-0 space-y-1 text-sm text-zinc-800 dark:text-zinc-200">
          {block.title && <p className="font-semibold">{block.title}</p>}
          <MathText text={block.content} block />
        </div>
      </div>
    );
  }

  if (block.type === 'example') {
    return (
      <div className="flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <div className="min-w-0 space-y-1 text-sm text-zinc-800 dark:text-zinc-200">
          {block.title && <p className="font-semibold">{block.title}</p>}
          <MathText text={block.content} block />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
      {block.title && <h4 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{block.title}</h4>}
      <MathText text={block.content} block />
    </div>
  );
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function renderMarkdownParagraph(block: string, keyPrefix: string): React.ReactNode {
  const lines = block.split('\n').map((l) => l.trimEnd());
  if (lines.length === 0) return null;

  // Horizontal rule
  if (lines.length === 1 && /^(-{3,}|\*{3,}|_{3,})$/.test(lines[0].trim())) {
    return <hr key={keyPrefix} className="my-3 border-zinc-200 dark:border-zinc-800" />;
  }

  // Headings (single-line or heading + following lines)
  const firstTrim = lines[0].trim();
  const headingMatch = firstTrim.match(/^(#{1,4})\s+(.+)$/);
  if (headingMatch) {
    const level = headingMatch[1].length;
    const text = headingMatch[2];
    const headingNode =
      level === 1 ? (
        <h2 key={`${keyPrefix}-h`} className="pt-2 text-xl font-bold text-zinc-900 dark:text-zinc-100">
          <MathText text={text} />
        </h2>
      ) : level === 2 ? (
        <h3 key={`${keyPrefix}-h`} className="pt-2 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          <MathText text={text} />
        </h3>
      ) : (
        <h4 key={`${keyPrefix}-h`} className="pt-2 text-base font-semibold text-zinc-900 dark:text-zinc-100">
          <MathText text={text} />
        </h4>
      );
    if (lines.length === 1) return headingNode;
    return (
      <div key={keyPrefix} className="space-y-2">
        {headingNode}
        {renderMarkdownParagraph(lines.slice(1).join('\n'), `${keyPrefix}-rest`)}
      </div>
    );
  }

  // Markdown Table (| col | col | \n |---|---| \n | ... |)
  if (
    lines.length >= 2 &&
    lines[0].includes('|') &&
    isTableSeparator(lines[1])
  ) {
    const headers = splitTableRow(lines[0]);
    const bodyRows = lines.slice(2).filter((l) => l.includes('|')).map(splitTableRow);
    return (
      <div key={keyPrefix} className="print-avoid-break overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-900/70">
            <tr>
              {headers.map((h, hi) => (
                <th
                  key={hi}
                  className="border-b border-r border-zinc-200 px-3 py-2 font-semibold text-zinc-900 last:border-r-0 dark:border-zinc-800 dark:text-zinc-100"
                >
                  <MathText text={h} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {bodyRows.map((row, ri) => (
              <tr key={ri} className="bg-white dark:bg-zinc-950/40">
                {headers.map((_, ci) => (
                  <td
                    key={ci}
                    className="border-r border-zinc-200 px-3 py-2 text-zinc-700 last:border-r-0 dark:border-zinc-800 dark:text-zinc-300"
                  >
                    <MathText text={row[ci] ?? ''} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Blockquote (> ...)
  if (lines.every((l) => l.trim().startsWith('>'))) {
    const quoteText = lines.map((l) => l.trim().replace(/^>\s?/, '')).join('\n');
    return (
      <blockquote
        key={keyPrefix}
        className="print-avoid-break rounded-r-xl border-l-4 border-accent-500 bg-accent-50/50 px-4 py-3 text-sm leading-relaxed text-zinc-800 dark:border-accent-400 dark:bg-accent-950/30 dark:text-zinc-200"
      >
        <MathText text={quoteText} block />
      </blockquote>
    );
  }

  // Unordered list (- ... or * ...)
  if (lines.every((l) => /^[-*]\s+/.test(l.trim()))) {
    return (
      <ul key={keyPrefix} className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
        {lines.map((l, li) => (
          <li key={li}>
            <MathText text={l.trim().replace(/^[-*]\s+/, '')} />
          </li>
        ))}
      </ul>
    );
  }

  // Ordered list (1. ...)
  if (lines.every((l) => /^\d+\.\s+/.test(l.trim()))) {
    return (
      <ol key={keyPrefix} className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
        {lines.map((l, li) => (
          <li key={li}>
            <MathText text={l.trim().replace(/^\d+\.\s+/, '')} />
          </li>
        ))}
      </ol>
    );
  }

  return <MathText key={keyPrefix} text={block} block className="leading-relaxed" />;
}

/** Splits markdown with ```mermaid and other fenced code blocks into rich sections */
export function MarkdownRichBlock({ markdown }: { markdown?: string }) {
  if (!markdown) return null;
  const parts = markdown.split(/(```[\w-]*[\s\S]*?```)/g);
  return (
    <div className="space-y-4">
      {parts.map((part, idx) => {
        if (part.startsWith('```mermaid') && part.endsWith('```')) {
          const code = part.replace(/^```mermaid\s*/, '').replace(/```$/, '').trim();
          return <MermaidBlock key={idx} chart={code} />;
        }
        if (part.startsWith('```') && part.endsWith('```')) {
          const code = part.replace(/^```[\w-]*\s*/, '').replace(/```$/, '').trim();
          return (
            <pre
              key={idx}
              className="print-avoid-break overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <code>{code}</code>
            </pre>
          );
        }
        const trimmed = part.trim();
        if (!trimmed) return null;
        return (
          <div key={idx} className="space-y-3 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
            {trimmed.split(/\n{2,}/).map((para, pi) => renderMarkdownParagraph(para.trim(), `p-${idx}-${pi}`))}
          </div>
        );
      })}
    </div>
  );
}
