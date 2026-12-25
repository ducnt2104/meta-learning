import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Dna, Flame, Grid, Pause, Play, RotateCcw, Trees } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { simComputeSync } from '@/labs-catalog/wasmBridge';
import { useCanvasViewport, type CanvasFrameInfo } from '@/hooks/useCanvasViewport';
import { clamp, safeDiv, safeMod } from '../labMath';

type BioGenEcoMode = 'punnett' | 'hardy_weinberg' | 'ecosystem' | 'enzyme';

interface PunnettCell {
  genotype: string;
  phenotype: string;
}

interface PunnettResult {
  row_gametes: string[];
  col_gametes: string[];
  grid: PunnettCell[][];
  phenotype_ratios: Array<{ phenotype: string; count: number; percent: number }>;
}

interface LvPoint {
  t: number;
  prey: number;
  predator: number;
}

function pickParam(params: Record<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    const v = params[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return fallback;
}

function buildPunnettFallback(p1: string, p2: string): PunnettResult {
  const gametes = (g: string): string[] => {
    if (g.length === 4) {
      return [g[0] + g[2], g[0] + g[3], g[1] + g[2], g[1] + g[3]];
    }
    return [g[0] || 'A', g[1] || 'a'];
  };
  const norm = (a: string, b: string) => {
    if (a === a.toUpperCase() && b === b.toLowerCase()) return a + b;
    if (a === a.toLowerCase() && b === b.toUpperCase()) return b + a;
    return a <= b ? a + b : b + a;
  };
  const g1 = gametes(p1);
  const g2 = gametes(p2);
  const counts = new Map<string, number>();
  const grid: PunnettCell[][] = g1.map((a) =>
    g2.map((b) => {
      let geno = '';
      for (let i = 0; i < Math.min(a.length, b.length); i++) {
        geno += norm(a[i], b[i]);
      }
      let pheno = '';
      if (geno.length === 2) {
        pheno = geno[0] === geno[0].toUpperCase() ? `Trội (${geno[0]}-)` : `Lặn (${geno})`;
      } else {
        const t1 = geno[0] === geno[0].toUpperCase() ? 'A-' : 'aa';
        const t2 = geno[2] === geno[2].toUpperCase() ? 'B-' : 'bb';
        pheno = `${t1}${t2}`;
      }
      counts.set(pheno, (counts.get(pheno) ?? 0) + 1);
      return { genotype: geno, phenotype: pheno };
    }),
  );
  const total = Math.max(1, g1.length * g2.length);
  const phenotype_ratios = Array.from(counts.entries())
    .sort((x, y) => y[1] - x[1])
    .map(([phenotype, count]) => ({
      phenotype,
      count,
      percent: Number((safeDiv(count, total, 0) * 100).toFixed(1)),
    }));
  return { row_gametes: g1, col_gametes: g2, grid, phenotype_ratios };
}

function buildLotkaFallback(alpha: number, beta: number, delta: number, gamma: number, x0: number, y0: number): LvPoint[] {
  let x = x0;
  let y = y0;
  const dt = 0.06;
  const out: LvPoint[] = [];
  for (let i = 0; i < 220; i++) {
    out.push({ t: i * dt, prey: x, predator: y });
    const dx = alpha * x - beta * x * y;
    const dy = delta * x * y - gamma * y;
    const xMid = Math.max(0.1, x + 0.5 * dt * dx);
    const yMid = Math.max(0.1, y + 0.5 * dt * dy);
    const dx2 = alpha * xMid - beta * xMid * yMid;
    const dy2 = delta * xMid * yMid - gamma * yMid;
    x = Math.max(0.2, Math.min(180, x + dt * dx2));
    y = Math.max(0.2, Math.min(180, y + dt * dy2));
  }
  return out;
}

const PARENT_OPTIONS = ['AA', 'Aa', 'aa', 'AaBb', 'AABb', 'Aabb', 'aabb'];

export const BioGeneticsEcologyEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
}) => {
  const initialMode: BioGenEcoMode = useMemo(() => {
    const s = `${item.scene} ${item.title}`.toLowerCase();
    if (s.includes('hardy') || s.includes('quần thể') || s.includes('tần số alen') || s.includes('tiến hóa')) {
      return 'hardy_weinberg';
    }
    if (s.includes('lotka') || s.includes('ecol') || s.includes('sinh thái') || s.includes('lưới thức ăn') || s.includes('logistic') || s.includes('vật ăn thịt')) {
      return 'ecosystem';
    }
    if (s.includes('enzyme') || s.includes('enzim') || s.includes('michaelis') || s.includes('quang hợp')) {
      return 'enzyme';
    }
    return 'punnett';
  }, [item.scene, item.title]);

  const [mode, setMode] = useState<BioGenEcoMode>(initialMode);
  const [parent1, setParent1] = useState('AaBb');
  const [parent2, setParent2] = useState('AaBb');
  const [highlightPheno, setHighlightPheno] = useState<string | null>(null);
  const [playing, setPlaying] = useState(!reduceMotion);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  // Hardy-Weinberg params
  const pFreq = clamp(pickParam(params, ['p', 'p_freq', 'allele_p', 'freq_A'], 0.6), 0.02, 0.98);
  const qFreq = 1 - pFreq;
  const wRec = clamp(pickParam(params, ['w_aa', 'fitness_aa', 'selection'], 0.85), 0.1, 1.5);

  // Lotka-Volterra params
  const alpha = clamp(pickParam(params, ['alpha', 'r_prey', 'birth_rate'], 1.1), 0.1, 5);
  const beta = clamp(pickParam(params, ['beta', 'predation', 'a'], 0.35), 0.02, 3);
  const delta = clamp(pickParam(params, ['delta', 'conversion', 'c'], 0.12), 0.02, 3);
  const gamma = clamp(pickParam(params, ['gamma', 'death_rate', 'd'], 0.42), 0.08, 5);
  const prey0 = clamp(pickParam(params, ['prey0', 'x0', 'n_prey'], 12), 2, 120);
  const pred0 = clamp(pickParam(params, ['pred0', 'y0', 'n_pred'], 4), 1, 120);

  // Enzyme params
  const vmax = clamp(pickParam(params, ['vmax', 'Vmax', 'v_max'], 100), 10, 500);
  const km = clamp(pickParam(params, ['km', 'Km', 'k_m'], 12), 1, 120);
  const inhConc = clamp(pickParam(params, ['inhibitor', 'inhibitor_conc', 'I'], 8), 0, 100);

  const punnettData = useMemo<PunnettResult>(() => {
    const wasm = simComputeSync<PunnettResult>('bio_genetics', {
      mode: 'punnett',
      parent1,
      parent2,
    });
    if (wasm && Array.isArray(wasm.grid) && wasm.grid.length > 0) return wasm;
    return buildPunnettFallback(parent1, parent2);
  }, [parent1, parent2]);

  const hwHistory = useMemo(() => {
    const wasm = simComputeSync<{
      history?: Array<{ generation: number; p: number; freq_AA: number; freq_Aa: number; freq_aa: number }>;
    }>('bio_genetics', {
      mode: 'hardy_weinberg',
      p_freq: pFreq,
      w_AA: 1.0,
      w_Aa: 1.0,
      w_aa: wRec,
      generations: 35,
    });
    if (wasm?.history && wasm.history.length > 2) return wasm.history;
    const hist: Array<{ generation: number; p: number; freq_AA: number; freq_Aa: number; freq_aa: number }> = [];
    let cur = pFreq;
    for (let g = 0; g <= 35; g++) {
      const q = 1 - cur;
      const aa = cur * cur;
      const het = 2 * cur * q;
      const rec = q * q;
      const wBar = Math.max(1e-6, aa + het + rec * wRec);
      hist.push({ generation: g, p: cur, freq_AA: aa, freq_Aa: het, freq_aa: rec });
      cur = clamp(safeDiv(aa + 0.5 * het, wBar, cur), 0, 1);
    }
    return hist;
  }, [pFreq, wRec]);

  const lvSeries = useMemo<LvPoint[]>(() => {
    const wasm = simComputeSync<{ series?: LvPoint[] }>('bio_dynamics', {
      mode: 'lotka_volterra',
      alpha,
      beta,
      delta,
      gamma,
      prey0,
      pred0,
      steps: 220,
    });
    if (wasm?.series && wasm.series.length > 20) return wasm.series;
    return buildLotkaFallback(alpha, beta, delta, gamma, prey0, pred0);
  }, [alpha, beta, delta, gamma, prey0, pred0]);

  // Canvas animation for Hardy-Weinberg, Ecosystem (Lotka-Volterra), and Enzyme Kinetics via useCanvasViewport
  const drawFrame = useCallback(
    (ctx: CanvasRenderingContext2D, frame: CanvasFrameInfo) => {
      if (mode === 'punnett') return;
      const W = Math.max(320, frame.width);
      const H = Math.max(290, frame.height);
      const tick = frame.time * 39;

      ctx.fillStyle = isDark ? '#020617' : '#f8fafc';
      ctx.fillRect(0, 0, W, H);

      if (mode === 'hardy_weinberg') {
        const gridW = W * 0.42;
        const pad = 20;
        const fAA = pFreq * pFreq;
        const fAa = 2 * pFreq * qFreq;
        const nAA = Math.round(fAA * 100);
        const nAa = Math.round(fAa * 100);
        const cell = Math.min((gridW - 30) / 10, (H - 72) / 10);

        ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
        ctx.font = '700 12px ui-sans-serif, system-ui';
        ctx.fillText('Quần thể 100 cá thể (p² : 2pq : q²)', pad, 24);

        for (let i = 0; i < 100; i++) {
          const row = Math.floor(i / 10);
          const col = i % 10;
          const cx = pad + col * cell + cell * 0.5;
          const cy = 42 + row * cell + cell * 0.5;
          ctx.fillStyle = i < nAA ? '#10b981' : i < nAA + nAa ? '#38bdf8' : '#f59e0b';
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(4, cell * 0.34), 0, Math.PI * 2);
          ctx.fill();
        }

        const gx0 = gridW + 30;
        const gw = Math.max(60, W - gx0 - 20);
        const gy0 = 42;
        const gh = Math.max(60, H - 84);
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.2)' : 'rgba(100,116,139,0.25)';
        ctx.strokeRect(gx0, gy0, gw, gh);

        ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
        ctx.font = '700 12px ui-sans-serif, system-ui';
        ctx.fillText(`Diễn biến 35 thế hệ (w_aa = ${wRec.toFixed(2)})`, gx0, 24);

        const histDen = Math.max(1, hwHistory.length - 1);
        const drawLine = (key: 'freq_AA' | 'freq_Aa' | 'freq_aa', color: string) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          hwHistory.forEach((h, idx) => {
            const x = gx0 + safeDiv(idx, histDen, 0) * gw;
            const y = gy0 + gh - clamp(h[key], 0, 1) * gh;
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.stroke();
        };
        drawLine('freq_AA', '#10b981');
        drawLine('freq_Aa', '#38bdf8');
        drawLine('freq_aa', '#f59e0b');

        ctx.font = '600 11px ui-monospace, monospace';
        ctx.fillStyle = '#10b981';
        ctx.fillText(`AA: ${(fAA * 100).toFixed(1)}%`, gx0, H - 14);
        ctx.fillStyle = '#38bdf8';
        ctx.fillText(`Aa: ${(fAa * 100).toFixed(1)}%`, gx0 + 95, H - 14);
        ctx.fillStyle = '#f59e0b';
        ctx.fillText(`aa: ${(qFreq * qFreq * 100).toFixed(1)}%`, gx0 + 190, H - 14);
      } else if (mode === 'ecosystem') {
        const habW = W * 0.48 - 20;
        const habH = H - 36;
        const seriesLen = Math.max(1, lvSeries.length);
        const curIdx = Math.floor(safeMod(tick, seriesLen));
        const cur = lvSeries[curIdx] ?? lvSeries[0] ?? { t: 0, prey: prey0, predator: pred0 };

        ctx.fillStyle = isDark ? '#052e16' : '#ecfdf5';
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(14, 18, habW, habH, 12);
        ctx.fill();
        ctx.stroke();

        const preyN = Math.min(48, Math.max(2, Math.round(cur.prey * 1.4)));
        const predN = Math.min(26, Math.max(1, Math.round(cur.predator * 1.4)));

        for (let i = 0; i < preyN; i++) {
          const px = 26 + ((Math.sin(i * 1.9 + tick * 0.04) * 0.5 + 0.5) * Math.max(10, habW - 24));
          const py = 36 + ((Math.cos(i * 2.7 + tick * 0.03) * 0.5 + 0.5) * Math.max(10, habH - 44));
          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          ctx.arc(px, py, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let j = 0; j < predN; j++) {
          const px = 26 + ((Math.cos(j * 3.1 + tick * 0.055) * 0.5 + 0.5) * Math.max(10, habW - 24));
          const py = 36 + ((Math.sin(j * 2.3 + tick * 0.045) * 0.5 + 0.5) * Math.max(10, habH - 44));
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath();
          ctx.moveTo(px, py - 6.5);
          ctx.lineTo(px + 6, py + 5.5);
          ctx.lineTo(px - 6, py + 5.5);
          ctx.closePath();
          ctx.fill();
        }

        ctx.fillStyle = isDark ? '#d1fae5' : '#065f46';
        ctx.font = '700 11px ui-monospace, monospace';
        ctx.fillText(`Con mồi: ${cur.prey.toFixed(1)} · Vật ăn thịt: ${cur.predator.toFixed(1)}`, 24, H - 26);

        const gx = habW + 32;
        const gw = Math.max(60, W - gx - 18);
        const gy = 34;
        const gh = Math.max(60, H - 68);
        const maxPop = Math.max(
          10,
          ...lvSeries.map((pt) => Math.max(Number.isFinite(pt.prey) ? pt.prey : 0, Number.isFinite(pt.predator) ? pt.predator : 0)),
        );
        const seriesDen = Math.max(1, lvSeries.length - 1);

        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.2)' : 'rgba(100,116,139,0.24)';
        ctx.strokeRect(gx, gy, gw, gh);
        ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
        ctx.font = '700 11px ui-sans-serif, system-ui';
        ctx.fillText('Dao động quần thể Lotka-Volterra', gx, 22);

        const plotCurve = (key: 'prey' | 'predator', color: string) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 2.3;
          ctx.beginPath();
          lvSeries.forEach((pt, idx) => {
            const x = gx + safeDiv(idx, seriesDen, 0) * gw;
            const y = gy + gh - clamp(safeDiv(pt[key], maxPop, 0), 0, 1) * (gh - 8);
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.stroke();
        };
        plotCurve('prey', '#22c55e');
        plotCurve('predator', '#f43f5e');

        const curX = gx + safeDiv(curIdx, seriesDen, 0) * gw;
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(curX, gy);
        ctx.lineTo(curX, gy + gh);
        ctx.stroke();
      } else {
        const gx = 48;
        const gw = Math.max(80, W - 70);
        const gy = 36;
        const gh = Math.max(80, H - 78);
        const sMax = Math.max(1, km * 8);
        const kmApp = km * (1 + inhConc / 10);

        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.25)' : 'rgba(100,116,139,0.3)';
        ctx.strokeRect(gx, gy, gw, gh);
        ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
        ctx.font = '700 12px ui-sans-serif, system-ui';
        ctx.fillText('Động học Enzyme Michaelis-Menten: V = Vmax·[S]/(Km + [S])', gx, 22);

        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = '#94a3b8';
        ctx.beginPath();
        ctx.moveTo(gx, gy + 12);
        ctx.lineTo(gx + gw, gy + 12);
        ctx.stroke();
        ctx.setLineDash([]);

        const drawMM = (kVal: number, color: string) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          for (let i = 0; i <= 80; i++) {
            const s = (sMax * i) / 80;
            const v = safeDiv(vmax * s, kVal + s, 0);
            const x = gx + safeDiv(s, sMax, 0) * gw;
            const y = gy + gh - clamp(safeDiv(v, vmax * 1.1, 0), 0, 1) * gh;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        };
        drawMM(km, '#10b981');
        if (inhConc > 0) drawMM(kmApp, '#f59e0b');

        ctx.fillStyle = '#10b981';
        ctx.font = '600 11px ui-monospace, monospace';
        ctx.fillText(`Không ức chế (Km=${km.toFixed(1)})`, gx + 8, H - 16);
        if (inhConc > 0) {
          ctx.fillStyle = '#f59e0b';
          ctx.fillText(`Ức chế cạnh tranh (Km'=${kmApp.toFixed(1)})`, gx + 190, H - 16);
        }
      }
    },
    [mode, isDark, pFreq, qFreq, wRec, hwHistory, lvSeries, prey0, pred0, vmax, km, inhConc],
  );

  const viewport = useCanvasViewport({
    playing: mode === 'ecosystem' && playing && !reduceMotion,
    defaultWidth: 640,
    defaultHeight: 350,
    onFrame: mode === 'punnett' ? undefined : drawFrame,
  });
  const effectiveReduce = reduceMotion || viewport.effectiveReducedMotion;

  useEffect(() => {
    if (mode !== 'punnett') {
      viewport.redraw();
    }
  }, [mode, drawFrame, viewport.redraw]);

  const handleLocalReset = () => {
    setMode(initialMode);
    setParent1('AaBb');
    setParent2('AaBb');
    setHighlightPheno(null);
    setPlaying(!effectiveReduce);
    for (const p of item.preset_params) {
      setParam(p.key, p.default);
    }
    viewport.resetClock();
  };

  return (
    <div
      className={`w-full rounded-2xl border overflow-hidden ${
        isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Top Switcher */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs ${
          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['punnett', 'Bảng Punnett', Grid],
              ['hardy_weinberg', 'Hardy-Weinberg', Dna],
              ['ecosystem', 'Hệ sinh thái L-V', Trees],
              ['enzyme', 'Động học Enzyme', Flame],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
                mode === m
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : isDark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {mode === 'punnett' && (
            <div className="flex items-center gap-1.5">
              <select
                value={parent1}
                onChange={(e) => setParent1(e.target.value)}
                className={`px-2 py-1 rounded-lg border font-mono text-[11px] ${
                  isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300'
                }`}
              >
                {PARENT_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    P₁: {g}
                  </option>
                ))}
              </select>
              <span>×</span>
              <select
                value={parent2}
                onChange={(e) => setParent2(e.target.value)}
                className={`px-2 py-1 rounded-lg border font-mono text-[11px] ${
                  isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300'
                }`}
              >
                {PARENT_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    P₂: {g}
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === 'ecosystem' && (
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              disabled={effectiveReduce}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              } disabled:opacity-40`}
            >
              {playing && !effectiveReduce ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'Tạm dừng' : 'Chạy'}
            </button>
          )}

          <button
            type="button"
            onClick={handleLocalReset}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
            }`}
            title="Đặt lại mô phỏng di truyền – sinh thái"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
          </button>
        </div>
      </div>

      {/* Body Stage */}
      {mode === 'punnett' ? (
        <div className="p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-7 overflow-x-auto">
            <table className="w-full border-collapse text-center font-mono text-xs">
              <thead>
                <tr>
                  <th className="p-2 text-[10px] opacity-60">P₁ \ P₂</th>
                  {punnettData.col_gametes.map((g, idx) => (
                    <th key={idx} className="p-2 font-bold text-sky-400">
                      {g}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {punnettData.grid.map((row, rIdx) => (
                  <tr key={rIdx}>
                    <th className="p-2 font-bold text-emerald-400">{punnettData.row_gametes[rIdx]}</th>
                    {row.map((cell, cIdx) => {
                      const active = !highlightPheno || highlightPheno === cell.phenotype;
                      return (
                        <td
                          key={cIdx}
                          onMouseEnter={() => setHighlightPheno(cell.phenotype)}
                          onMouseLeave={() => setHighlightPheno(null)}
                          className={`p-2 rounded-lg border transition-all cursor-pointer ${
                            active
                              ? isDark
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-slate-100'
                                : 'bg-emerald-50 border-emerald-300 text-slate-900'
                              : isDark
                                ? 'bg-slate-900/50 border-slate-800 opacity-35'
                                : 'bg-slate-50 border-slate-200 opacity-35'
                          }`}
                        >
                          <div className="font-bold text-sm">{cell.genotype}</div>
                          <div className="text-[10px] opacity-75">{cell.phenotype}</div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:col-span-5 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wide opacity-75">Tỉ lệ kiểu hình đời con F₁</div>
            {punnettData.phenotype_ratios.map((pr, idx) => (
              <div
                key={pr.phenotype}
                onMouseEnter={() => setHighlightPheno(pr.phenotype)}
                onMouseLeave={() => setHighlightPheno(null)}
                className={`p-2 rounded-xl border cursor-pointer transition-colors ${
                  highlightPheno === pr.phenotype
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : isDark
                      ? 'border-slate-800 bg-slate-900/60'
                      : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold mb-1">
                  <span>{pr.phenotype}</span>
                  <span className="font-mono">
                    {pr.count}/{punnettData.row_gametes.length * punnettData.col_gametes.length} ({pr.percent}%)
                  </span>
                </div>
                <div className={`h-2 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${pr.percent}%`,
                      background: ['#10b981', '#38bdf8', '#f59e0b', '#ec4899'][idx % 4],
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div ref={viewport.containerRef} className="relative h-[330px] sm:h-[360px] w-full">
          <canvas ref={viewport.canvasRef} className="w-full h-full block" />
        </div>
      )}
    </div>
  );
};

export default BioGeneticsEcologyEngine;
