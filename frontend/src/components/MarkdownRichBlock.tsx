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

/** Splits markdown with ```mermaid fenced blocks into rich sections */
export function MarkdownRichBlock({ markdown }: { markdown?: string }) {
  if (!markdown) return null;
  const parts = markdown.split(/(```mermaid[\s\S]*?```)/g);
  return (
    <div className="space-y-4">
      {parts.map((part, idx) => {
        if (part.startsWith('```mermaid') && part.endsWith('```')) {
          const code = part.replace(/^```mermaid\s*/, '').replace(/```$/, '').trim();
          return <MermaidBlock key={idx} chart={code} />;
        }
        const trimmed = part.trim();
        if (!trimmed) return null;
        return (
          <div key={idx} className="space-y-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
            {trimmed.split(/\n{2,}/).map((para, pi) => {
              if (para.startsWith('### ')) {
                return (
                  <h4 key={pi} className="pt-2 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    <MathText text={para.slice(4)} />
                  </h4>
                );
              }
              if (para.startsWith('## ')) {
                return (
                  <h3 key={pi} className="pt-2 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                    <MathText text={para.slice(3)} />
                  </h3>
                );
              }
              return <MathText key={pi} text={para} block />;
            })}
          </div>
        );
      })}
    </div>
  );
}
