import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Eye, Grid, Hand, Pause, Play, RotateCcw, TrendingUp } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { evalLabExpr, formatLabNumber } from '@/labs-catalog/expr';
import { simEvalF32Sync } from '@/labs-catalog/wasmBridge';
import { useCanvasViewport, type CanvasFrameInfo } from '@/hooks/useCanvasViewport';
import { safeDiv, safeLog10 } from '../labMath';
import { analyzeQuadratic, quadraticCoeffsFromVertex } from '../pureMathPhysicsEngine';

function pickParam(params: Record<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    if (k in params && Number.isFinite(params[k])) return params[k];
  }
  const lowerEntries = Object.entries(params).map(([k, v]) => [k.toLowerCase(), v] as const);
  for (const k of keys) {
    const found = lowerEntries.find(([lk]) => lk === k.toLowerCase());
    if (found && Number.isFinite(found[1])) return found[1];
  }
  return fallback;
}

function resolvedSceneHint(scene: string, id: string): boolean {
  const s = `${scene} ${id}`.toLowerCase();
  return s.includes('parabol') || s.includes('quad') || s.includes('tam-thuc') || s.includes('bac-hai');
}

function defaultExpr2D(scene: string): string {
  const s = scene.toLowerCase();
  if (s.includes('parabola') || s.includes('quad') || s.includes('bac_hai')) return 'a*x^2 + b*x + c';
  if (s.includes('trig') || s.includes('sin') || s.includes('wave') || s.includes('luong_giac'))
    return 'a*sin(b*x + c) + d';
  if (s.includes('cos')) return 'a*cos(b*x + c) + d';
  if (s.includes('exp') || s.includes('mu')) return 'a*exp(b*x) + c';
  if (s.includes('log') || s.includes('ln')) return 'a*ln(max(0.05, x - b)) + c';
  if (s.includes('rational') || s.includes('phan_thuc') || s.includes('tiem_can'))
    return '(a*x + b)/(c*x + d)';
  if (s.includes('abs') || s.includes('tuyet_doi')) return 'a*abs(x - b) + c';
  if (s.includes('biquad') || s.includes('trung_phuong')) return 'a*x^4 + b*x^2 + c';
  return 'a*x^3 + b*x^2 + c*x + d';
}

function defaultExpr3D(scene: string): string {
  const s = scene.toLowerCase();
  if (s.includes('saddle') || s.includes('yen_ngua')) return '0.25*(a*x^2 - b*y^2)';
  if (s.includes('paraboloid') || s.includes('elliptic')) return '0.18*(a*x^2 + b*y^2) - 1.2';
  if (s.includes('gaussian') || s.includes('bell')) return '2.2*a*exp(-0.22*(x^2 + y^2))';
  return 'a*sin(sqrt(x^2 + y^2) * max(0.3, abs(k))) * cos(0.35*b*x) + 0.25*c';
}

function heightColor(t: number, isDark: boolean): string {
  const u = Math.max(0, Math.min(1, t));
  const stops = isDark
    ? [
        [56, 70, 198],
        [14, 165, 233],
        [16, 185, 129],
        [245, 158, 11],
        [244, 63, 94],
      ]
    : [
        [67, 56, 202],
        [2, 132, 199],
        [5, 150, 105],
        [217, 119, 6],
        [225, 29, 72],
      ];
  const scaled = u * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const c0 = stops[idx];
  const c1 = stops[idx + 1];
  const r = Math.round(c0[0] + (c1[0] - c0[0]) * frac);
  const g = Math.round(c0[1] + (c1[1] - c0[1]) * frac);
  const b = Math.round(c0[2] + (c1[2] - c0[2]) * frac);
  return `rgb(${r},${g},${b})`;
}

export const MathFunction2D3DEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
  onEngineEvent,
}) => {
  const initial3D = useMemo(() => {
    const s = item.scene.toLowerCase();
    return s.includes('3d') || s.includes('surface') || s.includes('saddle') || s.includes('paraboloid');
  }, [item.scene]);

  const [viewMode, setViewMode] = useState<'2d' | '3d'>(initial3D ? '3d' : '2d');
  const [showDerivative, setShowDerivative] = useState(true);
  const [xrayMode, setXrayMode] = useState(true);
  const [hasDraggedOnce, setHasDraggedOnce] = useState(false);
  const [playing, setPlaying] = useState(!reduceMotion);
  const [zoom, setZoom] = useState(1);
  const [localX0, setLocalX0] = useState(1);
  const [orbit, setOrbit] = useState({ yaw: 0.72, pitch: 0.56 });

  const draggingRef = useRef<{
    active: boolean;
    target: 'probe' | 'vertex' | 'orbit';
    lastX: number;
    lastY: number;
  }>({
    active: false,
    target: 'probe',
    lastX: 0,
    lastY: 0,
  });
  const phaseRef = useRef(0);

  const isQuadraticVertexDraggable = useMemo(() => {
    const keys = new Set(item.preset_params.map((p) => p.key));
    return (
      keys.has('a') &&
      keys.has('b') &&
      keys.has('c') &&
      (item.scene.toLowerCase().includes('parabola') ||
        resolvedSceneHint(item.scene, item.id))
    );
  }, [item.preset_params, item.scene, item.id]);

  const quadInfo = useMemo(() => {
    if (!isQuadraticVertexDraggable) return null;
    return analyzeQuadratic(params.a ?? 1, params.b ?? 0, params.c ?? 0);
  }, [isQuadraticVertexDraggable, params.a, params.b, params.c]);

  useEffect(() => {
    setViewMode(initial3D ? '3d' : '2d');
  }, [item.id, initial3D]);

  useEffect(() => {
    if (reduceMotion) setPlaying(false);
  }, [reduceMotion]);

  const x0ParamKey = useMemo(() => {
    const match = item.preset_params.find((p) => ['x0', 'x_0', 't0', 'point'].includes(p.key.toLowerCase()));
    return match?.key ?? null;
  }, [item.preset_params]);

  const activeX0 = x0ParamKey && Number.isFinite(params[x0ParamKey]) ? params[x0ParamKey] : localX0;

  // Determine the best 2D expression: prefer item's live chart expression if it varies with x
  const resolvedExpr2D = useMemo(() => {
    const seriesExpr = item.live_formulas_and_charts.chart?.series?.[0]?.expr;
    if (seriesExpr && seriesExpr.trim().length > 0) {
      const testVars = { ...params, x: 0.73 };
      const testVal = evalLabExpr(seriesExpr, testVars);
      if (Number.isFinite(testVal)) {
        return { expr: seriesExpr, fromCatalog: true };
      }
    }
    return { expr: defaultExpr2D(item.scene), fromCatalog: false };
  }, [item.live_formulas_and_charts.chart, item.scene, params]);

  const domain2D = useMemo(() => {
    const chart = item.live_formulas_and_charts.chart;
    let xMin = -6;
    let xMax = 6;
    if (chart?.x_min !== undefined) {
      const v = evalLabExpr(chart.x_min, params);
      if (Number.isFinite(v)) xMin = v;
    }
    if (chart?.x_max !== undefined) {
      const v = evalLabExpr(chart.x_max, params);
      if (Number.isFinite(v)) xMax = v;
    }
    if (xMax - xMin < 1e-3) {
      xMin = -6;
      xMax = 6;
    }
    const mid = 0.5 * (xMin + xMax);
    const half = (0.5 * (xMax - xMin)) / zoom;
    return { xMin: mid - half, xMax: mid + half };
  }, [item.live_formulas_and_charts.chart, params, zoom]);

  const stdVars = useMemo(() => {
    const a = pickParam(params, ['a', 'amp', 'amplitude', 'A', 'k1', 'slope'], 1);
    const b = pickParam(params, ['b', 'freq', 'omega', 'w', 'B'], item.scene.toLowerCase().includes('cubic') ? -3 : 0);
    const c = pickParam(params, ['c', 'phase', 'phi', 'C'], item.scene.toLowerCase().includes('cubic') ? 0 : 0);
    const d = pickParam(params, ['d', 'offset', 'shift', 'D'], item.scene.toLowerCase().includes('rational') ? 1 : 0);
    const k = pickParam(params, ['k', 'freq', 'omega', 'scale'], 1.2);
    return { a, b, c, d, k };
  }, [params, item.scene]);

  // Evaluate 2D curve via WASM fast-path when applicable, with seamless TS fallback
  const analysis2D = useMemo(() => {
    const samples = 260;
    const { xMin, xMax } = domain2D;
    const baseVars: Record<string, number> = {
      a: stdVars.a,
      b: stdVars.b,
      c: stdVars.c,
      d: stdVars.d,
      k: stdVars.k,
      ...params,
    };

    const evalAt = (x: number): number => {
      const y = evalLabExpr(resolvedExpr2D.expr, { ...baseVars, x });
      return Number.isFinite(y) && Math.abs(y) < 1e4 ? y : NaN;
    };

    // Attempt WASM Float32Array evaluation for standard expressions
    let pts: Array<{ x: number; y: number }> = [];
    if (!resolvedExpr2D.fromCatalog) {
      const wasmBuf = simEvalF32Sync('math_fn_2d_3d', {
        mode: '2d',
        expr: resolvedExpr2D.expr,
        a: stdVars.a,
        b: stdVars.b,
        c: stdVars.c,
        d: stdVars.d,
        k: stdVars.k,
        x_min: xMin,
        x_max: xMax,
        samples,
      });
      if (wasmBuf && wasmBuf.length >= samples * 2) {
        for (let i = 0; i < samples; i++) {
          const x = wasmBuf[i * 2];
          const y = wasmBuf[i * 2 + 1];
          pts.push({ x, y: Number.isFinite(y) && Math.abs(y) < 1e4 ? y : NaN });
        }
      }
    }

    if (pts.length === 0) {
      pts = [];
      for (let i = 0; i < samples; i++) {
        const x = xMin + ((xMax - xMin) * i) / (samples - 1);
        pts.push({ x, y: evalAt(x) });
      }
    }

    // Compute robust y-range using 5%-95% finite quantiles so asymptotes don't squash curve
    const finiteYs = pts
      .map((p) => p.y)
      .filter((y) => Number.isFinite(y))
      .sort((u, v) => u - v);
    let yMin = -5;
    let yMax = 5;
    if (finiteYs.length > 4) {
      const lo = finiteYs[Math.floor(finiteYs.length * 0.04)];
      const hi = finiteYs[Math.floor(finiteYs.length * 0.96)];
      const pad = Math.max(1.2, (hi - lo) * 0.22);
      yMin = Math.max(-60, lo - pad);
      yMax = Math.min(60, hi + pad);
      if (yMax - yMin < 2) {
        const m = 0.5 * (yMin + yMax);
        yMin = m - 2.5;
        yMax = m + 2.5;
      }
    }

    // Roots & local extrema
    const roots: number[] = [];
    const extrema: Array<{ kind: 'max' | 'min'; x: number; y: number }> = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      if (Number.isFinite(p0.y) && Number.isFinite(p1.y) && Math.abs(p1.y - p0.y) < (yMax - yMin) * 0.7) {
        if (Math.abs(p0.y) < 1e-4) {
          roots.push(p0.x);
        } else if (p0.y * p1.y < 0) {
          let lo = p0.x;
          let hi = p1.x;
          let flo = p0.y;
          for (let it = 0; it < 16; it++) {
            const mid = 0.5 * (lo + hi);
            const fm = evalAt(mid);
            if (!Number.isFinite(fm)) break;
            if (flo * fm <= 0) hi = mid;
            else {
              lo = mid;
              flo = fm;
            }
          }
          const r = 0.5 * (lo + hi);
          if (roots.length === 0 || Math.abs(roots[roots.length - 1] - r) > 0.08) {
            roots.push(r);
          }
        }
      }
    }
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1].y;
      const m = pts[i].y;
      const b = pts[i + 1].y;
      if (Number.isFinite(a) && Number.isFinite(m) && Number.isFinite(b)) {
        if (m > a && m >= b && m - a > 1e-5 && m < yMax && m > yMin) {
          extrema.push({ kind: 'max', x: pts[i].x, y: m });
        } else if (m < a && m <= b && a - m > 1e-5 && m < yMax && m > yMin) {
          extrema.push({ kind: 'min', x: pts[i].x, y: m });
        }
      }
    }

    const h = Math.max(1e-4, (xMax - xMin) * 1e-4);
    const fx0 = evalAt(activeX0);
    const dfx0 = (evalAt(activeX0 + h) - evalAt(activeX0 - h)) / (2 * h);

    return {
      pts,
      yMin,
      yMax,
      roots: roots.slice(0, 6),
      extrema: extrema.slice(0, 6),
      fx0,
      dfx0,
      evalAt,
    };
  }, [domain2D, stdVars, params, resolvedExpr2D, activeX0]);

  // Evaluate 3D surface grid via WASM fast-path with TS fallback
  const surface3D = useMemo(() => {
    const gx = 28;
    const gy = 28;
    const expr3d = defaultExpr3D(item.scene);
    const span = 4.2 / zoom;
    const wasmBuf = simEvalF32Sync('math_fn_2d_3d', {
      mode: '3d',
      expr: expr3d,
      a: stdVars.a,
      b: stdVars.b,
      c: stdVars.c,
      d: stdVars.d,
      k: stdVars.k,
      x_min: -span,
      x_max: span,
      y_min: -span,
      y_max: span,
      grid_x: gx,
      grid_y: gy,
    });

    const verts: Array<{ x: number; y: number; z: number }> = [];
    let zMin = Infinity;
    let zMax = -Infinity;

    if (wasmBuf && wasmBuf.length >= gx * gy * 6) {
      for (let i = 0; i < gx * gy; i++) {
        const x = wasmBuf[i * 6];
        const y = wasmBuf[i * 6 + 1];
        const z = wasmBuf[i * 6 + 2];
        const sz = Number.isFinite(z) ? Math.max(-8, Math.min(8, z)) : 0;
        verts.push({ x, y, z: sz });
        zMin = Math.min(zMin, sz);
        zMax = Math.max(zMax, sz);
      }
    } else {
      const baseVars: Record<string, number> = { ...stdVars, ...params };
      for (let iy = 0; iy < gy; iy++) {
        const y = -span + (2 * span * iy) / (gy - 1);
        for (let ix = 0; ix < gx; ix++) {
          const x = -span + (2 * span * ix) / (gx - 1);
          const z = evalLabExpr(expr3d, { ...baseVars, x, y });
          const sz = Number.isFinite(z) ? Math.max(-8, Math.min(8, z)) : 0;
          verts.push({ x, y, z: sz });
          zMin = Math.min(zMin, sz);
          zMax = Math.max(zMax, sz);
        }
      }
    }
    if (!Number.isFinite(zMin) || zMax - zMin < 1e-4) {
      zMin = -1;
      zMax = 1;
    }
    return { gx, gy, verts, zMin, zMax, span };
  }, [item.scene, stdVars, params, zoom]);

  const drawFrame = (ctx: CanvasRenderingContext2D, frame: CanvasFrameInfo) => {
    if (frame.isAnimating) {
      phaseRef.current += frame.dt;
    }
    const w = frame.width;
    const h = frame.height;

    ctx.save();

    // Background
    const bg = isDark ? '#0b1120' : '#f8fafc';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (viewMode === '2d') {
      const padL = 46;
      const padR = 20;
      const padT = 22;
      const padB = 34;
      const plotW = Math.max(10, w - padL - padR);
      const plotH = Math.max(10, h - padT - padB);
      const { xMin, xMax } = domain2D;
      const { yMin, yMax, pts, roots, extrema, evalAt } = analysis2D;

      const xSpan = Math.max(1e-3, xMax - xMin);
      const ySpan = Math.max(1e-3, yMax - yMin);
      const toPx = (x: number) => padL + safeDiv(x - xMin, xSpan, 0.5) * plotW;
      const toPy = (y: number) => padT + safeDiv(yMax - y, ySpan, 0.5) * plotH;

      // Grid lines (safeLog10 guards xMax <= xMin / yMax <= yMin)
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
      ctx.lineWidth = 1;
      const xStep = Math.max(1e-3, Math.pow(10, Math.floor(safeLog10(xSpan / 6, 0))));
      const niceXStep = safeDiv(xSpan, xStep, 6) > 10 ? xStep * 2 : xStep;
      const yStep = Math.max(1e-3, Math.pow(10, Math.floor(safeLog10(ySpan / 5, 0))));
      const niceYStep = safeDiv(ySpan, yStep, 5) > 10 ? yStep * 2 : yStep;

        ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
        ctx.textAlign = 'center';

        for (let gx = Math.ceil(xMin / niceXStep) * niceXStep; gx <= xMax; gx += niceXStep) {
          const px = toPx(gx);
          ctx.beginPath();
          ctx.moveTo(px, padT);
          ctx.lineTo(px, padT + plotH);
          ctx.stroke();
          if (Math.abs(gx) > 1e-6) {
            ctx.fillText(formatLabNumber(gx, 1), px, padT + plotH + 16);
          }
        }
        ctx.textAlign = 'right';
        for (let gy = Math.ceil(yMin / niceYStep) * niceYStep; gy <= yMax; gy += niceYStep) {
          const py = toPy(gy);
          ctx.beginPath();
          ctx.moveTo(padL, py);
          ctx.lineTo(padL + plotW, py);
          ctx.stroke();
          if (Math.abs(gy) > 1e-6) {
            ctx.fillText(formatLabNumber(gy, 1), padL - 7, py + 4);
          }
        }

        // Principal Axes
        ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.45)' : 'rgba(15,23,42,0.38)';
        ctx.lineWidth = 1.5;
        if (xMin <= 0 && xMax >= 0) {
          const px0 = toPx(0);
          ctx.beginPath();
          ctx.moveTo(px0, padT);
          ctx.lineTo(px0, padT + plotH);
          ctx.stroke();
        }
        if (yMin <= 0 && yMax >= 0) {
          const py0 = toPy(0);
          ctx.beginPath();
          ctx.moveTo(padL, py0);
          ctx.lineTo(padL + plotW, py0);
          ctx.stroke();
        }

        // Clip plot region
        ctx.save();
        ctx.beginPath();
        ctx.rect(padL, padT, plotW, plotH);
        ctx.clip();

        // X-Ray visual annotations: shaded sign regions (f(x) > 0 vs f(x) < 0) & symmetry axis
        if (xrayMode) {
          const yZeroPx = toPy(0);
          for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i];
            const p1 = pts[i + 1];
            if (!Number.isFinite(p0.y) || !Number.isFinite(p1.y)) continue;
            if (Math.abs(p1.y - p0.y) > (yMax - yMin) * 0.6) continue;
            const px0 = toPx(p0.x);
            const py0 = toPy(p0.y);
            const px1 = toPx(p1.x);
            const py1 = toPy(p1.y);
            ctx.fillStyle =
              p0.y + p1.y >= 0
                ? isDark
                  ? 'rgba(16, 185, 129, 0.13)'
                  : 'rgba(16, 185, 129, 0.11)'
                : isDark
                  ? 'rgba(244, 63, 94, 0.14)'
                  : 'rgba(244, 63, 94, 0.11)';
            ctx.beginPath();
            ctx.moveTo(px0, yZeroPx);
            ctx.lineTo(px0, py0);
            ctx.lineTo(px1, py1);
            ctx.lineTo(px1, yZeroPx);
            ctx.closePath();
            ctx.fill();
          }

          if (quadInfo && quadInfo.valid) {
            const symPx = toPx(quadInfo.axisOfSymmetry);
            const vxPx = toPx(quadInfo.vertexX);
            const vyPx = toPy(quadInfo.vertexY);
            // Dashed axis of symmetry x = -b/2a
            ctx.strokeStyle = isDark ? 'rgba(251, 146, 60, 0.65)' : 'rgba(234, 88, 12, 0.65)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(symPx, padT);
            ctx.lineTo(symPx, padT + plotH);
            ctx.stroke();
            // Horizontal guide to y-axis
            if (xMin <= 0 && xMax >= 0) {
              ctx.beginPath();
              ctx.moveTo(toPx(0), vyPx);
              ctx.lineTo(vxPx, vyPx);
              ctx.stroke();
            }
            ctx.setLineDash([]);
            ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
            ctx.fillStyle = isDark ? '#fdba74' : '#c2410c';
            ctx.textAlign = 'left';
            ctx.fillText(`Trục đối xứng x = ${formatLabNumber(quadInfo.axisOfSymmetry, 2)}`, symPx + 6, padT + 14);
          }
        }

        // Derivative overlay f'(x)
        if (showDerivative) {
          const dh = Math.max(1e-3, (xMax - xMin) * 1e-3);
          ctx.strokeStyle = isDark ? 'rgba(16,185,129,0.55)' : 'rgba(5,150,105,0.5)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          let started = false;
          let prevY = NaN;
          for (let i = 0; i < pts.length; i += 2) {
            const x = pts[i].x;
            const dy = (evalAt(x + dh) - evalAt(x - dh)) / (2 * dh);
            if (!Number.isFinite(dy) || Math.abs(dy) > (yMax - yMin) * 4) {
              started = false;
              continue;
            }
            const px = toPx(x);
            const py = toPy(dy);
            if (!started || (Number.isFinite(prevY) && Math.abs(py - prevY) > plotH * 0.6)) {
              ctx.moveTo(px, py);
              started = true;
            } else {
              ctx.lineTo(px, py);
            }
            prevY = py;
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Main curve f(x) with subtle glow
        ctx.strokeStyle = isDark ? '#818cf8' : '#4f46e5';
        ctx.lineWidth = 2.8;
        ctx.shadowColor = isDark ? 'rgba(129,140,248,0.45)' : 'rgba(79,70,229,0.22)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        let started = false;
        let lastPy = NaN;
        for (let i = 0; i < pts.length; i++) {
          const { x, y } = pts[i];
          if (!Number.isFinite(y)) {
            started = false;
            continue;
          }
          const px = toPx(x);
          const py = toPy(y);
          if (!started || (Number.isFinite(lastPy) && Math.abs(py - lastPy) > plotH * 0.7)) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
          lastPy = py;
        }
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Animated tangent probe x0 (gently sweeps if playing and no drag)
        const probeX =
          playing && !reduceMotion && !draggingRef.current.active && !x0ParamKey
            ? xMin + (xMax - xMin) * (0.5 + 0.34 * Math.sin(phaseRef.current * 0.85))
            : activeX0;
        const hStep = Math.max(1e-4, (xMax - xMin) * 1e-4);
        const probeY = evalAt(probeX);
        const probeSlope = (evalAt(probeX + hStep) - evalAt(probeX - hStep)) / (2 * hStep);

        if (Number.isFinite(probeY) && Number.isFinite(probeSlope)) {
          const tSpan = (xMax - xMin) * 0.28;
          const tx1 = probeX - tSpan;
          const ty1 = probeY + probeSlope * (tx1 - probeX);
          const tx2 = probeX + tSpan;
          const ty2 = probeY + probeSlope * (tx2 - probeX);

          // Drop guide line
          ctx.strokeStyle = isDark ? 'rgba(251,191,36,0.35)' : 'rgba(217,119,6,0.35)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(toPx(probeX), toPy(0));
          ctx.lineTo(toPx(probeX), toPy(probeY));
          ctx.stroke();
          ctx.setLineDash([]);

          // Tangent line
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(toPx(tx1), toPy(ty1));
          ctx.lineTo(toPx(tx2), toPy(ty2));
          ctx.stroke();

          // Probe dot
          const px = toPx(probeX);
          const py = toPy(probeY);
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(px, py, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = isDark ? '#0f172a' : '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();

          // Floating coordinate badge
          const label = `(${formatLabNumber(probeX, 2)}, ${formatLabNumber(probeY, 2)})  k=${formatLabNumber(probeSlope, 2)}`;
          ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
          const tw = ctx.measureText(label).width + 14;
          const bx = Math.min(padL + plotW - tw - 4, Math.max(padL + 4, px + 10));
          const by = Math.max(padT + 8, py - 30);
          ctx.fillStyle = isDark ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)';
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, 22, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isDark ? '#fde68a' : '#b45309';
          ctx.textAlign = 'left';
          ctx.fillText(label, bx + 7, by + 14.5);
        }

        // Direct-manipulation glowing orange Vertex Handle for Quadratic Parabolas
        if (quadInfo && quadInfo.valid) {
          const vxPx = toPx(quadInfo.vertexX);
          const vyPx = toPy(quadInfo.vertexY);
          ctx.save();
          ctx.fillStyle = 'rgba(249, 115, 22, 0.25)';
          ctx.beginPath();
          ctx.arc(vxPx, vyPx, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          ctx.arc(vxPx, vyPx, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
          ctx.fillStyle = isDark ? '#fed7aa' : '#9a3412';
          ctx.textAlign = 'center';
          ctx.fillText(
            `Đỉnh I(${formatLabNumber(quadInfo.vertexX, 2)}; ${formatLabNumber(quadInfo.vertexY, 2)})`,
            vxPx,
            quadInfo.opensUp ? vyPx + 22 : vyPx - 14
          );
          ctx.restore();
        }

        // Roots markers
        for (const r of roots) {
          const rx = toPx(r);
          const ry = toPy(0);
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(rx, ry, 4.8, 0, Math.PI * 2);
          ctx.fill();
          if (xrayMode) {
            ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
            ctx.fillStyle = isDark ? '#6ee7b7' : '#047857';
            ctx.textAlign = 'center';
            ctx.fillText(`x=${formatLabNumber(r, 2)}`, rx, ry - 8);
          }
        }

        // Extrema markers
        for (const ex of extrema) {
          const exPx = toPx(ex.x);
          const exPy = toPy(ex.y);
          ctx.fillStyle = ex.kind === 'max' ? '#f43f5e' : '#0ea5e9';
          ctx.beginPath();
          ctx.arc(exPx, exPy, 4.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(
            `${ex.kind === 'max' ? 'CĐ' : 'CT'}(${formatLabNumber(ex.x, 1)}, ${formatLabNumber(ex.y, 1)})`,
            exPx,
            ex.kind === 'max' ? exPy - 10 : exPy + 16
          );
        }

        ctx.restore();
      } else {
        // 3D Surface Plot via Painter's Algorithm with Drag Orbit
        const { gx, gy, verts, zMin, zMax, span } = surface3D;
        const yaw = orbit.yaw + (playing && !reduceMotion ? phaseRef.current * 0.35 : 0);
        const pitch = orbit.pitch;
        const cy = Math.cos(yaw);
        const sy = Math.sin(yaw);
        const cp = Math.cos(pitch);
        const sp = Math.sin(pitch);

        const scale = Math.min(w, h) * 0.088;
        const cx = w * 0.5;
        const cyScreen = h * 0.54;
        const zScale = 2.6 / Math.max(1.2, zMax - zMin);
        const zMid = 0.5 * (zMin + zMax);

        const project = (x: number, y: number, z: number) => {
          const zn = (z - zMid) * zScale;
          const x1 = x * cy - y * sy;
          const y1 = x * sy + y * cy;
          const y2 = y1 * cp - zn * sp;
          const z2 = y1 * sp + zn * cp;
          const persp = 14 / (14 - y2 * 0.42);
          return {
            sx: cx + x1 * scale * persp,
            sy: cyScreen - z2 * scale * persp,
            depth: y2,
          };
        };

        // 3D Axes
        const origin = project(0, 0, zMid);
        const axX = project(span * 1.15, 0, zMid);
        const axY = project(0, span * 1.15, zMid);
        const axZ = project(0, 0, zMax + 0.9);
        const axes = [
          { to: axX, label: 'x', color: '#f43f5e' },
          { to: axY, label: 'y', color: '#10b981' },
          { to: axZ, label: 'z', color: '#38bdf8' },
        ];
        ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
        for (const ax of axes) {
          ctx.strokeStyle = ax.color;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(origin.sx, origin.sy);
          ctx.lineTo(ax.to.sx, ax.to.sy);
          ctx.stroke();
          ctx.fillStyle = ax.color;
          ctx.fillText(ax.label, ax.to.sx + 5, ax.to.sy + 4);
        }

        // Build projected quads and painter-sort back to front
        const projected = verts.map((v) => ({ ...project(v.x, v.y, v.z), z: v.z }));
        const quads: Array<{ pts: Array<{ sx: number; sy: number }>; depth: number; zAvg: number }> = [];
        for (let iy = 0; iy < gy - 1; iy++) {
          for (let ix = 0; ix < gx - 1; ix++) {
            const p00 = projected[iy * gx + ix];
            const p10 = projected[iy * gx + ix + 1];
            const p11 = projected[(iy + 1) * gx + ix + 1];
            const p01 = projected[(iy + 1) * gx + ix];
            quads.push({
              pts: [p00, p10, p11, p01],
              depth: 0.25 * (p00.depth + p10.depth + p11.depth + p01.depth),
              zAvg: 0.25 * (p00.z + p10.z + p11.z + p01.z),
            });
          }
        }
        quads.sort((a, b) => a.depth - b.depth);

        ctx.lineWidth = 0.65;
        ctx.strokeStyle = isDark ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.55)';
        for (const q of quads) {
          const normZ = (q.zAvg - zMin) / Math.max(1e-4, zMax - zMin);
          ctx.fillStyle = heightColor(normZ, isDark);
          ctx.beginPath();
          ctx.moveTo(q.pts[0].sx, q.pts[0].sy);
          ctx.lineTo(q.pts[1].sx, q.pts[1].sy);
          ctx.lineTo(q.pts[2].sx, q.pts[2].sy);
          ctx.lineTo(q.pts[3].sx, q.pts[3].sy);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.restore();
  };

  const viewport = useCanvasViewport({
    playing: playing && !reduceMotion,
    defaultWidth: 680,
    defaultHeight: 400,
    onFrame: drawFrame,
  });

  useEffect(() => {
    viewport.redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, isDark, domain2D, analysis2D, surface3D, showDerivative, xrayMode, quadInfo, activeX0, x0ParamKey, orbit]);

  const mapPointerToWorld2D = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const padL = 46;
    const padR = 20;
    const padT = 22;
    const padB = 34;
    const plotW = Math.max(1, rect.width - padL - padR);
    const plotH = Math.max(1, rect.height - padT - padB);
    const fracX = Math.max(0, Math.min(1, (e.clientX - rect.left - padL) / plotW));
    const fracY = Math.max(0, Math.min(1, (e.clientY - rect.top - padT) / plotH));
    const wx = domain2D.xMin + fracX * (domain2D.xMax - domain2D.xMin);
    const wy = analysis2D.yMax - fracY * (analysis2D.yMax - analysis2D.yMin);
    return { wx, wy, px: e.clientX - rect.left, py: e.clientY - rect.top, rect };
  };

  const applyVertexDrag = (wx: number, wy: number) => {
    const aVal = Math.abs(params.a ?? 1) < 0.2 ? 1 : (params.a ?? 1);
    const { b, c } = quadraticCoeffsFromVertex(aVal, wx, wy);
    setParam('b', Number(b.toFixed(2)));
    setParam('c', Number(c.toFixed(2)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setHasDraggedOnce(true);
    if (viewMode === '3d') {
      draggingRef.current = { active: true, target: 'orbit', lastX: e.clientX, lastY: e.clientY };
      return;
    }
    const { wx, wy, px, py, rect } = mapPointerToWorld2D(e);
    let target: 'probe' | 'vertex' = 'probe';
    if (quadInfo && quadInfo.valid) {
      const padL = 46;
      const padR = 20;
      const padT = 22;
      const padB = 34;
      const vxPx =
        padL +
        safeDiv(quadInfo.vertexX - domain2D.xMin, domain2D.xMax - domain2D.xMin, 0.5) *
          Math.max(1, rect.width - padL - padR);
      const vyPx =
        padT +
        safeDiv(analysis2D.yMax - quadInfo.vertexY, analysis2D.yMax - analysis2D.yMin, 0.5) *
          Math.max(1, rect.height - padT - padB);
      if (Math.hypot(px - vxPx, py - vyPx) <= 28) {
        target = 'vertex';
      }
    }
    draggingRef.current = { active: true, target, lastX: e.clientX, lastY: e.clientY };
    if (target === 'vertex') {
      applyVertexDrag(wx, wy);
    } else {
      setLocalX0(wx);
      if (x0ParamKey) setParam(x0ParamKey, Number(wx.toFixed(2)));
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current.active) return;
    const dx = e.clientX - draggingRef.current.lastX;
    const dy = e.clientY - draggingRef.current.lastY;
    draggingRef.current.lastX = e.clientX;
    draggingRef.current.lastY = e.clientY;
    if (viewMode === '3d') {
      setOrbit((prev) => ({
        yaw: prev.yaw + dx * 0.01,
        pitch: Math.max(-1.25, Math.min(1.25, prev.pitch + dy * 0.01)),
      }));
    } else if (draggingRef.current.target === 'vertex') {
      const { wx, wy } = mapPointerToWorld2D(e);
      applyVertexDrag(wx, wy);
    } else {
      const { wx } = mapPointerToWorld2D(e);
      setLocalX0(wx);
      if (x0ParamKey) setParam(x0ParamKey, Number(wx.toFixed(2)));
    }
  };

  const handlePointerUp = () => {
    draggingRef.current.active = false;
  };

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-3 ${isDark ? 'border-slate-800 bg-slate-950/70 text-slate-100' : 'border-slate-200 bg-white text-slate-900'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode('2d')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              viewMode === '2d'
                ? 'bg-indigo-600 text-white shadow-sm'
                : isDark
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" /> Đồ thị 2D
          </button>
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              viewMode === '3d'
                ? 'bg-indigo-600 text-white shadow-sm'
                : isDark
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Box className="h-3.5 w-3.5" /> Mặt cong 3D
          </button>
          {viewMode === '2d' && (
            <>
              <button
                type="button"
                onClick={() => setShowDerivative((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  showDerivative
                    ? 'bg-emerald-500/20 text-emerald-500 ring-1 ring-emerald-500/40'
                    : isDark
                      ? 'bg-slate-800 text-slate-400'
                      : 'bg-slate-100 text-slate-500'
                }`}
              >
                <Grid className="h-3.5 w-3.5" /> f&apos;(x)
              </button>
              <button
                type="button"
                onClick={() => setXrayMode((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  xrayMode
                    ? 'bg-orange-500/20 text-orange-500 ring-1 ring-orange-500/40'
                    : isDark
                      ? 'bg-slate-800 text-slate-400'
                      : 'bg-slate-100 text-slate-500'
                }`}
                title="Bật/tắt chế độ X-Ray hiển thị trục đối xứng, miền dấu và đường gióng"
              >
                <Eye className="h-3.5 w-3.5" /> X-Ray chú thích
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            className={`rounded-lg px-2 py-1 text-xs font-bold ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            title="Thu nhỏ"
          >
            −
          </button>
          <span className="font-mono text-[11px] opacity-75">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
            className={`rounded-lg px-2 py-1 text-xs font-bold ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            title="Phóng to"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying((p) => !p);
              onEngineEvent?.('toggle_play', { playing: !playing });
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Tạm dừng' : 'Chạy'}
          </button>
          <button
            type="button"
            onClick={() => {
              phaseRef.current = 0;
              setZoom(1);
              setOrbit({ yaw: 0.72, pitch: 0.56 });
              setLocalX0(1);
              viewport.resetClock();
            }}
            className={`inline-flex items-center rounded-lg p-1.5 text-xs ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            title="Đặt lại góc nhìn"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div ref={viewport.containerRef} className="relative h-[360px] sm:h-[410px] w-full overflow-hidden rounded-xl border border-indigo-500/20">
        <canvas
          ref={viewport.canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="h-full w-full cursor-crosshair touch-none"
        />
        {/* Floating initial interaction hint (fades out after learner's first drag) */}
        {!hasDraggedOnce && viewMode === '2d' && (
          <div className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-orange-400/70 bg-orange-500/95 px-3 py-1 text-[11px] font-bold text-white shadow-lg">
            <Hand className="h-3.5 w-3.5" />
            {quadInfo?.valid
              ? 'Thử kéo đỉnh màu cam trực tiếp trên đồ thị!'
              : 'Thử kéo điểm màu cam trên đồ thị!'}
          </div>
        )}
        <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-slate-900/75 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur">
          {viewMode === '2d'
            ? quadInfo?.valid
              ? 'Kéo đỉnh màu cam để dời Parabol · Kéo chỗ khác để dời tiếp điểm x₀'
              : 'Kéo trên đồ thị để dời tiếp điểm x₀'
            : 'Kéo chuột / chạm để xoay mặt cong z = f(x, y)'}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {viewMode === '2d' ? (
          <>
            <span className={`rounded-lg px-2.5 py-1 font-mono ${isDark ? 'bg-slate-900 text-indigo-300' : 'bg-indigo-50 text-indigo-700'}`}>
              f(x₀) = {formatLabNumber(analysis2D.fx0, 3)}
            </span>
            <span className={`rounded-lg px-2.5 py-1 font-mono ${isDark ? 'bg-slate-900 text-amber-300' : 'bg-amber-50 text-amber-700'}`}>
              f&apos;(x₀) = {formatLabNumber(analysis2D.dfx0, 3)}
            </span>
            <span className={`rounded-lg px-2.5 py-1 font-mono ${isDark ? 'bg-slate-900 text-emerald-300' : 'bg-emerald-50 text-emerald-700'}`}>
              Nghiệm: {analysis2D.roots.length > 0 ? analysis2D.roots.map((r) => formatLabNumber(r, 2)).join(', ') : '—'}
            </span>
            <span className={`rounded-lg px-2.5 py-1 font-mono ${isDark ? 'bg-slate-900 text-rose-300' : 'bg-rose-50 text-rose-700'}`}>
              Cực trị: {analysis2D.extrema.length} điểm
            </span>
          </>
        ) : (
          <>
            <span className={`rounded-lg px-2.5 py-1 font-mono ${isDark ? 'bg-slate-900 text-sky-300' : 'bg-sky-50 text-sky-700'}`}>
              z_min = {formatLabNumber(surface3D.zMin, 2)}
            </span>
            <span className={`rounded-lg px-2.5 py-1 font-mono ${isDark ? 'bg-slate-900 text-rose-300' : 'bg-rose-50 text-rose-700'}`}>
              z_max = {formatLabNumber(surface3D.zMax, 2)}
            </span>
            <span className={`rounded-lg px-2.5 py-1 font-mono ${isDark ? 'bg-slate-900 text-slate-300' : 'bg-slate-100 text-slate-700'}`}>
              Lưới {surface3D.gx}×{surface3D.gy}
            </span>
          </>
        )}
      </div>
    </div>
  );
};

export default MathFunction2D3DEngine;
