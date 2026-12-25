import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BatteryCharging, Pause, Play, RotateCcw, Zap } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { simComputeSync } from '@/labs-catalog/wasmBridge';
import { useCanvasViewport, type CanvasFrameInfo } from '@/hooks/useCanvasViewport';
import { clamp, safeDiv, safeLog, safeMod, sanitizeFinite } from '../labMath';

type ElectroMode = 'galvanic' | 'electrolysis';

interface CoupleSpec {
  id: string;
  metal: string;
  ion: string;
  e0: number;
  n: number;
  metalColor: string;
  solColor: string;
}

const COUPLES: CoupleSpec[] = [
  { id: 'Mg2+/Mg', metal: 'Mg', ion: 'Mg²⁺', e0: -2.37, n: 2, metalColor: '#cbd5e1', solColor: 'rgba(148,163,184,0.22)' },
  { id: 'Zn2+/Zn', metal: 'Zn', ion: 'Zn²⁺', e0: -0.76, n: 2, metalColor: '#94a3b8', solColor: 'rgba(203,213,225,0.24)' },
  { id: 'Fe2+/Fe', metal: 'Fe', ion: 'Fe²⁺', e0: -0.44, n: 2, metalColor: '#64748b', solColor: 'rgba(134,239,172,0.25)' },
  { id: 'Cu2+/Cu', metal: 'Cu', ion: 'Cu²⁺', e0: 0.34, n: 2, metalColor: '#d97706', solColor: 'rgba(56,189,248,0.34)' },
  { id: 'Ag+/Ag', metal: 'Ag', ion: 'Ag⁺', e0: 0.8, n: 1, metalColor: '#e2e8f0', solColor: 'rgba(226,232,240,0.22)' },
];

function pickParam(params: Record<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    const v = params[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return fallback;
}

export const ChemElectrochemEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
}) => {
  const initialMode: ElectroMode = useMemo(() => {
    const s = `${item.scene} ${item.title}`.toLowerCase();
    if (s.includes('electrolysis') || s.includes('faraday') || s.includes('điện phân') || s.includes('mạ điện')) {
      return 'electrolysis';
    }
    return 'galvanic';
  }, [item.scene, item.title]);

  const [mode, setMode] = useState<ElectroMode>(initialMode);
  const [anodeIdx, setAnodeIdx] = useState(1); // Zn
  const [cathodeIdx, setCathodeIdx] = useState(3); // Cu
  const [running, setRunning] = useState(!reduceMotion);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const anode = COUPLES[anodeIdx] ?? COUPLES[1];
  const cathode = COUPLES[cathodeIdx] ?? COUPLES[3];

  const concAnode = clamp(pickParam(params, ['conc_anode', 'conc_anode_m', 'c_zn', 'c_anode', 'c1'], 1.0), 1e-6, 10);
  const concCathode = clamp(pickParam(params, ['conc_cathode', 'conc_cathode_m', 'c_cu', 'c_cathode', 'c2'], 1.0), 1e-6, 10);
  const tempRaw = pickParam(params, ['temp_k', 'T', 'temp_c'], 298.15);
  const tempK = clamp(tempRaw > 180 ? tempRaw : tempRaw + 273.15, 100, 1200);

  // Electrolysis Faraday parameters
  const currentA = clamp(pickParam(params, ['current', 'current_a', 'I', 'amperage'], 2.5), 0.1, 100);
  const timeS = clamp(pickParam(params, ['time', 'time_s', 't', 'duration'], 1800), 1, 86400);
  const molarMass = clamp(pickParam(params, ['molar_mass', 'A', 'M'], 63.55), 1, 300);
  const nElec = Math.max(1, Math.round(clamp(pickParam(params, ['n_electrons', 'n', 'valence'], 2), 1, 8)));

  const galvanicData = useMemo(() => {
    const wasm = simComputeSync<{
      e0_cell_v: number;
      e_cell_v: number;
      delta_g_kj: number;
      spontaneous: boolean;
    }>('chem_electrochem', {
      mode: 'nernst_cell',
      anode: anode.id,
      cathode: cathode.id,
      conc_anode_m: concAnode,
      conc_cathode_m: concCathode,
      temp_k: tempK,
    });
    if (wasm && Number.isFinite(wasm.e_cell_v)) return wasm;
    const e0 = cathode.e0 - anode.e0;
    const n = Math.max(1, anode.n === cathode.n ? anode.n : anode.n * cathode.n);
    const numQ = Math.pow(Math.max(1e-9, concAnode), safeDiv(n, Math.max(1, anode.n), 1));
    const denQ = Math.pow(Math.max(1e-9, concCathode), safeDiv(n, Math.max(1, cathode.n), 1));
    const q = Math.max(1e-12, safeDiv(numQ, denQ, 1));
    const nernstFactor = safeDiv(8.31446 * tempK, n * 96485.33, 0);
    const eCell = sanitizeFinite(e0 - nernstFactor * safeLog(q, 0), e0);
    return {
      e0_cell_v: Number(sanitizeFinite(e0, 0).toFixed(3)),
      e_cell_v: Number(eCell.toFixed(3)),
      delta_g_kj: Number(sanitizeFinite((-n * 96485.33 * eCell) / 1000, 0).toFixed(2)),
      spontaneous: eCell > 0,
    };
  }, [anode, cathode, concAnode, concCathode, tempK]);

  const faradayData = useMemo(() => {
    const wasm = simComputeSync<{
      charge_c: number;
      mass_deposited_g: number;
      gas_vol_dkc_l: number;
    }>('chem_electrochem', {
      mode: 'faraday',
      current_a: currentA,
      time_s: timeS,
      molar_mass: molarMass,
      n_electrons: nElec,
    });
    if (wasm && Number.isFinite(wasm.mass_deposited_g)) return wasm;
    const charge = currentA * timeS;
    const molDep = safeDiv(charge, 96485.33 * Math.max(1, nElec), 0);
    return {
      charge_c: Number(sanitizeFinite(charge, 0).toFixed(1)),
      mass_deposited_g: Number(sanitizeFinite(molDep * molarMass, 0).toFixed(3)),
      gas_vol_dkc_l: Number(sanitizeFinite(molDep * 24.79, 0).toFixed(3)),
    };
  }, [currentA, timeS, molarMass, nElec]);

  const drawFrame = useCallback(
    (ctx: CanvasRenderingContext2D, frame: CanvasFrameInfo) => {
      const W = Math.max(320, frame.width);
      const H = Math.max(300, frame.height);
      const phase = frame.time * 2.1;

      ctx.fillStyle = isDark ? '#020617' : '#f8fafc';
      ctx.fillRect(0, 0, W, H);

      const textMain = isDark ? '#e2e8f0' : '#0f172a';
      const textSub = isDark ? '#94a3b8' : '#475569';
      const glassStroke = isDark ? '#64748b' : '#475569';

      if (mode === 'galvanic') {
        const leftCx = W * 0.27;
        const rightCx = W * 0.73;
        const beakerW = Math.min(185, W * 0.34);
        const beakerH = 165;
        const beakerTop = H - beakerH - 36;
        const wireY = 44;

        // External wire path
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(leftCx - 16, beakerTop + 16);
        ctx.lineTo(leftCx - 16, wireY);
        ctx.lineTo(rightCx + 16, wireY);
        ctx.lineTo(rightCx + 16, beakerTop + 16);
        ctx.stroke();

        // Moving electrons along wire (direction determined by sign of E_cell)
        const dir = galvanicData.e_cell_v >= 0 ? 1 : -1;
        const wireLen = rightCx + 16 - (leftCx - 16);
        const eCount = 9;
        for (let i = 0; i < eCount; i++) {
          const u = safeMod(i / eCount + dir * phase * 0.14, 1);
          const ex = leftCx - 16 + u * wireLen;
          if (Math.abs(ex - W * 0.5) > 46) {
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(ex, wireY, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#020617';
            ctx.font = '700 8px ui-monospace, monospace';
            ctx.textAlign = 'center';
            ctx.fillText('e⁻', ex, wireY + 2.5);
          }
        }
        ctx.textAlign = 'left';

        // Voltmeter Gauge centered on top wire
        const vx = W * 0.5;
        const vy = wireY + 4;
        ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(vx, vy, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Gauge arc
        ctx.strokeStyle = isDark ? '#334155' : '#cbd5e1';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(vx, vy + 4, 26, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();

        // Swinging Needle
        const clampedV = Math.max(-3, Math.min(3, galvanicData.e_cell_v));
        const needleAngle = -Math.PI / 2 + (clampedV / 3) * (Math.PI * 0.35);
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(vx, vy + 8);
        ctx.lineTo(vx + Math.cos(needleAngle) * 24, vy + 8 + Math.sin(needleAngle) * 24);
        ctx.stroke();

        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 11px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${galvanicData.e_cell_v >= 0 ? '+' : ''}${galvanicData.e_cell_v.toFixed(2)}V`, vx, vy + 24);
        ctx.textAlign = 'left';

        // Solutions
        const liqH = beakerH * 0.72;
        ctx.fillStyle = anode.solColor;
        ctx.fillRect(leftCx - beakerW / 2 + 2, beakerTop + beakerH - liqH, beakerW - 4, liqH - 2);
        ctx.fillStyle = cathode.solColor;
        ctx.fillRect(rightCx - beakerW / 2 + 2, beakerTop + beakerH - liqH, beakerW - 4, liqH - 2);

        // Salt Bridge (Inverted U-tube)
        ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.45)' : 'rgba(71,85,105,0.5)';
        ctx.lineWidth = 22;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(leftCx + beakerW * 0.25, beakerTop + 72);
        ctx.lineTo(leftCx + beakerW * 0.25, beakerTop - 22);
        ctx.lineTo(rightCx - beakerW * 0.25, beakerTop - 22);
        ctx.lineTo(rightCx - beakerW * 0.25, beakerTop + 72);
        ctx.stroke();
        ctx.strokeStyle = isDark ? 'rgba(15,23,42,0.85)' : 'rgba(241,245,249,0.92)';
        ctx.lineWidth = 17;
        ctx.stroke();
        ctx.lineCap = 'butt';

        // Migrating Cl- (left) & K+ (right) ions in salt bridge
        const sbY = beakerTop - 22;
        const sbSpan = rightCx - beakerW * 0.25 - (leftCx + beakerW * 0.25);
        for (let k = 0; k < 3; k++) {
          const u = ((k / 3 + phase * 0.12) % 1 + 1) % 1;
          // K+ -> right cathode
          const kx = leftCx + beakerW * 0.25 + u * sbSpan;
          ctx.fillStyle = '#a855f7';
          ctx.beginPath();
          ctx.arc(kx, sbY - 4, 4, 0, Math.PI * 2);
          ctx.fill();
          // Cl- -> left anode
          const clx = rightCx - beakerW * 0.25 - u * sbSpan;
          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          ctx.arc(clx, sbY + 4, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = textSub;
        ctx.font = '600 10px ui-sans-serif, system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('Cầu muối KCl (Cl⁻ ← | → K⁺)', W * 0.5, sbY - 16);

        // Electrodes (anode dissolves slightly, cathode thickens)
        const wear = running && !reduceMotion ? (Math.sin(phase * 0.5) * 0.5 + 0.5) * 4 : 1.5;
        ctx.fillStyle = anode.metalColor;
        ctx.fillRect(leftCx - 28 + wear * 0.5, beakerTop + 12, 22 - wear, 118);
        ctx.fillStyle = cathode.metalColor;
        ctx.fillRect(rightCx + 6 - wear * 0.5, beakerTop + 12, 22 + wear, 118);

        // Emerging anode cations & depositing cathode cations
        for (let i = 0; i < 4; i++) {
          const u = ((i * 0.25 + phase * 0.2) % 1);
          // Dissolving from anode
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(leftCx - 4 + u * 36, beakerTop + 65 + i * 16, 4, 0, Math.PI * 2);
          ctx.fill();
          // Plating onto cathode
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(rightCx - 30 + u * 36, beakerTop + 65 + i * 16, 4, 0, Math.PI * 2);
          ctx.fill();
        }

        // Beaker outlines
        ctx.strokeStyle = glassStroke;
        ctx.lineWidth = 2.4;
        [leftCx, rightCx].forEach((cx) => {
          ctx.beginPath();
          ctx.moveTo(cx - beakerW / 2, beakerTop);
          ctx.lineTo(cx - beakerW / 2, beakerTop + beakerH);
          ctx.lineTo(cx + beakerW / 2, beakerTop + beakerH);
          ctx.lineTo(cx + beakerW / 2, beakerTop);
          ctx.stroke();
        });

        // Labels
        ctx.fillStyle = textMain;
        ctx.font = '700 12px ui-sans-serif, system-ui';
        ctx.fillText(`Anode (−): ${anode.metal}`, leftCx, beakerTop + beakerH + 18);
        ctx.fillText(`Cathode (+): ${cathode.metal}`, rightCx, beakerTop + beakerH + 18);
        ctx.fillStyle = textSub;
        ctx.font = '10px ui-monospace, monospace';
        ctx.fillText(`${anode.metal} → ${anode.ion} + ${anode.n}e⁻`, leftCx, beakerTop + beakerH + 31);
        ctx.fillText(`${cathode.ion} + ${cathode.n}e⁻ → ${cathode.metal}`, rightCx, beakerTop + beakerH + 31);
        ctx.textAlign = 'left';
      } else {
        // ELECTROLYSIS TANK
        const tankW = Math.min(360, W * 0.72);
        const tankH = 175;
        const tx = (W - tankW) * 0.5;
        const ty = H - tankH - 42;
        const leftEx = tx + tankW * 0.25;
        const rightEx = tx + tankW * 0.75;

        // DC Power Source
        const px = W * 0.5;
        const py = 34;
        ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(px - 68, py - 20, 136, 40, 10);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = textMain;
        ctx.font = '700 12px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`DC  I = ${currentA.toFixed(1)} A`, px, py + 4);
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('−', px - 52, py + 5);
        ctx.fillStyle = '#ef4444';
        ctx.fillText('+', px + 52, py + 5);

        // Wires
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(px - 68, py);
        ctx.lineTo(leftEx, py);
        ctx.lineTo(leftEx, ty + 20);
        ctx.stroke();

        ctx.strokeStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(px + 68, py);
        ctx.lineTo(rightEx, py);
        ctx.lineTo(rightEx, ty + 20);
        ctx.stroke();

        // Electrolyte bath
        ctx.fillStyle = 'rgba(14, 165, 233, 0.26)';
        ctx.fillRect(tx + 2, ty + 38, tankW - 4, tankH - 40);

        // Electrodes (Left Cathode (-) receives metal plating; Right Anode (+) emits gas bubbles)
        const plateThick = Math.min(14, faradayData.mass_deposited_g * 2.4 + 2);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(leftEx - 10, ty + 16, 20, 128);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(leftEx - 10 - plateThick * 0.5, ty + 40, plateThick * 0.5, 104);
        ctx.fillRect(leftEx + 10, ty + 40, plateThick * 0.5, 104);

        ctx.fillStyle = '#334155';
        ctx.fillRect(rightEx - 10, ty + 16, 20, 128);

        // Migrating ions inside tank
        for (let i = 0; i < 6; i++) {
          const u = ((i / 6 + phase * 0.16 * (currentA / 2.5)) % 1);
          const cy = ty + 54 + (i % 3) * 34;
          // Cations Cu2+ moving left to cathode
          const catX = rightEx - 26 - u * (rightEx - leftEx - 52);
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(catX, cy, 5, 0, Math.PI * 2);
          ctx.fill();
          // Anions SO4 2- / OH- moving right to anode
          const anX = leftEx + 26 + u * (rightEx - leftEx - 52);
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath();
          ctx.arc(anX, cy + 14, 5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Rising O2 / Cl2 gas bubbles at Anode (+)
        for (let b = 0; b < 8; b++) {
          const u = ((b / 8 + phase * 0.32 * (currentA / 2)) % 1);
          const bx = rightEx + ((b % 3) - 1) * 14;
          const by = ty + 142 - u * 102;
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(bx, by, 3.2 + (b % 2), 0, Math.PI * 2);
          ctx.stroke();
        }

        // Tank outline
        ctx.strokeStyle = glassStroke;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx, ty + tankH);
        ctx.lineTo(tx + tankW, ty + tankH);
        ctx.lineTo(tx + tankW, ty);
        ctx.stroke();

        ctx.fillStyle = textMain;
        ctx.font = '700 12px ui-sans-serif, system-ui';
        ctx.fillText(`Cathode (−): Mạ kim loại (${faradayData.mass_deposited_g} g)`, leftEx, ty + tankH + 20);
        ctx.fillText(`Anode (+): Thoát khí (${faradayData.gas_vol_dkc_l} L)`, rightEx, ty + tankH + 20);
        ctx.textAlign = 'left';
      }
    },
    [mode, isDark, reduceMotion, running, anode, cathode, galvanicData, faradayData, currentA],
  );

  const viewport = useCanvasViewport({
    playing: running && !reduceMotion,
    defaultWidth: 640,
    defaultHeight: 360,
    onFrame: drawFrame,
  });

  useEffect(() => {
    viewport.redraw();
  }, [drawFrame, viewport.redraw]);

  const handleLocalReset = () => {
    setMode(initialMode);
    setAnodeIdx(1);
    setCathodeIdx(3);
    setRunning(!reduceMotion && !viewport.effectiveReducedMotion);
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
      {/* Top Controls */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs ${
          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode('galvanic')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
              mode === 'galvanic'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <BatteryCharging className="w-3.5 h-3.5" /> Pin Galvani (Daniell)
          </button>
          <button
            type="button"
            onClick={() => setMode('electrolysis')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
              mode === 'electrolysis'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <Zap className="w-3.5 h-3.5" /> Bình điện phân (Faraday)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {mode === 'galvanic' && (
            <>
              <select
                value={anodeIdx}
                onChange={(e) => setAnodeIdx(Number(e.target.value))}
                className={`px-2 py-1 rounded-lg border text-[11px] ${
                  isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300'
                }`}
              >
                {COUPLES.map((c, idx) => (
                  <option key={c.id} value={idx}>
                    Anode: {c.id} ({c.e0}V)
                  </option>
                ))}
              </select>
              <select
                value={cathodeIdx}
                onChange={(e) => setCathodeIdx(Number(e.target.value))}
                className={`px-2 py-1 rounded-lg border text-[11px] ${
                  isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300'
                }`}
              >
                {COUPLES.map((c, idx) => (
                  <option key={c.id} value={idx}>
                    Cathode: {c.id} ({c.e0}V)
                  </option>
                ))}
              </select>
            </>
          )}
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            disabled={reduceMotion || viewport.effectiveReducedMotion}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
            } disabled:opacity-40`}
          >
            {running && !reduceMotion && !viewport.effectiveReducedMotion ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            {running ? 'Tạm dừng' : 'Chạy dòng e⁻'}
          </button>
          <button
            type="button"
            onClick={handleLocalReset}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
            }`}
            title="Đặt lại mạch điện hóa"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
          </button>
        </div>
      </div>

      {/* Interactive Canvas */}
      <div ref={viewport.containerRef} className="relative h-[340px] sm:h-[380px] w-full">
        <canvas ref={viewport.canvasRef} className="w-full h-full block" />
      </div>

      {/* Live Readout Strip */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t text-xs font-mono ${
          isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        {mode === 'galvanic' ? (
          <>
            <span>E°_pin = {galvanicData.e0_cell_v} V</span>
            <span className="font-bold text-sky-500">E_Nernst = {galvanicData.e_cell_v} V</span>
            <span className={galvanicData.spontaneous ? 'text-emerald-400' : 'text-rose-400'}>
              ΔG = {galvanicData.delta_g_kj} kJ/mol ({galvanicData.spontaneous ? 'Tự diễn biến' : 'Cần cấp điện'})
            </span>
          </>
        ) : (
          <>
            <span>Q = I·t = {faradayData.charge_c} C</span>
            <span className="font-bold text-amber-500">m = {faradayData.mass_deposited_g} g</span>
            <span className="text-sky-400">V_khí (đkc) = {faradayData.gas_vol_dkc_l} L</span>
          </>
        )}
      </div>
    </div>
  );
};

export default ChemElectrochemEngine;
