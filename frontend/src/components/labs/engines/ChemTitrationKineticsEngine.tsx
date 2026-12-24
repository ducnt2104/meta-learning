import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Beaker, Flame, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { simComputeSync } from '@/labs-catalog/wasmBridge';

type ChemMode = 'titration' | 'kinetics';
type IndicatorKind = 'phenolphthalein' | 'bromothymol' | 'methyl_red' | 'universal';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'A' | 'B' | 'C';
  r: number;
}

interface Spark {
  x: number;
  y: number;
  life: number;
}

function pickParam(params: Record<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    const v = params[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return fallback;
}

function solveTitrationPh(ca: number, va: number, cb: number, vb: number, ka: number): number {
  const kw = 1e-14;
  const vTot = Math.max(1e-9, va + vb);
  const cAcid = (ca * va) / vTot;
  const cBase = (cb * vb) / vTot;
  let lo = 0;
  let hi = 14;
  for (let i = 0; i < 48; i++) {
    const mid = 0.5 * (lo + hi);
    const h = Math.pow(10, -mid);
    const lhs = h + cBase;
    const rhs = kw / h + (cAcid * ka) / (h + ka);
    if (lhs > rhs) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function indicatorColor(ph: number, kind: IndicatorKind): { fill: string; label: string } {
  if (kind === 'phenolphthalein') {
    if (ph < 8.2) return { fill: 'rgba(226, 232, 240, 0.38)', label: 'Không màu (pH < 8.2)' };
    const t = Math.min(1, (ph - 8.2) / 1.8);
    const a = (0.28 + 0.52 * t).toFixed(2);
    return { fill: `rgba(236, 72, 153, ${a})`, label: ph >= 9.8 ? 'Hồng cánh sen đậm' : 'Hồng nhạt (Chuyển màu)' };
  }
  if (kind === 'bromothymol') {
    if (ph < 6.0) return { fill: 'rgba(250, 204, 21, 0.62)', label: 'Vàng (Axit)' };
    if (ph <= 7.6) return { fill: 'rgba(34, 197, 94, 0.62)', label: 'Xanh lục (Trung tính)' };
    return { fill: 'rgba(59, 130, 246, 0.65)', label: 'Xanh lam (Bazơ)' };
  }
  if (kind === 'methyl_red') {
    if (ph < 4.4) return { fill: 'rgba(239, 68, 68, 0.65)', label: 'Đỏ (Axit mạnh)' };
    if (ph <= 6.2) return { fill: 'rgba(249, 115, 22, 0.62)', label: 'Cam (Chuyển màu)' };
    return { fill: 'rgba(250, 204, 21, 0.58)', label: 'Vàng (pH > 6.2)' };
  }
  // Universal indicator rainbow
  const hue = Math.max(0, Math.min(275, (ph / 14) * 270));
  return { fill: `hsla(${hue.toFixed(0)}, 82%, 54%, 0.62)`, label: `Chỉ thị vạn năng (pH ${ph.toFixed(2)})` };
}

export const ChemTitrationKineticsEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
  onEngineEvent,
}) => {
  const initialMode: ChemMode = useMemo(() => {
    const s = `${item.scene} ${item.title}`.toLowerCase();
    if (
      s.includes('kinetics') ||
      s.includes('equilibrium') ||
      s.includes('collision') ||
      s.includes('tốc độ') ||
      s.includes('cân bằng') ||
      s.includes('động học') ||
      s.includes('nhiệt độ') ||
      s.includes('xúc tác')
    ) {
      return 'kinetics';
    }
    return 'titration';
  }, [item.scene, item.title]);

  const [mode, setMode] = useState<ChemMode>(initialMode);
  const [indicator, setIndicator] = useState<IndicatorKind>('phenolphthalein');
  const [playing, setPlaying] = useState(false);
  const [localVb, setLocalVb] = useState(10);
  const [convertedPct, setConvertedPct] = useState(0);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const vbParamKey = useMemo(() => {
    const keys = ['v_base', 'vb', 'base_vol', 'v_naoh', 'vol_base', 'v_b', 'v_burette'];
    return keys.find((k) => k in params) ?? null;
  }, [params]);

  const acidM = Math.max(0.01, pickParam(params, ['acid_m', 'ca', 'c_acid', 'c_a', 'conc_a'], 0.1));
  const acidVol = Math.max(5, pickParam(params, ['acid_vol', 'acid_vol_ml', 'va', 'v_acid', 'v_a'], 25));
  const baseM = Math.max(0.01, pickParam(params, ['base_m', 'cb', 'c_base', 'c_b', 'conc_b'], 0.1));
  const isStrongAcid =
    (item.scene || '').toLowerCase().includes('strong') ||
    pickParam(params, ['is_strong', 'acid_strong'], 0) >= 0.5;
  const pka = pickParam(params, ['pka', 'pKa'], isStrongAcid ? -3 : 4.76);
  const ka = isStrongAcid ? 1e6 : Math.pow(10, -pka);
  const vEq = (acidM * acidVol) / baseM;
  const vMax = Math.max(50, Math.ceil(vEq * 2));
  const vBase = vbParamKey ? Math.max(0, Math.min(vMax, params[vbParamKey])) : localVb;

  // Kinetics params
  const tempK = pickParam(
    params,
    ['temp_k', 'T', 'temp'],
    pickParam(params, ['temp_c', 't_c'], 25) + 273.15,
  );
  const tempNorm = tempK > 180 ? tempK : tempK + 273.15;
  const eaKj = pickParam(params, ['ea', 'ea_kj', 'activation_energy'], 48);
  const hasCatalyst = pickParam(params, ['catalyst', 'xuc_tac'], 0) >= 0.5;
  const effEa = hasCatalyst ? eaKj * 0.62 : eaKj;
  const concFactor = Math.max(0.3, Math.min(2.5, pickParam(params, ['conc', 'a0', 'a0_m', 'c_a', 'pressure'], 1.0)));

  const currentPh = useMemo(() => solveTitrationPh(acidM, acidVol, baseM, vBase, ka), [acidM, acidVol, baseM, vBase, ka]);

  const titrationCurve = useMemo(() => {
    const wasm = simComputeSync<{ curve?: Array<{ v_base_ml: number; ph: number }> }>('chem_kinetics_ph', {
      mode: 'titration',
      acid_kind: isStrongAcid ? 'strong' : 'weak',
      acid_m: acidM,
      acid_vol_ml: acidVol,
      base_m: baseM,
      pka,
      v_max_ml: vMax,
      samples: 90,
    });
    if (wasm?.curve && wasm.curve.length > 10) return wasm.curve;
    const pts: Array<{ v_base_ml: number; ph: number }> = [];
    for (let i = 0; i <= 80; i++) {
      const vb = (vMax * i) / 80;
      pts.push({ v_base_ml: vb, ph: solveTitrationPh(acidM, acidVol, baseM, vb, ka) });
    }
    return pts;
  }, [acidM, acidVol, baseM, pka, isStrongAcid, vMax, ka]);

  const updateVb = (next: number) => {
    const clamped = Number(Math.max(0, Math.min(vMax, next)).toFixed(2));
    if (vbParamKey) setParam(vbParamKey, clamped);
    else setLocalVb(clamped);
  };

  // Auto-drip titration loop
  useEffect(() => {
    if (mode !== 'titration' || !playing || reduceMotion) return;
    const id = window.setInterval(() => {
      const next = vBase + 0.35;
      if (next >= vMax) {
        updateVb(vMax);
        setPlaying(false);
        onEngineEvent?.('sim_completed', { ph: currentPh });
      } else {
        updateVb(next);
      }
    }, 90);
    return () => window.clearInterval(id);
  }, [mode, playing, reduceMotion, vBase, vMax]);

  // Canvas 2D renderer (handles both Titration animated apparatus & Kinetics collision box)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const sparksRef = useRef<Spark[]>([]);
  const dropYRef = useRef<number>(0);
  const lastReportedPctRef = useRef<number>(-1);

  const resetParticles = () => {
    const count = Math.round(28 * concFactor);
    const list: Particle[] = [];
    for (let i = 0; i < count; i++) {
      const angle = (i * 2.39996) % (Math.PI * 2);
      const speed = 1.1 + (i % 5) * 0.25;
      list.push({
        x: 30 + ((i * 73) % 340),
        y: 30 + ((i * 59) % 250),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        kind: i % 2 === 0 ? 'A' : 'B',
        r: 7,
      });
    }
    particlesRef.current = list;
    sparksRef.current = [];
    setConvertedPct(0);
  };

  useEffect(() => {
    resetParticles();
  }, [concFactor, item.id]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let t = 0;
    let frameCount = 0;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const W = Math.max(320, rect.width);
      const H = Math.max(300, rect.height);
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }
      ctx.save();
      ctx.scale(dpr, dpr);

      // Background
      ctx.fillStyle = isDark ? '#020617' : '#f8fafc';
      ctx.fillRect(0, 0, W, H);

      if (mode === 'titration') {
        const splitX = W * 0.44;
        const bx = splitX * 0.5;
        const ind = indicatorColor(currentPh, indicator);

        // Lab Stand
        ctx.strokeStyle = isDark ? '#475569' : '#94a3b8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(bx - 64, H - 22);
        ctx.lineTo(bx + 64, H - 22);
        ctx.moveTo(bx - 52, H - 22);
        ctx.lineTo(bx - 52, 22);
        ctx.moveTo(bx - 52, 82);
        ctx.lineTo(bx - 12, 82);
        ctx.stroke();

        // Burette glass tube
        const bTop = 22;
        const bH = 148;
        const bW = 20;
        const fillFrac = Math.max(0.05, 1 - vBase / vMax);
        ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(14, 165, 233, 0.25)';
        ctx.fillRect(bx - bW / 2 + 2, bTop + bH * (1 - fillFrac), bW - 4, bH * fillFrac);

        ctx.strokeStyle = isDark ? '#cbd5e1' : '#334155';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx - bW / 2, bTop, bW, bH);

        // Graduations
        ctx.lineWidth = 1;
        for (let g = 0; g <= 10; g++) {
          const gy = bTop + (bH * g) / 10;
          ctx.beginPath();
          ctx.moveTo(bx + bW / 2 - (g % 5 === 0 ? 7 : 4), gy);
          ctx.lineTo(bx + bW / 2, gy);
          ctx.stroke();
        }

        // Stopcock & nozzle
        ctx.beginPath();
        ctx.moveTo(bx - 5, bTop + bH);
        ctx.lineTo(bx - 2, bTop + bH + 26);
        ctx.lineTo(bx + 2, bTop + bH + 26);
        ctx.lineTo(bx + 5, bTop + bH);
        ctx.stroke();
        ctx.fillStyle = playing ? '#22c55e' : '#f59e0b';
        ctx.fillRect(bx - 12, bTop + bH + 8, 24, 6);

        // Animated falling drop
        if ((playing || vBase > 0) && !reduceMotion) {
          dropYRef.current = (dropYRef.current + (playing ? 3.2 : 1.1)) % 56;
          if (playing) {
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(bx, bTop + bH + 30 + dropYRef.current, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Erlenmeyer Flask
        const flaskBottom = H - 28;
        const flaskNeckY = bTop + bH + 54;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(bx - 16, flaskNeckY);
        ctx.lineTo(bx - 16, flaskNeckY + 22);
        ctx.lineTo(bx - 56, flaskBottom - 8);
        ctx.quadraticCurveTo(bx - 58, flaskBottom, bx - 48, flaskBottom);
        ctx.lineTo(bx + 48, flaskBottom);
        ctx.quadraticCurveTo(bx + 58, flaskBottom, bx + 56, flaskBottom - 8);
        ctx.lineTo(bx + 16, flaskNeckY + 22);
        ctx.lineTo(bx + 16, flaskNeckY);
        ctx.closePath();
        ctx.clip();

        // Liquid inside flask (level rises slightly with vBase)
        const liqH = 44 + (vBase / vMax) * 32;
        const liqTop = flaskBottom - liqH;
        ctx.fillStyle = ind.fill;
        ctx.beginPath();
        ctx.moveTo(bx - 64, flaskBottom + 4);
        for (let x = -64; x <= 64; x += 6) {
          const wave = reduceMotion ? 0 : Math.sin(t * 4.5 + x * 0.14) * (playing ? 2.8 : 1.0);
          ctx.lineTo(bx + x, liqTop + wave);
        }
        ctx.lineTo(bx + 64, flaskBottom + 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Flask outline
        ctx.strokeStyle = isDark ? '#e2e8f0' : '#334155';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(bx - 16, flaskNeckY);
        ctx.lineTo(bx - 16, flaskNeckY + 22);
        ctx.lineTo(bx - 56, flaskBottom - 8);
        ctx.quadraticCurveTo(bx - 58, flaskBottom, bx - 48, flaskBottom);
        ctx.lineTo(bx + 48, flaskBottom);
        ctx.quadraticCurveTo(bx + 58, flaskBottom, bx + 56, flaskBottom - 8);
        ctx.lineTo(bx + 16, flaskNeckY + 22);
        ctx.lineTo(bx + 16, flaskNeckY);
        ctx.stroke();

        // Digital pH Badge inside lab view
        ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
        ctx.strokeStyle = currentPh < 6.5 ? '#ef4444' : currentPh > 7.5 ? '#3b82f6' : '#10b981';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(12, 12, 114, 52, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
        ctx.font = '600 10px ui-sans-serif, system-ui';
        ctx.fillText('ĐO pH TRỰC TIẾP', 20, 28);
        ctx.fillStyle = currentPh < 6.5 ? '#f87171' : currentPh > 7.5 ? '#60a5fa' : '#34d399';
        ctx.font = '700 20px ui-monospace, monospace';
        ctx.fillText(`pH ${currentPh.toFixed(2)}`, 20, 52);

        // Right Half: Live S-Curve Titration Chart
        const padL = splitX + 38;
        const padR = W - 20;
        const padT = 32;
        const padB = H - 38;
        const cw = Math.max(80, padR - padL);
        const ch = Math.max(80, padB - padT);

        // Grid
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(100,116,139,0.2)';
        ctx.lineWidth = 1;
        for (let phTick = 0; phTick <= 14; phTick += 2) {
          const y = padB - (phTick / 14) * ch;
          ctx.beginPath();
          ctx.moveTo(padL, y);
          ctx.lineTo(padR, y);
          ctx.stroke();
          ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
          ctx.font = '10px ui-monospace, monospace';
          ctx.fillText(String(phTick), padL - 22, y + 3);
        }

        // Neutral pH=7 reference
        const y7 = padB - (7 / 14) * ch;
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
        ctx.beginPath();
        ctx.moveTo(padL, y7);
        ctx.lineTo(padR, y7);
        ctx.stroke();
        ctx.setLineDash([]);

        // Equivalence vertical marker
        const xEq = padL + (Math.min(vEq, vMax) / vMax) * cw;
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
        ctx.beginPath();
        ctx.moveTo(xEq, padT);
        ctx.lineTo(xEq, padB);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#f59e0b';
        ctx.font = '600 10px ui-sans-serif, system-ui';
        ctx.fillText(`V_tđ=${vEq.toFixed(1)}mL`, Math.min(padR - 66, xEq + 4), padT + 12);

        // S-Curve path
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        titrationCurve.forEach((pt, idx) => {
          const x = padL + (pt.v_base_ml / vMax) * cw;
          const y = padB - (pt.ph / 14) * ch;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();

        // Current point highlight
        const curX = padL + (vBase / vMax) * cw;
        const curY = padB - (currentPh / 14) * ch;
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(curX, curY, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Axis labels
        ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
        ctx.font = '600 11px ui-sans-serif, system-ui';
        ctx.fillText('Đường cong chuẩn độ pH(V_NaOH)', padL, 18);
        ctx.fillText(`V_bazơ = ${vBase.toFixed(1)} mL`, padL + cw * 0.35, H - 12);
      } else {
        // KINETICS / COLLISION THEORY BOX
        const boxX = 16;
        const boxY = 16;
        const boxW = W * 0.62 - 20;
        const boxH = H - 32;

        ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
        ctx.strokeStyle = isDark ? '#334155' : '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 12);
        ctx.fill();
        ctx.stroke();

        const speedScale = Math.sqrt(Math.max(200, tempNorm) / 298.15);
        // Boltzmann reaction probability per A+B collision
        const reactProb = Math.min(0.92, Math.exp(-effEa / (0.008314 * Math.max(220, tempNorm)) * 0.14));
        const reverseProb = 0.0022;

        const parts = particlesRef.current;
        let countA = 0;
        let countB = 0;
        let countC = 0;

        if (!reduceMotion) {
          for (let i = 0; i < parts.length; i++) {
            const p = parts[i];
            p.x += p.vx * speedScale;
            p.y += p.vy * speedScale;
            if (p.x < boxX + p.r + 4) {
              p.x = boxX + p.r + 4;
              p.vx = Math.abs(p.vx);
            } else if (p.x > boxX + boxW - p.r - 4) {
              p.x = boxX + boxW - p.r - 4;
              p.vx = -Math.abs(p.vx);
            }
            if (p.y < boxY + p.r + 4) {
              p.y = boxY + p.r + 4;
              p.vy = Math.abs(p.vy);
            } else if (p.y > boxY + boxH - p.r - 4) {
              p.y = boxY + boxH - p.r - 4;
              p.vy = -Math.abs(p.vy);
            }
            // Reversible C -> A/B equilibrium drift
            if (p.kind === 'C' && Math.random() < reverseProb) {
              p.kind = i % 2 === 0 ? 'A' : 'B';
            }
          }

          // Pairwise collisions
          for (let i = 0; i < parts.length; i++) {
            for (let j = i + 1; j < parts.length; j++) {
              const p1 = parts[i];
              const p2 = parts[j];
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const dist = Math.hypot(dx, dy);
              const minD = p1.r + p2.r;
              if (dist > 0 && dist < minD) {
                const nx = dx / dist;
                const ny = dy / dist;
                const dvx = p1.vx - p2.vx;
                const dvy = p1.vy - p2.vy;
                const imp = dvx * nx + dvy * ny;
                if (imp > 0) {
                  p1.vx -= imp * nx;
                  p1.vy -= imp * ny;
                  p2.vx += imp * nx;
                  p2.vy += imp * ny;
                  // Effective collision A + B -> 2C
                  if ((p1.kind === 'A' && p2.kind === 'B') || (p1.kind === 'B' && p2.kind === 'A')) {
                    if (Math.random() < reactProb) {
                      p1.kind = 'C';
                      p2.kind = 'C';
                      sparksRef.current.push({ x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5, life: 1 });
                    }
                  }
                }
              }
            }
          }
        }

        // Draw particles
        for (const p of parts) {
          if (p.kind === 'A') countA++;
          else if (p.kind === 'B') countB++;
          else countC++;

          ctx.fillStyle = p.kind === 'A' ? '#38bdf8' : p.kind === 'B' ? '#f59e0b' : '#10b981';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.font = '700 9px ui-sans-serif, system-ui';
          ctx.textAlign = 'center';
          ctx.fillText(p.kind, p.x, p.y + 3);
        }
        ctx.textAlign = 'left';

        // Collision sparks
        sparksRef.current = sparksRef.current.filter((s) => {
          s.life -= 0.05;
          if (s.life <= 0) return false;
          ctx.strokeStyle = `rgba(250, 204, 21, ${s.life.toFixed(2)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(s.x, s.y, (1 - s.life) * 18 + 4, 0, Math.PI * 2);
          ctx.stroke();
          return true;
        });

        // Right panel: Energy barrier + Live concentration bars
        const rx = boxX + boxW + 18;
        const rw = W - rx - 14;
        const total = Math.max(1, parts.length);
        const pctC = Math.round((countC / total) * 100);
        if (frameCount % 20 === 0 && pctC !== lastReportedPctRef.current) {
          lastReportedPctRef.current = pctC;
          setConvertedPct(pctC);
        }

        ctx.fillStyle = isDark ? '#e2e8f0' : '#1e293b';
        ctx.font = '700 12px ui-sans-serif, system-ui';
        ctx.fillText('Hàng rào năng lượng Ea', rx, 32);

        // Energy barrier curve
        const eBaseY = 128;
        const peakH = Math.min(82, (effEa / 100) * 84);
        const origH = Math.min(82, (eaKj / 100) * 84);

        if (hasCatalyst) {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(rx, eBaseY);
          ctx.quadraticCurveTo(rx + rw * 0.5, eBaseY - origH * 1.6, rx + rw, eBaseY + 14);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        ctx.strokeStyle = hasCatalyst ? '#10b981' : '#f59e0b';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(rx, eBaseY);
        ctx.quadraticCurveTo(rx + rw * 0.5, eBaseY - peakH * 1.6, rx + rw, eBaseY + 14);
        ctx.stroke();

        ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
        ctx.font = '10px ui-monospace, monospace';
        ctx.fillText(`Ea = ${effEa.toFixed(1)} kJ/mol`, rx, 158);
        ctx.fillText(`T = ${(tempNorm - 273.15).toFixed(0)}°C (${tempNorm.toFixed(0)} K)`, rx, 174);

        // Live species bars
        const bars = [
          { label: 'Chất A', val: countA / total, color: '#38bdf8' },
          { label: 'Chất B', val: countB / total, color: '#f59e0b' },
          { label: 'Sản phẩm C', val: countC / total, color: '#10b981' },
        ];
        bars.forEach((b, idx) => {
          const by = 200 + idx * 36;
          ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
          ctx.font = '600 11px ui-sans-serif, system-ui';
          ctx.fillText(`${b.label} (${Math.round(b.val * 100)}%)`, rx, by);
          ctx.fillStyle = isDark ? '#1e293b' : '#e2e8f0';
          ctx.fillRect(rx, by + 6, rw, 12);
          ctx.fillStyle = b.color;
          ctx.fillRect(rx, by + 6, rw * b.val, 12);
        });
      }

      ctx.restore();
      t += 0.016;
      frameCount += 1;
      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [mode, isDark, reduceMotion, vBase, vMax, vEq, currentPh, indicator, playing, titrationCurve, tempNorm, effEa, eaKj, hasCatalyst]);

  const indInfo = indicatorColor(currentPh, indicator);

  return (
    <div
      className={`w-full rounded-2xl border overflow-hidden ${
        isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Mode & Action Header */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs ${
          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode('titration')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
              mode === 'titration'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <Beaker className="w-3.5 h-3.5" /> Chuẩn độ pH
          </button>
          <button
            type="button"
            onClick={() => setMode('kinetics')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
              mode === 'kinetics'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <Flame className="w-3.5 h-3.5" /> Va chạm & Động học
          </button>
        </div>

        {mode === 'titration' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={indicator}
              onChange={(e) => setIndicator(e.target.value as IndicatorKind)}
              className={`px-2 py-1 rounded-lg border text-[11px] ${
                isDark ? 'bg-slate-800 border-slate-700 text-slate-200' : 'bg-white border-slate-300 text-slate-800'
              }`}
            >
              <option value="phenolphthalein">Phenolphthalein (8.2–10)</option>
              <option value="bromothymol">Bromothymol Blue (6.0–7.6)</option>
              <option value="methyl_red">Methyl Red (4.4–6.2)</option>
              <option value="universal">Chỉ thị vạn năng (0–14)</option>
            </select>
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-semibold"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'Khóa van' : 'Nhỏ giọt'}
            </button>
            <button
              type="button"
              onClick={() => updateVb(vBase + 1)}
              className={`inline-flex items-center gap-0.5 px-2 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Plus className="w-3 h-3" /> 1mL
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                updateVb(0);
              }}
              className={`p-1.5 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              }`}
              title="Đổ lại từ đầu"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-emerald-400">Hiệu suất tạo C: {convertedPct}%</span>
            <button
              type="button"
              onClick={resetParticles}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Nạp lại chất
            </button>
          </div>
        )}
      </div>

      {/* Main Canvas Stage */}
      <div className="relative h-[340px] sm:h-[380px] w-full">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>

      {/* Interactive Volume Scrubber & Status Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 px-3 py-2 border-t text-xs ${
          isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        {mode === 'titration' ? (
          <>
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <span className="font-semibold whitespace-nowrap">V(NaOH): {vBase.toFixed(1)} mL</span>
              <input
                type="range"
                min={0}
                max={vMax}
                step={0.2}
                value={vBase}
                onChange={(e) => updateVb(Number(e.target.value))}
                className="flex-1 accent-sky-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded-full border border-white/40" style={{ background: indInfo.fill }} />
              <span className="font-medium">{indInfo.label}</span>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between w-full gap-2 text-[11px]">
            <span>
              Phản ứng va chạm: <strong className="text-sky-400">A</strong> +{' '}
              <strong className="text-amber-400">B</strong> ⇌ <strong className="text-emerald-400">2C</strong>
            </span>
            <span className="opacity-80">
              {hasCatalyst ? 'Đã thêm xúc tác (giảm Ea 38%)' : 'Tăng nhiệt độ T hoặc nồng độ để tăng tần suất va chạm hiệu quả'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export default ChemTitrationKineticsEngine;
