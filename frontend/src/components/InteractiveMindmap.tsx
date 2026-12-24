import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  Minus,
  Network,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { MathText } from '@/components/MathText';
import type { MindmapNode } from '@/types';

export interface InteractiveMindmapProps {
  data?: MindmapNode | null;
  title?: string;
  height?: number;
  className?: string;
}

interface PaletteColor {
  bg: string;
  border: string;
  text: string;
  edge: string;
  badgeBg: string;
}

const COLOR_PALETTE: Record<string, PaletteColor> = {
  root: { bg: '#312e81', border: '#4f46e5', text: '#ffffff', edge: '#6366f1', badgeBg: '#4338ca' },
  primary: { bg: '#eef2ff', border: '#6366f1', text: '#1e1b4b', edge: '#6366f1', badgeBg: '#e0e7ff' },
  emerald: { bg: '#ecfdf5', border: '#10b981', text: '#064e3b', edge: '#10b981', badgeBg: '#d1fae5' },
  amber: { bg: '#fffbeb', border: '#f59e0b', text: '#78350f', edge: '#f59e0b', badgeBg: '#fef3c7' },
  sky: { bg: '#f0f9ff', border: '#0ea5e9', text: '#0c4a6e', edge: '#0ea5e9', badgeBg: '#e0f2fe' },
  rose: { bg: '#fff1f2', border: '#f43f5e', text: '#881337', edge: '#f43f5e', badgeBg: '#ffe4e6' },
  violet: { bg: '#f5f3ff', border: '#8b5cf6', text: '#4c1d95', edge: '#8b5cf6', badgeBg: '#ede9fe' },
  teal: { bg: '#f0fdfa', border: '#14b8a6', text: '#134e4a', edge: '#14b8a6', badgeBg: '#ccfbf1' },
};

const BRANCH_COLOR_KEYS = ['emerald', 'sky', 'amber', 'violet', 'rose', 'teal', 'primary'] as const;

function resolvePalette(colorGroup: string | undefined, depth: number, branchIdx: number): PaletteColor {
  if (depth === 0) return COLOR_PALETTE.root;
  if (colorGroup) {
    const key = colorGroup.toLowerCase().trim();
    if (COLOR_PALETTE[key]) return COLOR_PALETTE[key];
    if (key.includes('green') || key.includes('xanh_la')) return COLOR_PALETTE.emerald;
    if (key.includes('blue') || key.includes('xanh_duong')) return COLOR_PALETTE.sky;
    if (key.includes('yellow') || key.includes('orange') || key.includes('vang')) return COLOR_PALETTE.amber;
    if (key.includes('red') || key.includes('pink') || key.includes('do')) return COLOR_PALETTE.rose;
    if (key.includes('purple') || key.includes('tim')) return COLOR_PALETTE.violet;
  }
  const fallbackKey = BRANCH_COLOR_KEYS[branchIdx % BRANCH_COLOR_KEYS.length];
  return COLOR_PALETTE[fallbackKey];
}

function cleanNodeLabel(raw: string): string {
  return raw
    .replace(/^[\[\(\{"'`]+|[\]\)\}"'`]+$/g, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic zero-error converter from legacy text-based diagram syntax,
 * JSON strings, or indented outlines into a guaranteed valid MindmapNode tree.
 */
export function parseLegacyDiagramToTree(raw: string): MindmapNode {
  const fallback: MindmapNode = {
    id: 'root',
    label: 'Sơ đồ kiến thức',
    summary: 'Nhấn vào từng nhánh để khám phá chi tiết nội dung.',
    color_group: 'root',
    children: [],
  };

  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  // 1. Direct JSON MindmapNode support
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<MindmapNode>;
      if (parsed && typeof parsed.label === 'string' && parsed.label.trim()) {
        return normalizeMindmapNode(parsed, 'root');
      }
    } catch {
      // fall through to text parser
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.replace(/\t/g, '  '))
    .filter((l) => {
      const t = l.trim();
      if (!t) return false;
      if (t.startsWith('%%') || t.startsWith('//') || t.startsWith('style ') || t.startsWith('classDef ')) return false;
      if (/^(flowchart|graph|mindmap|sequenceDiagram|classDiagram|stateDiagram|erDiagram|subgraph|end)\b/i.test(t)) {
        return false;
      }
      return true;
    });

  if (lines.length === 0) return fallback;

  // 2. Edge-based graph lines (e.g. A[Start] --> B[End] or A -->|note| B(Label))
  const edgeRegex =
    /^\s*([A-Za-z0-9_]+)(?:\s*[\[\(\{]+([^\]\)\}]+)[\]\)\}]+)?\s*(?:--+>?|==+>?|\.\.+>?|->>?|-->>?)\s*(?:\|([^|]+)\|\s*)?([A-Za-z0-9_]+)(?:\s*[\[\(\{]+([^\]\)\}]+)[\]\)\}]+)?(?:\s*:\s*(.+))?/;

  const edgeMatches = lines.map((l) => edgeRegex.exec(l)).filter((m): m is RegExpExecArray => Boolean(m));

  if (edgeMatches.length > 0) {
    const labels = new Map<string, string>();
    const childrenMap = new Map<string, Array<{ to: string; edgeLabel?: string }>>();
    const incoming = new Set<string>();
    const orderedIds: string[] = [];

    const registerId = (id: string, lbl?: string) => {
      if (!orderedIds.includes(id)) orderedIds.push(id);
      if (lbl && lbl.trim()) {
        labels.set(id, cleanNodeLabel(lbl));
      } else if (!labels.has(id)) {
        labels.set(id, cleanNodeLabel(id));
      }
    };

    for (const m of edgeMatches) {
      const fromId = m[1];
      const fromLbl = m[2];
      const pipeLbl = m[3];
      const toId = m[4];
      const toLbl = m[5];
      const colonLbl = m[6];

      registerId(fromId, fromLbl);
      registerId(toId, toLbl);
      incoming.add(toId);

      const list = childrenMap.get(fromId) || [];
      if (!list.some((x) => x.to === toId)) {
        list.push({ to: toId, edgeLabel: cleanNodeLabel(pipeLbl || colonLbl || '') || undefined });
      }
      childrenMap.set(fromId, list);
    }

    const roots = orderedIds.filter((id) => !incoming.has(id));
    const startIds = roots.length > 0 ? roots : [orderedIds[0]];
    const visited = new Set<string>();

    const buildNode = (id: string, edgeNote?: string, depth = 0): MindmapNode => {
      visited.add(id);
      const rawChildren = childrenMap.get(id) || [];
      const childNodes: MindmapNode[] = [];
      if (depth < 8) {
        for (const edge of rawChildren) {
          if (!visited.has(edge.to)) {
            childNodes.push(buildNode(edge.to, edge.edgeLabel, depth + 1));
          } else {
            childNodes.push({
              id: `${id}_ref_${edge.to}_${childNodes.length}`,
              label: labels.get(edge.to) || edge.to,
              summary: edge.edgeLabel ? `Liên kết: ${edge.edgeLabel}` : `Tham chiếu tới nhánh "${labels.get(edge.to) || edge.to}"`,
              children: [],
            });
          }
        }
      }
      return {
        id: `n_${id}`,
        label: labels.get(id) || id,
        summary: edgeNote ? `Quan hệ: ${edgeNote}` : undefined,
        children: childNodes,
      };
    };

    if (startIds.length === 1) {
      return buildNode(startIds[0], undefined, 0);
    }
    return {
      id: 'root',
      label: 'Tổng quan sơ đồ',
      children: startIds.map((rid) => buildNode(rid, undefined, 1)),
    };
  }

  // 3. Indented tree / outline parser (covers mindmap syntax & bulleted lists)
  const items = lines.map((line, idx) => {
    const indentMatch = line.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1].length : 0;
    const stripped = line
      .trim()
      .replace(/^[-*•+]\s+/, '')
      .replace(/^\d+[.)]\s+/, '')
      .replace(/^root\s*\(\((.+)\)\)$/i, '$1');
    const [labelPart, ...rest] = stripped.split(/\s+[:—–-]\s+/);
    return {
      id: `node_${idx}`,
      indent,
      label: cleanNodeLabel(labelPart || stripped) || `Mục ${idx + 1}`,
      summary: rest.length > 0 ? rest.join(' — ').trim() : undefined,
      children: [] as MindmapNode[],
    };
  });

  if (items.length === 1) {
    return {
      id: items[0].id,
      label: items[0].label,
      summary: items[0].summary,
      color_group: 'root',
      children: [],
    };
  }

  const rootItem = items[0];
  const minRestIndent = Math.min(...items.slice(1).map((x) => x.indent));
  const useFirstAsRoot = rootItem.indent < minRestIndent || items.length <= 2;

  const root: MindmapNode = useFirstAsRoot
    ? { id: rootItem.id, label: rootItem.label, summary: rootItem.summary, color_group: 'root', children: [] }
    : { id: 'root', label: 'Bản đồ kiến thức', color_group: 'root', children: [] };

  const stack: Array<{ indent: number; node: MindmapNode }> = [
    { indent: useFirstAsRoot ? rootItem.indent : -1, node: root },
  ];

  const startIdx = useFirstAsRoot ? 1 : 0;
  for (let i = startIdx; i < items.length; i++) {
    const it = items[i];
    const node: MindmapNode = {
      id: it.id,
      label: it.label,
      summary: it.summary,
      children: [],
    };
    while (stack.length > 1 && stack[stack.length - 1].indent >= it.indent) {
      stack.pop();
    }
    stack[stack.length - 1].node.children.push(node);
    stack.push({ indent: it.indent, node });
  }

  return root;
}

export function normalizeMindmapNode(raw: Partial<MindmapNode> | null | undefined, fallbackId = 'root'): MindmapNode {
  if (!raw || typeof raw !== 'object') {
    return { id: fallbackId, label: 'Chủ đề chính', children: [] };
  }
  const children = Array.isArray(raw.children)
    ? raw.children
        .filter((c): c is MindmapNode => Boolean(c && typeof c === 'object'))
        .map((c, idx) => normalizeMindmapNode(c, `${fallbackId}_${idx}`))
    : [];
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : fallbackId,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : 'Nhánh kiến thức',
    summary: typeof raw.summary === 'string' && raw.summary.trim() ? raw.summary.trim() : undefined,
    color_group: typeof raw.color_group === 'string' ? raw.color_group : undefined,
    children,
  };
}

interface LayoutNode {
  node: MindmapNode;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  branchIdx: number;
  palette: PaletteColor;
  parentId: string | null;
  hasHiddenChildren: boolean;
  totalChildCount: number;
  path: string[];
}

interface LayoutEdge {
  id: string;
  from: LayoutNode;
  to: LayoutNode;
  color: string;
}

const NODE_H = 44;
const ROW_GAP = 16;
const COL_GAP = 64;

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w.length > maxChars ? `${w.slice(0, maxChars - 1)}…` : w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current = `${current} ${w}`;
    } else {
      lines.push(current);
      current = w.length > maxChars ? `${w.slice(0, maxChars - 1)}…` : w;
      if (lines.length === 1) break;
    }
  }
  if (current && lines.length < 2) lines.push(current);
  if (lines.length === 2 && words.join(' ').length > lines.join(' ').length + 2) {
    lines[1] = lines[1].length > maxChars - 1 ? `${lines[1].slice(0, maxChars - 2)}…` : `${lines[1]}…`;
  }
  return lines.length > 0 ? lines : [text.slice(0, maxChars)];
}

function measureNodeWidth(label: string, depth: number): number {
  const capped = Math.min(label.length, depth === 0 ? 28 : 26);
  const base = depth === 0 ? 176 : 148;
  return Math.max(base, Math.min(256, 36 + capped * 7.6));
}

function computeTreeLayout(root: MindmapNode, collapsed: Set<string>) {
  const nodes: LayoutNode[] = [];
  const edges: LayoutEdge[] = [];
  const nodeById = new Map<string, LayoutNode>();

  const measureSubtreeHeight = (n: MindmapNode): number => {
    const kids = n.children || [];
    if (kids.length === 0 || collapsed.has(n.id)) return NODE_H;
    const sum = kids.reduce((acc, c) => acc + measureSubtreeHeight(c), 0);
    return Math.max(NODE_H, sum + (kids.length - 1) * ROW_GAP);
  };

  let maxX = 0;
  let maxY = 0;

  const place = (
    n: MindmapNode,
    depth: number,
    x: number,
    topY: number,
    branchIdx: number,
    parent: LayoutNode | null,
    ancestorPath: string[]
  ) => {
    const kids = n.children || [];
    const isCollapsed = collapsed.has(n.id);
    const visibleKids = isCollapsed ? [] : kids;
    const subH = measureSubtreeHeight(n);
    const width = measureNodeWidth(n.label, depth);
    const centerY = topY + subH / 2;
    const y = centerY - NODE_H / 2;
    const palette = resolvePalette(n.color_group, depth, branchIdx);
    const path = [...ancestorPath, n.label];

    const layoutNode: LayoutNode = {
      node: n,
      x,
      y,
      width,
      height: NODE_H,
      depth,
      branchIdx,
      palette,
      parentId: parent?.node.id ?? null,
      hasHiddenChildren: isCollapsed && kids.length > 0,
      totalChildCount: kids.length,
      path,
    };

    nodes.push(layoutNode);
    nodeById.set(n.id, layoutNode);
    maxX = Math.max(maxX, x + width + 48);
    maxY = Math.max(maxY, y + NODE_H + 40);

    if (parent) {
      edges.push({
        id: `${parent.node.id}->${n.id}`,
        from: parent,
        to: layoutNode,
        color: palette.edge,
      });
    }

    let cursorY = topY;
    visibleKids.forEach((child, idx) => {
      const childBranchIdx = depth === 0 ? idx : branchIdx;
      const childH = measureSubtreeHeight(child);
      place(child, depth + 1, x + width + COL_GAP, cursorY, childBranchIdx, layoutNode, path);
      cursorY += childH + ROW_GAP;
    });
  };

  place(root, 0, 32, 32, 0, null, []);

  return {
    nodes,
    edges,
    nodeById,
    contentWidth: Math.max(640, maxX + 32),
    contentHeight: Math.max(320, maxY + 32),
  };
}

function collectExpandableIds(root: MindmapNode): string[] {
  const ids: string[] = [];
  const walk = (n: MindmapNode, depth: number) => {
    if (depth > 0 && n.children && n.children.length > 0) ids.push(n.id);
    for (const c of n.children || []) walk(c, depth + 1);
  };
  walk(root, 0);
  return ids;
}

export function InteractiveMindmap({
  data,
  title,
  height = 420,
  className = '',
}: InteractiveMindmapProps) {
  const tree = useMemo(() => normalizeMindmapNode(data), [data]);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [expandedFull, setExpandedFull] = useState(false);
  const [exporting, setExporting] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const layout = useMemo(() => computeTreeLayout(tree, collapsed), [tree, collapsed]);
  const selectedLayoutNode = selectedId ? layout.nodeById.get(selectedId) || null : null;

  const toggleCollapse = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleCollapseAll = () => {
    setCollapsed(new Set(collectExpandableIds(tree)));
  };

  const handleExpandAll = () => {
    setCollapsed(new Set());
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-node-interactive="true"]')) return;
    setDragging(true);
    dragOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.x;
    const dy = e.clientY - dragOriginRef.current.y;
    setPan({ x: dragOriginRef.current.panX + dx, y: dragOriginRef.current.panY + dy });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragOriginRef.current = null;
  };

  const handleExportPng = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    setExporting(true);
    try {
      const clone = svgEl.cloneNode(true) as SVGSVGElement;
      const w = Math.ceil(layout.contentWidth);
      const h = Math.ceil(layout.contentHeight);
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(w));
      clone.setAttribute('height', String(h));
      clone.setAttribute('viewBox', `0 0 ${w} ${h}`);

      // Reset transform group for clean full-tree export
      const panGroup = clone.querySelector('[data-pan-group="true"]');
      if (panGroup) panGroup.setAttribute('transform', 'translate(0, 0) scale(1)');

      const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bgRect.setAttribute('width', String(w));
      bgRect.setAttribute('height', String(h));
      bgRect.setAttribute('fill', '#ffffff');
      clone.insertBefore(bgRect, clone.firstChild);

      const serializer = new XMLSerializer();
      const svgString = serializer.serializeToString(clone);
      const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);

      const img = new Image();
      img.onload = () => {
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = w * scale;
        canvas.height = h * scale;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.scale(scale, scale);
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob((blob) => {
            if (blob) {
              const dlUrl = URL.createObjectURL(blob);
              const a = document.createElement('a');
              const slug = (title || tree.label || 'so-do-tu-duy')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '') || 'so-do-tu-duy';
              a.href = dlUrl;
              a.download = `${slug}.png`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
            }
            setExporting(false);
          }, 'image/png');
        } else {
          setExporting(false);
        }
        URL.revokeObjectURL(url);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        setExporting(false);
      };
      img.src = url;
    } catch {
      setExporting(false);
    }
  };

  return (
    <div
      className={
        expandedFull
          ? 'fixed inset-4 z-[85] flex flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-2xl'
          : `overflow-hidden rounded-xl border border-line bg-surface ${className}`
      }
    >
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-muted/60 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Network className="h-4 w-4 shrink-0 text-accent-600" />
          <span className="truncate text-sm font-semibold text-ink">
            {title || tree.label}
          </span>
          <span className="badge-neutral hidden sm:inline-flex">
            {layout.nodes.length} nút
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
            className="btn-ghost px-2 py-1 text-xs"
            title="Thu nhỏ"
            aria-label="Thu nhỏ sơ đồ"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="w-11 text-center font-mono text-xs text-ink-secondary tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
            className="btn-ghost px-2 py-1 text-xs"
            title="Phóng to"
            aria-label="Phóng to sơ đồ"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            className="btn-ghost px-2 py-1 text-xs"
            title="Đặt lại góc nhìn"
            aria-label="Đặt lại góc nhìn"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={collapsed.size > 0 ? handleExpandAll : handleCollapseAll}
            className="btn-secondary min-h-[30px] px-2.5 py-1 text-xs"
          >
            {collapsed.size > 0 ? 'Mở tất cả' : 'Thu gọn nhánh'}
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            disabled={exporting}
            className="btn-accent min-h-[30px] px-2.5 py-1 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Đang xuất...' : 'Xuất ảnh PNG'}
          </button>
          <button
            type="button"
            onClick={() => setExpandedFull((v) => !v)}
            className="btn-ghost px-2 py-1 text-xs"
            title={expandedFull ? 'Thu nhỏ' : 'Toàn màn hình'}
            aria-label={expandedFull ? 'Thu nhỏ' : 'Toàn màn hình'}
          >
            {expandedFull ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Interactive SVG Viewport */}
      <div
        className={`relative select-none overflow-hidden bg-canvas/70 ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${expandedFull ? 'flex-1' : ''}`}
        style={expandedFull ? undefined : { height: `${height}px` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <svg
          ref={svgRef}
          className="h-full w-full"
          viewBox={`0 0 ${layout.contentWidth} ${layout.contentHeight}`}
          preserveAspectRatio="xMinYMid meet"
        >
          <g data-pan-group="true" transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* Cubic Bezier Branches */}
            {layout.edges.map((edge) => {
              const x1 = edge.from.x + edge.from.width;
              const y1 = edge.from.y + edge.from.height / 2;
              const x2 = edge.to.x;
              const y2 = edge.to.y + edge.to.height / 2;
              const midX = x1 + (x2 - x1) * 0.52;
              const d = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
              return (
                <path
                  key={edge.id}
                  d={d}
                  fill="none"
                  stroke={edge.color}
                  strokeWidth={edge.from.depth === 0 ? 2.6 : 1.9}
                  strokeOpacity={0.82}
                />
              );
            })}

            {/* Interactive Nodes */}
            {layout.nodes.map((item) => {
              const isSelected = selectedId === item.node.id;
              const textLines = wrapLines(item.node.label, item.depth === 0 ? 22 : 24);
              const cy = item.y + item.height / 2;
              return (
                <g key={item.node.id} data-node-interactive="true" className="cursor-pointer">
                  <rect
                    x={item.x}
                    y={item.y}
                    width={item.width}
                    height={item.height}
                    rx={item.depth === 0 ? 14 : 10}
                    fill={item.palette.bg}
                    stroke={isSelected ? '#4f46e5' : item.palette.border}
                    strokeWidth={isSelected ? 3 : item.depth === 0 ? 2.2 : 1.6}
                    onClick={() => setSelectedId(item.node.id)}
                  />
                  <text
                    x={item.x + 14}
                    y={textLines.length === 1 ? cy + 4.5 : cy - 3}
                    fill={item.palette.text}
                    fontSize={item.depth === 0 ? 13 : 12}
                    fontWeight={item.depth === 0 ? 700 : 600}
                    fontFamily="Inter, system-ui, sans-serif"
                    onClick={() => setSelectedId(item.node.id)}
                  >
                    {textLines.map((ln, li) => (
                      <tspan key={li} x={item.x + 14} dy={li === 0 ? 0 : 15}>
                        {ln}
                      </tspan>
                    ))}
                  </text>

                  {/* Collapse / Expand Branch Toggle */}
                  {item.totalChildCount > 0 && (
                    <g
                      data-node-interactive="true"
                      transform={`translate(${item.x + item.width + 2}, ${cy})`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        toggleCollapse(item.node.id);
                      }}
                    >
                      <circle
                        cx={10}
                        cy={0}
                        r={10}
                        fill={item.hasHiddenChildren ? item.palette.border : '#ffffff'}
                        stroke={item.palette.border}
                        strokeWidth={1.6}
                      />
                      <text
                        x={10}
                        y={3.5}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={700}
                        fontFamily="Inter, system-ui, sans-serif"
                        fill={item.hasHiddenChildren ? '#ffffff' : item.palette.border}
                      >
                        {item.hasHiddenChildren ? `+${item.totalChildCount}` : '−'}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        {/* Hint pill */}
        <div className="pointer-events-none absolute bottom-2.5 left-3 rounded-lg border border-line bg-surface/90 px-2.5 py-1 text-[11px] text-ink-muted">
          Kéo để di chuyển • Nhấn vào ô bất kỳ để xem tóm tắt • Bấm nút (− / +) để thu gọn nhánh
        </div>

        {/* Detail Summary Card */}
        {selectedLayoutNode && (
          <div
            data-node-interactive="true"
            className="absolute right-3 top-3 z-20 max-h-[85%] w-72 overflow-y-auto rounded-xl border border-line-strong bg-surface p-4 shadow-xl sm:w-80"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1 text-[11px] text-ink-muted">
                  {selectedLayoutNode.path.slice(0, -1).map((seg, i) => (
                    <React.Fragment key={i}>
                      <span className="max-w-[95px] truncate">{seg}</span>
                      <ChevronRight className="h-3 w-3 shrink-0" />
                    </React.Fragment>
                  ))}
                </div>
                <h4 className="mt-1 text-sm font-bold text-ink">{selectedLayoutNode.node.label}</h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
                aria-label="Đóng thẻ chi tiết"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="reading-prose mt-3 rounded-lg border border-line bg-surface-muted/50 p-3 text-ink-secondary">
              {selectedLayoutNode.node.summary ? (
                <MathText text={selectedLayoutNode.node.summary} block />
              ) : (
                <p className="text-sm text-ink-muted">
                  Nhánh kiến thức thuộc chủ đề <strong>{tree.label}</strong>
                  {selectedLayoutNode.totalChildCount > 0
                    ? `, gồm ${selectedLayoutNode.totalChildCount} ý nhỏ liên kết trực tiếp.`
                    : '.'}
                </p>
              )}
            </div>

            {selectedLayoutNode.totalChildCount > 0 && (
              <div className="mt-3 space-y-1.5">
                <p className="text-xs font-semibold text-ink-muted">
                  Các nhánh con ({selectedLayoutNode.totalChildCount}):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedLayoutNode.node.children.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        if (collapsed.has(selectedLayoutNode.node.id)) {
                          toggleCollapse(selectedLayoutNode.node.id);
                        }
                        setSelectedId(ch.id);
                      }}
                      className="rounded-lg border border-line bg-surface-muted px-2.5 py-1 text-left text-xs font-medium text-ink transition-colors hover:border-accent-500 hover:text-accent-600"
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default InteractiveMindmap;
