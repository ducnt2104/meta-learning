import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Pause, Play, RotateCcw, Zap } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { formatLabNumber } from '@/labs-catalog/expr';
import { simComputeSync } from '@/labs-catalog/wasmBridge';

type CircuitMode = 'ac_rlc' | 'dc_ohm';

interface WasmRlcRes {
  xl_ohm?: number;
  xc_ohm?: number;
  impedance_ohm?: number;
  phase_deg?: number;
  i_rms_a?: number;
  v_r?: number;
  v_l?: number;
  v_c?: number;
  power_factor?: number;
  active_power_w?: number;
  resonance_freq_hz?: number;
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

function detectCircuitMode(scene: string): CircuitMode {
  const s = scene.toLowerCase();
  if (s.includes('dc') || s.includes('ohm') || s.includes('divider') || s.includes('kirchhoff') || s.includes('mot_chieu')) {
    return 'dc_ohm';
  }
  return 'ac_rlc';
}

function drawArrow(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, width = 2.4) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const ang = Math.atan2(dy, dx);
  const head = Math.min(10, Math.max(6, len * 0.22));
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1 - Math.cos(ang) * head * 0.6, y1 - Math.sin(ang) * head * 0.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - head * Math.cos(ang - 0.4), y1 - head * Math.sin(ang - 0.4));
  ctx.lineTo(x1 - head * Math.cos(ang + 0.4), y1 - head * Math.sin(ang + 0.4));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export const PhysicsCircuitEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  reduceMotion,
  isDark,
}) => {
  const initialMode = useMemo(() => detectCircuitMode(item.scene), [item.scene]);
  const [mode, setMode] = useState<CircuitMode>(initialMode);
  const [playing, setPlaying] = useState(!reduceMotion);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef({ w: 680, h: 420 });
  const phaseRef = useRef(0);
  const electronOffsetRef = useRef(0);

  useEffect(() => {
    setMode(initialMode);
  }, [item.id, initialMode]);

  useEffect(() => {
    if (reduceMotion) setPlaying(false);
  }, [reduceMotion]);

  const circuit = useMemo(() => {
    const r = Math.max(1, pickParam(params, ['r_ohm', 'r', 'R', 'r1', 'R1', 'resistance'], mode === 'dc_ohm' ? 60 : 80));
    const r2 = Math.max(1, pickParam(params, ['r2', 'R2', 'r_in', 'r_load'], 120));
    const lRaw = pickParam(params, ['l_henry', 'l', 'L', 'inductance'], 0.22);
    const lHenry = lRaw > 5 ? lRaw * 1e-3 : Math.max(1e-4, lRaw); // Handle mH vs H cleanly
    const cRaw = pickParam(params, ['c_farad', 'c', 'C', 'c_uf', 'capacitance'], 35);
    const cFarad = cRaw > 0.05 ? cRaw * 1e-6 : Math.max(1e-9, cRaw); // Handle uF vs F cleanly
    const vRms = Math.max(1, pickParam(params, ['v_rms', 'u', 'U', 'v', 'V', 'emf', 'E'], mode === 'dc_ohm' ? 12 : 220));
    const freq = Math.max(5, pickParam(params, ['freq_hz', 'f', 'freq', 'frequency'], 50));

    if (mode === 'dc_ohm') {
      const rEq = r + r2;
      const iDc = vRms / rEq;
      const v1 = iDc * r;
      const v2 = iDc * r2;
      const power = vRms * iDc;
      return {
        r,
        r2,
        lHenry,
        cFarad,
        vRms,
        freq,
        xl: 0,
        xc: 0,
        z: rEq,
        phaseRad: 0,
        phaseDeg: 0,
        iRms: iDc,
        vR: v1,
        vL: v2,
        vC: 0,
        pf: 1,
        power,
        f0: 0,
        isResonant: false,
      };
    }

    const wasm = simComputeSync<WasmRlcRes>('phys_circuit_nodal', {
      mode: 'ac_rlc',
      topology: 'series',
      r_ohm: r,
      l_henry: lHenry,
      c_farad: cFarad,
      v_rms: vRms,
      freq_hz: freq,
    });

    const omega = 2 * Math.PI * freq;
    const xl = wasm?.xl_ohm ?? omega * lHenry;
    const xc = wasm?.xc_ohm ?? 1 / (omega * cFarad);
    const z = wasm?.impedance_ohm ?? Math.hypot(r, xl - xc);
    const phaseRad = wasm?.phase_deg !== undefined ? (wasm.phase_deg * Math.PI) / 180 : Math.atan2(xl - xc, r);
    const phaseDeg = (phaseRad * 180) / Math.PI;
    const iRms = wasm?.i_rms_a ?? vRms / Math.max(1e-6, z);
    const vR = wasm?.v_r ?? iRms * r;
    const vL = wasm?.v_l ?? iRms * xl;
    const vC = wasm?.v_c ?? iRms * xc;
    const pf = wasm?.power_factor ?? Math.cos(phaseRad);
    const power = wasm?.active_power_w ?? vRms * iRms * pf;
    const f0 = wasm?.resonance_freq_hz ?? 1 / (2 * Math.PI * Math.sqrt(lHenry * cFarad));
    const isResonant = Math.abs(xl - xc) / Math.max(1, r) < 0.08;

    return { r, r2, lHenry, cFarad, vRms, freq, xl, xc, z, phaseRad, phaseDeg, iRms, vR, vL, vC, pf, power, f0, isResonant };
  }, [params, mode]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        sizeRef.current = {
          w: Math.max(300, Math.floor(entry.contentRect.width)),
          h: Math.max(340, Math.floor(entry.contentRect.height)),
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
        const angularVis = 2.4 + Math.min(4.5, circuit.freq / 40);
        phaseRef.current += dt * angularVis;
        const drift =
          mode === 'dc_ohm'
            ? Math.min(2.6, Math.max(0.3, circuit.iRms * 6)) * dt * 0.35
            : Math.sin(phaseRef.current - circuit.phaseRad) * Math.min(2.2, Math.max(0.35, circuit.iRms * 0.7)) * dt * 0.35;
        electronOffsetRef.current = (electronOffsetRef.current + drift + 10) % 1;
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

      // Layout: top schematic (48% height), bottom split into Phasor (left 40%) & Oscilloscope (right 60%)
      const topH = Math.floor(h * 0.48);
      const botY = topH + 8;
      const botH = h - botY - 10;

      // === 1. ANIMATED CIRCUIT SCHEMATIC ===
      const leftX = 48;
      const rightX = w - 48;
      const wireTop = 36;
      const wireBot = topH - 22;
      const loopW = rightX - leftX;
      const loopH = wireBot - wireTop;

      // Wire frame
      ctx.strokeStyle = isDark ? '#475569' : '#64748b';
      ctx.lineWidth = 3;
      ctx.strokeRect(leftX, wireTop, loopW, loopH);

      // Animated Electron Dots along rectangular perimeter
      const perim = 2 * (loopW + loopH);
      const dotCount = 26;
      const pointOnLoop = (u: number): [number, number] => {
        const d = ((u % 1) + 1) % 1 * perim;
        if (d < loopW) return [leftX + d, wireTop];
        if (d < loopW + loopH) return [rightX, wireTop + (d - loopW)];
        if (d < 2 * loopW + loopH) return [rightX - (d - loopW - loopH), wireBot];
        return [leftX, wireBot - (d - 2 * loopW - loopH)];
      };
      ctx.fillStyle = '#38bdf8';
      ctx.shadowColor = 'rgba(56,189,248,0.8)';
      ctx.shadowBlur = 6;
      for (let i = 0; i < dotCount; i++) {
        const [ex, ey] = pointOnLoop(i / dotCount + electronOffsetRef.current);
        ctx.beginPath();
        ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      // Source on left vertical wire
      const srcY = wireTop + loopH * 0.5;
      ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
      ctx.beginPath();
      ctx.arc(leftX, srcY, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 13px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(mode === 'dc_ohm' ? '+ −' : '~', leftX, srcY + 5);
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`${formatLabNumber(circuit.vRms, 0)}V`, leftX + 34, srcY + 4);

      // Component 1: Resistor R on top wire
      const rX = leftX + loopW * (mode === 'dc_ohm' ? 0.34 : 0.25);
      const heatAlpha = Math.min(0.65, circuit.power / 800);
      ctx.fillStyle = isDark ? '#0b1120' : '#f8fafc';
      ctx.fillRect(rX - 28, wireTop - 11, 56, 22);
      ctx.fillStyle = `rgba(244,63,94,${heatAlpha.toFixed(2)})`;
      ctx.fillRect(rX - 28, wireTop - 9, 56, 18);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(rX - 28, wireTop);
      for (let i = 0; i < 6; i++) {
        ctx.lineTo(rX - 22 + i * 9, wireTop + (i % 2 === 0 ? -8 : 8));
      }
      ctx.lineTo(rX + 28, wireTop);
      ctx.stroke();
      ctx.fillStyle = isDark ? '#6ee7b7' : '#047857';
      ctx.fillText(`R=${formatLabNumber(circuit.r, 0)}Ω`, rX, wireTop - 16);

      if (mode === 'ac_rlc') {
        // Component 2: Inductor L coil on top-middle
        const lX = leftX + loopW * 0.56;
        ctx.fillStyle = isDark ? '#0b1120' : '#f8fafc';
        ctx.fillRect(lX - 28, wireTop - 12, 56, 24);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          ctx.arc(lX - 18 + i * 12, wireTop, 6, Math.PI, 0, false);
        }
        ctx.stroke();
        ctx.fillStyle = isDark ? '#7dd3fc' : '#0369a1';
        ctx.fillText(`L=${formatLabNumber(circuit.lHenry * 1000, 0)}mH`, lX, wireTop - 16);

        // Component 3: Capacitor C on top-right
        const cX = leftX + loopW * 0.83;
        ctx.fillStyle = isDark ? '#0b1120' : '#f8fafc';
        ctx.fillRect(cX - 10, wireTop - 15, 20, 30);
        const capGlow = Math.abs(Math.cos(phaseRef.current - circuit.phaseRad));
        ctx.strokeStyle = `rgba(244,63,94,${(0.55 + 0.45 * capGlow).toFixed(2)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cX - 5, wireTop - 13);
        ctx.lineTo(cX - 5, wireTop + 13);
        ctx.moveTo(cX + 5, wireTop - 13);
        ctx.lineTo(cX + 5, wireTop + 13);
        ctx.stroke();
        ctx.fillStyle = isDark ? '#fda4af' : '#be123c';
        ctx.fillText(`C=${formatLabNumber(circuit.cFarad * 1e6, 0)}µF`, cX, wireTop - 16);
      } else {
        // DC Resistor R2 on top-right
        const r2X = leftX + loopW * 0.72;
        ctx.fillStyle = isDark ? '#0b1120' : '#f8fafc';
        ctx.fillRect(r2X - 28, wireTop - 11, 56, 22);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(r2X - 28, wireTop);
        for (let i = 0; i < 6; i++) {
          ctx.lineTo(r2X - 22 + i * 9, wireTop + (i % 2 === 0 ? -8 : 8));
        }
        ctx.lineTo(r2X + 28, wireTop);
        ctx.stroke();
        ctx.fillStyle = isDark ? '#7dd3fc' : '#0369a1';
        ctx.fillText(`R₂=${formatLabNumber(circuit.r2, 0)}Ω`, r2X, wireTop - 16);
      }

      // Ammeter on bottom wire
      const amX = leftX + loopW * 0.5;
      ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
      ctx.beginPath();
      ctx.arc(amX, wireBot, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#818cf8';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#818cf8';
      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText('A', amX, wireBot + 4);
      ctx.fillText(`I=${formatLabNumber(circuit.iRms, 2)}A`, amX + 46, wireBot + 4);

      // === 2. BOTTOM-LEFT: LIVE ROTATING PHASOR DIAGRAM ===
      const phW = Math.floor((w - 28) * 0.39);
      const phX = 10;
      ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
      ctx.strokeStyle = isDark ? '#1e293b' : '#e2e8f0';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(phX, botY, phW, botH, 10);
      ctx.fill();
      ctx.stroke();

      const pcx = phX + phW * 0.5;
      const pcy = botY + botH * 0.55;
      const pRad = Math.min(phW, botH) * 0.34;

      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(pcx, pcy, pRad, 0, Math.PI * 2);
      ctx.moveTo(pcx - pRad - 10, pcy);
      ctx.lineTo(pcx + pRad + 10, pcy);
      ctx.moveTo(pcx, pcy - pRad - 10);
      ctx.lineTo(pcx, pcy + pRad + 10);
      ctx.stroke();

      const rot = mode === 'ac_rlc' ? phaseRef.current : 0;
      const iAng = rot - circuit.phaseRad;
      const maxV = Math.max(circuit.vRms, circuit.vR, circuit.vL, circuit.vC, 1);
      const vScale = pRad / maxV;

      // Rotating Fresnel vectors (iAng is reference axis of current)
      const urX = pcx + Math.cos(iAng) * circuit.vR * vScale;
      const urY = pcy - Math.sin(iAng) * circuit.vR * vScale;
      const ulAng = iAng + Math.PI / 2;
      const ulX = pcx + Math.cos(ulAng) * circuit.vL * vScale;
      const ulY = pcy - Math.sin(ulAng) * circuit.vL * vScale;
      const ucAng = iAng - Math.PI / 2;
      const ucX = pcx + Math.cos(ucAng) * circuit.vC * vScale;
      const ucY = pcy - Math.sin(ucAng) * circuit.vC * vScale;
      const uTotX = pcx + Math.cos(rot) * circuit.vRms * vScale;
      const uTotY = pcy - Math.sin(rot) * circuit.vRms * vScale;
      const iTipX = pcx + Math.cos(iAng) * (pRad * 0.65);
      const iTipY = pcy - Math.sin(iAng) * (pRad * 0.65);

      if (mode === 'ac_rlc') {
        drawArrow(ctx, pcx, pcy, urX, urY, '#10b981', 2.2);
        drawArrow(ctx, pcx, pcy, ulX, ulY, '#38bdf8', 2.2);
        drawArrow(ctx, pcx, pcy, ucX, ucY, '#f43f5e', 2.2);
        drawArrow(ctx, pcx, pcy, iTipX, iTipY, '#818cf8', 2.4);
        drawArrow(ctx, pcx, pcy, uTotX, uTotY, '#f59e0b', 3.0);
      } else {
        // DC Voltage drop bars inside panel
        const barW = Math.min(34, phW * 0.2);
        const h1 = (circuit.vR / circuit.vRms) * (botH * 0.56);
        const h2 = (circuit.vL / circuit.vRms) * (botH * 0.56);
        ctx.fillStyle = '#10b981';
        ctx.fillRect(pcx - barW - 12, botY + botH - 22 - h1, barW, h1);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(pcx + 12, botY + botH - 22 - h2, barW, h2);
        ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
        ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(`U₁=${formatLabNumber(circuit.vR, 1)}V`, pcx - barW * 0.5 - 12, botY + botH - 8);
        ctx.fillText(`U₂=${formatLabNumber(circuit.vL, 1)}V`, pcx + barW * 0.5 + 12, botY + botH - 8);
      }

      ctx.textAlign = 'left';
      ctx.font = 'bold 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
      ctx.fillText(mode === 'ac_rlc' ? 'Giản đồ Vectơ Fresnel' : 'Phân áp DC (U₁ / U₂)', phX + 10, botY + 18);
      if (circuit.isResonant) {
        ctx.fillStyle = '#10b981';
        ctx.fillText('★ CỘNG HƯỞNG!', phX + 10, botY + 34);
      }

      // === 3. BOTTOM-RIGHT: DUAL-CHANNEL OSCILLOSCOPE u(t) / i(t) ===
      const oscX = phX + phW + 10;
      const oscW = w - oscX - 10;
      ctx.fillStyle = '#090f1d';
      ctx.strokeStyle = isDark ? '#1e293b' : '#334155';
      ctx.beginPath();
      ctx.roundRect(oscX, botY, oscW, botH, 10);
      ctx.fill();
      ctx.stroke();

      const oMidY = botY + botH * 0.54;
      const oAmp = botH * 0.34;

      // Scope grid
      ctx.strokeStyle = 'rgba(56,189,248,0.12)';
      ctx.lineWidth = 1;
      for (let gx = 1; gx < 6; gx++) {
        const x = oscX + (oscW * gx) / 6;
        ctx.beginPath();
        ctx.moveTo(x, botY + 24);
        ctx.lineTo(x, botY + botH - 8);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(148,163,184,0.28)';
      ctx.beginPath();
      ctx.moveTo(oscX + 8, oMidY);
      ctx.lineTo(oscX + oscW - 8, oMidY);
      ctx.stroke();

      // Voltage wave u(t)
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      const samples = 120;
      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const px = oscX + 10 + u * (oscW - 20);
        const val = mode === 'dc_ohm' ? 0.72 : Math.sin(u * Math.PI * 4 + phaseRef.current);
        const py = oMidY - val * oAmp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Current wave i(t)
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const px = oscX + 10 + u * (oscW - 20);
        const val =
          mode === 'dc_ohm'
            ? 0.42
            : Math.sin(u * Math.PI * 4 + phaseRef.current - circuit.phaseRad) * 0.74;
        const py = oMidY - val * oAmp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#f59e0b';
      ctx.fillText('— u(t)', oscX + 12, botY + 18);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('— i(t)', oscX + 66, botY + 18);
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.fillText(`φ = ${formatLabNumber(circuit.phaseDeg, 1)}°`, oscX + oscW - 10, botY + 18);

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [circuit, mode, playing, reduceMotion, isDark]);

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-3 ${isDark ? 'border-slate-800 bg-slate-950/70 text-slate-100' : 'border-slate-200 bg-white text-slate-900'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode('ac_rlc')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              mode === 'ac_rlc'
                ? 'bg-sky-600 text-white'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Activity className="h-3.5 w-3.5" /> Mạch xoay chiều RLC
          </button>
          <button
            type="button"
            onClick={() => setMode('dc_ohm')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              mode === 'dc_ohm'
                ? 'bg-sky-600 text-white'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Zap className="h-3.5 w-3.5" /> Mạch 1 chiều DC
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-500"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Tạm dừng' : 'Chạy'}
          </button>
          <button
            type="button"
            onClick={() => {
              phaseRef.current = 0;
              electronOffsetRef.current = 0;
            }}
            className={`rounded-lg p-1.5 text-xs ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            title="Đặt lại pha"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="relative h-[380px] sm:h-[430px] w-full overflow-hidden rounded-xl border border-sky-500/20">
        <canvas ref={canvasRef} className="h-full w-full" />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-800'}`}>
          <div className="text-[10px] opacity-75">Tổng trở Z</div>
          <div className="font-mono font-bold">{formatLabNumber(circuit.z, 2)} Ω</div>
        </div>
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-indigo-500/10 text-indigo-300' : 'bg-indigo-50 text-indigo-800'}`}>
          <div className="text-[10px] opacity-75">Dòng hiệu dụng I</div>
          <div className="font-mono font-bold">{formatLabNumber(circuit.iRms, 3)} A</div>
        </div>
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-800'}`}>
          <div className="text-[10px] opacity-75">Công suất P / cos φ</div>
          <div className="font-mono font-bold">
            {formatLabNumber(circuit.power, 1)} W ({formatLabNumber(circuit.pf, 2)})
          </div>
        </div>
        <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
          <div className="text-[10px] opacity-75">{mode === 'ac_rlc' ? 'Tần số cộng hưởng f₀' : 'Điện trở tương đương'}</div>
          <div className="font-mono font-bold">
            {mode === 'ac_rlc' ? `${formatLabNumber(circuit.f0, 1)} Hz` : `${formatLabNumber(circuit.z, 1)} Ω`}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PhysicsCircuitEngine;
