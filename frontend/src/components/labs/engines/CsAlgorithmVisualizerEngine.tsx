import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
} from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { simComputeSync } from '@/labs-catalog/wasmBridge';
import { useTheme } from '@/contexts/ThemeContext';
import { clamp, safeDiv } from '../labMath';

type AlgoCategory = 'sort' | 'graph' | 'dp' | 'tree';

interface TraceFrame {
  label: string;
  array?: number[];
  highlightIndices?: number[];
  pivotIndex?: number;
  currentNode?: number;
  visitedNodes?: number[];
  pathNodes?: number[];
  distances?: Array<number | null>;
  dpRow?: number;
  dpTable?: number[][];
  treeNodes?: number[];
  treeVisited?: number[];
  querySum?: number;
}

const DEFAULT_GRAPH_EDGES: Array<{ u: number; v: number; w: number }> = [
  { u: 0, v: 1, w: 4 },
  { u: 0, v: 2, w: 2 },
  { u: 1, v: 2, w: 1 },
  { u: 1, v: 3, w: 5 },
  { u: 2, v: 3, w: 8 },
  { u: 2, v: 4, w: 10 },
  { u: 3, v: 4, w: 2 },
  { u: 3, v: 5, w: 6 },
  { u: 4, v: 5, w: 3 },
];

const GRAPH_POS: Array<{ x: number; y: number }> = [
  { x: 90, y: 155 },
  { x: 215, y: 65 },
  { x: 215, y: 245 },
  { x: 370, y: 65 },
  { x: 370, y: 245 },
  { x: 495, y: 155 },
];

function pickParam(params: Record<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    const v = params[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return fallback;
}

function buildSortFrames(algo: string, initArr: number[]): TraceFrame[] {
  const wasm = simComputeSync<{
    steps?: Array<{ array?: number[]; pivot_idx?: number; left?: number; right?: number; heap_size?: number }>;
    sorted?: number[];
  }>('cs_algo_trace', { algo, array: initArr });

  const frames: TraceFrame[] = [{ label: `Mảng ban đầu (${initArr.length} phần tử)`, array: [...initArr] }];

  if (wasm?.steps && wasm.steps.length > 0) {
    wasm.steps.forEach((st, idx) => {
      if (Array.isArray(st.array)) {
        frames.push({
          label: `Bước ${idx + 1}: ${
            st.pivot_idx !== undefined
              ? `Phân hoạch quanh chốt vị trí ${st.pivot_idx}`
              : st.left !== undefined
                ? `Trộn đoạn [${st.left}..${st.right}]`
                : `Vun đống (kích thước heap = ${st.heap_size ?? st.array.length})`
          }`,
          array: st.array,
          pivotIndex: st.pivot_idx,
          highlightIndices:
            st.left !== undefined && st.right !== undefined
              ? Array.from({ length: Math.max(0, st.right - st.left) }, (_, k) => st.left! + k)
              : st.pivot_idx !== undefined
                ? [st.pivot_idx]
                : [],
        });
      }
    });
    if (Array.isArray(wasm.sorted)) {
      frames.push({ label: 'Hoàn tất sắp xếp tăng dần!', array: wasm.sorted, highlightIndices: wasm.sorted.map((_, i) => i) });
    }
    return frames;
  }

  // Deterministic QuickSort TS fallback
  const a = [...initArr];
  const qs = (lo: number, hi: number) => {
    if (lo >= hi) return;
    const pivot = a[hi];
    let i = lo;
    for (let j = lo; j < hi; j++) {
      if (a[j] <= pivot) {
        [a[i], a[j]] = [a[j], a[i]];
        i++;
      }
    }
    [a[i], a[hi]] = [a[hi], a[i]];
    frames.push({
      label: `Phân hoạch [${lo}..${hi}], chốt = ${pivot} tại vị trí ${i}`,
      array: [...a],
      pivotIndex: i,
      highlightIndices: [lo, hi],
    });
    qs(lo, i - 1);
    qs(i + 1, hi);
  };
  qs(0, a.length - 1);
  frames.push({ label: 'Hoàn tất sắp xếp!', array: [...a], highlightIndices: a.map((_, i) => i) });
  return frames;
}

function buildGraphFrames(algo: string, start: number, goal: number): TraceFrame[] {
  const wasm = simComputeSync<{
    steps?: Array<{ current?: number; dist?: Array<number | null>; visited_order?: number[] }>;
    path?: number[];
    cost?: number | null;
  }>('cs_algo_trace', { algo, node_count: 6, start, goal });

  const frames: TraceFrame[] = [
    {
      label: `Khởi tạo ${algo.toUpperCase()} từ đỉnh ${start} → đích ${goal}`,
      currentNode: start,
      visitedNodes: [start],
      distances: [0, 1, 2, 3, 4, 5].map((i) => (i === start ? 0 : null)),
    },
  ];

  if (wasm?.steps && wasm.steps.length > 0) {
    const seen = new Set<number>([start]);
    wasm.steps.forEach((st, idx) => {
      if (typeof st.current === 'number') seen.add(st.current);
      frames.push({
        label: `Bước ${idx + 1}: Duyệt đỉnh ${st.current ?? 0} và cập nhật các đỉnh kề`,
        currentNode: st.current,
        visitedNodes: st.visited_order ?? Array.from(seen),
        distances: st.dist,
      });
    });
    frames.push({
      label:
        wasm.path && wasm.path.length > 0
          ? `Tìm thấy đường đi: ${wasm.path.join(' → ')}${wasm.cost != null ? ` (Tổng trọng số = ${wasm.cost})` : ''}`
          : 'Hoàn tất duyệt đồ thị',
      visitedNodes: Array.from(seen),
      pathNodes: wasm.path ?? [],
      distances: wasm.steps[wasm.steps.length - 1]?.dist,
    });
    return frames;
  }

  // Dijkstra TS fallback
  const n = 6;
  const dist: Array<number | null> = Array(n).fill(null);
  const parent: Array<number | null> = Array(n).fill(null);
  const used = Array(n).fill(false);
  dist[start] = 0;
  const visited: number[] = [];

  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    for (let i = 0; i < n; i++) {
      if (!used[i] && dist[i] !== null && (u === -1 || (dist[i] as number) < (dist[u] as number))) u = i;
    }
    if (u === -1) break;
    used[u] = true;
    visited.push(u);
    for (const e of DEFAULT_GRAPH_EDGES) {
      const next = e.u === u ? e.v : e.v === u ? e.u : -1;
      if (next >= 0) {
        const cand = (dist[u] as number) + e.w;
        if (dist[next] === null || cand < (dist[next] as number)) {
          dist[next] = cand;
          parent[next] = u;
        }
      }
    }
    frames.push({
      label: `Bước ${iter + 1}: Chốt đỉnh ${u} (d[${u}] = ${dist[u]})`,
      currentNode: u,
      visitedNodes: [...visited],
      distances: [...dist],
    });
  }
  const path: number[] = [];
  let cur: number | null = goal;
  while (cur !== null) {
    path.push(cur);
    if (cur === start) break;
    cur = parent[cur];
  }
  path.reverse();
  frames.push({
    label: `Đường đi ngắn nhất: ${path.join(' → ')} (Chi phí = ${dist[goal] ?? '∞'})`,
    visitedNodes: visited,
    pathNodes: path[0] === start ? path : [],
    distances: dist,
  });
  return frames;
}

function buildDpFrames(capacity: number): TraceFrame[] {
  const weights = [2, 3, 4, 5];
  const values = [3, 4, 5, 8];
  const cap = Math.max(4, Math.min(12, Math.round(capacity)));
  const wasm = simComputeSync<{ dp_table?: number[][]; max_value?: number; chosen_items?: number[] }>('cs_algo_trace', {
    algo: 'dp_knapsack',
    weights,
    values,
    capacity: cap,
  });

  let table = wasm?.dp_table;
  if (!table || table.length === 0) {
    table = Array.from({ length: weights.length + 1 }, () => Array(cap + 1).fill(0));
    for (let i = 1; i <= weights.length; i++) {
      for (let c = 0; c <= cap; c++) {
        table[i][c] = table[i - 1][c];
        if (weights[i - 1] <= c) {
          table[i][c] = Math.max(table[i][c], table[i - 1][c - weights[i - 1]] + values[i - 1]);
        }
      }
    }
  }

  return table.map((row, rIdx) => ({
    label:
      rIdx === 0
        ? `Khởi tạo hàng cơ sở DP[0][0..${cap}] = 0`
        : `Xét vật ${rIdx} (w=${weights[rIdx - 1]}, v=${values[rIdx - 1]}) → Max hiện tại = ${row[cap]}`,
    dpRow: rIdx,
    dpTable: table,
  }));
}

function buildSegTreeFrames(arr: number[], ql: number, qr: number): TraceFrame[] {
  const n = arr.length;
  let size = 1;
  while (size < n) size <<= 1;
  const wasm = simComputeSync<{ tree?: number[]; range_sum?: number; visited_nodes?: Array<{ node: number }> }>(
    'cs_algo_trace',
    { algo: 'segtree', array: arr, query_l: ql, query_r: qr },
  );

  let tree = wasm?.tree;
  let visited = wasm?.visited_nodes?.map((x) => x.node) ?? [];
  let sum = wasm?.range_sum ?? 0;

  if (!tree || tree.length < 2 * size) {
    tree = Array(2 * size).fill(0);
    arr.forEach((v, i) => {
      tree![size + i] = v;
    });
    for (let i = size - 1; i >= 1; i--) tree[i] = tree[2 * i] + tree[2 * i + 1];
    visited = [];
    sum = 0;
    let l = ql + size;
    let r = qr + size;
    while (l <= r) {
      if (l % 2 === 1) {
        sum += tree[l];
        visited.push(l);
        l++;
      }
      if (r % 2 === 0) {
        sum += tree[r];
        visited.push(r);
        r--;
      }
      l >>= 1;
      r >>= 1;
    }
  }

  const frames: TraceFrame[] = [
    { label: `Cây phân đoạn (Segment Tree) cho mảng [${arr.join(', ')}]`, treeNodes: tree, treeVisited: [], querySum: 0 },
  ];
  visited.forEach((node, idx) => {
    frames.push({
      label: `Truy vấn đoạn [${ql}..${qr}]: Cộng nút #${node} (giá trị ${tree![node]})`,
      treeNodes: tree,
      treeVisited: visited.slice(0, idx + 1),
      querySum: visited.slice(0, idx + 1).reduce((acc, k) => acc + (tree![k] ?? 0), 0),
    });
  });
  frames.push({
    label: `Hoàn tất truy vấn tổng [${ql}..${qr}] = ${sum} trong O(log n)!`,
    treeNodes: tree,
    treeVisited: visited,
    querySum: sum,
  });
  return frames;
}

export const CsAlgorithmVisualizerEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
  onEngineEvent,
}) => {
  const { effectiveReducedMotion } = useTheme();
  const effectiveReduce = reduceMotion || effectiveReducedMotion;
  const initialConfig = useMemo<{ cat: AlgoCategory; sub: string }>(() => {
    const s = `${item.scene} ${item.title}`.toLowerCase();
    if (s.includes('sort') || s.includes('sắp xếp')) {
      const sub = s.includes('merge') ? 'mergesort' : s.includes('heap') ? 'heapsort' : 'quicksort';
      return { cat: 'sort', sub };
    }
    if (s.includes('dp') || s.includes('quy hoạch động') || s.includes('ba lô') || s.includes('knapsack') || s.includes('lis') || s.includes('lcs')) {
      return { cat: 'dp', sub: 'dp_knapsack' };
    }
    if (s.includes('segtree') || s.includes('fenwick') || s.includes('bit') || s.includes('cây phân đoạn')) {
      return { cat: 'tree', sub: 'segtree' };
    }
    const sub = s.includes('bfs') ? 'bfs' : s.includes('dfs') ? 'dfs' : s.includes('astar') || s.includes('a*') ? 'astar' : 'dijkstra';
    return { cat: 'graph', sub };
  }, [item.scene, item.title]);

  const [category, setCategory] = useState<AlgoCategory>(initialConfig.cat);
  const [subAlgo, setSubAlgo] = useState<string>(initialConfig.sub);
  const [seed, setSeed] = useState(1);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(750);
  const [startNode, setStartNode] = useState(0);
  const [goalNode, setGoalNode] = useState(5);

  useEffect(() => {
    setCategory(initialConfig.cat);
    setSubAlgo(initialConfig.sub);
    setStepIdx(0);
    setPlaying(false);
  }, [initialConfig]);

  const arraySize = Math.max(6, Math.min(16, Math.round(pickParam(params, ['n', 'size', 'array_size', 'count'], 10))));
  const dpCap = pickParam(params, ['capacity', 'cap', 'W', 'max_weight'], 8);
  const queryL = Math.max(0, Math.min(7, Math.round(pickParam(params, ['query_l', 'l', 'left'], 1))));
  const queryR = Math.max(queryL, Math.min(7, Math.round(pickParam(params, ['query_r', 'r', 'right'], 5))));

  const inputArray = useMemo(() => {
    const out: number[] = [];
    let x = seed * 37 + 13;
    for (let i = 0; i < arraySize; i++) {
      x = (x * 1103515245 + 12345) & 0x7fffffff;
      out.push(8 + (x % 88));
    }
    return out;
  }, [arraySize, seed]);

  const frames = useMemo<TraceFrame[]>(() => {
    if (category === 'sort') return buildSortFrames(subAlgo, inputArray);
    if (category === 'graph') return buildGraphFrames(subAlgo, startNode, goalNode);
    if (category === 'dp') return buildDpFrames(dpCap);
    return buildSegTreeFrames([3, 1, 4, 1, 5, 9, 2, 6], queryL, queryR);
  }, [category, subAlgo, inputArray, startNode, goalNode, dpCap, queryL, queryR]);

  const safeIdx = Math.min(stepIdx, Math.max(0, frames.length - 1));
  const current = frames[safeIdx] ?? frames[0];

  useEffect(() => {
    if (effectiveReduce && playing) {
      setPlaying(false);
    }
  }, [effectiveReduce, playing]);

  useEffect(() => {
    if (!playing || effectiveReduce) return;
    const id = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev >= frames.length - 1) {
          setPlaying(false);
          onEngineEvent?.('sim_completed', { algo: subAlgo, steps: frames.length });
          return prev;
        }
        return prev + 1;
      });
    }, clamp(speedMs, 120, 1400));
    return () => window.clearInterval(id);
  }, [playing, effectiveReduce, speedMs, frames.length, subAlgo, onEngineEvent]);

  const handleLocalReset = () => {
    setPlaying(false);
    setCategory(initialConfig.cat);
    setSubAlgo(initialConfig.sub);
    setSeed(1);
    setStepIdx(0);
    setSpeedMs(750);
    setStartNode(0);
    setGoalNode(5);
    for (const p of item.preset_params) {
      setParam(p.key, p.default);
    }
  };

  const maxBar = current?.array ? Math.max(10, ...current.array) : 100;
  const speedMultiplier = safeDiv(750, speedMs, 1);

  return (
    <div
      className={`w-full rounded-2xl border overflow-hidden ${
        isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Top Category & Algorithm Picker */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs ${
          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['sort', 'Sắp xếp', 'quicksort'],
              ['graph', 'Đồ thị', 'dijkstra'],
              ['dp', 'Quy hoạch động', 'dp_knapsack'],
              ['tree', 'Segment Tree', 'segtree'],
            ] as const
          ).map(([c, label, defSub]) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCategory(c);
                setSubAlgo(defSub);
                setStepIdx(0);
                setPlaying(false);
              }}
              className={`px-2.5 py-1 rounded-lg font-medium ${
                category === c
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : isDark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {category === 'sort' && (
            <select
              value={subAlgo}
              onChange={(e) => {
                setSubAlgo(e.target.value);
                setStepIdx(0);
              }}
              className={`px-2 py-1 rounded-lg border text-[11px] ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300'
              }`}
            >
              <option value="quicksort">QuickSort O(n log n)</option>
              <option value="mergesort">MergeSort O(n log n)</option>
              <option value="heapsort">HeapSort O(n log n)</option>
            </select>
          )}
          {category === 'graph' && (
            <select
              value={subAlgo}
              onChange={(e) => {
                setSubAlgo(e.target.value);
                setStepIdx(0);
              }}
              className={`px-2 py-1 rounded-lg border text-[11px] ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300'
              }`}
            >
              <option value="dijkstra">Dijkstra (Ngắn nhất)</option>
              <option value="astar">A* Search (Heuristic)</option>
              <option value="bfs">BFS (Theo chiều rộng)</option>
              <option value="dfs">DFS (Theo chiều sâu)</option>
            </select>
          )}
          {category === 'sort' && (
            <button
              type="button"
              onClick={() => {
                setSeed((s) => s + 1);
                setStepIdx(0);
                setPlaying(false);
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5" /> Trộn mảng
            </button>
          )}
        </div>
      </div>

      {/* Main Visualization Stage */}
      <div className="min-h-[310px] p-4 flex flex-col justify-center">
        {category === 'sort' && current?.array && (
          <div className="h-[260px] flex items-end justify-center gap-1.5 sm:gap-2 px-2">
            {current.array.map((val, idx) => {
              const isPivot = current.pivotIndex === idx;
              const isHi = current.highlightIndices?.includes(idx);
              const isDone = safeIdx === frames.length - 1;
              const bg = isDone
                ? 'bg-emerald-500'
                : isPivot
                  ? 'bg-amber-400'
                  : isHi
                    ? 'bg-cyan-400'
                    : isDark
                      ? 'bg-slate-700'
                      : 'bg-slate-300';
              return (
                <div key={idx} className="flex-1 max-w-[44px] flex flex-col items-center gap-1">
                  <span className="text-[10px] font-mono font-bold opacity-80">{val}</span>
                  <div
                    className={`w-full rounded-t-lg ${effectiveReduce ? '' : 'transition-all duration-200'} ${bg}`}
                    style={{ height: `${Math.max(16, safeDiv(val, maxBar, 0.1) * 210)}px` }}
                  />
                  <span className="text-[9px] font-mono opacity-50">{idx}</span>
                </div>
              );
            })}
          </div>
        )}

        {category === 'graph' && (
          <div className="w-full flex flex-col items-center gap-2">
            <svg viewBox="0 0 585 305" className="w-full max-w-[600px] h-[250px]">
              {DEFAULT_GRAPH_EDGES.map((e, i) => {
                const a = GRAPH_POS[e.u];
                const b = GRAPH_POS[e.v];
                const path = current?.pathNodes ?? [];
                const onPath = path.some(
                  (node, idx) =>
                    idx < path.length - 1 &&
                    ((node === e.u && path[idx + 1] === e.v) || (node === e.v && path[idx + 1] === e.u)),
                );
                return (
                  <g key={i}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={onPath ? '#10b981' : isDark ? '#334155' : '#cbd5e1'}
                      strokeWidth={onPath ? 4.5 : 2.2}
                    />
                    <rect
                      x={(a.x + b.x) / 2 - 11}
                      y={(a.y + b.y) / 2 - 9}
                      width={22}
                      height={18}
                      rx={5}
                      fill={isDark ? '#0f172a' : '#f8fafc'}
                      stroke={onPath ? '#10b981' : isDark ? '#475569' : '#94a3b8'}
                    />
                    <text
                      x={(a.x + b.x) / 2}
                      y={(a.y + b.y) / 2 + 4}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill={onPath ? '#10b981' : isDark ? '#cbd5e1' : '#334155'}
                    >
                      {e.w}
                    </text>
                  </g>
                );
              })}

              {GRAPH_POS.map((pos, id) => {
                const isCur = current?.currentNode === id;
                const isPath = current?.pathNodes?.includes(id);
                const isVis = current?.visitedNodes?.includes(id);
                const distVal = current?.distances?.[id];
                const fill = isPath
                  ? '#10b981'
                  : isCur
                    ? '#f59e0b'
                    : isVis
                      ? '#06b6d4'
                      : isDark
                        ? '#1e293b'
                        : '#e2e8f0';
                return (
                  <g
                    key={id}
                    className="cursor-pointer"
                    onClick={() => {
                      if (id !== startNode) setGoalNode(id);
                      else setStartNode((id + 1) % 6);
                      setStepIdx(0);
                    }}
                  >
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={24}
                      fill={fill}
                      stroke={id === startNode ? '#38bdf8' : id === goalNode ? '#f43f5e' : '#ffffff'}
                      strokeWidth={id === startNode || id === goalNode ? 3.5 : 1.5}
                    />
                    <text
                      x={pos.x}
                      y={pos.y + 4}
                      textAnchor="middle"
                      fontSize="14"
                      fontWeight="800"
                      fill={isPath || isCur || isVis ? '#020617' : isDark ? '#f8fafc' : '#0f172a'}
                    >
                      {id}
                    </text>
                    <text
                      x={pos.x}
                      y={pos.y + 39}
                      textAnchor="middle"
                      fontSize="10"
                      fontFamily="monospace"
                      fill={isDark ? '#94a3b8' : '#475569'}
                    >
                      d={distVal === null || distVal === undefined || distVal < 0 ? '∞' : distVal}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="text-[11px] opacity-75">
              Nhấp vào bất kỳ đỉnh nào để đặt làm đích (Đỉnh bắt đầu: {startNode}, Đích: {goalNode})
            </div>
          </div>
        )}

        {category === 'dp' && current?.dpTable && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-center font-mono text-xs">
              <thead>
                <tr>
                  <th className="p-1.5 text-left opacity-70">Vật \ Sức chứa</th>
                  {current.dpTable[0].map((_, c) => (
                    <th key={c} className="p-1.5 text-cyan-400">
                      C={c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {current.dpTable.map((row, r) => {
                  const isActiveRow = r === current.dpRow;
                  const isPast = r <= (current.dpRow ?? 0);
                  return (
                    <tr key={r}>
                      <td className="p-1.5 text-left font-semibold whitespace-nowrap">
                        {r === 0 ? 'Cơ sở (0)' : `Vật #${r}`}
                      </td>
                      {row.map((val, c) => (
                        <td
                          key={c}
                          className={`p-1.5 border transition-colors ${
                            isActiveRow
                              ? 'bg-cyan-500/25 border-cyan-400 font-bold text-cyan-300'
                              : isPast
                                ? isDark
                                  ? 'bg-slate-900 border-slate-800'
                                  : 'bg-slate-50 border-slate-200'
                                : 'opacity-25 border-slate-800/40'
                          }`}
                        >
                          {isPast ? val : '·'}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {category === 'tree' && current?.treeNodes && (
          <div className="w-full flex flex-col items-center">
            <svg viewBox="0 0 600 240" className="w-full max-w-[620px] h-[230px]">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((idx) => {
                const level = Math.floor(Math.log2(idx));
                const posInLevel = idx - (1 << level);
                const cols = 1 << level;
                const x = ((posInLevel + 0.5) / cols) * 580 + 10;
                const y = 32 + level * 58;
                const leftChild = idx * 2;
                const rightChild = idx * 2 + 1;
                const visited = current.treeVisited?.includes(idx);

                const childCoord = (cIdx: number) => {
                  const lv = Math.floor(Math.log2(cIdx));
                  const p = cIdx - (1 << lv);
                  return { x: ((p + 0.5) / (1 << lv)) * 580 + 10, y: 32 + lv * 58 };
                };

                return (
                  <g key={idx}>
                    {leftChild < 16 && (
                      <line
                        x1={x}
                        y1={y}
                        x2={childCoord(leftChild).x}
                        y2={childCoord(leftChild).y}
                        stroke={isDark ? '#334155' : '#cbd5e1'}
                        strokeWidth={1.6}
                      />
                    )}
                    {rightChild < 16 && (
                      <line
                        x1={x}
                        y1={y}
                        x2={childCoord(rightChild).x}
                        y2={childCoord(rightChild).y}
                        stroke={isDark ? '#334155' : '#cbd5e1'}
                        strokeWidth={1.6}
                      />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={16}
                      fill={visited ? '#10b981' : isDark ? '#1e293b' : '#e2e8f0'}
                      stroke={visited ? '#6ee7b7' : '#06b6d4'}
                      strokeWidth={visited ? 2.5 : 1.4}
                    />
                    <text
                      x={x}
                      y={y + 4}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill={visited ? '#020617' : isDark ? '#f8fafc' : '#0f172a'}
                    >
                      {current.treeNodes?.[idx] ?? 0}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="text-xs font-mono text-emerald-400">
              Tổng đoạn truy vấn [{queryL}..{queryR}] hiện tại = {current.querySum ?? 0}
            </div>
          </div>
        )}
      </div>

      {/* Step Narration & Playback Transport Controls */}
      <div
        className={`px-3 py-2.5 border-t space-y-2 text-xs ${
          isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-2 text-cyan-500 font-medium">
          <GitBranch className="w-3.5 h-3.5 shrink-0" />
          <span>{current?.label}</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safeIdx <= 0}
              onClick={() => {
                setPlaying(false);
                setStepIdx((i) => Math.max(0, i - 1));
              }}
              className={`inline-flex items-center gap-0.5 px-2 py-1.5 rounded-lg border disabled:opacity-40 ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              }`}
              title="Bước trước"
              aria-label="Bước trước"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={effectiveReduce}
              onClick={() => {
                if (safeIdx >= frames.length - 1) setStepIdx(0);
                setPlaying((p) => !p);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-600 text-slate-950 font-semibold disabled:opacity-40"
              title={effectiveReduce ? 'Đang bật chế độ giảm chuyển động — hãy dùng nút Bước trước/Bước kế' : undefined}
            >
              {playing && !effectiveReduce ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing && !effectiveReduce ? 'Tạm dừng' : 'Chạy'}
            </button>
            <button
              type="button"
              disabled={safeIdx >= frames.length - 1}
              onClick={() => {
                setPlaying(false);
                setStepIdx((i) => Math.min(frames.length - 1, i + 1));
              }}
              className={`inline-flex items-center gap-0.5 px-2 py-1.5 rounded-lg border disabled:opacity-40 ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              }`}
              title="Bước kế"
              aria-label="Bước kế"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleLocalReset}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              }`}
              title="Đặt lại thuật toán"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
            </button>
          </div>

          <div className="flex items-center gap-2 flex-1 min-w-[140px]">
            <input
              type="range"
              min={0}
              max={Math.max(0, frames.length - 1)}
              value={safeIdx}
              onChange={(e) => {
                setPlaying(false);
                setStepIdx(Number(e.target.value));
              }}
              className="flex-1 accent-cyan-500"
              aria-label="Thanh tiến trình bước thuật toán"
            />
            <span className="font-mono text-[11px] whitespace-nowrap">
              {safeIdx + 1}/{frames.length}
            </span>
          </div>

          <label className="flex items-center gap-2 text-[11px] whitespace-nowrap">
            <span className="opacity-75">Tốc độ:</span>
            <input
              type="range"
              min={120}
              max={1400}
              step={40}
              value={1520 - speedMs}
              onChange={(e) => setSpeedMs(clamp(1520 - Number(e.target.value), 120, 1400))}
              className="w-24 accent-cyan-500"
              aria-label="Thanh trượt tốc độ mô phỏng"
            />
            <span className="font-mono font-semibold text-cyan-400 w-9 text-right">
              {speedMultiplier.toFixed(1)}×
            </span>
          </label>
        </div>
      </div>
    </div>
  );
};

export default CsAlgorithmVisualizerEngine;
