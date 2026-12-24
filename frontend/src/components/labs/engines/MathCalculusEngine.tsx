import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Layers, Pause, Play, RotateCcw } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { evalLabExpr, formatLabNumber } from '@/labs-catalog/expr';
import { simComputeSync } from '@/labs-catalog/wasmBridge';

type IntegralMethod = 'left' | 'midpoint' | 'right' | 'trapezoid' | 'simpson';

interface WasmCalcResult {
  x0?: number;
  f_x0?: number;
  f_prime_x0?: number;
  f_double_prime_x0?: number;
  curvature?: number;
  integral?: {
    left_riemann?: number;
    right_riemann?: number;
    midpoint?: number;
    trapezoid?: number;
    simpson?: number;
    est_error?: number;
  };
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

function defaultCalcExpr(scene: string): string {
  const s = scene.toLowerCase();
  if (s.includes('sin') || s.includes('trig')) return 'a*sin(b*x) + 1.4';
  if (s.includes('exp') || s.includes('growth')) return '0.4*a*exp(0.5*x)';
  if (s.includes('quad') || s.includes('parabola')) return 'a*x^2 + b*x + c';
  if (s.includes('area') || s.includes('riemann') || s.includes('integral')) return '0.25*x^3 - 0.8*x + 2.2';
  return '0.35*x^3 - 1.5*x + 1';
}

const METHOD_LABELS: Record<IntegralMethod, string> = {
  left: 'Riemann Trái',
  midpoint: 'Trung điểm',
  right: 'Riemann Phải',
  trapezoid: 'Hình thang',
  simpson: 'Simpson',
};

export const MathCalculusEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
}) => {
  const initialMethod = useMemo<IntegralMethod>(() => {
    const s = item.scene.toLowerCase();
    if (s.includes('simpson')) return 'simpson';
    if (s.includes('trap')) return 'trapezoid';
    if (s.includes('left')) return 'left';
    if (s.includes('right')) return 'right';
    return 'midpoint';
  }, [item.scene]);

  const [method, setMethod] = useState<IntegralMethod>(initialMethod);
  const [showDeriv, setShowDeriv] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [localX0, setLocalX0] = useState(1.0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ w: 680, h: 390 });
  const dragRef = useRef(false);
  const sweepRef = useRef(0);

  useEffect(() => {
    setMethod(initialMethod);
  }, [item.id, initialMethod]);

  useEffect(() => {
    if (reduceMotion) setPlaying(false);
  }, [reduceMotion]);

  const x0Spec = useMemo(
    () => item.preset_params.find((p) => ['x0', 'x_0', 't0', 'point'].includes(p.key.toLowerCase())),
    [item.preset_params]
  );

  const aBound = pickParam(params, ['a_bound', 'x_min', 'lower', 'a_int', 'a'], -2);
  const bBoundRaw = pickParam(params, ['b_bound', 'x_max', 'upper', 'b_int', 'b'], 2.5);
  const bBound = Math.abs(bBoundRaw - aBound) < 0.25 ? aBound + 3 : bBoundRaw;
  const xLoBound = Math.min(aBound, bBound);
  const xHiBound = Math.max(aBound, bBound);
  const subN = Math.round(Math.max(2, Math.min(60, pickParam(params, ['subintervals', 'n', 'bars', 'steps', 'k'], 12))));
  const x0 = x0Spec && Number.isFinite(params[x0Spec.key]) ? params[x0Spec.key] : localX0;

  const resolvedExpr = useMemo(() => {
    const chartExpr = item.live_formulas_and_charts.chart?.series?.[0]?.expr;
    if (chartExpr && chartExpr.trim()) {
      const probe = evalLabExpr(chartExpr, { ...params, x: 0.65 });
      if (Number.isFinite(probe)) return { expr: chartExpr, fromCatalog: true };
    }
    return { expr: defaultCalcExpr(item.scene), fromCatalog: false };
  }, [item.live_formulas_and_charts.chart, item.scene, params]);

  const calc = useMemo(() => {
    const baseVars: Record<string, number> = {
      a: 1,
      b: 1,
      c: 0,
      d: 0,
      k: 1,
      ...params,
    };
    const f = (x: number) => {
      const y = evalLabExpr(resolvedExpr.expr, { ...baseVars, x });
      return Number.isFinite(y) && Math.abs(y) < 1e4 ? y : NaN;
    };

    // Call WASM math_calculus for standard expressions
    const wasm = !resolvedExpr.fromCatalog
      ? simComputeSync<WasmCalcResult>('math_calculus', {
          expr: resolvedExpr.expr,
          a: baseVars.a,
          b: baseVars.b,
          c: baseVars.c,
          d: baseVars.d,
          k: baseVars.k,
          x0,
          a_bound: xLoBound,
          b_bound: xHiBound,
          subintervals: subN,
        })
      : null;

    const h = 1e-3;
    const fx0 = wasm?.f_x0 ?? f(x0);
    const df1 =
      wasm?.f_prime_x0 ??
      (-f(x0 + 2 * h) + 8 * f(x0 + h) - 8 * f(x0 - h) + f(x0 - 2 * h)) / (12 * h);
    const df2 =
      wasm?.f_double_prime_x0 ??
      (-f(x0 + 2 * h) + 16 * f(x0 + h) - 30 * fx0 + 16 * f(x0 - h) - f(x0 - 2 * h)) / (12 * h * h);

    const dx = (xHiBound - xLoBound) / subN;
    let left = 0;
    let right = 0;
    let mid = 0;
    let trap = 0;
    let simp = 0;
    const strips: Array<{ xl: number; xr: number; fl: number; fm: number; fr: number }> = [];

    for (let i = 0; i < subN; i++) {
      const xl = xLoBound + i * dx;
      const xr = xl + dx;
      const xm = 0.5 * (xl + xr);
      const fl = f(xl);
      const fm = f(xm);
      const fr = f(xr);
      if (Number.isFinite(fl) && Number.isFinite(fm) && Number.isFinite(fr)) {
        left += fl * dx;
        right += fr * dx;
        mid += fm * dx;
        trap += 0.5 * (fl + fr) * dx;
        simp += ((fl + 4 * fm + fr) * dx) / 6;
        strips.push({ xl, xr, fl, fm, fr });
      }
    }

    const leftVal = wasm?.integral?.left_riemann ?? left;
    const rightVal = wasm?.integral?.right_riemann ?? right;
    const midVal = wasm?.integral?.midpoint ?? mid;
    const trapVal = wasm?.integral?.trapezoid ?? trap;
    const simpVal = wasm?.integral?.simpson ?? simp;

    const viewPad = Math.max(1.2, (xHiBound - xLoBound) * 0.25);
    const xViewMin = Math.min(xLoBound, x0) - viewPad;
    const xViewMax = Math.max(xHiBound, x0) + viewPad;

    const curve: Array<{ x: number; y: number; dy: number }> = [];
    const ys: number[] = [0];
    const samples = 220;
    for (let i = 0; i < samples; i++) {
      const x = xViewMin + ((xViewMax - xViewMin) * i) / (samples - 1);
      const y = f(x);
      const dy = (f(x + h) - f(x - h)) / (2 * h);
      curve.push({ x, y, dy });
      if (Number.isFinite(y)) ys.push(y);
    }
    ys.sort((u, v) => u - v);
    const yLo = ys[Math.floor(ys.length * 0.03)] ?? -4;
    const yHi = ys[Math.floor(ys.length * 0.97)] ?? 4;
    const yPad = Math.max(1.0, (yHi - yLo) * 0.22);

    return {
      f,
      fx0,
      df1,
      df2,
      leftVal,
      rightVal,
      midVal,
      trapVal,
      simpVal,
      strips,
      curve,
      xViewMin,
      xViewMax,
      yViewMin: yLo - yPad,
      yViewMax: yHi + yPad,
    };
  }, [resolvedExpr, params, x0, xLoBound, xHiBound, subN]);

  const activeIntegral =
    method === 'left'
      ? calc.leftVal
      : method === 'right'
        ? calc.rightVal
        : method === 'midpoint'
          ? calc.midVal
          : method === 'trapezoid'
            ? calc.trapVal
            : calc.simpVal;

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
    let last = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (playing && !reduceMotion) {
        sweepRef.current += dt;
      }

      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(draw);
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

      const padL = 46;
      const padR = 20;
      const padT = 22;
      const padB = 34;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const { xViewMin, xViewMax, yViewMin, yViewMax, strips, curve, f } = calc;

      const toPx = (x: number) => padL + ((x - xViewMin) / (xViewMax - xViewMin)) * plotW;
      const toPy = (y: number) => padT + ((yViewMax - y) / (yViewMax - yViewMin)) * plotH;
      const pyZero = toPy(0);

      // Grid
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
      ctx.lineWidth = 1;
      const xStep = Math.max(0.5, Math.round((xViewMax - xViewMin) / 8));
      const yStep = Math.max(0.5, Math.round((yViewMax - yViewMin) / 6));
      ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
      ctx.textAlign = 'center';
      for (let gx = Math.ceil(xViewMin / xStep) * xStep; gx <= xViewMax; gx += xStep) {
        const px = toPx(gx);
        ctx.beginPath();
        ctx.moveTo(px, padT);
        ctx.lineTo(px, padT + plotH);
        ctx.stroke();
        ctx.fillText(formatLabNumber(gx, 1), px, padT + plotH + 16);
      }
      ctx.textAlign = 'right';
      for (let gy = Math.ceil(yViewMin / yStep) * yStep; gy <= yViewMax; gy += yStep) {
        const py = toPy(gy);
        ctx.beginPath();
        ctx.moveTo(padL, py);
        ctx.lineTo(padL + plotW, py);
        ctx.stroke();
        ctx.fillText(formatLabNumber(gy, 1), padL - 7, py + 4);
      }

      // Axes
      ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.45)' : 'rgba(15,23,42,0.38)';
      ctx.lineWidth = 1.5;
      if (xViewMin <= 0 && xViewMax >= 0) {
        ctx.beginPath();
        ctx.moveTo(toPx(0), padT);
        ctx.lineTo(toPx(0), padT + plotH);
        ctx.stroke();
      }
      if (yViewMin <= 0 && yViewMax >= 0) {
        ctx.beginPath();
        ctx.moveTo(padL, pyZero);
        ctx.lineTo(padL + plotW, pyZero);
        ctx.stroke();
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, padT, plotW, plotH);
      ctx.clip();

      // Integral Shaded Strips
      for (const s of strips) {
        const pxl = toPx(s.xl);
        const pxr = toPx(s.xr);
        const avgY = method === 'left' ? s.fl : method === 'right' ? s.fr : method === 'midpoint' ? s.fm : (s.fl + s.fr) * 0.5;
        const pos = avgY >= 0;
        ctx.fillStyle = pos
          ? isDark
            ? 'rgba(56,189,248,0.28)'
            : 'rgba(14,165,233,0.22)'
          : isDark
            ? 'rgba(244,63,94,0.28)'
            : 'rgba(225,29,72,0.22)';
        ctx.strokeStyle = pos ? 'rgba(56,189,248,0.72)' : 'rgba(244,63,94,0.72)';
        ctx.lineWidth = 1;

        ctx.beginPath();
        if (method === 'trapezoid') {
          ctx.moveTo(pxl, pyZero);
          ctx.lineTo(pxl, toPy(s.fl));
          ctx.lineTo(pxr, toPy(s.fr));
          ctx.lineTo(pxr, pyZero);
        } else if (method === 'simpson') {
          // Quadratic Lagrange arc through (xl, fl), (xm, fm), (xr, fr)
          ctx.moveTo(pxl, pyZero);
          const sub = 8;
          for (let j = 0; j <= sub; j++) {
            const t = j / sub;
            const yInterp =
              s.fl * (2 * (t - 0.5) * (t - 1)) +
              s.fm * (-4 * t * (t - 1)) +
              s.fr * (2 * t * (t - 0.5));
            ctx.lineTo(pxl + t * (pxr - pxl), toPy(yInterp));
          }
          ctx.lineTo(pxr, pyZero);
        } else {
          const yRect = method === 'left' ? s.fl : method === 'right' ? s.fr : s.fm;
          const pyTop = toPy(yRect);
          ctx.rect(pxl, Math.min(pyTop, pyZero), pxr - pxl, Math.abs(pyZero - pyTop));
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Integration bounds vertical lines a, b
      ctx.strokeStyle = '#0ea5e9';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      for (const bnd of [
        { x: xLoBound, lbl: `a=${formatLabNumber(xLoBound, 1)}` },
        { x: xHiBound, lbl: `b=${formatLabNumber(xHiBound, 1)}` },
      ]) {
        const px = toPx(bnd.x);
        ctx.beginPath();
        ctx.moveTo(px, padT);
        ctx.lineTo(px, padT + plotH);
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(bnd.lbl, px, padT + 14);
      }
      ctx.setLineDash([]);

      // Derivative curve f'(x)
      if (showDeriv) {
        ctx.strokeStyle = isDark ? 'rgba(16,185,129,0.5)' : 'rgba(5,150,105,0.45)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        let st = false;
        for (const pt of curve) {
          if (!Number.isFinite(pt.dy) || Math.abs(pt.dy) > (yViewMax - yViewMin) * 4) {
            st = false;
            continue;
          }
          if (!st) {
            ctx.moveTo(toPx(pt.x), toPy(pt.dy));
            st = true;
          } else ctx.lineTo(toPx(pt.x), toPy(pt.dy));
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Main curve f(x)
      ctx.strokeStyle = isDark ? '#818cf8' : '#4f46e5';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      let started = false;
      for (const pt of curve) {
        if (!Number.isFinite(pt.y)) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(toPx(pt.x), toPy(pt.y));
          started = true;
        } else ctx.lineTo(toPx(pt.x), toPy(pt.y));
      }
      ctx.stroke();

      // Active tangent point x0 (animated sweep when playing)
      const activeX =
        playing && !reduceMotion && !dragRef.current
          ? xLoBound + (xHiBound - xLoBound) * (0.5 + 0.48 * Math.sin(sweepRef.current * 0.9))
          : x0;
      const dh = 1e-3;
      const ay = f(activeX);
      const slope = (f(activeX + dh) - f(activeX - dh)) / (2 * dh);

      if (Number.isFinite(ay) && Number.isFinite(slope)) {
        const span = (xViewMax - xViewMin) * 0.25;
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(toPx(activeX - span), toPy(ay - slope * span));
        ctx.lineTo(toPx(activeX + span), toPy(ay + slope * span));
        ctx.stroke();

        // Slope triangle (dx = 1 scaled)
        const dxTri = Math.min(1, (xViewMax - xViewMin) * 0.14);
        const p0x = toPx(activeX);
        const p0y = toPy(ay);
        const p1x = toPx(activeX + dxTri);
        const p2y = toPy(ay + slope * dxTri);
        ctx.strokeStyle = 'rgba(245,158,11,0.55)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p0x, p0y);
        ctx.lineTo(p1x, p0y);
        ctx.lineTo(p1x, p2y);
        ctx.stroke();

        // Point dot
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(p0x, p0y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isDark ? '#0b1120' : '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Badge
        const tag = `x₀=${formatLabNumber(activeX, 2)} · f'=${formatLabNumber(slope, 2)}`;
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        const tw = ctx.measureText(tag).width + 14;
        const bx = Math.min(padL + plotW - tw - 4, Math.max(padL + 4, p0x + 10));
        const by = Math.max(padT + 6, p0y - 28);
        ctx.fillStyle = isDark ? 'rgba(15,23,42,0.9)' : 'rgba(255,255,255,0.94)';
        ctx.strokeStyle = '#f59e0b';
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isDark ? '#fde68a' : '#b45309';
        ctx.textAlign = 'left';
        ctx.fillText(tag, bx + 7, by + 14.5);
      }

      ctx.restore();
      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [calc, method, showDeriv, playing, reduceMotion, isDark, x0, xLoBound, xHiBound]);

  const scrubFromClientX = (clientX: number, target: HTMLCanvasElement) => {
    const rect = target.getBoundingClientRect();
    const padL = 46;
    const padR = 20;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left - padL) / Math.max(1, rect.width - padL - padR)));
    const newX = calc.xViewMin + frac * (calc.xViewMax - calc.xViewMin);
    setLocalX0(newX);
    if (x0Spec) {
      const clamped = Math.max(x0Spec.min, Math.min(x0Spec.max, newX));
      setParam(x0Spec.key, Number(clamped.toFixed(2)));
    }
  };

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-3 ${isDark ? 'border-slate-800 bg-slate-950/70 text-slate-100' : 'border-slate-200 bg-white text-slate-900'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {(Object.keys(METHOD_LABELS) as IntegralMethod[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethod(m)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                method === m
                  ? 'bg-sky-600 text-white shadow-sm'
                  : isDark
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {METHOD_LABELS[m]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowDeriv((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
              showDeriv
                ? 'bg-emerald-500/20 text-emerald-500 ring-1 ring-emerald-500/40'
                : isDark
                  ? 'bg-slate-800 text-slate-400'
                  : 'bg-slate-100 text-slate-500'
            }`}
          >
            <Activity className="h-3.5 w-3.5" /> f&apos;(x)
          </button>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Dừng quét' : 'Quét x₀'}
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setLocalX0(1);
            }}
            className={`rounded-lg p-1.5 text-xs ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            title="Đặt lại"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="relative h-[350px] sm:h-[400px] w-full overflow-hidden rounded-xl border border-sky-500/20">
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            dragRef.current = true;
            setPlaying(false);
            scrubFromClientX(e.clientX, e.currentTarget);
          }}
          onPointerMove={(e) => {
            if (dragRef.current) scrubFromClientX(e.clientX, e.currentTarget);
          }}
          onPointerUp={() => {
            dragRef.current = false;
          }}
          onPointerCancel={() => {
            dragRef.current = false;
          }}
          className="h-full w-full cursor-ew-resize touch-none"
        />
        <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-slate-900/75 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur">
          <Layers className="mr-1 inline h-3 w-3 text-sky-400" />
          Kéo ngang để dịch tiếp điểm x₀ · n = {subN} phân khoảng
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-800'}`}>
          <div className="text-[10px] opacity-75">Đạo hàm f&apos;(x₀)</div>
          <div className="font-mono font-bold">{formatLabNumber(calc.df1, 4)}</div>
        </div>
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
          <div className="text-[10px] opacity-75">Đạo hàm cấp 2 f&apos;&apos;(x₀)</div>
          <div className="font-mono font-bold">{formatLabNumber(calc.df2, 4)}</div>
        </div>
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-800'}`}>
          <div className="text-[10px] opacity-75">Tích phân ({METHOD_LABELS[method]})</div>
          <div className="font-mono font-bold">{formatLabNumber(activeIntegral, 4)}</div>
        </div>
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-indigo-500/10 text-indigo-300' : 'bg-indigo-50 text-indigo-800'}`}>
          <div className="text-[10px] opacity-75">Simpson / Sai số</div>
          <div className="font-mono font-bold">
            {formatLabNumber(calc.simpVal, 4)} (±{formatLabNumber(Math.abs(activeIntegral - calc.simpVal), 4)})
          </div>
        </div>
      </div>
    </div>
  );
};

export default MathCalculusEngine;
