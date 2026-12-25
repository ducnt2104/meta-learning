import { useEffect, useMemo, useState } from 'react';
import { Code2, Pause, Play, RotateCcw, SkipBack, SkipForward, Sparkles, Zap } from 'lucide-react';
import { MathText } from '@/components/MathText';
import { useTheme } from '@/contexts/ThemeContext';
import { clamp, safeDiv } from './labMath';
import { LabQuickQuizCard, type QuickQuizQuestion } from './LabQuickQuizCard';

type LabTab = 'dp' | 'graph' | 'sort';
type DpProblem = 'knapsack' | 'lis' | 'lcs' | 'grid';

const DEFAULT_SORT_SEED = [42, 18, 75, 29, 91, 14, 63, 35, 58, 22];

const ALGO_QUIZ: QuickQuizQuestion[] = [
  {
    id: 'algo-legacy-q1',
    question: 'Với bài toán Cái túi 0/1 gồm $n$ đồ vật và sức chứa $W$, độ phức tạp thời gian của bảng Quy hoạch động chuẩn là bao nhiêu?',
    options: ['$O(n + W)$', '$O(n \\cdot W)$', '$O(2^n)$', '$O(n \\log n)$'],
    answerIndex: 1,
    explanation: 'Bảng $dp[i][w]$ gồm $(n+1) \\times (W+1)$ trạng thái và mỗi ô tính trong $O(1)$, nên tổng độ phức tạp là $O(n \\cdot W)$.',
  },
  {
    id: 'algo-legacy-q2',
    question: 'Thuật toán Dijkstra yêu cầu điều kiện gì trên trọng số cạnh đồ thị để luôn tìm ra đường đi ngắn nhất chính xác?',
    options: [
      'Đồ thị phải là cây nhị phân',
      'Trọng số các cạnh phải không âm ($w \\ge 0$)',
      'Đồ thị chỉ có tối đa 10 đỉnh',
      'Mọi cạnh phải có trọng số bằng 1',
    ],
    answerIndex: 1,
    explanation: 'Dijkstra tham lam chốt đỉnh có khoảng cách nhỏ nhất hiện tại; nếu có cạnh âm thì đỉnh đã chốt vẫn có thể bị rút ngắn sau đó.',
  },
  {
    id: 'algo-legacy-q3',
    question: 'Thuật toán MergeSort đảm bảo độ phức tạp thời gian trong trường hợp xấu nhất là bao nhiêu?',
    options: ['$O(n)$', '$O(n \\log n)$', '$O(n^2)$', '$O(\\log n)$'],
    answerIndex: 1,
    explanation: 'MergeSort luôn chia đôi mảng thành $\\log_2 n$ tầng và trộn mỗi tầng trong $O(n)$, nên trường hợp xấu nhất vẫn là $O(n \\log n)$.',
  },
];

interface DpStep {
  table: number[][];
  rowLabels: string[];
  colLabels: string[];
  cur: [number, number];
  sources: Array<[number, number]>;
  note: string;
}

const CODE_SNIPPETS: Record<DpProblem, { cpp: string; py: string }> = {
  knapsack: {
    cpp: `for (int i = 1; i <= n; i++)\n  for (int w = 0; w <= W; w++) {\n    dp[i][w] = dp[i-1][w];\n    if (w >= wt[i-1])\n      dp[i][w] = max(dp[i][w], dp[i-1][w-wt[i-1]] + val[i-1]);\n  }`,
    py: `for i in range(1, n + 1):\n    for w in range(W + 1):\n        dp[i][w] = dp[i-1][w]\n        if w >= wt[i-1]:\n            dp[i][w] = max(dp[i][w], dp[i-1][w-wt[i-1]] + val[i-1])`,
  },
  lis: {
    cpp: `vector<int> dp(n, 1);\nfor (int i = 0; i < n; i++)\n  for (int j = 0; j < i; j++)\n    if (a[j] < a[i]) dp[i] = max(dp[i], dp[j] + 1);`,
    py: `dp = [1] * len(a)\nfor i in range(len(a)):\n    for j in range(i):\n        if a[j] < a[i]:\n            dp[i] = max(dp[i], dp[j] + 1)`,
  },
  lcs: {
    cpp: `for (int i = 1; i <= m; i++)\n  for (int j = 1; j <= n; j++)\n    if (A[i-1] == B[j-1]) dp[i][j] = dp[i-1][j-1] + 1;\n    else dp[i][j] = max(dp[i-1][j], dp[i][j-1]);`,
    py: `for i in range(1, m + 1):\n    for j in range(1, n + 1):\n        if A[i-1] == B[j-1]: dp[i][j] = dp[i-1][j-1] + 1\n        else: dp[i][j] = max(dp[i-1][j], dp[i][j-1])`,
  },
  grid: {
    cpp: `for (int i = 0; i < r; i++)\n  for (int j = 0; j < c; j++) {\n    if (i==0 && j==0) dp[i][j] = g[0][0];\n    else dp[i][j] = g[i][j] + min(up, left);\n  }`,
    py: `for i in range(r):\n    for j in range(c):\n        if i==0 and j==0: dp[i][j] = g[0][0]\n        else: dp[i][j] = g[i][j] + min(up, left)`,
  },
};

function buildDpSteps(problem: DpProblem): DpStep[] {
  const clone = (m: number[][]) => m.map((r) => [...r]);
  const steps: DpStep[] = [];

  if (problem === 'knapsack') {
    const wt = [1, 2, 3];
    const val = [6, 10, 12];
    const W = 5;
    const dp = Array.from({ length: wt.length + 1 }, () => Array(W + 1).fill(0));
    const rL = ['0', 'i1(1,6)', 'i2(2,10)', 'i3(3,12)'];
    const cL = ['0', '1', '2', '3', '4', '5'];
    for (let i = 1; i <= wt.length; i++) {
      for (let w = 0; w <= W; w++) {
        const srcs: Array<[number, number]> = [[i - 1, w]];
        let best = dp[i - 1][w];
        let note = `dp[${i}][${w}] = dp[${i - 1}][${w}] = ${best}`;
        if (w >= wt[i - 1]) {
          srcs.push([i - 1, w - wt[i - 1]]);
          const take = dp[i - 1][w - wt[i - 1]] + val[i - 1];
          if (take > best) {
            best = take;
            note = `Chọn vật ${i}: max(${dp[i - 1][w]}, dp[${i - 1}][${w - wt[i - 1]}] + ${val[i - 1]}) = ${best}`;
          }
        }
        dp[i][w] = best;
        steps.push({ table: clone(dp), rowLabels: rL, colLabels: cL, cur: [i, w], sources: srcs, note });
      }
    }
    return steps;
  }

  if (problem === 'lis') {
    const a = [3, 1, 5, 2, 6, 4, 9];
    const dp = [Array(a.length).fill(1)];
    const cL = a.map((v, i) => `a[${i}]=${v}`);
    const rL = ['dp'];
    for (let i = 0; i < a.length; i++) {
      let best = 1;
      const srcs: Array<[number, number]> = [];
      for (let j = 0; j < i; j++) {
        if (a[j] < a[i]) {
          srcs.push([0, j]);
          if (dp[0][j] + 1 > best) best = dp[0][j] + 1;
        }
      }
      dp[0][i] = best;
      steps.push({
        table: clone(dp),
        rowLabels: rL,
        colLabels: cL,
        cur: [0, i],
        sources: srcs,
        note: `i=${i} (a[i]=${a[i]}): LIS kết thúc tại i = ${best}`,
      });
    }
    return steps;
  }

  if (problem === 'lcs') {
    const A = 'ABCBD';
    const B = 'BDCAB';
    const dp = Array.from({ length: A.length + 1 }, () => Array(B.length + 1).fill(0));
    const rL = ['∅', ...A.split('')];
    const cL = ['∅', ...B.split('')];
    for (let i = 1; i <= A.length; i++) {
      for (let j = 1; j <= B.length; j++) {
        if (A[i - 1] === B[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1] + 1;
          steps.push({
            table: clone(dp), rowLabels: rL, colLabels: cL, cur: [i, j], sources: [[i - 1, j - 1]],
            note: `'${A[i - 1]}' == '${B[j - 1]}' → dp[${i}][${j}] = dp[${i - 1}][${j - 1}] + 1 = ${dp[i][j]}`,
          });
        } else {
          dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
          steps.push({
            table: clone(dp), rowLabels: rL, colLabels: cL, cur: [i, j], sources: [[i - 1, j], [i, j - 1]],
            note: `'${A[i - 1]}' != '${B[j - 1]}' → max(${dp[i - 1][j]}, ${dp[i][j - 1]}) = ${dp[i][j]}`,
          });
        }
      }
    }
    return steps;
  }

  const g = [
    [1, 3, 1, 2],
    [2, 5, 1, 4],
    [4, 2, 1, 1],
  ];
  const dp = Array.from({ length: g.length }, () => Array(g[0].length).fill(0));
  const rL = ['r0', 'r1', 'r2'];
  const cL = ['c0', 'c1', 'c2', 'c3'];
  for (let i = 0; i < g.length; i++) {
    for (let j = 0; j < g[0].length; j++) {
      const srcs: Array<[number, number]> = [];
      if (i === 0 && j === 0) dp[i][j] = g[0][0];
      else if (i === 0) { dp[i][j] = dp[i][j - 1] + g[i][j]; srcs.push([i, j - 1]); }
      else if (j === 0) { dp[i][j] = dp[i - 1][j] + g[i][j]; srcs.push([i - 1, j]); }
      else {
        dp[i][j] = Math.min(dp[i - 1][j], dp[i][j - 1]) + g[i][j];
        srcs.push([i - 1, j], [i, j - 1]);
      }
      steps.push({
        table: clone(dp), rowLabels: rL, colLabels: cL, cur: [i, j], sources: srcs,
        note: `Ô (${i},${j}) trọng số ${g[i][j]} → tổng nhỏ nhất = ${dp[i][j]}`,
      });
    }
  }
  return steps;
}

const GRAPH_NODES = [
  { id: 0, label: '0', x: 70, y: 120 },
  { id: 1, label: '1', x: 190, y: 45 },
  { id: 2, label: '2', x: 190, y: 195 },
  { id: 3, label: '3', x: 330, y: 45 },
  { id: 4, label: '4', x: 330, y: 195 },
  { id: 5, label: '5', x: 450, y: 120 },
];
const GRAPH_EDGES = [
  [0, 1, 4], [0, 2, 2], [1, 2, 1], [1, 3, 5],
  [2, 3, 8], [2, 4, 10], [3, 4, 2], [3, 5, 6], [4, 5, 3],
] as const;

function buildGraphTrace(algo: 'bfs' | 'dfs' | 'dijkstra') {
  const adj: Array<Array<{ to: number; w: number }>> = Array.from({ length: 6 }, () => []);
  for (const [u, v, w] of GRAPH_EDGES) {
    adj[u].push({ to: v, w });
    adj[v].push({ to: u, w });
  }
  const trace: Array<{ visited: number[]; active: number; dist: number[]; note: string }> = [];

  if (algo === 'bfs') {
    const q = [0];
    const vis = new Set([0]);
    const dist = Array(6).fill(Infinity); dist[0] = 0;
    while (q.length > 0) {
      const u = q.shift()!;
      trace.push({ visited: [...vis], active: u, dist: [...dist], note: `BFS thăm đỉnh ${u} (d=${dist[u]})` });
      for (const e of adj[u]) {
        if (!vis.has(e.to)) {
          vis.add(e.to); dist[e.to] = dist[u] + 1; q.push(e.to);
        }
      }
    }
    return trace;
  }

  if (algo === 'dfs') {
    const vis = new Set<number>();
    const st = [0];
    const dist = Array(6).fill(0);
    while (st.length > 0) {
      const u = st.pop()!;
      if (vis.has(u)) continue;
      vis.add(u);
      trace.push({ visited: [...vis], active: u, dist: [...dist], note: `DFS đi sâu vào đỉnh ${u}` });
      for (const e of [...adj[u]].reverse()) {
        if (!vis.has(e.to)) st.push(e.to);
      }
    }
    return trace;
  }

  const dist = Array(6).fill(Infinity); dist[0] = 0;
  const vis = new Set<number>();
  for (let iter = 0; iter < 6; iter++) {
    let u = -1;
    for (let i = 0; i < 6; i++) if (!vis.has(i) && (u === -1 || dist[i] < dist[u])) u = i;
    if (u === -1 || dist[u] === Infinity) break;
    vis.add(u);
    trace.push({ visited: [...vis], active: u, dist: [...dist], note: `Dijkstra chốt đỉnh ${u} với khoảng cách ngắn nhất ${dist[u]}` });
    for (const e of adj[u]) {
      if (dist[u] + e.w < dist[e.to]) {
        dist[e.to] = dist[u] + e.w;
      }
    }
  }
  return trace;
}

function buildSortSteps(algo: 'quick' | 'merge', input: number[]) {
  const frames: Array<{ arr: number[]; hi: number[]; note: string }> = [{ arr: [...input], hi: [], note: 'Mảng ban đầu' }];
  const a = [...input];
  if (algo === 'quick') {
    const qs = (l: number, r: number) => {
      if (l >= r) return;
      const p = a[r]; let i = l;
      for (let j = l; j < r; j++) {
        if (a[j] < p) { [a[i], a[j]] = [a[j], a[i]]; frames.push({ arr: [...a], hi: [i, j, r], note: `Hoán đổi ${a[i]} ↔ ${a[j]} (pivot=${p})` }); i++; }
      }
      [a[i], a[r]] = [a[r], a[i]];
      frames.push({ arr: [...a], hi: [i], note: `Đặt pivot=${p} về đúng vị trí ${i}` });
      qs(l, i - 1); qs(i + 1, r);
    };
    qs(0, a.length - 1);
  } else {
    const ms = (l: number, r: number) => {
      if (l >= r) return;
      const m = (l + r) >> 1;
      ms(l, m); ms(m + 1, r);
      const tmp = a.slice(l, m + 1);
      const tmp2 = a.slice(m + 1, r + 1);
      let i = 0, j = 0, k = l;
      while (i < tmp.length && j < tmp2.length) a[k++] = tmp[i] <= tmp2[j] ? tmp[i++] : tmp2[j++];
      while (i < tmp.length) a[k++] = tmp[i++];
      while (j < tmp2.length) a[k++] = tmp2[j++];
      frames.push({ arr: [...a], hi: Array.from({ length: r - l + 1 }, (_, x) => l + x), note: `Trộn đoạn [${l}..${r}]` });
    };
    ms(0, a.length - 1);
  }
  frames.push({ arr: [...a], hi: [], note: 'Hoàn tất sắp xếp!' });
  return frames;
}

export default function AlgorithmStudioLab() {
  const { effectiveReducedMotion } = useTheme();
  const [tab, setTab] = useState<LabTab>('dp');
  const [dpProb, setDpProb] = useState<DpProblem>('knapsack');
  const [lang, setLang] = useState<'cpp' | 'py'>('cpp');
  const [graphAlgo, setGraphAlgo] = useState<'bfs' | 'dfs' | 'dijkstra'>('dijkstra');
  const [sortAlgo, setSortAlgo] = useState<'quick' | 'merge'>('quick');
  const [speedMs, setSpeedMs] = useState(500);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  const dpSteps = useMemo(() => buildDpSteps(dpProb), [dpProb]);
  const graphTrace = useMemo(() => buildGraphTrace(graphAlgo), [graphAlgo]);
  const [sortSeed, setSortSeed] = useState<number[]>([...DEFAULT_SORT_SEED]);
  const sortSteps = useMemo(() => buildSortSteps(sortAlgo, sortSeed), [sortAlgo, sortSeed]);

  const maxStep = Math.max(0, tab === 'dp' ? dpSteps.length - 1 : tab === 'graph' ? graphTrace.length - 1 : sortSteps.length - 1);

  useEffect(() => {
    setStepIdx(0);
    setPlaying(false);
  }, [tab, dpProb, graphAlgo, sortAlgo, sortSeed]);

  useEffect(() => {
    if (effectiveReducedMotion && playing) {
      setPlaying(false);
    }
  }, [effectiveReducedMotion, playing]);

  useEffect(() => {
    if (!playing || effectiveReducedMotion) return;
    if (stepIdx >= maxStep) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => setStepIdx((s) => Math.min(maxStep, s + 1)), clamp(speedMs, 150, 1000));
    return () => window.clearTimeout(t);
  }, [playing, effectiveReducedMotion, stepIdx, maxStep, speedMs]);

  const handleReset = () => {
    setPlaying(false);
    setStepIdx(0);
    setSpeedMs(500);
    if (tab === 'sort') {
      setSortSeed([...DEFAULT_SORT_SEED]);
    }
  };

  const curDp = dpSteps[Math.min(stepIdx, dpSteps.length - 1)];
  const curGraph = graphTrace[Math.min(stepIdx, graphTrace.length - 1)];
  const curSort = sortSteps[Math.min(stepIdx, sortSteps.length - 1)];
  const progressPct = Math.round(safeDiv(stepIdx, Math.max(1, maxStep), 1) * 100);
  const speedRatio = safeDiv(500, speedMs, 1);

  const activeComplexityLatex =
    tab === 'dp'
      ? dpProb === 'knapsack'
        ? '$$dp[i][w] = \\max(dp[i-1][w],\\; dp[i-1][w-w_i]+v_i), \\quad \\mathcal{O}(n \\cdot W)$$'
        : dpProb === 'lis'
          ? '$$dp[i] = 1 + \\max_{j < i,\\; a_j < a_i} dp[j], \\quad \\mathcal{O}(n^2)$$'
          : dpProb === 'lcs'
            ? '$$dp[i][j] = \\begin{cases} dp[i-1][j-1]+1 & A_i=B_j \\\\ \\max(dp[i-1][j],dp[i][j-1]) & A_i \\neq B_j \\end{cases}, \\quad \\mathcal{O}(mn)$$'
            : '$$dp[i][j] = g[i][j] + \\min(dp[i-1][j], dp[i][j-1]), \\quad \\mathcal{O}(r \\cdot c)$$'
      : tab === 'graph'
        ? graphAlgo === 'dijkstra'
          ? '$$d[v] = \\min(d[v],\\; d[u] + w(u,v)), \\quad \\mathcal{O}((V+E)\\log V)$$'
          : '$$\\text{Duyệt đồ thị } \\text{BFS / DFS}: \\quad \\mathcal{O}(V + E)$$'
        : sortAlgo === 'quick'
          ? '$$T_{\\text{avg}}(n) = \\mathcal{O}(n \\log n), \\quad T_{\\text{worst}}(n) = \\mathcal{O}(n^2)$$'
          : '$$T(n) = 2T(n/2) + \\mathcal{O}(n) = \\mathcal{O}(n \\log n)$$';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-xl bg-zinc-100 p-1 text-xs font-medium dark:bg-zinc-800">
          {[
            { id: 'dp' as LabTab, label: 'Quy hoạch động (DP)' },
            { id: 'graph' as LabTab, label: 'Đồ thị (BFS/DFS/Dijkstra)' },
            { id: 'sort' as LabTab, label: 'Sắp xếp (Quick/Merge)' },
          ].map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`rounded-lg px-3 py-1.5 ${tab === t.id ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-500'}`}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={stepIdx <= 0}
            onClick={() => {
              setPlaying(false);
              setStepIdx((s) => Math.max(0, s - 1));
            }}
            className="btn-secondary px-2 py-1.5 text-xs disabled:opacity-40"
            title="Bước trước"
            aria-label="Bước trước"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={effectiveReducedMotion}
            onClick={() => {
              if (stepIdx >= maxStep) setStepIdx(0);
              setPlaying((p) => !p);
            }}
            className="btn-accent px-3 py-1.5 text-xs disabled:opacity-45"
          >
            {playing && !effectiveReducedMotion ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing && !effectiveReducedMotion ? 'Tạm dừng' : 'Chạy mô phỏng'}
          </button>
          <button
            type="button"
            disabled={stepIdx >= maxStep}
            onClick={() => {
              setPlaying(false);
              setStepIdx((s) => Math.min(maxStep, s + 1));
            }}
            className="btn-secondary px-2 py-1.5 text-xs disabled:opacity-40"
            title="Bước kế tiếp"
            aria-label="Bước kế tiếp"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={handleReset} className="btn-secondary px-2.5 py-1.5 text-xs" title="Đặt lại từ đầu">
            <RotateCcw className="h-3.5 w-3.5" /> Đặt lại
          </button>
          <label className="flex items-center gap-1.5 text-[11px] text-ink-secondary">
            <span>Tốc độ</span>
            <input
              type="range"
              min={150}
              max={1000}
              step={50}
              value={1150 - speedMs}
              onChange={(e) => setSpeedMs(clamp(1150 - Number(e.target.value), 150, 1000))}
              className="w-20 accent-accent-600"
              aria-label="Tốc độ mô phỏng thuật toán"
            />
            <span className="font-mono font-semibold">{speedRatio.toFixed(1)}×</span>
          </label>
        </div>
      </div>

      {tab === 'dp' && curDp && (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex flex-wrap gap-1.5">
              {([['knapsack', 'Cái túi 0/1'], ['lis', 'LIS'], ['lcs', 'LCS'], ['grid', 'Lưới 2D']] as const).map(([id, label]) => (
                <button key={id} type="button" onClick={() => setDpProb(id)} className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${dpProb === id ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/50 dark:text-accent-300' : 'border-zinc-200 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300'}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="border-collapse font-mono text-xs">
                <thead>
                  <tr>
                    <th className="border border-zinc-200 bg-zinc-100 px-3 py-1.5 dark:border-zinc-800 dark:bg-zinc-900">DP</th>
                    {curDp.colLabels.map((c, j) => (
                      <th key={j} className="border border-zinc-200 bg-zinc-100 px-3 py-1.5 dark:border-zinc-800 dark:bg-zinc-900">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {curDp.table.map((row, i) => (
                    <tr key={i}>
                      <th className="border border-zinc-200 bg-zinc-100 px-3 py-1.5 text-left dark:border-zinc-800 dark:bg-zinc-900">{curDp.rowLabels[i]}</th>
                      {row.map((val, j) => {
                        const isCur = curDp.cur[0] === i && curDp.cur[1] === j;
                        const isSrc = curDp.sources.some(([si, sj]) => si === i && sj === j);
                        return (
                          <td key={j} className={`border border-zinc-200 px-3 py-2 text-center font-bold transition-colors dark:border-zinc-800 ${isCur ? 'bg-accent-600 text-white' : isSrc ? 'bg-amber-200/80 text-amber-950 dark:bg-amber-900/60 dark:text-amber-200' : ''}`}>
                            {val}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="rounded-lg bg-zinc-100 px-3 py-2 text-xs text-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
              <Zap className="mr-1.5 inline h-3.5 w-3.5 text-accent-600" />
              <strong>Bước {stepIdx + 1}/{dpSteps.length}:</strong> {curDp.note}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-950 p-3.5 text-zinc-100 dark:border-zinc-800">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold"><Code2 className="h-3.5 w-3.5 text-accent-400" /> Công thức chuyển trạng thái</span>
              <div className="flex gap-1">
                <button type="button" onClick={() => setLang('cpp')} className={`rounded px-2 py-0.5 text-[10px] ${lang === 'cpp' ? 'bg-accent-600 text-white' : 'bg-zinc-800 text-zinc-400'}`}>C++</button>
                <button type="button" onClick={() => setLang('py')} className={`rounded px-2 py-0.5 text-[10px] ${lang === 'py' ? 'bg-accent-600 text-white' : 'bg-zinc-800 text-zinc-400'}`}>Python</button>
              </div>
            </div>
            <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-emerald-300">{CODE_SNIPPETS[dpProb][lang]}</pre>
          </div>
        </div>
      )}

      {tab === 'graph' && curGraph && (
        <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex gap-1.5">
            {([['dijkstra', 'Dijkstra (có trọng số)'], ['bfs', 'BFS'], ['dfs', 'DFS']] as const).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setGraphAlgo(id)} className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${graphAlgo === id ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300' : 'border-zinc-200 dark:border-zinc-700'}`}>{label}</button>
            ))}
          </div>
          <svg viewBox="0 0 520 240" className="h-60 w-full rounded-xl bg-zinc-50 dark:bg-zinc-900">
            {GRAPH_EDGES.map(([u, v, w], idx) => {
              const a = GRAPH_NODES[u]; const b = GRAPH_NODES[v];
              return (
                <g key={idx}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#71717a" strokeWidth={2} opacity={0.6} />
                  <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 6} textAnchor="middle" fontSize={11} className="fill-zinc-700 dark:fill-zinc-300 font-mono">{w}</text>
                </g>
              );
            })}
            {GRAPH_NODES.map((n) => {
              const isAct = curGraph.active === n.id;
              const isVis = curGraph.visited.includes(n.id);
              const d = curGraph.dist[n.id];
              return (
                <g key={n.id}>
                  <circle cx={n.x} cy={n.y} r={22} fill={isAct ? '#2563eb' : isVis ? '#10b981' : '#e4e4e7'} stroke="#18181b" strokeWidth={2} />
                  <text x={n.x} y={n.y + 4} textAnchor="middle" fontSize={13} fontWeight={700} fill={isAct || isVis ? '#fff' : '#18181b'}>{n.label}</text>
                  {graphAlgo !== 'dfs' && <text x={n.x} y={n.y + 36} textAnchor="middle" fontSize={10} className="fill-zinc-600 dark:fill-zinc-300 font-mono">d={d === Infinity ? '∞' : d}</text>}
                </g>
              );
            })}
          </svg>
          <p className="rounded-lg bg-zinc-100 px-3 py-2 text-xs text-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">{curGraph.note}</p>
        </div>
      )}

      {tab === 'sort' && curSort && (
        <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setSortAlgo('quick')} className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${sortAlgo === 'quick' ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300' : 'border-zinc-200 dark:border-zinc-700'}`}>QuickSort</button>
              <button type="button" onClick={() => setSortAlgo('merge')} className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${sortAlgo === 'merge' ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300' : 'border-zinc-200 dark:border-zinc-700'}`}>MergeSort</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSortSeed([15, 22, 28, 35, 42, 48, 55, 70, 64, 88])}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                <Sparkles className="h-3 w-3" /> Gần tăng dần
              </button>
              <button
                type="button"
                onClick={() => setSortSeed([95, 84, 76, 68, 59, 47, 38, 29, 21, 12])}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                Đảo ngược (Worst)
              </button>
              <button type="button" onClick={() => setSortSeed(Array.from({ length: 10 }, () => Math.floor(Math.random() * 88) + 12))} className="btn-secondary px-2.5 py-1 text-xs">
                Trộn mảng mới
              </button>
            </div>
          </div>
          <div className="flex h-48 items-end justify-center gap-2 rounded-xl bg-zinc-50 px-4 pb-4 pt-6 dark:bg-zinc-900">
            {curSort.arr.map((val, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <div className={`w-full rounded-t-md ${effectiveReducedMotion ? '' : 'transition-all'} ${curSort.hi.includes(i) ? 'bg-accent-600' : 'bg-emerald-500/80'}`} style={{ height: `${Math.max(12, val * 1.4)}px` }} />
                <span className="font-mono text-[10px] text-zinc-600 dark:text-zinc-300">{val}</span>
              </div>
            ))}
          </div>
          <p className="rounded-lg bg-zinc-100 px-3 py-2 text-xs text-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">{curSort.note}</p>
        </div>
      )}

      {/* Formula / Complexity & Live Metrics Strip */}
      <div className="rounded-xl border border-line bg-surface p-3.5 text-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-ink-muted">Công thức truy hồi & Độ phức tạp thuật toán</span>
          <span className="font-mono text-[11px] text-accent-600">
            Bước {stepIdx + 1}/{maxStep + 1} · Tiến độ {progressPct}%
          </span>
        </div>
        <div className="overflow-x-auto text-sm text-ink">
          <MathText text={activeComplexityLatex} />
        </div>
      </div>

      <LabQuickQuizCard
        labId="legacy-algorithm-studio"
        subject="tin_hoc"
        title="Kiểm tra nhanh Phòng mô phỏng Thuật toán (+30 MLC · +40 EXP)"
        questions={ALGO_QUIZ}
      />
    </div>
  );
}
