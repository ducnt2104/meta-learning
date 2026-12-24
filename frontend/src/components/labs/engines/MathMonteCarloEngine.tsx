import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Dices, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { formatLabNumber } from '@/labs-catalog/expr';
import { simComputeSync } from '@/labs-catalog/wasmBridge';

type McMode = 'pi_circle' | 'buffon' | 'clt' | 'binomial';

interface Dart {
  x: number;
  y: number;
  inCircle: boolean;
}
interface Needle {
  cx: number;
  cy: number;
  theta: number;
  crosses: boolean;
}

function pickParam(params: Record<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    if (k in params && Number.isFinite(params[k])) return params[k];
  }
  const lower = Object.entries(params).map(([k, v]) => [k.toLowerCase(), v] as const);
  for (const k of keys) {
    const f = lower.find(([lk]) => lk === k.toLowerCase());
    if (f && Number.isFinite(f[1])) return f[1];
  }
  return fallback;
}

function detectMcMode(scene: string): McMode {
  const s = scene.toLowerCase();
  if (s.includes('buffon') || s.includes('needle') || s.includes('kim')) return 'buffon';
  if (s.includes('clt') || s.includes('central') || s.includes('dice') || s.includes('gioi_han')) return 'clt';
  if (s.includes('binom') || s.includes('normal') || s.includes('poisson') || s.includes('dist') || s.includes('nhi_thuc') || s.includes('chuan'))
    return 'binomial';
  return 'pi_circle';
}

function binomialPmf(n: number, p: number): number[] {
  const out = new Array<number>(n + 1).fill(0);
  const q = 1 - p;
  if (p <= 0) {
    out[0] = 1;
    return out;
  }
  if (p >= 1) {
    out[n] = 1;
    return out;
  }
  let val = Math.pow(q, n);
  out[0] = val;
  for (let k = 1; k <= n; k++) {
    val *= ((n - k + 1) / k) * (p / q);
    out[k] = val;
  }
  return out;
}

export const MathMonteCarloEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  reduceMotion,
  isDark,
  onEngineEvent,
}) => {
  const initialMode = useMemo(() => detectMcMode(item.scene), [item.scene]);
  const [mode, setMode] = useState<McMode>(initialMode);
  const [playing, setPlaying] = useState(!reduceMotion);
  const [speed, setSpeed] = useState(12);
  const [stats, setStats] = useState({ total: 0, hits: 0, estimate: 0, extra: '' });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ w: 680, h: 380 });

  // Live simulation buffers in refs for zero-re-render 60FPS streaming
  const stateRef = useRef<{
    darts: Dart[];
    dartTotal: number;
    dartInside: number;
    piHistory: Array<{ n: number; pi: number }>;
    needles: Needle[];
    needleTotal: number;
    needleHits: number;
    cltMeans: number[];
    cltSum: number;
    cltSumSq: number;
    binomCounts: number[];
    binomTotal: number;
  }>({
    darts: [],
    dartTotal: 0,
    dartInside: 0,
    piHistory: [],
    needles: [],
    needleTotal: 0,
    needleHits: 0,
    cltMeans: [],
    cltSum: 0,
    cltSumSq: 0,
    binomCounts: [],
    binomTotal: 0,
  });

  // Parameters
  const needleLen = Math.max(0.2, Math.min(1.0, pickParam(params, ['needle_len', 'l', 'L', 'length'], 0.8)));
  const lineSpacing = Math.max(needleLen, pickParam(params, ['line_spacing', 'd', 'D', 'spacing'], 1.0));
  const cltSampleSize = Math.round(Math.max(1, Math.min(64, pickParam(params, ['sample_size', 'n', 'k', 'm'], 12))));
  const binomN = Math.round(Math.max(4, Math.min(40, pickParam(params, ['n', 'trials_n', 'steps'], 16))));
  const binomP = Math.max(0.05, Math.min(0.95, pickParam(params, ['p', 'prob', 'probability'], 0.5)));

  // Warm optional WASM reference check
  const wasmRefPi = useMemo(() => {
    const res = simComputeSync<{ pi_estimate?: number }>('math_monte_carlo', {
      mode: mode === 'buffon' ? 'buffon' : 'pi_circle',
      trials: 1000,
      needle_len: needleLen,
      line_spacing: lineSpacing,
    });
    return res?.pi_estimate ?? null;
  }, [mode, needleLen, lineSpacing]);

  const stepBatch = useCallback(
    (count: number) => {
      const st = stateRef.current;
      if (mode === 'pi_circle') {
        for (let i = 0; i < count; i++) {
          const x = Math.random();
          const y = Math.random();
          const inCircle = x * x + y * y <= 1;
          st.dartTotal += 1;
          if (inCircle) st.dartInside += 1;
          if (st.darts.length < 3200) st.darts.push({ x, y, inCircle });
          else st.darts[st.dartTotal % 3200] = { x, y, inCircle };
          if (st.dartTotal <= 50 || st.dartTotal % 25 === 0) {
            st.piHistory.push({ n: st.dartTotal, pi: (4 * st.dartInside) / st.dartTotal });
            if (st.piHistory.length > 180) st.piHistory.shift();
          }
        }
        const piEst = st.dartTotal > 0 ? (4 * st.dartInside) / st.dartTotal : 0;
        setStats({
          total: st.dartTotal,
          hits: st.dartInside,
          estimate: piEst,
          extra: `Sai số: ${formatLabNumber(Math.abs(piEst - Math.PI), 4)}`,
        });
      } else if (mode === 'buffon') {
        const rows = 5;
        for (let i = 0; i < count; i++) {
          const cx = Math.random();
          const cy = Math.random() * rows * lineSpacing;
          const theta = Math.random() * Math.PI;
          const halfY = 0.5 * needleLen * Math.sin(theta);
          const yLow = cy - halfY;
          const yHigh = cy + halfY;
          const crosses = Math.floor(yLow / lineSpacing) !== Math.floor(yHigh / lineSpacing);
          st.needleTotal += 1;
          if (crosses) st.needleHits += 1;
          const needle: Needle = { cx, cy: cy / (rows * lineSpacing), theta, crosses };
          if (st.needles.length < 650) st.needles.push(needle);
          else st.needles[st.needleTotal % 650] = needle;
        }
        const piEst =
          st.needleHits > 0 ? (2 * needleLen * st.needleTotal) / (lineSpacing * st.needleHits) : 0;
        setStats({
          total: st.needleTotal,
          hits: st.needleHits,
          estimate: piEst,
          extra: `Cắt vạch: ${st.needleHits}/${st.needleTotal}`,
        });
      } else if (mode === 'clt') {
        for (let i = 0; i < count; i++) {
          let sum = 0;
          for (let j = 0; j < cltSampleSize; j++) {
            sum += Math.floor(Math.random() * 6) + 1;
          }
          const mean = sum / cltSampleSize;
          st.cltMeans.push(mean);
          if (st.cltMeans.length > 4000) st.cltMeans.shift();
          st.cltSum += mean;
          st.cltSumSq += mean * mean;
        }
        const n = st.cltMeans.length;
        const empMean = n > 0 ? st.cltSum / n : 3.5;
        const empStd = Math.sqrt(Math.max(0, st.cltSumSq / Math.max(1, n) - empMean * empMean));
        setStats({
          total: n,
          hits: cltSampleSize,
          estimate: empMean,
          extra: `σ thực nghiệm = ${formatLabNumber(empStd, 3)}`,
        });
      } else {
        if (st.binomCounts.length !== binomN + 1) {
          st.binomCounts = new Array<number>(binomN + 1).fill(0);
          st.binomTotal = 0;
        }
        for (let i = 0; i < count; i++) {
          let succ = 0;
          for (let j = 0; j < binomN; j++) {
            if (Math.random() < binomP) succ += 1;
          }
          st.binomCounts[succ] += 1;
          st.binomTotal += 1;
        }
        const mean = binomN * binomP;
        const sd = Math.sqrt(binomN * binomP * (1 - binomP));
        setStats({
          total: st.binomTotal,
          hits: binomN,
          estimate: mean,
          extra: `μ = ${formatLabNumber(mean, 2)}, σ = ${formatLabNumber(sd, 2)}`,
        });
      }
    },
    [mode, needleLen, lineSpacing, cltSampleSize, binomN, binomP]
  );

  const resetSim = useCallback(() => {
    stateRef.current = {
      darts: [],
      dartTotal: 0,
      dartInside: 0,
      piHistory: [],
      needles: [],
      needleTotal: 0,
      needleHits: 0,
      cltMeans: [],
      cltSum: 0,
      cltSumSq: 0,
      binomCounts: new Array<number>(binomN + 1).fill(0),
      binomTotal: 0,
    };
    // Seed initial batch immediately so canvas is rich right from frame 1 (even with reduceMotion)
    stepBatch(180);
  }, [binomN, stepBatch]);

  useEffect(() => {
    setMode(initialMode);
  }, [item.id, initialMode]);

  useEffect(() => {
    resetSim();
  }, [mode, needleLen, lineSpacing, cltSampleSize, binomN, binomP, resetSim]);

  useEffect(() => {
    if (reduceMotion) setPlaying(false);
  }, [reduceMotion]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        sizeRef.current = {
          w: Math.max(280, Math.floor(entry.contentRect.width)),
          h: Math.max(280, Math.floor(entry.contentRect.height)),
        };
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let rafId = 0;
    let frameTick = 0;

    const render = () => {
      frameTick += 1;
      if (playing && !reduceMotion && frameTick % 2 === 0) {
        stepBatch(speed);
      }

      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(render);
        return;
      }
      const { w, h } = sizeRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = isDark ? '#0b1120' : '#f8fafc';
      ctx.fillRect(0, 0, w, h);

      const st = stateRef.current;

      if (mode === 'pi_circle') {
        const sqSize = Math.min(h - 36, w * 0.48 - 20);
        const sqX = 20;
        const sqY = (h - sqSize) * 0.5;

        // Unit square
        ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
        ctx.strokeStyle = isDark ? '#334155' : '#cbd5e1';
        ctx.lineWidth = 1.5;
        ctx.fillRect(sqX, sqY, sqSize, sqSize);
        ctx.strokeRect(sqX, sqY, sqSize, sqSize);

        // Quarter circle arc
        ctx.beginPath();
        ctx.moveTo(sqX, sqY + sqSize);
        ctx.arc(sqX, sqY + sqSize, sqSize, -Math.PI / 2, 0);
        ctx.closePath();
        ctx.fillStyle = isDark ? 'rgba(16,185,129,0.12)' : 'rgba(16,185,129,0.1)';
        ctx.fill();
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Darts
        for (const d of st.darts) {
          ctx.fillStyle = d.inCircle ? '#10b981' : '#f43f5e';
          ctx.fillRect(sqX + d.x * sqSize - 1.3, sqY + (1 - d.y) * sqSize - 1.3, 2.6, 2.6);
        }

        // Right convergence chart
        const gx = sqX + sqSize + 28;
        const gw = w - gx - 18;
        const gy = 28;
        const gh = h - 56;
        if (gw > 100) {
          ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
          ctx.strokeStyle = isDark ? '#1e293b' : '#e2e8f0';
          ctx.lineWidth = 1;
          ctx.fillRect(gx, gy, gw, gh);
          ctx.strokeRect(gx, gy, gw, gh);

          const piMin = 2.6;
          const piMax = 3.7;
          const toPy = (val: number) => gy + ((piMax - Math.max(piMin, Math.min(piMax, val))) / (piMax - piMin)) * gh;

          // Reference pi line
          const pyPi = toPy(Math.PI);
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(gx, pyPi);
          ctx.lineTo(gx + gw, pyPi);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#f59e0b';
          ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
          ctx.fillText('π = 3.14159', gx + 8, pyPi - 6);

          // History curve
          if (st.piHistory.length > 1) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            st.piHistory.forEach((pt, idx) => {
              const px = gx + (idx / (st.piHistory.length - 1)) * gw;
              const py = toPy(pt.pi);
              if (idx === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.stroke();
          }

          ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
          ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
          ctx.fillText('Đồ thị hội tụ ước lượng π̂(N)', gx + 8, gy + 16);
        }
      } else if (mode === 'buffon') {
        const pad = 24;
        const boardW = w - pad * 2;
        const boardH = h - pad * 2;
        const rows = 5;
        const rowPx = boardH / rows;
        const lenPx = (needleLen / lineSpacing) * rowPx;

        // Parallel floorboard lines
        ctx.fillStyle = isDark ? '#0f172a' : '#fffbeb';
        ctx.fillRect(pad, pad, boardW, boardH);
        ctx.strokeStyle = isDark ? 'rgba(245,158,11,0.45)' : 'rgba(180,83,9,0.45)';
        ctx.lineWidth = 2;
        for (let r = 0; r <= rows; r++) {
          const y = pad + r * rowPx;
          ctx.beginPath();
          ctx.moveTo(pad, y);
          ctx.lineTo(pad + boardW, y);
          ctx.stroke();
        }

        // Needles
        ctx.lineWidth = 2;
        for (const nd of st.needles) {
          const x = pad + 20 + nd.cx * (boardW - 40);
          const y = pad + nd.cy * boardH;
          const dx = 0.5 * lenPx * Math.cos(nd.theta);
          const dy = 0.5 * lenPx * Math.sin(nd.theta);
          ctx.strokeStyle = nd.crosses ? '#10b981' : isDark ? 'rgba(148,163,184,0.45)' : 'rgba(100,116,139,0.5)';
          ctx.beginPath();
          ctx.moveTo(x - dx, y - dy);
          ctx.lineTo(x + dx, y + dy);
          ctx.stroke();
        }
      } else if (mode === 'clt') {
        // Histogram of sample means + Theoretical Gaussian bell curve
        const padL = 44;
        const padR = 20;
        const padT = 26;
        const padB = 34;
        const pw = w - padL - padR;
        const ph = h - padT - padB;
        const bins = 24;
        const minX = 1;
        const maxX = 6;
        const binW = (maxX - minX) / bins;
        const counts = new Array<number>(bins).fill(0);
        for (const m of st.cltMeans) {
          const idx = Math.max(0, Math.min(bins - 1, Math.floor((m - minX) / binW)));
          counts[idx] += 1;
        }
        const total = Math.max(1, st.cltMeans.length);
        const mu = 3.5;
        const sigma = Math.sqrt(35 / 12 / cltSampleSize);
        const peakTheo = 1 / (sigma * Math.sqrt(2 * Math.PI));
        const maxDensity = Math.max(peakTheo * 1.18, ...counts.map((c) => c / (total * binW)));

        // Bars
        const bwPx = pw / bins;
        for (let i = 0; i < bins; i++) {
          const dens = counts[i] / (total * binW);
          const barH = (dens / maxDensity) * ph;
          const x = padL + i * bwPx;
          ctx.fillStyle = isDark ? 'rgba(99,102,241,0.58)' : 'rgba(79,70,229,0.45)';
          ctx.strokeStyle = isDark ? '#818cf8' : '#4f46e5';
          ctx.lineWidth = 1;
          ctx.fillRect(x + 1, padT + ph - barH, bwPx - 2, barH);
          ctx.strokeRect(x + 1, padT + ph - barH, bwPx - 2, barH);
        }

        // Theoretical Normal overlay
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let i = 0; i <= 140; i++) {
          const xVal = minX + ((maxX - minX) * i) / 140;
          const pdf = Math.exp(-0.5 * ((xVal - mu) / sigma) ** 2) / (sigma * Math.sqrt(2 * Math.PI));
          const px = padL + ((xVal - minX) / (maxX - minX)) * pw;
          const py = padT + ph - (pdf / maxDensity) * ph;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // X axis ticks
        ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
        ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        for (let t = 1; t <= 6; t++) {
          const px = padL + ((t - minX) / (maxX - minX)) * pw;
          ctx.fillText(String(t), px, padT + ph + 16);
        }
        ctx.textAlign = 'left';
        ctx.fillStyle = '#f59e0b';
        ctx.fillText(`Đường cong chuẩn lý thuyết N(3.5, σ²/${cltSampleSize})`, padL + 8, padT + 14);
      } else {
        // Binomial / Normal empirical + theoretical PMF
        const padL = 44;
        const padR = 20;
        const padT = 26;
        const padB = 34;
        const pw = w - padL - padR;
        const ph = h - padT - padB;
        const pmf = binomialPmf(binomN, binomP);
        const total = Math.max(1, st.binomTotal);
        const emp = st.binomCounts.map((c) => c / total);
        const maxP = Math.max(0.05, ...pmf, ...emp) * 1.18;
        const bw = pw / (binomN + 1);

        // 95% Normal CI band
        const mean = binomN * binomP;
        const sd = Math.sqrt(binomN * binomP * (1 - binomP));
        const ciLo = Math.max(0, mean - 1.96 * sd);
        const ciHi = Math.min(binomN, mean + 1.96 * sd);
        const ciX1 = padL + (ciLo / (binomN + 1)) * pw;
        const ciX2 = padL + ((ciHi + 1) / (binomN + 1)) * pw;
        ctx.fillStyle = isDark ? 'rgba(16,185,129,0.1)' : 'rgba(16,185,129,0.12)';
        ctx.fillRect(ciX1, padT, Math.max(2, ciX2 - ciX1), ph);

        // Empirical bars
        for (let k = 0; k <= binomN; k++) {
          const x = padL + k * bw;
          const bh = ((emp[k] ?? 0) / maxP) * ph;
          ctx.fillStyle = isDark ? 'rgba(56,189,248,0.58)' : 'rgba(14,165,233,0.48)';
          ctx.fillRect(x + 2, padT + ph - bh, Math.max(2, bw - 4), bh);

          // Theoretical dot
          const py = padT + ph - (pmf[k] / maxP) * ph;
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(x + bw * 0.5, py, 3.6, 0, Math.PI * 2);
          ctx.fill();

          if (binomN <= 20 || k % 2 === 0) {
            ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
            ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
            ctx.textAlign = 'center';
            ctx.fillText(String(k), x + bw * 0.5, padT + ph + 15);
          }
        }

        // Theoretical PMF polyline
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let k = 0; k <= binomN; k++) {
          const cx = padL + (k + 0.5) * bw;
          const py = padT + ph - (pmf[k] / maxP) * ph;
          if (k === 0) ctx.moveTo(cx, py);
          else ctx.lineTo(cx, py);
        }
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#f59e0b';
        ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText(`Nhị thức B(${binomN}, ${formatLabNumber(binomP, 2)}) · Vùng xanh = 95% CI`, padL + 8, padT + 14);
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [mode, playing, reduceMotion, speed, isDark, needleLen, lineSpacing, cltSampleSize, binomN, binomP, stepBatch]);

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-3 ${isDark ? 'border-slate-800 bg-slate-950/70 text-slate-100' : 'border-slate-200 bg-white text-slate-900'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'pi_circle', label: 'Ước lượng π' },
              { id: 'buffon', label: 'Kim Buffon' },
              { id: 'clt', label: 'Giới hạn trung tâm' },
              { id: 'binomial', label: 'Nhị thức – Chuẩn' },
            ] as Array<{ id: McMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                mode === m.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : isDark
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {m.id === 'clt' || m.id === 'binomial' ? <BarChart3 className="h-3 w-3" /> : <Dices className="h-3 w-3" />}
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSpeed((s) => (s === 6 ? 18 : s === 18 ? 45 : 6))}
            className={`rounded-lg px-2 py-1 font-mono text-[11px] font-semibold ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
          >
            {speed === 6 ? '1×' : speed === 18 ? '3×' : '8×'}
          </button>
          <button
            type="button"
            onClick={() => {
              stepBatch(150);
              onEngineEvent?.('mc_step', { mode, total: stats.total + 150 });
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
          >
            <Plus className="h-3 w-3" /> 150
          </button>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Tạm dừng' : 'Chạy'}
          </button>
          <button
            type="button"
            onClick={resetSim}
            className={`rounded-lg p-1.5 text-xs ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            title="Chạy lại"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="relative h-[340px] sm:h-[390px] w-full overflow-hidden rounded-xl border border-indigo-500/20">
        <canvas ref={canvasRef} className="h-full w-full" />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-xs">
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-slate-900 text-slate-200' : 'bg-slate-50 text-slate-800'}`}>
          <div className="text-[10px] opacity-70">Số phép thử N</div>
          <div className="font-mono font-bold">{stats.total.toLocaleString('vi-VN')}</div>
        </div>
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
          <div className="text-[10px] opacity-75">
            {mode === 'pi_circle' || mode === 'buffon' ? 'Ước lượng π̂' : 'Kỳ vọng / Trung bình'}
          </div>
          <div className="font-mono font-bold">{formatLabNumber(stats.estimate, 5)}</div>
        </div>
        <div className={`col-span-2 sm:col-span-1 rounded-xl px-3 py-2 ${isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-800'}`}>
          <div className="text-[10px] opacity-75">
            Thống kê {wasmRefPi ? '· WASM sẵn sàng' : ''}
          </div>
          <div className="font-mono font-bold">{stats.extra}</div>
        </div>
      </div>
    </div>
  );
};

export default MathMonteCarloEngine;
