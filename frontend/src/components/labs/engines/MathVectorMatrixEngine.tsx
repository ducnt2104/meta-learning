import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Grid, Move3d, Pause, Play, RotateCcw } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { formatLabNumber } from '@/labs-catalog/expr';
import { simComputeSync } from '@/labs-catalog/wasmBridge';

type LinAlgMode = 'matrix_2d' | 'vectors_2d' | 'vectors_3d';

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

function detectLinMode(scene: string): LinAlgMode {
  const s = scene.toLowerCase();
  if (s.includes('3d') || s.includes('cross') || s.includes('co_huong') || s.includes('oxyz')) return 'vectors_3d';
  if (s.includes('vector') || s.includes('vecto') || s.includes('dot') || s.includes('vo_huong') || s.includes('proj'))
    return 'vectors_2d';
  return 'matrix_2d';
}

function drawArrow2D(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  width = 2.6,
  dashed = false
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ang = Math.atan2(dy, dx);
  const head = Math.min(12, Math.max(7, len * 0.2));

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  if (dashed) ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1 - Math.cos(ang) * (head * 0.65), y1 - Math.sin(ang) * (head * 0.65));
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - head * Math.cos(ang - 0.42), y1 - head * Math.sin(ang - 0.42));
  ctx.lineTo(x1 - head * Math.cos(ang + 0.42), y1 - head * Math.sin(ang + 0.42));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export const MathVectorMatrixEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
}) => {
  const initialMode = useMemo(() => detectLinMode(item.scene), [item.scene]);
  const [mode, setMode] = useState<LinAlgMode>(initialMode);
  const [playing, setPlaying] = useState(!reduceMotion);
  const [morphT, setMorphT] = useState(1);
  const [orbit, setOrbit] = useState({ yaw: 0.68, pitch: 0.46 });
  const [dragVec, setDragVec] = useState<'u' | 'v' | null>(null);
  const [localU, setLocalU] = useState<[number, number]>([3, 1.5]);
  const [localV, setLocalV] = useState<[number, number]>([1, 3]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ w: 680, h: 400 });
  const animRef = useRef(0);
  const orbitDragRef = useRef({ active: false, lx: 0, ly: 0 });

  useEffect(() => {
    setMode(initialMode);
  }, [item.id, initialMode]);

  useEffect(() => {
    if (reduceMotion) setPlaying(false);
  }, [reduceMotion]);

  // Matrix entries [[a, b], [c, d]]
  const hasAngleOnly = useMemo(
    () =>
      ('theta' in params || 'angle' in params || 'alpha' in params) &&
      !('a' in params) &&
      !('m11' in params),
    [params]
  );
  const rotRad = (pickParam(params, ['theta', 'angle', 'alpha', 'goc'], 0) * Math.PI) / 180;
  const matA = hasAngleOnly ? Math.cos(rotRad) : pickParam(params, ['a', 'm11', 'a11'], 1.4);
  const matB = hasAngleOnly ? -Math.sin(rotRad) : pickParam(params, ['b', 'm12', 'a12', 'shear'], 0.6);
  const matC = hasAngleOnly ? Math.sin(rotRad) : pickParam(params, ['c', 'm21', 'a21'], -0.2);
  const matD = hasAngleOnly ? Math.cos(rotRad) : pickParam(params, ['d', 'm22', 'a22'], 1.2);

  // Vectors u, v
  const uxKey = item.preset_params.find((p) => ['ux', 'u1', 'ax', 'x1'].includes(p.key.toLowerCase()))?.key;
  const uyKey = item.preset_params.find((p) => ['uy', 'u2', 'ay', 'y1'].includes(p.key.toLowerCase()))?.key;
  const vxKey = item.preset_params.find((p) => ['vx', 'v1', 'bx', 'x2'].includes(p.key.toLowerCase()))?.key;
  const vyKey = item.preset_params.find((p) => ['vy', 'v2', 'by', 'y2'].includes(p.key.toLowerCase()))?.key;

  const ux = uxKey && Number.isFinite(params[uxKey]) ? params[uxKey] : localU[0];
  const uy = uyKey && Number.isFinite(params[uyKey]) ? params[uyKey] : localU[1];
  const uz = pickParam(params, ['uz', 'u3', 'az', 'z1'], 1.2);
  const vx = vxKey && Number.isFinite(params[vxKey]) ? params[vxKey] : localV[0];
  const vy = vyKey && Number.isFinite(params[vyKey]) ? params[vyKey] : localV[1];
  const vz = pickParam(params, ['vz', 'v3', 'bz', 'z2'], -0.8);

  const linalg = useMemo(() => {
    // Optionally leverage WASM math_linalg
    simComputeSync('math_linalg', { mode: mode === 'matrix_2d' ? 'matrix_2d' : 'vectors', a: matA, b: matB, c: matC, d: matD, u: [ux, uy, uz], v: [vx, vy, vz] });

    const det = matA * matD - matB * matC;
    const trace = matA + matD;
    const disc = trace * trace - 4 * det;
    let eigenReal = false;
    let eigVals: [number, number] = [0, 0];
    const eigVecs: Array<[number, number]> = [];
    if (disc >= -1e-9) {
      eigenReal = true;
      const s = Math.sqrt(Math.max(0, disc));
      const l1 = 0.5 * (trace + s);
      const l2 = 0.5 * (trace - s);
      eigVals = [l1, l2];
      for (const lam of [l1, l2]) {
        const vx1 = matB;
        const vy1 = lam - matA;
        const vx2 = lam - matD;
        const vy2 = matC;
        const n1 = Math.hypot(vx1, vy1);
        const n2 = Math.hypot(vx2, vy2);
        if (n1 >= n2 && n1 > 1e-6) eigVecs.push([vx1 / n1, vy1 / n1]);
        else if (n2 > 1e-6) eigVecs.push([vx2 / n2, vy2 / n2]);
        else eigVecs.push([1, 0]);
      }
    }

    const u3: [number, number, number] = mode === 'vectors_3d' ? [ux, uy, uz] : [ux, uy, 0];
    const v3: [number, number, number] = mode === 'vectors_3d' ? [vx, vy, vz] : [vx, vy, 0];
    const dot = u3[0] * v3[0] + u3[1] * v3[1] + u3[2] * v3[2];
    const cross: [number, number, number] = [
      u3[1] * v3[2] - u3[2] * v3[1],
      u3[2] * v3[0] - u3[0] * v3[2],
      u3[0] * v3[1] - u3[1] * v3[0],
    ];
    const nu = Math.hypot(...u3);
    const nv = Math.hypot(...v3);
    const cosAng = nu > 1e-9 && nv > 1e-9 ? Math.max(-1, Math.min(1, dot / (nu * nv))) : 1;
    const angleDeg = (Math.acos(cosAng) * 180) / Math.PI;
    const crossNorm = Math.hypot(...cross);
    const projK = nv > 1e-9 ? dot / (nv * nv) : 0;

    return {
      det,
      trace,
      eigenReal,
      eigVals,
      eigVecs,
      eigenComplexRe: 0.5 * trace,
      eigenComplexIm: disc < 0 ? 0.5 * Math.sqrt(-disc) : 0,
      u3,
      v3,
      dot,
      cross,
      crossNorm,
      nu,
      nv,
      angleDeg,
      proj: [v3[0] * projK, v3[1] * projK, v3[2] * projK] as [number, number, number],
    };
  }, [mode, matA, matB, matC, matD, ux, uy, uz, vx, vy, vz]);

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
        animRef.current += dt;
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

      const cx = w * 0.5;
      const cy = h * 0.52;
      const unit = Math.min(w, h) / 11;

      if (mode === 'matrix_2d') {
        const rawT =
          playing && !reduceMotion
            ? 0.5 - 0.5 * Math.cos(animRef.current * 1.15)
            : morphT;
        // Smoothstep easing
        const t = rawT * rawT * (3 - 2 * rawT);

        const a = 1 + (matA - 1) * t;
        const b = matB * t;
        const c = matC * t;
        const d = 1 + (matD - 1) * t;

        const mapPt = (x: number, y: number): [number, number] => [
          cx + (a * x + b * y) * unit,
          cy - (c * x + d * y) * unit,
        ];

        // Static faint original grid
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.06)';
        ctx.lineWidth = 1;
        for (let k = -7; k <= 7; k++) {
          ctx.beginPath();
          ctx.moveTo(cx + k * unit, 0);
          ctx.lineTo(cx + k * unit, h);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, cy - k * unit);
          ctx.lineTo(w, cy - k * unit);
          ctx.stroke();
        }

        // Transformed warped grid
        ctx.strokeStyle = isDark ? 'rgba(99,102,241,0.28)' : 'rgba(79,70,229,0.22)';
        ctx.lineWidth = 1.1;
        for (let k = -6; k <= 6; k++) {
          const [x1, y1] = mapPt(k, -6);
          const [x2, y2] = mapPt(k, 6);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          const [hx1, hy1] = mapPt(-6, k);
          const [hx2, hy2] = mapPt(6, k);
          ctx.beginPath();
          ctx.moveTo(hx1, hy1);
          ctx.lineTo(hx2, hy2);
          ctx.stroke();
        }

        // Transformed unit circle -> ellipse
        ctx.strokeStyle = isDark ? 'rgba(245,158,11,0.72)' : 'rgba(217,119,6,0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i <= 72; i++) {
          const ang = (i / 72) * Math.PI * 2;
          const [px, py] = mapPt(Math.cos(ang), Math.sin(ang));
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        // Transformed unit square (determinant area)
        const p0 = mapPt(0, 0);
        const p1 = mapPt(1, 0);
        const p2 = mapPt(1, 1);
        const p3 = mapPt(0, 1);
        const curDet = a * d - b * c;
        ctx.fillStyle =
          Math.abs(curDet) < 0.05
            ? 'rgba(245,158,11,0.35)'
            : curDet > 0
              ? 'rgba(16,185,129,0.26)'
              : 'rgba(244,63,94,0.28)';
        ctx.strokeStyle = curDet >= 0 ? '#10b981' : '#f43f5e';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Eigenvector invariant spans
        if (linalg.eigenReal) {
          linalg.eigVecs.forEach((ev, idx) => {
            const col = idx === 0 ? '#38bdf8' : '#c084fc';
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.4;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(cx - ev[0] * 5 * unit, cy + ev[1] * 5 * unit);
            ctx.lineTo(cx + ev[0] * 5 * unit, cy - ev[1] * 5 * unit);
            ctx.stroke();
            ctx.setLineDash([]);
          });
        }

        // Transformed basis vectors i-hat & j-hat
        drawArrow2D(ctx, p0[0], p0[1], p1[0], p1[1], '#10b981', 3.2);
        drawArrow2D(ctx, p0[0], p0[1], p3[0], p3[1], '#f43f5e', 3.2);

        ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = '#10b981';
        ctx.fillText(`î'(${formatLabNumber(a, 1)}, ${formatLabNumber(c, 1)})`, p1[0] + 6, p1[1] - 6);
        ctx.fillStyle = '#f43f5e';
        ctx.fillText(`ĵ'(${formatLabNumber(b, 1)}, ${formatLabNumber(d, 1)})`, p3[0] + 6, p3[1] - 6);

        // Determinant label in center of parallelogram
        const midX = 0.5 * (p0[0] + p2[0]);
        const midY = 0.5 * (p0[1] + p2[1]);
        ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
        ctx.textAlign = 'center';
        ctx.fillText(`det = ${formatLabNumber(curDet, 2)}`, midX, midY + 4);
      } else if (mode === 'vectors_2d') {
        const toPx = (x: number) => cx + x * unit;
        const toPy = (y: number) => cy - y * unit;

        // Grid & Axes
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
        ctx.lineWidth = 1;
        for (let k = -8; k <= 8; k++) {
          ctx.beginPath();
          ctx.moveTo(toPx(k), 0);
          ctx.lineTo(toPx(k), h);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, toPy(k));
          ctx.lineTo(w, toPy(k));
          ctx.stroke();
        }
        ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.4)' : 'rgba(15,23,42,0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, h);
        ctx.moveTo(0, cy);
        ctx.lineTo(w, cy);
        ctx.stroke();

        // Parallelogram u, v, u+v
        const sx = ux + vx;
        const sy = uy + vy;
        ctx.fillStyle = isDark ? 'rgba(99,102,241,0.16)' : 'rgba(79,70,229,0.12)';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(toPx(ux), toPy(uy));
        ctx.lineTo(toPx(sx), toPy(sy));
        ctx.lineTo(toPx(vx), toPy(vy));
        ctx.closePath();
        ctx.fill();

        // Dashed construction sides
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.4)' : 'rgba(100,116,139,0.4)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(toPx(ux), toPy(uy));
        ctx.lineTo(toPx(sx), toPy(sy));
        ctx.lineTo(toPx(vx), toPy(vy));
        ctx.stroke();
        ctx.setLineDash([]);

        // Projection of u onto v
        const [px, py] = linalg.proj;
        ctx.strokeStyle = 'rgba(245,158,11,0.55)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(toPx(ux), toPy(uy));
        ctx.lineTo(toPx(px), toPy(py));
        ctx.stroke();
        ctx.setLineDash([]);
        drawArrow2D(ctx, cx, cy, toPx(px), toPy(py), '#f59e0b', 2.4);

        // Angle arc between u and v
        const angU = Math.atan2(-uy, ux);
        const angV = Math.atan2(-vy, vx);
        let diff = angV - angU;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, unit * 0.85, angU, angU + diff, diff < 0);
        ctx.stroke();

        // Vectors u, v, u+v
        drawArrow2D(ctx, cx, cy, toPx(sx), toPy(sy), '#38bdf8', 2.4, true);
        drawArrow2D(ctx, cx, cy, toPx(ux), toPy(uy), '#6366f1', 3.4);
        drawArrow2D(ctx, cx, cy, toPx(vx), toPy(vy), '#10b981', 3.4);

        // Draggable handles
        for (const [hx, hy, col, lbl] of [
          [ux, uy, '#6366f1', `u(${formatLabNumber(ux, 1)}, ${formatLabNumber(uy, 1)})`],
          [vx, vy, '#10b981', `v(${formatLabNumber(vx, 1)}, ${formatLabNumber(vy, 1)})`],
        ] as const) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(toPx(hx), toPy(hy), 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
          ctx.fillStyle = col;
          ctx.fillText(lbl, toPx(hx) + 9, toPy(hy) - 6);
        }
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText('u + v', toPx(sx) + 8, toPy(sy) - 5);
      } else {
        // 3D Vector Space Oxyz with Cross Product u x v
        const yaw = orbit.yaw + (playing && !reduceMotion ? animRef.current * 0.35 : 0);
        const pitch = orbit.pitch;
        const cyaw = Math.cos(yaw);
        const syaw = Math.sin(yaw);
        const cp = Math.cos(pitch);
        const sp = Math.sin(pitch);
        const scale = Math.min(w, h) * 0.088;

        const proj3 = (x: number, y: number, z: number): [number, number] => {
          const x1 = x * cyaw - y * syaw;
          const y1 = x * syaw + y * cyaw;
          const y2 = y1 * cp - z * sp;
          const z2 = y1 * sp + z * cp;
          const persp = 15 / (15 - y2 * 0.4);
          return [cx + x1 * scale * persp, cy - z2 * scale * persp];
        };

        // Floor XY grid
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
        ctx.lineWidth = 1;
        for (let k = -4; k <= 4; k++) {
          const a1 = proj3(k, -4, 0);
          const a2 = proj3(k, 4, 0);
          ctx.beginPath();
          ctx.moveTo(a1[0], a1[1]);
          ctx.lineTo(a2[0], a2[1]);
          ctx.stroke();
          const b1 = proj3(-4, k, 0);
          const b2 = proj3(4, k, 0);
          ctx.beginPath();
          ctx.moveTo(b1[0], b1[1]);
          ctx.lineTo(b2[0], b2[1]);
          ctx.stroke();
        }

        const O = proj3(0, 0, 0);
        const X = proj3(4.5, 0, 0);
        const Y = proj3(0, 4.5, 0);
        const Z = proj3(0, 0, 4.5);
        drawArrow2D(ctx, O[0], O[1], X[0], X[1], 'rgba(244,63,94,0.65)', 1.5);
        drawArrow2D(ctx, O[0], O[1], Y[0], Y[1], 'rgba(16,185,129,0.65)', 1.5);
        drawArrow2D(ctx, O[0], O[1], Z[0], Z[1], 'rgba(56,189,248,0.65)', 1.5);
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = '#f43f5e';
        ctx.fillText('Ox', X[0] + 4, X[1]);
        ctx.fillStyle = '#10b981';
        ctx.fillText('Oy', Y[0] + 4, Y[1]);
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('Oz', Z[0] + 4, Z[1]);

        const pu = proj3(ux, uy, uz);
        const pv = proj3(vx, vy, vz);
        const pSum = proj3(ux + vx, uy + vy, uz + vz);
        // Scale cross product if very large so it stays inside frame
        const cLen = Math.max(1, linalg.crossNorm);
        const cScale = cLen > 4.2 ? 4.2 / cLen : 1;
        const pCross = proj3(linalg.cross[0] * cScale, linalg.cross[1] * cScale, linalg.cross[2] * cScale);

        // Shaded 3D parallelogram
        ctx.fillStyle = isDark ? 'rgba(99,102,241,0.22)' : 'rgba(79,70,229,0.16)';
        ctx.beginPath();
        ctx.moveTo(O[0], O[1]);
        ctx.lineTo(pu[0], pu[1]);
        ctx.lineTo(pSum[0], pSum[1]);
        ctx.lineTo(pv[0], pv[1]);
        ctx.closePath();
        ctx.fill();

        drawArrow2D(ctx, O[0], O[1], pSum[0], pSum[1], '#38bdf8', 2.0, true);
        drawArrow2D(ctx, O[0], O[1], pu[0], pu[1], '#6366f1', 3.4);
        drawArrow2D(ctx, O[0], O[1], pv[0], pv[1], '#10b981', 3.4);
        drawArrow2D(ctx, O[0], O[1], pCross[0], pCross[1], '#f59e0b', 3.6);

        ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = '#818cf8';
        ctx.fillText('u', pu[0] + 7, pu[1] - 4);
        ctx.fillStyle = '#34d399';
        ctx.fillText('v', pv[0] + 7, pv[1] - 4);
        ctx.fillStyle = '#fbbf24';
        ctx.fillText('u × v', pCross[0] + 7, pCross[1] - 4);
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [mode, playing, reduceMotion, isDark, morphT, matA, matB, matC, matD, ux, uy, uz, vx, vy, vz, linalg, orbit]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (mode === 'vectors_3d') {
      orbitDragRef.current = { active: true, lx: e.clientX, ly: e.clientY };
    } else if (mode === 'vectors_2d') {
      const rect = e.currentTarget.getBoundingClientRect();
      const cx = rect.width * 0.5;
      const cy = rect.height * 0.52;
      const unit = Math.min(rect.width, rect.height) / 11;
      const mx = (e.clientX - rect.left - cx) / unit;
      const my = (cy - (e.clientY - rect.top)) / unit;
      const du = Math.hypot(mx - ux, my - uy);
      const dv = Math.hypot(mx - vx, my - vy);
      if (du < dv && du < 1.2) setDragVec('u');
      else if (dv < 1.2) setDragVec('v');
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode === 'vectors_3d' && orbitDragRef.current.active) {
      const dx = e.clientX - orbitDragRef.current.lx;
      const dy = e.clientY - orbitDragRef.current.ly;
      orbitDragRef.current.lx = e.clientX;
      orbitDragRef.current.ly = e.clientY;
      setOrbit((prev) => ({
        yaw: prev.yaw + dx * 0.01,
        pitch: Math.max(-1.2, Math.min(1.2, prev.pitch + dy * 0.01)),
      }));
    } else if (mode === 'vectors_2d' && dragVec) {
      const rect = e.currentTarget.getBoundingClientRect();
      const cx = rect.width * 0.5;
      const cy = rect.height * 0.52;
      const unit = Math.min(rect.width, rect.height) / 11;
      const nx = Number(Math.max(-5, Math.min(5, (e.clientX - rect.left - cx) / unit)).toFixed(1));
      const ny = Number(Math.max(-4.5, Math.min(4.5, (cy - (e.clientY - rect.top)) / unit)).toFixed(1));
      if (dragVec === 'u') {
        setLocalU([nx, ny]);
        if (uxKey) setParam(uxKey, nx);
        if (uyKey) setParam(uyKey, ny);
      } else {
        setLocalV([nx, ny]);
        if (vxKey) setParam(vxKey, nx);
        if (vyKey) setParam(vyKey, ny);
      }
    }
  };

  const handlePointerUp = () => {
    orbitDragRef.current.active = false;
    setDragVec(null);
  };

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-3 ${isDark ? 'border-slate-800 bg-slate-950/70 text-slate-100' : 'border-slate-200 bg-white text-slate-900'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setMode('matrix_2d')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              mode === 'matrix_2d'
                ? 'bg-indigo-600 text-white'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Grid className="h-3.5 w-3.5" /> Biến đổi tuyến tính
          </button>
          <button
            type="button"
            onClick={() => setMode('vectors_2d')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              mode === 'vectors_2d'
                ? 'bg-indigo-600 text-white'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Compass className="h-3.5 w-3.5" /> Vectơ 2D
          </button>
          <button
            type="button"
            onClick={() => setMode('vectors_3d')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              mode === 'vectors_3d'
                ? 'bg-indigo-600 text-white'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Move3d className="h-3.5 w-3.5" /> Tích có hướng 3D
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {mode !== 'vectors_2d' && (
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? 'Tạm dừng' : 'Hoạt ảnh'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMorphT(1);
              setOrbit({ yaw: 0.68, pitch: 0.46 });
              setLocalU([3, 1.5]);
              setLocalV([1, 3]);
            }}
            className={`rounded-lg p-1.5 text-xs ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            title="Đặt lại"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {mode === 'matrix_2d' && (
        <label className={`flex items-center gap-3 rounded-xl px-3 py-1.5 text-xs ${isDark ? 'bg-slate-900' : 'bg-slate-50'}`}>
          <span className="whitespace-nowrap font-medium">Tiến trình biến đổi I → A</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={morphT}
            onChange={(e) => {
              setPlaying(false);
              setMorphT(Number(e.target.value));
            }}
            className="w-full accent-indigo-500"
          />
          <span className="w-10 text-right font-mono">{Math.round(morphT * 100)}%</span>
        </label>
      )}

      <div ref={containerRef} className="relative h-[350px] sm:h-[400px] w-full overflow-hidden rounded-xl border border-indigo-500/20">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="h-full w-full cursor-grab active:cursor-grabbing touch-none"
        />
        <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-slate-900/75 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur">
          {mode === 'vectors_2d'
            ? 'Kéo đầu mũi tên u hoặc v trực tiếp trên hệ trục'
            : mode === 'vectors_3d'
              ? 'Kéo để xoay hệ trục Oxyz · Mũi tên vàng là u × v'
              : 'Lưới xanh đậm = không gian biến đổi · Đường đứt = phương vectơ riêng'}
        </div>
      </div>

      {mode === 'matrix_2d' ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
          <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
            <div className="text-[10px] opacity-75">Định thức det(A)</div>
            <div className="font-mono font-bold">{formatLabNumber(linalg.det, 3)}</div>
          </div>
          <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-indigo-500/10 text-indigo-300' : 'bg-indigo-50 text-indigo-800'}`}>
            <div className="text-[10px] opacity-75">Vết tr(A)</div>
            <div className="font-mono font-bold">{formatLabNumber(linalg.trace, 3)}</div>
          </div>
          <div className={`col-span-2 rounded-xl px-3 py-2 ${isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-800'}`}>
            <div className="text-[10px] opacity-75">Trị riêng λ₁, λ₂</div>
            <div className="font-mono font-bold">
              {linalg.eigenReal
                ? `λ₁ = ${formatLabNumber(linalg.eigVals[0], 2)}, λ₂ = ${formatLabNumber(linalg.eigVals[1], 2)}`
                : `${formatLabNumber(linalg.eigenComplexRe, 2)} ± ${formatLabNumber(linalg.eigenComplexIm, 2)}i`}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
          <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-indigo-500/10 text-indigo-300' : 'bg-indigo-50 text-indigo-800'}`}>
            <div className="text-[10px] opacity-75">Tích vô hướng u · v</div>
            <div className="font-mono font-bold">{formatLabNumber(linalg.dot, 3)}</div>
          </div>
          <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-800'}`}>
            <div className="text-[10px] opacity-75">Góc ∠(u, v)</div>
            <div className="font-mono font-bold">{formatLabNumber(linalg.angleDeg, 1)}°</div>
          </div>
          <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-800'}`}>
            <div className="text-[10px] opacity-75">Diện tích |u × v|</div>
            <div className="font-mono font-bold">{formatLabNumber(linalg.crossNorm, 3)}</div>
          </div>
          <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
            <div className="text-[10px] opacity-75">Độ dài |u| ; |v|</div>
            <div className="font-mono font-bold">
              {formatLabNumber(linalg.nu, 2)} ; {formatLabNumber(linalg.nv, 2)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MathVectorMatrixEngine;
