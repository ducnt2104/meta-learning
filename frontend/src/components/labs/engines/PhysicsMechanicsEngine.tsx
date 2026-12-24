import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Flame, Gauge, Pause, Play, RotateCcw } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { formatLabNumber } from '@/labs-catalog/expr';
import { simEvalF32Sync } from '@/labs-catalog/wasmBridge';

type MechMode = 'projectile' | 'pendulum' | 'double_pendulum' | 'spring' | 'collision_2d';

interface FrameSample {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  x2?: number;
  y2?: number;
  ke: number;
  pe: number;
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

function detectMechMode(scene: string): MechMode {
  const s = scene.toLowerCase();
  if (s.includes('double')) return 'double_pendulum';
  if (s.includes('pendulum') || s.includes('con_lac_don')) return 'pendulum';
  if (s.includes('spring') || s.includes('harmonic') || s.includes('lo_xo') || s.includes('dao_dong')) return 'spring';
  if (s.includes('collision') || s.includes('va_cham') || s.includes('momentum') || s.includes('dong_luong')) return 'collision_2d';
  return 'projectile';
}

function rk4Step(t: number, y: number[], dt: number, deriv: (t: number, s: number[]) => number[]): number[] {
  const k1 = deriv(t, y);
  const k2 = deriv(t + 0.5 * dt, y.map((v, i) => v + 0.5 * dt * k1[i]));
  const k3 = deriv(t + 0.5 * dt, y.map((v, i) => v + 0.5 * dt * k2[i]));
  const k4 = deriv(t + dt, y.map((v, i) => v + dt * k3[i]));
  return y.map((v, i) => v + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

function drawVectorArrow(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  color: string,
  label?: string
) {
  const len = Math.hypot(dx, dy);
  if (len < 3) return;
  const x1 = x0 + dx;
  const y1 = y0 + dy;
  const ang = Math.atan2(dy, dx);
  const head = Math.min(10, Math.max(6, len * 0.22));
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1 - Math.cos(ang) * head * 0.6, y1 - Math.sin(ang) * head * 0.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - head * Math.cos(ang - 0.42), y1 - head * Math.sin(ang - 0.42));
  ctx.lineTo(x1 - head * Math.cos(ang + 0.42), y1 - head * Math.sin(ang + 0.42));
  ctx.closePath();
  ctx.fill();
  if (label) {
    ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(label, x1 + 5, y1 - 3);
  }
  ctx.restore();
}

export const PhysicsMechanicsEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  reduceMotion,
  isDark,
}) => {
  const initialMode = useMemo(() => detectMechMode(item.scene), [item.scene]);
  const [mode, setMode] = useState<MechMode>(initialMode);
  const [playing, setPlaying] = useState(!reduceMotion);
  const [timeScale, setTimeScale] = useState(1);
  const [energyView, setEnergyView] = useState({ ke: 0, pe: 0, total: 1, t: 0 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ w: 680, h: 380 });
  const simTimeRef = useRef(0);

  useEffect(() => {
    setMode(initialMode);
    simTimeRef.current = 0;
  }, [item.id, initialMode]);

  useEffect(() => {
    if (reduceMotion) setPlaying(false);
  }, [reduceMotion]);

  // Extract normalized physics parameters
  const p = useMemo(() => {
    const g = Math.max(1, pickParam(params, ['g', 'gravity'], 9.81));
    const mass = Math.max(0.1, pickParam(params, ['mass', 'm', 'm1'], 1.5));
    const v0 = Math.max(1, pickParam(params, ['v0', 'v', 'speed', 'velocity', 'v1x'], 22));
    const angleDeg = Math.max(5, Math.min(85, pickParam(params, ['angle_deg', 'angle', 'alpha', 'theta', 'goc'], 45)));
    const y0 = Math.max(0, pickParam(params, ['y0', 'h0', 'height', 'h'], 0));
    const dragK = Math.max(0, pickParam(params, ['drag_k', 'drag', 'k_drag', 'b_drag'], 0.015));
    const length = Math.max(0.3, pickParam(params, ['length', 'l', 'L', 'l1'], 1.6));
    const l2 = Math.max(0.3, pickParam(params, ['l2', 'L2'], 1.1));
    const theta0Deg = pickParam(params, ['theta0_deg', 'theta0', 'theta1_deg', 'alpha0', 'angle'], mode === 'double_pendulum' ? 115 : 40);
    const theta2Deg = pickParam(params, ['theta2_deg', 'theta2', 'beta0'], -25);
    const damping = Math.max(0, pickParam(params, ['damping', 'c', 'b', 'ma_sat'], mode === 'spring' ? 0.35 : 0.04));
    const springK = Math.max(1, pickParam(params, ['k', 'spring_k', 'do_cung'], 24));
    const x0 = pickParam(params, ['x0', 'A', 'amp', 'amplitude'], 1.6);
    const m2 = Math.max(0.2, pickParam(params, ['m2'], 2.5));
    const v1x = pickParam(params, ['v1x', 'v1', 'v0'], 5.0);
    const v2x = pickParam(params, ['v2x', 'v2'], -2.0);
    const restitution = Math.max(0, Math.min(1, pickParam(params, ['restitution', 'e', 'cor'], 0.95)));
    return { g, mass, v0, angleDeg, y0, dragK, length, l2, theta0Deg, theta2Deg, damping, springK, x0, m2, v1x, v2x, restitution };
  }, [params, mode]);

  // Precompute RK4 trajectory via WASM fast-path (with full TS RK4 fallback)
  const sim = useMemo(() => {
    const dt = mode === 'double_pendulum' ? 0.015 : 0.02;
    const steps = mode === 'projectile' ? 450 : 320;
    const wasmBuf = simEvalF32Sync('phys_mechanics_rk4', {
      mode,
      g: p.g,
      mass: p.mass,
      m1: p.mass,
      m2: p.m2,
      v0: p.v0,
      angle_deg: p.angleDeg,
      y0: p.y0,
      drag_k: p.dragK,
      length: p.length,
      l1: p.length,
      l2: p.l2,
      theta0_deg: p.theta0Deg,
      theta1_deg: p.theta0Deg,
      theta2_deg: p.theta2Deg,
      damping: p.damping,
      k: p.springK,
      x0: p.x0,
      v1x: p.v1x,
      v2x: p.v2x,
      restitution: p.restitution,
      dt,
      steps,
    });

    const frames: FrameSample[] = [];
    let usedWasm = false;

    if (wasmBuf && wasmBuf.length >= 25 && wasmBuf.length % 5 === 0) {
      usedWasm = true;
      const n = wasmBuf.length / 5;
      for (let i = 0; i < n; i++) {
        const t = wasmBuf[i * 5];
        const a1 = wasmBuf[i * 5 + 1];
        const a2 = wasmBuf[i * 5 + 2];
        const a3 = wasmBuf[i * 5 + 3];
        const a4 = wasmBuf[i * 5 + 4];
        if (mode === 'projectile') {
          const ke = 0.5 * p.mass * (a3 * a3 + a4 * a4);
          const pe = p.mass * p.g * Math.max(0, a2);
          frames.push({ t, x: a1, y: a2, vx: a3, vy: a4, ke, pe });
        } else if (mode === 'pendulum') {
          const thetaRad = (a4 * Math.PI) / 180;
          const ke = 0.5 * p.mass * (p.length * a3) ** 2;
          const pe = p.mass * p.g * p.length * (1 - Math.cos(thetaRad));
          frames.push({ t, x: a1, y: a2, vx: a3, vy: thetaRad, ke, pe });
        } else if (mode === 'spring') {
          frames.push({ t, x: a1, y: 0, vx: a2, vy: 0, ke: a3, pe: a4 });
        } else if (mode === 'double_pendulum') {
          const prev = frames[i - 1];
          const vx1 = prev ? (a1 - prev.x) / dt : 0;
          const vy1 = prev ? (a2 - prev.y) / dt : 0;
          const vx2 = prev && prev.x2 !== undefined ? (a3 - prev.x2) / dt : 0;
          const vy2 = prev && prev.y2 !== undefined ? (a4 - prev.y2) / dt : 0;
          const ke = 0.5 * p.mass * (vx1 * vx1 + vy1 * vy1) + 0.5 * p.m2 * (vx2 * vx2 + vy2 * vy2);
          const pe = p.mass * p.g * (a2 + p.length) + p.m2 * p.g * (a4 + p.length + p.l2);
          frames.push({ t, x: a1, y: a2, vx: vx1, vy: vy1, x2: a3, y2: a4, ke, pe: Math.max(0, pe) });
        } else {
          // collision_2d
          const prev = frames[i - 1];
          const vx1 = prev ? (a1 - prev.x) / dt : p.v1x;
          const vx2 = prev && prev.x2 !== undefined ? (a3 - prev.x2) / dt : p.v2x;
          const ke = 0.5 * p.mass * vx1 * vx1 + 0.5 * p.m2 * vx2 * vx2;
          frames.push({ t, x: a1, y: a2, vx: vx1, vy: vx2, x2: a3, y2: a4, ke, pe: 0 });
        }
      }
    }

    // Smooth TS RK4 fallback when WASM hasn't initialized yet
    if (frames.length < 5) {
      if (mode === 'projectile') {
        const rad = (p.angleDeg * Math.PI) / 180;
        let s = [0, p.y0, p.v0 * Math.cos(rad), p.v0 * Math.sin(rad)];
        const deriv = (_t: number, st: number[]) => {
          const sp = Math.hypot(st[2], st[3]);
          const d = (p.dragK / p.mass) * sp;
          return [st[2], st[3], -d * st[2], -p.g - d * st[3]];
        };
        for (let i = 0; i < steps; i++) {
          const t = i * dt;
          const ke = 0.5 * p.mass * (s[2] * s[2] + s[3] * s[3]);
          const pe = p.mass * p.g * Math.max(0, s[1]);
          frames.push({ t, x: s[0], y: Math.max(0, s[1]), vx: s[2], vy: s[3], ke, pe });
          const next = rk4Step(t, s, dt, deriv);
          if (next[1] <= 0 && i > 0) {
            const frac = Math.max(0, Math.min(1, s[1] / Math.max(1e-6, s[1] - next[1])));
            frames.push({
              t: t + frac * dt,
              x: s[0] + frac * (next[0] - s[0]),
              y: 0,
              vx: next[2],
              vy: next[3],
              ke: 0.5 * p.mass * (next[2] ** 2 + next[3] ** 2),
              pe: 0,
            });
            break;
          }
          s = next;
        }
      } else if (mode === 'pendulum') {
        let s = [(p.theta0Deg * Math.PI) / 180, 0];
        const deriv = (_t: number, st: number[]) => [st[1], -(p.g / p.length) * Math.sin(st[0]) - p.damping * st[1]];
        for (let i = 0; i < steps; i++) {
          const t = i * dt;
          const x = p.length * Math.sin(s[0]);
          const y = -p.length * Math.cos(s[0]);
          const ke = 0.5 * p.mass * (p.length * s[1]) ** 2;
          const pe = p.mass * p.g * p.length * (1 - Math.cos(s[0]));
          frames.push({ t, x, y, vx: s[1], vy: s[0], ke, pe });
          s = rk4Step(t, s, dt, deriv);
        }
      } else if (mode === 'double_pendulum') {
        let s = [(p.theta0Deg * Math.PI) / 180, 0, (p.theta2Deg * Math.PI) / 180, 0];
        const { length: l1, l2, mass: m1, m2, g } = p;
        const deriv = (_t: number, st: number[]) => {
          const [t1, w1, t2, w2] = st;
          const del = t1 - t2;
          const sd = Math.sin(del);
          const cd = Math.cos(del);
          const den = 2 * m1 + m2 - m2 * Math.cos(2 * del);
          const a1 = (-g * (2 * m1 + m2) * Math.sin(t1) - m2 * g * Math.sin(t1 - 2 * t2) - 2 * sd * m2 * (w2 * w2 * l2 + w1 * w1 * l1 * cd)) / (l1 * den);
          const a2 = (2 * sd * (w1 * w1 * l1 * (m1 + m2) + g * (m1 + m2) * Math.cos(t1) + w2 * w2 * l2 * m2 * cd)) / (l2 * den);
          return [w1, a1, w2, a2];
        };
        for (let i = 0; i < steps; i++) {
          const t = i * dt;
          const x1 = l1 * Math.sin(s[0]);
          const y1 = -l1 * Math.cos(s[0]);
          const x2 = x1 + l2 * Math.sin(s[2]);
          const y2 = y1 - l2 * Math.cos(s[2]);
          const vx1 = l1 * s[1] * Math.cos(s[0]);
          const vy1 = l1 * s[1] * Math.sin(s[0]);
          const vx2 = vx1 + l2 * s[3] * Math.cos(s[2]);
          const vy2 = vy1 + l2 * s[3] * Math.sin(s[2]);
          const ke = 0.5 * m1 * (vx1 * vx1 + vy1 * vy1) + 0.5 * m2 * (vx2 * vx2 + vy2 * vy2);
          const pe = m1 * g * (y1 + l1) + m2 * g * (y2 + l1 + l2);
          frames.push({ t, x: x1, y: y1, vx: vx1, vy: vy1, x2, y2, ke, pe: Math.max(0, pe) });
          s = rk4Step(t, s, dt, deriv);
        }
      } else if (mode === 'spring') {
        let s = [p.x0, 0];
        const deriv = (_t: number, st: number[]) => [st[1], -(p.springK / p.mass) * st[0] - (p.damping / p.mass) * st[1]];
        for (let i = 0; i < steps; i++) {
          const t = i * dt;
          const ke = 0.5 * p.mass * s[1] * s[1];
          const pe = 0.5 * p.springK * s[0] * s[0];
          frames.push({ t, x: s[0], y: 0, vx: s[1], vy: 0, ke, pe });
          s = rk4Step(t, s, dt, deriv);
        }
      } else {
        let x1 = -3.2;
        let x2 = 3.2;
        let vx1 = p.v1x;
        let vx2 = p.v2x;
        const r1 = 0.45 + Math.min(0.35, p.mass * 0.06);
        const r2 = 0.45 + Math.min(0.35, p.m2 * 0.06);
        for (let i = 0; i < 180; i++) {
          const t = i * dt;
          const ke = 0.5 * p.mass * vx1 * vx1 + 0.5 * p.m2 * vx2 * vx2;
          frames.push({ t, x: x1, y: 0, vx: vx1, vy: vx2, x2, y2: 0, ke, pe: 0 });
          x1 += vx1 * dt;
          x2 += vx2 * dt;
          if (x2 - x1 <= r1 + r2 && vx2 - vx1 < 0) {
            const j = (-(1 + p.restitution) * (vx2 - vx1)) / (1 / p.mass + 1 / p.m2);
            vx1 -= j / p.mass;
            vx2 += j / p.m2;
          }
          if (x1 < -5.2) {
            x1 = -5.2;
            vx1 = Math.abs(vx1);
          }
          if (x2 > 5.2) {
            x2 = 5.2;
            vx2 = -Math.abs(vx2);
          }
        }
      }
    }

    const totalT = frames.length > 0 ? frames[frames.length - 1].t : 1;
    const maxEnergy = Math.max(0.1, ...frames.map((f) => f.ke + f.pe));
    const maxX = Math.max(10, ...frames.map((f) => f.x));
    const maxY = Math.max(6, ...frames.map((f) => f.y));
    return { frames, totalT: Math.max(0.2, totalT), maxEnergy, maxX, maxY, usedWasm };
  }, [mode, p]);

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
    let lastTs = performance.now();
    let hudTick = 0;

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      if (playing && !reduceMotion) {
        simTimeRef.current = (simTimeRef.current + dt * timeScale) % sim.totalT;
      }

      const canvas = canvasRef.current;
      if (!canvas || sim.frames.length === 0) {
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

      // Locate interpolated frame
      const fracIdx = (simTimeRef.current / sim.totalT) * (sim.frames.length - 1);
      const idx = Math.min(sim.frames.length - 1, Math.max(0, Math.floor(fracIdx)));
      const nxt = Math.min(sim.frames.length - 1, idx + 1);
      const alpha = fracIdx - idx;
      const f0 = sim.frames[idx];
      const f1 = sim.frames[nxt];
      const cur: FrameSample = {
        t: f0.t + (f1.t - f0.t) * alpha,
        x: f0.x + (f1.x - f0.x) * alpha,
        y: f0.y + (f1.y - f0.y) * alpha,
        vx: f0.vx + (f1.vx - f0.vx) * alpha,
        vy: f0.vy + (f1.vy - f0.vy) * alpha,
        x2: f0.x2 !== undefined && f1.x2 !== undefined ? f0.x2 + (f1.x2 - f0.x2) * alpha : f0.x2,
        y2: f0.y2 !== undefined && f1.y2 !== undefined ? f0.y2 + (f1.y2 - f0.y2) * alpha : f0.y2,
        ke: f0.ke + (f1.ke - f0.ke) * alpha,
        pe: f0.pe + (f1.pe - f0.pe) * alpha,
      };

      hudTick += 1;
      if (hudTick % 6 === 0) {
        setEnergyView({ ke: cur.ke, pe: cur.pe, total: sim.maxEnergy, t: cur.t });
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = isDark ? '#0b1120' : '#f8fafc';
      ctx.fillRect(0, 0, w, h);

      if (mode === 'projectile') {
        const padL = 46;
        const padR = 26;
        const padT = 26;
        const padB = 42;
        const pw = w - padL - padR;
        const ph = h - padT - padB;
        const rad = (p.angleDeg * Math.PI) / 180;
        const vacT = (p.v0 * Math.sin(rad) + Math.sqrt((p.v0 * Math.sin(rad)) ** 2 + 2 * p.g * p.y0)) / p.g;
        const vacRange = p.v0 * Math.cos(rad) * vacT;
        const vacMaxH = p.y0 + (p.v0 * Math.sin(rad)) ** 2 / (2 * p.g);
        const worldW = Math.max(sim.maxX, vacRange) * 1.08;
        const worldH = Math.max(sim.maxY, vacMaxH) * 1.18;

        const toPx = (x: number) => padL + (x / worldW) * pw;
        const toPy = (y: number) => padT + ph - (y / worldH) * ph;

        // Ground
        ctx.fillStyle = isDark ? '#1e293b' : '#e2e8f0';
        ctx.fillRect(padL, toPy(0), pw, padB - 14);
        ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(padL, toPy(0));
        ctx.lineTo(padL + pw, toPy(0));
        ctx.stroke();

        // Dashed vacuum reference trajectory
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.35)' : 'rgba(100,116,139,0.4)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        for (let i = 0; i <= 60; i++) {
          const tt = (vacT * i) / 60;
          const xx = p.v0 * Math.cos(rad) * tt;
          const yy = Math.max(0, p.y0 + p.v0 * Math.sin(rad) * tt - 0.5 * p.g * tt * tt);
          if (i === 0) ctx.moveTo(toPx(xx), toPy(yy));
          else ctx.lineTo(toPx(xx), toPy(yy));
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // RK4 Drag trajectory trace
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        sim.frames.forEach((fr, i) => {
          if (i === 0) ctx.moveTo(toPx(fr.x), toPy(fr.y));
          else ctx.lineTo(toPx(fr.x), toPy(fr.y));
        });
        ctx.stroke();

        // Cannon barrel at origin
        const ox = toPx(0);
        const oy = toPy(p.y0);
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(-rad);
        ctx.fillStyle = '#475569';
        ctx.fillRect(0, -5, 28, 10);
        ctx.restore();

        // Flying projectile + velocity components
        const bx = toPx(cur.x);
        const by = toPy(cur.y);
        const vScale = 2.4;
        drawVectorArrow(ctx, bx, by, cur.vx * vScale, 0, '#10b981', 'vx');
        drawVectorArrow(ctx, bx, by, 0, -cur.vy * vScale, '#f43f5e', 'vy');
        drawVectorArrow(ctx, bx, by, cur.vx * vScale, -cur.vy * vScale, '#f59e0b', 'v');

        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(bx, by, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isDark ? '#0f172a' : '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
        ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(`Tầm xa R = ${formatLabNumber(sim.maxX, 1)} m · Đỉnh H = ${formatLabNumber(sim.maxY, 1)} m`, padL + 8, padT + 14);
      } else if (mode === 'pendulum' || mode === 'double_pendulum') {
        const pivotX = w * 0.5;
        const pivotY = h * 0.2;
        const totalL = mode === 'double_pendulum' ? p.length + p.l2 : p.length;
        const scale = (h * 0.66) / Math.max(1, totalL);

        // Ceiling bar
        ctx.fillStyle = isDark ? '#334155' : '#94a3b8';
        ctx.fillRect(pivotX - 48, pivotY - 8, 96, 8);
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.28)' : 'rgba(100,116,139,0.28)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY);
        ctx.lineTo(pivotX, pivotY + totalL * scale + 16);
        ctx.stroke();
        ctx.setLineDash([]);

        if (mode === 'pendulum') {
          const bx = pivotX + cur.x * scale;
          const by = pivotY - cur.y * scale;
          // Arc trail
          ctx.strokeStyle = 'rgba(56,189,248,0.35)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          const trailStart = Math.max(0, idx - 50);
          for (let i = trailStart; i <= idx; i++) {
            const tx = pivotX + sim.frames[i].x * scale;
            const ty = pivotY - sim.frames[i].y * scale;
            if (i === trailStart) ctx.moveTo(tx, ty);
            else ctx.lineTo(tx, ty);
          }
          ctx.stroke();

          // Rod
          ctx.strokeStyle = isDark ? '#cbd5e1' : '#334155';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(pivotX, pivotY);
          ctx.lineTo(bx, by);
          ctx.stroke();

          // Tangential velocity arrow
          const vTan = p.length * cur.vx;
          drawVectorArrow(ctx, bx, by, vTan * Math.cos(cur.vy) * 18, vTan * Math.sin(cur.vy) * 18, '#10b981', 'v');

          // Bob
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(bx, by, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          // Double pendulum chaotic ribbon
          const trailStart = Math.max(0, idx - 90);
          for (let i = trailStart + 1; i <= idx; i++) {
            const fA = sim.frames[i - 1];
            const fB = sim.frames[i];
            if (fA.x2 === undefined || fA.y2 === undefined || fB.x2 === undefined || fB.y2 === undefined) continue;
            const fade = (i - trailStart) / Math.max(1, idx - trailStart);
            ctx.strokeStyle = `rgba(244,63,94,${(fade * 0.85).toFixed(2)})`;
            ctx.lineWidth = 1.5 + fade * 2;
            ctx.beginPath();
            ctx.moveTo(pivotX + fA.x2 * scale, pivotY - fA.y2 * scale);
            ctx.lineTo(pivotX + fB.x2 * scale, pivotY - fB.y2 * scale);
            ctx.stroke();
          }

          const b1x = pivotX + cur.x * scale;
          const b1y = pivotY - cur.y * scale;
          const b2x = pivotX + (cur.x2 ?? cur.x) * scale;
          const b2y = pivotY - (cur.y2 ?? cur.y) * scale;

          ctx.strokeStyle = isDark ? '#e2e8f0' : '#334155';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(pivotX, pivotY);
          ctx.lineTo(b1x, b1y);
          ctx.lineTo(b2x, b2y);
          ctx.stroke();

          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(b1x, b1y, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath();
          ctx.arc(b2x, b2y, 12, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mode === 'spring') {
        const wallX = 48;
        const eqX = w * 0.54;
        const midY = h * 0.36;
        const maxDisp = Math.max(1.5, Math.abs(p.x0) * 1.25);
        const pxPerM = (w * 0.34) / maxDisp;
        const blockX = eqX + cur.x * pxPerM;

        // Wall & track
        ctx.fillStyle = isDark ? '#334155' : '#94a3b8';
        ctx.fillRect(wallX - 14, midY - 46, 14, 92);
        ctx.strokeStyle = isDark ? '#334155' : '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(wallX, midY + 26);
        ctx.lineTo(w - 24, midY + 26);
        ctx.stroke();

        // Equilibrium dashed line
        ctx.strokeStyle = 'rgba(245,158,11,0.5)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(eqX, midY - 44);
        ctx.lineTo(eqX, midY + 42);
        ctx.stroke();
        ctx.setLineDash([]);

        // Helical zig-zag spring
        const coils = 14;
        const springEnd = blockX - 24;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(wallX, midY);
        for (let i = 1; i <= coils; i++) {
          const sx = wallX + ((springEnd - wallX) * i) / (coils + 1);
          const sy = midY + (i % 2 === 0 ? -15 : 15);
          ctx.lineTo(sx, sy);
        }
        ctx.lineTo(springEnd, midY);
        ctx.stroke();

        // Mass block
        ctx.fillStyle = '#6366f1';
        ctx.beginPath();
        ctx.roundRect(blockX - 24, midY - 24, 48, 48, 8);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${formatLabNumber(p.mass, 1)}kg`, blockX, midY + 4);

        // Restoring force arrow F = -kx
        drawVectorArrow(ctx, blockX, midY - 34, -cur.x * 26, 0, '#f43f5e', 'F=-kx');

        // Bottom x(t) live waveform strip
        const stripY = h * 0.62;
        const stripH = h * 0.3;
        ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
        ctx.strokeStyle = isDark ? '#1e293b' : '#e2e8f0';
        ctx.fillRect(28, stripY, w - 56, stripH);
        ctx.strokeRect(28, stripY, w - 56, stripH);

        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2;
        ctx.beginPath();
        sim.frames.forEach((fr, i) => {
          const px = 28 + (i / Math.max(1, sim.frames.length - 1)) * (w - 56);
          const py = stripY + stripH * 0.5 - (fr.x / maxDisp) * (stripH * 0.42);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();

        const curPx = 28 + (idx / Math.max(1, sim.frames.length - 1)) * (w - 56);
        const curPy = stripY + stripH * 0.5 - (cur.x / maxDisp) * (stripH * 0.42);
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(curPx, curPy, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 2D / 1D Elastic & Inelastic Collision Arena
        const midY = h * 0.52;
        const scale = (w - 80) / 12;
        const toPx = (x: number) => w * 0.5 + x * scale;

        // Track rails
        ctx.fillStyle = isDark ? '#1e293b' : '#e2e8f0';
        ctx.fillRect(28, midY + 34, w - 56, 10);

        const x1Px = toPx(cur.x);
        const x2Px = toPx(cur.x2 ?? 2);
        const r1Px = (0.45 + Math.min(0.35, p.mass * 0.06)) * scale;
        const r2Px = (0.45 + Math.min(0.35, p.m2 * 0.06)) * scale;

        // Impact burst when spheres touch
        if (Math.abs(x2Px - x1Px) <= r1Px + r2Px + 6) {
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0.5 * (x1Px + x2Px), midY, 26, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Spheres
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(x1Px, midY, r1Px, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(x2Px, midY, r2Px, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`m₁=${formatLabNumber(p.mass, 1)}`, x1Px, midY + 4);
        ctx.fillText(`m₂=${formatLabNumber(p.m2, 1)}`, x2Px, midY + 4);

        drawVectorArrow(ctx, x1Px, midY - r1Px - 10, cur.vx * 11, 0, '#38bdf8', `v₁=${formatLabNumber(cur.vx, 1)}`);
        drawVectorArrow(ctx, x2Px, midY - r2Px - 10, cur.vy * 11, 0, '#f43f5e', `v₂=${formatLabNumber(cur.vy, 1)}`);

        const pTot = p.mass * cur.vx + p.m2 * cur.vy;
        ctx.textAlign = 'left';
        ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
        ctx.fillText(`Tổng động lượng P = ${formatLabNumber(pTot, 2)} kg·m/s · Hệ số đàn hồi e = ${formatLabNumber(p.restitution, 2)}`, 32, 32);
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [mode, playing, reduceMotion, timeScale, isDark, sim, p]);

  const kePct = Math.min(100, (energyView.ke / energyView.total) * 100);
  const pePct = Math.min(100, (energyView.pe / energyView.total) * 100);
  const totPct = Math.min(100, ((energyView.ke + energyView.pe) / energyView.total) * 100);

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-3 ${isDark ? 'border-slate-800 bg-slate-950/70 text-slate-100' : 'border-slate-200 bg-white text-slate-900'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'projectile', label: 'Ném xiên' },
              { id: 'pendulum', label: 'Con lắc đơn' },
              { id: 'double_pendulum', label: 'Con lắc kép' },
              { id: 'spring', label: 'Con lắc lò xo' },
              { id: 'collision_2d', label: 'Va chạm' },
            ] as Array<{ id: MechMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setMode(m.id);
                simTimeRef.current = 0;
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                mode === m.id
                  ? 'bg-sky-600 text-white shadow-sm'
                  : isDark
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTimeScale((s) => (s === 0.5 ? 1 : s === 1 ? 1.5 : 0.5))}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[11px] font-semibold ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}
          >
            <Gauge className="h-3 w-3" /> {timeScale}×
          </button>
          <button
            type="button"
            onClick={() => setPlaying((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-500"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Tạm dừng' : 'Chạy'}
          </button>
          <button
            type="button"
            onClick={() => {
              simTimeRef.current = 0;
              setPlaying(true);
            }}
            className={`rounded-lg p-1.5 text-xs ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            title="Chạy lại từ t = 0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="relative h-[340px] sm:h-[385px] w-full overflow-hidden rounded-xl border border-sky-500/20">
        <canvas ref={canvasRef} className="h-full w-full" />
        <div className="pointer-events-none absolute right-2 top-2 rounded-lg bg-slate-900/80 px-2.5 py-1 font-mono text-[11px] text-sky-300 backdrop-blur">
          t = {formatLabNumber(energyView.t, 2)} s {sim.usedWasm ? '· RK4 WASM' : '· RK4'}
        </div>
      </div>

      {/* Live Energy Bars (KE / PE / Total) */}
      <div className={`grid grid-cols-1 gap-2 rounded-xl p-2.5 sm:grid-cols-3 text-xs ${isDark ? 'bg-slate-900/90' : 'bg-slate-50'}`}>
        <div>
          <div className="mb-1 flex justify-between font-mono text-[11px]">
            <span className="text-emerald-500 font-semibold">Động năng Wđ</span>
            <span>{formatLabNumber(energyView.ke, 2)} J</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-700/30">
            <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-75" style={{ width: `${kePct}%` }} />
          </div>
        </div>
        <div>
          <div className="mb-1 flex justify-between font-mono text-[11px]">
            <span className="text-sky-500 font-semibold">Thế năng Wt</span>
            <span>{formatLabNumber(energyView.pe, 2)} J</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-700/30">
            <div className="h-full rounded-full bg-sky-500 transition-[width] duration-75" style={{ width: `${pePct}%` }} />
          </div>
        </div>
        <div>
          <div className="mb-1 flex justify-between font-mono text-[11px]">
            <span className="inline-flex items-center gap-1 text-amber-500 font-semibold">
              <Flame className="h-3 w-3" /> Cơ năng W
            </span>
            <span>{formatLabNumber(energyView.ke + energyView.pe, 2)} J</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-700/30">
            <div className="h-full rounded-full bg-amber-500 transition-[width] duration-75" style={{ width: `${totPct}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default PhysicsMechanicsEngine;
