import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Atom, Flame, Pause, Play, Radiation, RotateCcw } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { formatLabNumber } from '@/labs-catalog/expr';
import { simComputeSync } from '@/labs-catalog/wasmBridge';
import { useCanvasViewport, type CanvasFrameInfo } from '@/hooks/useCanvasViewport';
import { clamp, safeDiv, safeLog, safeMod, safeSqrt, sanitizeFinite } from '../labMath';

type ThermoMode = 'gas_cycle' | 'radioactive_decay' | 'binding_energy';

interface WasmThermoRes {
  efficiency_percent?: number;
  q_in_j?: number;
  q_out_j?: number;
  work_net_j?: number;
  pv_curve?: Array<{ leg: number; v_l: number; p_kpa: number; t_k: number }>;
  decay_constant?: number;
  mean_lifetime?: number;
  binding_energy_mev?: number;
  binding_per_nucleon_mev?: number;
  mass_defect_u?: number;
}

interface PvPoint {
  leg: number;
  vL: number;
  pKpa: number;
  tK: number;
}

interface GasParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface IsotopeCell {
  decayAt: number;
}

const R_GAS = 8.314462618;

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

function detectThermoMode(scene: string): ThermoMode {
  const s = scene.toLowerCase();
  if (s.includes('decay') || s.includes('half') || s.includes('radio') || s.includes('phong_xa') || s.includes('chu_ky'))
    return 'radioactive_decay';
  if (s.includes('binding') || s.includes('fission') || s.includes('fusion') || s.includes('hat_nhan') || s.includes('lien_ket'))
    return 'binding_energy';
  return 'gas_cycle';
}

function bindingPerNucleon(a: number, z: number): number {
  if (!Number.isFinite(a) || a < 1) return 0;
  const safeZ = clamp(z, 0, a);
  const n = Math.max(0, a - safeZ);
  const sqrtA = safeSqrt(a);
  const delta =
    safeZ % 2 === 0 && n % 2 === 0
      ? safeDiv(11.18, sqrtA, 0)
      : safeZ % 2 === 1 && n % 2 === 1
        ? -safeDiv(11.18, sqrtA, 0)
        : 0;
  const eb =
    15.75 * a -
    17.8 * Math.pow(a, 2 / 3) -
    safeDiv(0.711 * safeZ * (safeZ - 1), Math.pow(a, 1 / 3), 0) -
    safeDiv(23.7 * (a - 2 * safeZ) ** 2, a, 0) +
    delta;
  return Math.max(0, safeDiv(eb, a, 0));
}

export const PhysicsThermoNuclearEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  reduceMotion,
  isDark,
}) => {
  const initialMode = useMemo(() => detectThermoMode(item.scene), [item.scene]);
  const [mode, setMode] = useState<ThermoMode>(initialMode);
  const [playing, setPlaying] = useState(!reduceMotion);
  const [liveDecayCount, setLiveDecayCount] = useState(196);

  const phaseRef = useRef(0);
  const decayTimeRef = useRef(0);
  const hudTickRef = useRef(0);
  const lastRemainingRef = useRef(196);

  // Persistent gas molecules for smooth 60FPS piston bounces
  const particlesRef = useRef<GasParticle[]>(
    Array.from({ length: 48 }, () => {
      const ang = Math.random() * Math.PI * 2;
      return { x: Math.random(), y: Math.random(), vx: Math.cos(ang), vy: Math.sin(ang) };
    })
  );

  const halfLife = Math.max(0.5, pickParam(params, ['half_life', 'T', 't_half', 'chu_ky'], 5.0));
  const moles = Math.max(0.2, pickParam(params, ['moles', 'n'], 1.0));
  const gamma = Math.max(1.15, Math.min(1.67, pickParam(params, ['gamma'], 1.4)));
  const tHot = Math.max(320, pickParam(params, ['t_hot_k', 't_hot', 'T1', 'T_hot', 'T'], 620));
  const tCold = Math.max(120, Math.min(tHot - 40, pickParam(params, ['t_cold_k', 't_cold', 'T2', 'T_cold'], 300)));
  const v1L = Math.max(0.5, pickParam(params, ['v1_l', 'v1', 'V1'], 2.0));
  const v2L = Math.max(v1L + 0.5, pickParam(params, ['v2_l', 'v2', 'V2'], 4.8));
  const nucZ = Math.round(Math.max(1, Math.min(92, pickParam(params, ['z', 'Z'], 26))));
  const nucA = Math.round(Math.max(nucZ + 1, Math.min(240, pickParam(params, ['a', 'A'], 56))));

  // Pre-roll stochastic decay times for 14x14 = 196 nuclei so time scrubbing & replay are crisp
  const latticeRef = useRef<IsotopeCell[]>([]);
  const resetLattice = useMemo(
    () => () => {
      const lam = safeDiv(Math.LN2, halfLife, 0.1);
      latticeRef.current = Array.from({ length: 196 }, () => ({
        decayAt: safeDiv(-safeLog(Math.max(1e-4, Math.random()), -1), lam, halfLife),
      }));
      decayTimeRef.current = 0;
      lastRemainingRef.current = 196;
      setLiveDecayCount(196);
    },
    [halfLife]
  );

  useEffect(() => {
    resetLattice();
  }, [resetLattice]);

  useEffect(() => {
    setMode(initialMode);
  }, [item.id, initialMode]);

  useEffect(() => {
    if (reduceMotion) setPlaying(false);
  }, [reduceMotion]);

  const thermo = useMemo(() => {
    // Query WASM phys_thermo_nuclear fast-path and consume its finite outputs when present
    const wasm = simComputeSync<WasmThermoRes>('phys_thermo_nuclear', {
      mode,
      moles,
      gamma,
      t_hot_k: tHot,
      t_cold_k: tCold,
      v1_l: v1L,
      v2_l: v2L,
      half_life: halfLife,
      z: nucZ,
      a: nucA,
    });

    const v1 = v1L * 1e-3;
    const v2 = v2L * 1e-3;
    const nrtH = moles * R_GAS * tHot;
    const nrtC = moles * R_GAS * tCold;
    const effFallback = clamp(1 - safeDiv(tCold, tHot, 0.5), 0, 1);
    const eff =
      wasm?.efficiency_percent !== undefined && Number.isFinite(wasm.efficiency_percent)
        ? clamp(wasm.efficiency_percent / 100, 0, 1)
        : effFallback;
    const qInFallback = nrtH * safeLog(safeDiv(v2, v1, 1.5));
    const qIn = sanitizeFinite(wasm?.q_in_j ?? qInFallback, qInFallback);
    const wNetFallback = qIn * eff;
    const wNet = sanitizeFinite(wasm?.work_net_j ?? wNetFallback, wNetFallback);
    const qOutFallback = Math.max(0, qIn - wNet);
    const qOut = sanitizeFinite(wasm?.q_out_j ?? qOutFallback, qOutFallback);

    let pv: PvPoint[] = [];
    if (wasm?.pv_curve && wasm.pv_curve.length >= 16) {
      pv = wasm.pv_curve.map((pt) => ({
        leg: pt.leg,
        vL: Math.max(1e-4, sanitizeFinite(pt.v_l, v1L)),
        pKpa: Math.max(1e-4, sanitizeFinite(pt.p_kpa, 100)),
        tK: Math.max(1, sanitizeFinite(pt.t_k, tCold)),
      }));
    } else {
      const invGammaMinus1 = safeDiv(1, gamma - 1, 2.5);
      const tRatio = Math.max(1.01, safeDiv(tHot, tCold, 2));
      const v3 = v2 * Math.pow(tRatio, invGammaMinus1);
      const v4 = v1 * Math.pow(tRatio, invGammaMinus1);
      const seg = 24;
      for (let i = 0; i < seg; i++) {
        const v = v1 + ((v2 - v1) * i) / seg;
        pv.push({ leg: 1, vL: v * 1e3, pKpa: safeDiv(nrtH, v, 0) * 1e-3, tK: tHot });
      }
      const p2 = safeDiv(nrtH, v2, 0);
      for (let i = 0; i < seg; i++) {
        const v = v2 + ((v3 - v2) * i) / seg;
        const pr = p2 * Math.pow(safeDiv(v2, v, 1), gamma);
        pv.push({ leg: 2, vL: v * 1e3, pKpa: pr * 1e-3, tK: safeDiv(pr * v, moles * R_GAS, tCold) });
      }
      for (let i = 0; i < seg; i++) {
        const v = v3 + ((v4 - v3) * i) / seg;
        pv.push({ leg: 3, vL: v * 1e3, pKpa: safeDiv(nrtC, v, 0) * 1e-3, tK: tCold });
      }
      const p4 = safeDiv(nrtC, v4, 0);
      for (let i = 0; i <= seg; i++) {
        const v = v4 + ((v1 - v4) * i) / seg;
        const pr = p4 * Math.pow(safeDiv(v4, v, 1), gamma);
        pv.push({ leg: 4, vL: v * 1e3, pKpa: pr * 1e-3, tK: safeDiv(pr * v, moles * R_GAS, tHot) });
      }
    }

    const vMin = Math.min(...pv.map((pt) => pt.vL));
    const vMax = Math.max(...pv.map((pt) => pt.vL));
    const pMax = Math.max(1, ...pv.map((pt) => pt.pKpa));
    const ebPerAFallback = bindingPerNucleon(nucA, nucZ);
    const ebPerA = sanitizeFinite(wasm?.binding_per_nucleon_mev ?? ebPerAFallback, ebPerAFallback);
    const ebTotal = sanitizeFinite(wasm?.binding_energy_mev ?? ebPerA * nucA, ebPerA * nucA);
    const massDefectU = sanitizeFinite(wasm?.mass_defect_u ?? safeDiv(ebTotal, 931.494, 0), safeDiv(ebTotal, 931.494, 0));
    const lamFallback = safeDiv(Math.LN2, halfLife, 0.1);
    const lam = Math.max(1e-6, sanitizeFinite(wasm?.decay_constant ?? lamFallback, lamFallback));
    const meanLifetime = sanitizeFinite(wasm?.mean_lifetime ?? safeDiv(1, lam, 0), safeDiv(1, lam, 0));

    return { pv, vMin, vMax, pMax, eff, qIn, qOut, wNet, ebPerA, ebTotal, massDefectU, lam, meanLifetime };
  }, [mode, moles, gamma, tHot, tCold, v1L, v2L, halfLife, nucZ, nucA]);

  const onFrame = useCallback(
    (ctx: CanvasRenderingContext2D, frame: CanvasFrameInfo) => {
      if (frame.isAnimating) {
        phaseRef.current = safeMod(phaseRef.current + frame.dt * 0.16, 1, 0);
        decayTimeRef.current = safeMod(decayTimeRef.current + frame.dt * (halfLife * 0.45), halfLife * 4.5, 0);
      }

      const w = frame.width;
      const h = frame.height;
      const dt = frame.dt;

      ctx.save();
      ctx.fillStyle = isDark ? '#0b1120' : '#f8fafc';
      ctx.fillRect(0, 0, w, h);

      if (mode === 'gas_cycle') {
        const idxFloat = phaseRef.current * (thermo.pv.length - 1);
        const i0 = Math.floor(idxFloat);
        const pt = thermo.pv[Math.min(thermo.pv.length - 1, i0)];

        // === LEFT: ANIMATED GAS PISTON ===
        const leftW = Math.floor(w * 0.42);
        const cylX = 34;
        const cylW = leftW - 54;
        const cylTop = 36;
        const cylBot = h - 46;
        const cylH = cylBot - cylTop;

        const volFrac = (pt.vL - thermo.vMin) / Math.max(0.1, thermo.vMax - thermo.vMin);
        const chamberH = cylH * (0.28 + 0.62 * volFrac);
        const pistonY = cylBot - chamberH;

        // Thermal reservoir glow under cylinder
        if (pt.leg === 1) {
          ctx.fillStyle = 'rgba(244,63,94,0.35)';
          ctx.fillRect(cylX, cylBot + 2, cylW, 18);
          ctx.fillStyle = '#fb7185';
          ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`Nguồn nóng T₁ = ${Math.round(tHot)}K`, cylX + cylW * 0.5, cylBot + 15);
        } else if (pt.leg === 3) {
          ctx.fillStyle = 'rgba(56,189,248,0.3)';
          ctx.fillRect(cylX, cylBot + 2, cylW, 18);
          ctx.fillStyle = '#38bdf8';
          ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`Nguồn lạnh T₂ = ${Math.round(tCold)}K`, cylX + cylW * 0.5, cylBot + 15);
        } else {
          ctx.fillStyle = isDark ? '#334155' : '#cbd5e1';
          ctx.fillRect(cylX, cylBot + 2, cylW, 18);
          ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
          ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
          ctx.textAlign = 'center';
          ctx.fillText('Đoạn nhiệt (Cách nhiệt)', cylX + cylW * 0.5, cylBot + 15);
        }

        // Gas interior fill tinted by temperature
        const tempNorm = Math.max(0, Math.min(1, (pt.tK - tCold) / Math.max(1, tHot - tCold)));
        const rCol = Math.round(56 + tempNorm * 188);
        const gCol = Math.round(189 - tempNorm * 110);
        const bCol = Math.round(248 - tempNorm * 180);
        ctx.fillStyle = `rgba(${rCol},${gCol},${bCol},0.16)`;
        ctx.fillRect(cylX, pistonY, cylW, chamberH);

        // Update & draw bouncing gas molecules
        const speedMult = (0.35 + 0.9 * safeSqrt(safeDiv(pt.tK, 300, 1))) * dt;
        ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
        for (const m of particlesRef.current) {
          if (frame.isAnimating) {
            m.x += m.vx * speedMult;
            m.y += m.vy * speedMult;
            if (m.x < 0.04 || m.x > 0.96) {
              m.vx = -m.vx;
              m.x = Math.max(0.04, Math.min(0.96, m.x));
            }
            if (m.y < 0.05 || m.y > 0.95) {
              m.vy = -m.vy;
              m.y = Math.max(0.05, Math.min(0.95, m.y));
            }
          }
          const px = cylX + m.x * cylW;
          const py = pistonY + m.y * chamberH;
          ctx.beginPath();
          ctx.arc(px, py, 3, 0, Math.PI * 2);
          ctx.fill();
        }

        // Piston head + rod
        ctx.fillStyle = isDark ? '#64748b' : '#475569';
        ctx.fillRect(cylX + 2, pistonY - 14, cylW - 4, 14);
        ctx.fillRect(cylX + cylW * 0.5 - 6, cylTop - 16, 12, Math.max(10, pistonY - 14 - (cylTop - 16)));

        // Cylinder walls
        ctx.strokeStyle = isDark ? '#94a3b8' : '#334155';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(cylX, cylTop);
        ctx.lineTo(cylX, cylBot);
        ctx.lineTo(cylX + cylW, cylBot);
        ctx.lineTo(cylX + cylW, cylTop);
        ctx.stroke();

        // === RIGHT: LIVE P-V CYCLE DIAGRAM ===
        const gx = leftW + 24;
        const gw = w - gx - 20;
        const gy = 28;
        const gh = h - 66;
        const toPx = (v: number) => gx + safeDiv(v - thermo.vMin * 0.85, thermo.vMax * 1.08 - thermo.vMin * 0.85, 0) * gw;
        const toPy = (p: number) => gy + gh - safeDiv(p, thermo.pMax * 1.12, 0) * gh;

        // Axes
        ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx, gy + gh);
        ctx.lineTo(gx + gw, gy + gh);
        ctx.stroke();

        // Shaded enclosed work W_net
        ctx.fillStyle = isDark ? 'rgba(245,158,11,0.16)' : 'rgba(245,158,11,0.18)';
        ctx.beginPath();
        thermo.pv.forEach((pItem, idx) => {
          const px = toPx(pItem.vL);
          const py = toPy(pItem.pKpa);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fill();

        // Color-coded 4 legs
        const legColors = ['', '#f43f5e', '#f59e0b', '#38bdf8', '#818cf8'];
        ctx.lineWidth = 2.8;
        for (let i = 0; i < thermo.pv.length - 1; i++) {
          const a = thermo.pv[i];
          const b = thermo.pv[i + 1];
          ctx.strokeStyle = legColors[a.leg] ?? '#38bdf8';
          ctx.beginPath();
          ctx.moveTo(toPx(a.vL), toPy(a.pKpa));
          ctx.lineTo(toPx(b.vL), toPy(b.pKpa));
          ctx.stroke();
        }

        // Active state marker
        const curPx = toPx(pt.vL);
        const curPy = toPy(pt.pKpa);
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(curPx, curPy, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'left';
        ctx.fillText('P (kPa)', gx + 6, gy + 12);
        ctx.textAlign = 'right';
        ctx.fillText('V (L)', gx + gw, gy + gh + 18);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f59e0b';
        ctx.fillText(`W = ${formatLabNumber(thermo.wNet, 0)} J`, gx + gw * 0.52, gy + gh * 0.54);
      } else if (mode === 'radioactive_decay') {
        const curT = decayTimeRef.current;
        const cells = latticeRef.current;
        let remaining = 0;

        // === LEFT: 14x14 ISOTOPE LATTICE ===
        const gridSize = 14;
        const box = Math.min(h - 46, w * 0.45 - 20);
        const ox = 20;
        const oy = (h - box) * 0.5;
        const cellStep = box / gridSize;

        for (let i = 0; i < cells.length; i++) {
          const r = Math.floor(i / gridSize);
          const c = i % gridSize;
          const cx = ox + (c + 0.5) * cellStep;
          const cy = oy + (r + 0.5) * cellStep;
          const decayed = curT >= cells[i].decayAt;
          if (!decayed) remaining += 1;

          const justDecayed = decayed && curT - cells[i].decayAt < halfLife * 0.16;
          if (justDecayed) {
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, cy, cellStep * 0.55, 0, Math.PI * 2);
            ctx.stroke();
          }

          ctx.fillStyle = decayed ? (isDark ? '#475569' : '#94a3b8') : '#10b981';
          ctx.beginPath();
          ctx.arc(cx, cy, cellStep * 0.34, 0, Math.PI * 2);
          ctx.fill();
        }

        hudTickRef.current += 1;
        if ((!frame.isAnimating || hudTickRef.current % 6 === 0) && remaining !== lastRemainingRef.current) {
          lastRemainingRef.current = remaining;
          setLiveDecayCount(remaining);
        }

        // === RIGHT: N(t) EXPONENTIAL DECAY CURVE ===
        const gx = ox + box + 34;
        const gw = w - gx - 18;
        const gy = 28;
        const gh = h - 64;
        const tMax = halfLife * 4.5;
        const toPx = (t: number) => gx + (t / tMax) * gw;
        const toPy = (frac: number) => gy + gh - frac * gh;

        ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx, gy + gh);
        ctx.lineTo(gx + gw, gy + gh);
        ctx.stroke();

        // Half-life dashed gridlines T, 2T, 3T, 4T
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.2)' : 'rgba(100,116,139,0.2)';
        ctx.setLineDash([4, 4]);
        ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
        ctx.textAlign = 'center';
        for (let k = 1; k <= 4; k++) {
          const tx = toPx(k * halfLife);
          ctx.beginPath();
          ctx.moveTo(tx, gy);
          ctx.lineTo(tx, gy + gh);
          ctx.stroke();
          ctx.fillText(`${k}T`, tx, gy + gh + 15);
        }
        ctx.setLineDash([]);

        // Parent N(t) curve
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        for (let i = 0; i <= 100; i++) {
          const t = (tMax * i) / 100;
          const frac = Math.pow(0.5, t / halfLife);
          if (i === 0) ctx.moveTo(toPx(t), toPy(frac));
          else ctx.lineTo(toPx(t), toPy(frac));
        }
        ctx.stroke();

        // Daughter N_d(t) curve
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        for (let i = 0; i <= 100; i++) {
          const t = (tMax * i) / 100;
          const frac = 1 - Math.pow(0.5, t / halfLife);
          if (i === 0) ctx.moveTo(toPx(t), toPy(frac));
          else ctx.lineTo(toPx(t), toPy(frac));
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Live cursor
        const curFrac = Math.pow(0.5, curT / halfLife);
        const cpx = toPx(curT);
        const cpy = toPy(curFrac);
        ctx.strokeStyle = 'rgba(251,191,36,0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cpx, gy);
        ctx.lineTo(cpx, gy + gh);
        ctx.stroke();
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(cpx, cpy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = '#10b981';
        ctx.fillText(`Hạt nhân mẹ: ${remaining}/196`, gx + 8, gy + 14);
        ctx.fillStyle = '#f59e0b';
        ctx.fillText(`Hạt nhân con: ${196 - remaining}`, gx + 8, gy + 30);
      } else {
        // Binding Energy per Nucleon Curve + Nucleus Cluster
        const padL = 48;
        const padR = 20;
        const padT = 30;
        const padB = 38;
        const pw = w - padL - padR;
        const ph = h - padT - padB;
        const toPx = (a: number) => padL + (a / 245) * pw;
        const toPy = (mev: number) => padT + ph - (mev / 10) * ph;

        // Fusion / Fission zones
        ctx.fillStyle = isDark ? 'rgba(16,185,129,0.1)' : 'rgba(16,185,129,0.1)';
        ctx.fillRect(toPx(2), padT, toPx(56) - toPx(2), ph);
        ctx.fillStyle = isDark ? 'rgba(244,63,94,0.1)' : 'rgba(244,63,94,0.09)';
        ctx.fillRect(toPx(56), padT, toPx(240) - toPx(56), ph);

        ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(padL, padT);
        ctx.lineTo(padL, padT + ph);
        ctx.lineTo(padL + pw, padT + ph);
        ctx.stroke();

        // Curve
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        for (let a = 4; a <= 238; a += 2) {
          const zEst = Math.round(a / (2 + 0.015 * Math.pow(a, 2 / 3)));
          const eb = bindingPerNucleon(a, zEst);
          if (a === 4) ctx.moveTo(toPx(a), toPy(eb));
          else ctx.lineTo(toPx(a), toPy(eb));
        }
        ctx.stroke();

        // Fe-56 peak
        const feEb = bindingPerNucleon(56, 26);
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(toPx(56), toPy(feEb), 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText('⁵⁶Fe (bền nhất)', toPx(56) - 10, toPy(feEb) - 10);

        // Selected nucleus marker
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(toPx(nucA), toPy(thermo.ebPerA), 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillText(`(Z=${nucZ}, A=${nucA}): ${formatLabNumber(thermo.ebPerA, 2)} MeV/nuclon`, toPx(nucA) + 10, toPy(thermo.ebPerA) + 4);

        ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
        ctx.fillText('Nhiệt hạch (Fusion)', toPx(10), padT + 18);
        ctx.fillText('Phân hạch (Fission)', toPx(140), padT + 18);
      }

      ctx.restore();
    },
    [mode, thermo, isDark, tHot, tCold, halfLife, nucZ, nucA]
  );

  const { containerRef, canvasRef, redraw, resetClock } = useCanvasViewport({
    playing: playing && !reduceMotion && mode !== 'binding_energy',
    defaultWidth: 680,
    defaultHeight: 390,
    onFrame,
  });

  useEffect(() => {
    redraw();
  }, [mode, thermo, isDark, tHot, tCold, halfLife, nucZ, nucA, redraw]);

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-3 ${isDark ? 'border-slate-800 bg-slate-950/70 text-slate-100' : 'border-slate-200 bg-white text-slate-900'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setMode('gas_cycle')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              mode === 'gas_cycle' ? 'bg-amber-600 text-white' : isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Flame className="h-3.5 w-3.5" /> Chu trình Carnot P–V
          </button>
          <button
            type="button"
            onClick={() => setMode('radioactive_decay')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              mode === 'radioactive_decay' ? 'bg-emerald-600 text-white' : isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Radiation className="h-3.5 w-3.5" /> Phóng xạ hạt nhân
          </button>
          <button
            type="button"
            onClick={() => setMode('binding_energy')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              mode === 'binding_energy' ? 'bg-sky-600 text-white' : isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Atom className="h-3.5 w-3.5" /> Năng lượng liên kết
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {mode !== 'binding_energy' && (
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-500"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? 'Tạm dừng' : 'Chạy'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              phaseRef.current = 0;
              resetLattice();
              resetClock();
            }}
            className={`rounded-lg p-1.5 text-xs ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            title="Chạy lại"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="relative h-[350px] sm:h-[400px] w-full overflow-hidden rounded-xl border border-amber-500/20">
        <canvas ref={canvasRef} className="h-full w-full" />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
        {mode === 'gas_cycle' ? (
          <>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-800'}`}>
              <div className="text-[10px] opacity-75">Hiệu suất Carnot η</div>
              <div className="font-mono font-bold">{formatLabNumber(thermo.eff * 100, 1)}%</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
              <div className="text-[10px] opacity-75">Công sinh ra W</div>
              <div className="font-mono font-bold">{formatLabNumber(thermo.wNet, 1)} J</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-rose-500/10 text-rose-300' : 'bg-rose-50 text-rose-800'}`}>
              <div className="text-[10px] opacity-75">Nhiệt nhận Q₁</div>
              <div className="font-mono font-bold">{formatLabNumber(thermo.qIn, 1)} J</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-800'}`}>
              <div className="text-[10px] opacity-75">Nhiệt nhả Q₂</div>
              <div className="font-mono font-bold">{formatLabNumber(thermo.qOut, 1)} J</div>
            </div>
          </>
        ) : mode === 'radioactive_decay' ? (
          <>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
              <div className="text-[10px] opacity-75">Chu kỳ bán rã T</div>
              <div className="font-mono font-bold">{formatLabNumber(halfLife, 2)} s</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-800'}`}>
              <div className="text-[10px] opacity-75">Hằng số phóng xạ λ</div>
              <div className="font-mono font-bold">{formatLabNumber(thermo.lam, 4)} s⁻¹</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-800'}`}>
              <div className="text-[10px] opacity-75">Còn lại N(t)</div>
              <div className="font-mono font-bold">{liveDecayCount} / 196</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-indigo-500/10 text-indigo-300' : 'bg-indigo-50 text-indigo-800'}`}>
              <div className="text-[10px] opacity-75">Thời gian sống TB τ</div>
              <div className="font-mono font-bold">{formatLabNumber(thermo.meanLifetime, 2)} s</div>
            </div>
          </>
        ) : (
          <>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-800'}`}>
              <div className="text-[10px] opacity-75">Hạt nhân (Z, A)</div>
              <div className="font-mono font-bold">Z={nucZ}, A={nucA}</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-800'}`}>
              <div className="text-[10px] opacity-75">NLLK riêng E_b/A</div>
              <div className="font-mono font-bold">{formatLabNumber(thermo.ebPerA, 3)} MeV</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
              <div className="text-[10px] opacity-75">NLLK toàn phần E_b</div>
              <div className="font-mono font-bold">{formatLabNumber(thermo.ebTotal, 1)} MeV</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-indigo-500/10 text-indigo-300' : 'bg-indigo-50 text-indigo-800'}`}>
              <div className="text-[10px] opacity-75">Độ hụt khối Δm</div>
              <div className="font-mono font-bold">{formatLabNumber(thermo.massDefectU, 4)} u</div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default PhysicsThermoNuclearEngine;
