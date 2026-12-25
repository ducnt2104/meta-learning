import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Pause, Play, RotateCcw, Sparkles, Waves } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { formatLabNumber } from '@/labs-catalog/expr';
import { simComputeSync, simEvalF32Sync } from '@/labs-catalog/wasmBridge';
import { useCanvasViewport, type CanvasFrameInfo } from '@/hooks/useCanvasViewport';
import { clamp, safeAsin, safeDiv, safeMod, safeSqrt } from '../labMath';

type OpticsMode = 'snell' | 'thin_lens' | 'young' | 'wave_2d';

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

function detectOpticsMode(scene: string): OpticsMode {
  const s = scene.toLowerCase();
  if (s.includes('snell') || s.includes('refract') || s.includes('tir') || s.includes('khuc_xa') || s.includes('phan_xa'))
    return 'snell';
  if (s.includes('lens') || s.includes('thau_kinh') || s.includes('mirror') || s.includes('guong')) return 'thin_lens';
  if (s.includes('wave') || s.includes('ripple') || s.includes('song_2d') || s.includes('giao_thoa_song')) return 'wave_2d';
  return 'young';
}

/** Converts visible light wavelength (380-780nm) to vibrant RGB tuple. */
function wavelengthToRgb(nm: number): [number, number, number] {
  const w = Math.max(380, Math.min(780, nm));
  let r = 0;
  let g = 0;
  let b = 0;
  if (w < 440) {
    r = -(w - 440) / 60;
    b = 1;
  } else if (w < 490) {
    g = (w - 440) / 50;
    b = 1;
  } else if (w < 510) {
    g = 1;
    b = -(w - 510) / 20;
  } else if (w < 580) {
    r = (w - 510) / 70;
    g = 1;
  } else if (w < 645) {
    r = 1;
    g = -(w - 645) / 65;
  } else {
    r = 1;
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

export const PhysicsOpticsWavesEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
}) => {
  const initialMode = useMemo(() => detectOpticsMode(item.scene), [item.scene]);
  const [mode, setMode] = useState<OpticsMode>(initialMode);
  const [playing, setPlaying] = useState(!reduceMotion);
  const [localAngle, setLocalAngle] = useState(42);
  const [localObjDist, setLocalObjDist] = useState(28);

  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const timeRef = useRef(0);
  const draggingRef = useRef(false);

  useEffect(() => {
    setMode(initialMode);
  }, [item.id, initialMode]);

  useEffect(() => {
    if (reduceMotion) setPlaying(false);
  }, [reduceMotion]);

  const angleSpec = item.preset_params.find((p) => ['incident_deg', 'i_deg', 'angle', 'i', 'theta_i'].includes(p.key.toLowerCase()));
  const distSpec = item.preset_params.find((p) => ['obj_dist', 'd', 'd_obj', 'u'].includes(p.key.toLowerCase()));
  const angleKey = angleSpec?.key;
  const distKey = distSpec?.key;

  const opt = useMemo(() => {
    // Snell
    const n1 = Math.max(1.0, pickParam(params, ['n1', 'n_1'], 1.5));
    const n2 = Math.max(1.0, pickParam(params, ['n2', 'n_2'], 1.0));
    const incDeg = clamp(angleKey && Number.isFinite(params[angleKey]) ? params[angleKey] : localAngle, 1, 89);
    const incRad = (incDeg * Math.PI) / 180;
    const sinT = safeDiv(n1, n2, 1) * Math.sin(incRad);
    const isTir = Math.abs(sinT) > 1;
    const refrDeg = isTir ? null : (safeAsin(sinT) * 180) / Math.PI;
    const critDeg = n1 > n2 ? (safeAsin(safeDiv(n2, n1, 1)) * 180) / Math.PI : null;
    let reflectance = 1;
    if (!isTir) {
      const cosI = Math.cos(incRad);
      const cosT = safeSqrt(1 - sinT * sinT);
      const rs = safeDiv(n1 * cosI - n2 * cosT, n1 * cosI + n2 * cosT, 0) ** 2;
      const rp = safeDiv(n1 * cosT - n2 * cosI, n1 * cosT + n2 * cosI, 0) ** 2;
      reflectance = clamp(0.5 * (rs + rp), 0, 1);
    }

    // Thin lens
    const focal = pickParam(params, ['focal_len', 'f', 'F', 'tieu_cu'], item.scene.toLowerCase().includes('diverg') ? -15 : 15);
    const safeF = Math.abs(focal) < 1 ? (focal >= 0 ? 1 : -1) : focal;
    const dObj = Math.max(2, distKey && Number.isFinite(params[distKey]) ? params[distKey] : localObjDist);
    const hObj = Math.max(2, pickParam(params, ['obj_height', 'h', 'AB'], 6));
    const denom = dObj - safeF;
    const dImg = Math.abs(denom) < 0.2 ? Infinity : safeDiv(dObj * safeF, denom, Infinity);
    const mag = Number.isFinite(dImg) ? safeDiv(-dImg, dObj, 0) : Infinity;
    const hImg = Number.isFinite(mag) ? mag * hObj : Infinity;

    // Young Double-Slit
    const lambdaRaw = pickParam(params, ['wavelength_nm', 'lambda', 'lambda_nm', 'buoc_song'], 550);
    const lambdaNm = lambdaRaw < 10 ? clamp(lambdaRaw * 1000, 380, 780) : clamp(lambdaRaw, 380, 780); // support µm or nm
    const slitSep = Math.max(0.15, pickParam(params, ['slit_sep_mm', 'a', 'a_mm', 'd_slit'], 1.0));
    const screenD = Math.max(0.4, pickParam(params, ['screen_dist_m', 'D', 'D_m'], 2.0));
    const slitW = Math.max(0.02, Math.min(slitSep * 0.7, pickParam(params, ['slit_width_mm', 'b', 'b_mm'], 0.16)));
    const fringeMm = safeDiv(lambdaNm * 1e-6 * screenD * 1000, slitSep, 0.5);

    // 2D Wave
    const waveLen = Math.max(0.4, pickParam(params, ['wavelength', 'lambda_wave', 'lambda'], 1.6));
    const srcSep = Math.max(0.6, pickParam(params, ['source_sep', 'S1S2', 'sep', 'a'], 4.2));
    const phaseDiff = pickParam(params, ['phase_diff_rad', 'delta_phi', 'phi'], 0);

    // Warm WASM kernel optionally
    simComputeSync('phys_optics_waves', {
      mode: mode === 'young' ? 'young_interference' : mode,
      n1,
      n2,
      incident_deg: incDeg,
      focal_len: safeF,
      obj_dist: dObj,
      wavelength_nm: lambdaNm,
      slit_sep_mm: slitSep,
      screen_dist_m: screenD,
    });

    return {
      n1,
      n2,
      incDeg,
      incRad,
      isTir,
      refrDeg,
      critDeg,
      reflectance,
      safeF,
      dObj,
      hObj,
      dImg,
      mag,
      hImg,
      lambdaNm,
      slitSep,
      screenD,
      slitW,
      fringeMm,
      waveLen,
      srcSep,
      phaseDiff,
    };
  }, [params, mode, item.scene, angleKey, distKey, localAngle, localObjDist]);

  const onFrame = useCallback(
    (ctx: CanvasRenderingContext2D, frame: CanvasFrameInfo) => {
      if (frame.isAnimating) {
        timeRef.current += frame.dt;
      }

      const w = frame.width;
      const h = frame.height;

      ctx.save();
      ctx.fillStyle = isDark ? '#0b1120' : '#f8fafc';
      ctx.fillRect(0, 0, w, h);

      if (mode === 'snell') {
        const cx = w * 0.5;
        const cy = h * 0.5;
        // Media fill (darker blue tint for higher refractive index)
        const tint1 = Math.min(0.28, (opt.n1 - 1) * 0.25);
        const tint2 = Math.min(0.32, (opt.n2 - 1) * 0.25);
        ctx.fillStyle = `rgba(14,165,233,${tint1.toFixed(2)})`;
        ctx.fillRect(0, 0, w, cy);
        ctx.fillStyle = `rgba(14,165,233,${tint2.toFixed(2)})`;
        ctx.fillRect(0, cy, w, h - cy);

        // Interface & Normal
        ctx.strokeStyle = isDark ? '#64748b' : '#475569';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(w, cy);
        ctx.stroke();

        ctx.strokeStyle = isDark ? 'rgba(226,232,240,0.45)' : 'rgba(15,23,42,0.4)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(cx, 18);
        ctx.lineTo(cx, h - 18);
        ctx.stroke();
        ctx.setLineDash([]);

        const rayLen = Math.min(w * 0.44, h * 0.44);
        const sx = cx - rayLen * Math.sin(opt.incRad);
        const sy = cy - rayLen * Math.cos(opt.incRad);

        // Incident beam + animated pulse
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 3.2;
        ctx.shadowColor = 'rgba(244,63,94,0.6)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(cx, cy);
        ctx.stroke();

        // Reflected beam
        const rx = cx + rayLen * Math.sin(opt.incRad);
        const ry = cy - rayLen * Math.cos(opt.incRad);
        ctx.strokeStyle = `rgba(245,158,11,${Math.max(0.25, opt.reflectance).toFixed(2)})`;
        ctx.lineWidth = opt.isTir ? 3.4 : 2.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(rx, ry);
        ctx.stroke();

        // Refracted beam
        if (!opt.isTir && opt.refrDeg !== null) {
          const tRad = (opt.refrDeg * Math.PI) / 180;
          const tx = cx + rayLen * Math.sin(tRad);
          const ty = cy + rayLen * Math.cos(tRad);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 3.0;
          ctx.shadowColor = 'rgba(56,189,248,0.6)';
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(tx, ty);
          ctx.stroke();
        }
        ctx.shadowBlur = 0;

        // Animated laser photons
        const pulse = safeMod(timeRef.current * 0.9, 1, 0);
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(sx + (cx - sx) * pulse, sy + (cy - sy) * pulse, 4, 0, Math.PI * 2);
        ctx.fill();
        if (opt.isTir) {
          ctx.beginPath();
          ctx.arc(cx + (rx - cx) * pulse, cy + (ry - cy) * pulse, 4, 0, Math.PI * 2);
          ctx.fill();
        } else if (opt.refrDeg !== null) {
          const tRad = (opt.refrDeg * Math.PI) / 180;
          ctx.beginPath();
          ctx.arc(cx + rayLen * Math.sin(tRad) * pulse, cy + rayLen * Math.cos(tRad) * pulse, 4, 0, Math.PI * 2);
          ctx.fill();
        }

        // Laser emitter handle
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(sx, sy, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Angle arcs & labels
        ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
        ctx.fillText(`Môi trường 1: n₁ = ${formatLabNumber(opt.n1, 2)}`, 16, 26);
        ctx.fillText(`Môi trường 2: n₂ = ${formatLabNumber(opt.n2, 2)}`, 16, h - 16);
        ctx.fillStyle = '#fb7185';
        ctx.fillText(`i = ${formatLabNumber(opt.incDeg, 1)}°`, cx - 76, cy - 36);
        if (opt.isTir) {
          ctx.fillStyle = '#f59e0b';
          ctx.fillText('★ PHẢN XẠ TOÀN PHẦN (i > i_gh)', cx + 18, cy + 36);
        } else if (opt.refrDeg !== null) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillText(`r = ${formatLabNumber(opt.refrDeg, 1)}°`, cx + 18, cy + 46);
        }
      } else if (mode === 'thin_lens') {
        const cx = w * 0.5;
        const cy = h * 0.54;
        const span = Math.max(55, Math.abs(opt.safeF) * 3.2, opt.dObj * 1.45);
        const pxPerCm = (w * 0.44) / span;
        const toX = (cm: number) => cx + cm * pxPerCm;
        const toY = (cm: number) => cy - cm * pxPerCm * 1.35;

        // Optical axis
        ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.45)' : 'rgba(51,65,85,0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(12, cy);
        ctx.lineTo(w - 12, cy);
        ctx.stroke();

        // Lens glass profile
        const lensH = h * 0.38;
        ctx.fillStyle = 'rgba(56,189,248,0.22)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        if (opt.safeF > 0) {
          // Biconvex converging lens
          ctx.moveTo(cx, cy - lensH);
          ctx.quadraticCurveTo(cx + 18, cy, cx, cy + lensH);
          ctx.quadraticCurveTo(cx - 18, cy, cx, cy - lensH);
        } else {
          // Biconcave diverging lens
          ctx.moveTo(cx - 12, cy - lensH);
          ctx.lineTo(cx + 12, cy - lensH);
          ctx.quadraticCurveTo(cx + 3, cy, cx + 12, cy + lensH);
          ctx.lineTo(cx - 12, cy + lensH);
          ctx.quadraticCurveTo(cx - 3, cy, cx - 12, cy - lensH);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Focus points F, F', 2F, 2F'
        const absF = Math.abs(opt.safeF);
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        for (const [cm, lbl] of [
          [-absF, opt.safeF > 0 ? 'F' : "F'"],
          [absF, opt.safeF > 0 ? "F'" : 'F'],
          [-2 * absF, '2F'],
          [2 * absF, "2F'"],
        ] as const) {
          const fx = toX(cm);
          if (fx > 16 && fx < w - 16) {
            ctx.fillStyle = '#f59e0b';
            ctx.beginPath();
            ctx.arc(fx, cy, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillText(lbl, fx, cy + 18);
          }
        }

        // Object arrow AB
        const ox = toX(-opt.dObj);
        const oyTop = toY(opt.hObj);
        ctx.strokeStyle = '#10b981';
        ctx.fillStyle = '#10b981';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(ox, cy);
        ctx.lineTo(ox, oyTop);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ox, oyTop - 4);
        ctx.lineTo(ox - 6, oyTop + 7);
        ctx.lineTo(ox + 6, oyTop + 7);
        ctx.closePath();
        ctx.fill();
        ctx.fillText('B', ox, oyTop - 10);

        // Principal Rays
        const lensTopY = oyTop;
        ctx.lineWidth = 1.8;
        // Ray 1: Parallel to optical axis -> through F' (or appears from F')
        ctx.strokeStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(ox, oyTop);
        ctx.lineTo(cx, lensTopY);
        if (Number.isFinite(opt.dImg) && opt.dImg > 0) {
          ctx.lineTo(toX(opt.dImg), toY(opt.hImg));
        } else {
          // Extend to right edge using slope through focal point
          const slope = safeDiv(cy - lensTopY, toX(opt.safeF) - cx, 0);
          ctx.lineTo(w - 10, lensTopY + slope * (w - 10 - cx));
        }
        ctx.stroke();

        // Ray 2: Straight through optical center O
        ctx.strokeStyle = '#fb7185';
        ctx.beginPath();
        ctx.moveTo(ox, oyTop);
        if (Number.isFinite(opt.dImg) && opt.dImg > 0) {
          ctx.lineTo(toX(opt.dImg), toY(opt.hImg));
        } else {
          const slope = safeDiv(cy - oyTop, cx - ox, 0);
          ctx.lineTo(w - 10, cy + slope * (w - 10 - cx));
        }
        ctx.stroke();

        // Virtual extensions + Image A'B'
        if (Number.isFinite(opt.dImg) && Math.abs(opt.dImg) < span * 2.5) {
          const ix = toX(opt.dImg);
          const iyTop = toY(opt.hImg);
          const isVirtual = opt.dImg < 0;

          if (isVirtual) {
            ctx.strokeStyle = 'rgba(251,191,36,0.55)';
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(cx, lensTopY);
            ctx.lineTo(ix, iyTop);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(251,113,133,0.55)';
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(ix, iyTop);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          ctx.strokeStyle = isVirtual ? '#c084fc' : '#38bdf8';
          ctx.fillStyle = isVirtual ? '#c084fc' : '#38bdf8';
          ctx.lineWidth = 3.2;
          if (isVirtual) ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.moveTo(ix, cy);
          ctx.lineTo(ix, iyTop);
          ctx.stroke();
          ctx.setLineDash([]);
          const dir = opt.hImg >= 0 ? -1 : 1;
          ctx.beginPath();
          ctx.moveTo(ix, iyTop + dir * 4);
          ctx.lineTo(ix - 6, iyTop - dir * 7);
          ctx.lineTo(ix + 6, iyTop - dir * 7);
          ctx.closePath();
          ctx.fill();
          ctx.fillText("B'", ix, iyTop + dir * 14);
        }
      } else if (mode === 'young') {
        const [rC, gC, bC] = wavelengthToRgb(opt.lambdaNm);
        const rgbStr = `rgb(${rC},${gC},${bC})`;
        const slitX = w * 0.2;
        const screenX = w * 0.66;
        const cy = h * 0.5;
        const slitGapPx = Math.max(24, Math.min(72, opt.slitSep * 28));
        const s1y = cy - slitGapPx * 0.5;
        const s2y = cy + slitGapPx * 0.5;

        // Animated coherent circular wavefronts from S1 & S2
        const waveStep = 14 + (opt.lambdaNm - 380) * 0.025;
        const offset = safeMod(timeRef.current * 42, waveStep, 0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(slitX, 14, screenX - slitX, h - 28);
        ctx.clip();
        ctx.strokeStyle = `rgba(${rC},${gC},${bC},0.32)`;
        ctx.lineWidth = 1.4;
        for (let r = offset; r < screenX - slitX + 60; r += waveStep) {
          ctx.beginPath();
          ctx.arc(slitX, s1y, r, -Math.PI * 0.45, Math.PI * 0.45);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(slitX, s2y, r, -Math.PI * 0.45, Math.PI * 0.45);
          ctx.stroke();
        }
        ctx.restore();

        // Double-slit barrier wall
        ctx.strokeStyle = isDark ? '#94a3b8' : '#334155';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(slitX, 16);
        ctx.lineTo(slitX, s1y - 5);
        ctx.moveTo(slitX, s1y + 5);
        ctx.lineTo(slitX, s2y - 5);
        ctx.moveTo(slitX, s2y + 5);
        ctx.lineTo(slitX, h - 16);
        ctx.stroke();

        // Interference fringe screen strip (true spectral color!)
        const stripW = 34;
        const plotH = h - 36;
        const xMaxMm = opt.fringeMm * 5.5;
        const lambdaMm = opt.lambdaNm * 1e-6;
        const dMm = opt.screenD * 1000;

        for (let py = 0; py < plotH; py++) {
          const xMm = -xMaxMm + (2 * xMaxMm * py) / Math.max(1, plotH - 1);
          const phi = safeDiv(Math.PI * opt.slitSep * xMm, lambdaMm * dMm, 0);
          const beta = safeDiv(Math.PI * opt.slitW * xMm, lambdaMm * dMm, 0);
          const sinc = Math.abs(beta) < 1e-5 ? 1 : safeDiv(Math.sin(beta), beta, 1);
          const intensity = Math.cos(phi) ** 2 * sinc * sinc;
          ctx.fillStyle = `rgba(${rC},${gC},${bC},${Math.max(0.03, intensity).toFixed(3)})`;
          ctx.fillRect(screenX, 18 + py, stripW, 1.5);
        }
        ctx.strokeStyle = isDark ? '#334155' : '#cbd5e1';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(screenX, 18, stripW, plotH);

        // Right intensity I(x) profile graph
        const gx = screenX + stripW + 12;
        const gw = w - gx - 16;
        ctx.strokeStyle = rgbStr;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i <= 180; i++) {
          const u = i / 180;
          const xMm = -xMaxMm + 2 * xMaxMm * u;
          const phi = safeDiv(Math.PI * opt.slitSep * xMm, lambdaMm * dMm, 0);
          const beta = safeDiv(Math.PI * opt.slitW * xMm, lambdaMm * dMm, 0);
          const sinc = Math.abs(beta) < 1e-5 ? 1 : safeDiv(Math.sin(beta), beta, 1);
          const intensity = Math.cos(phi) ** 2 * sinc * sinc;
          const px = gx + intensity * gw;
          const py = 18 + u * plotH;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(`λ = ${Math.round(opt.lambdaNm)} nm`, 14, 24);
        ctx.fillText(`i = ${formatLabNumber(opt.fringeMm, 2)} mm`, gx, 28);
      } else {
        // 2D Ripple Tank Wave Interference Heatmap (WASM or TS fast ImageData)
        const grid = 64;
        const extent = 9.0;
        const wasmField = simEvalF32Sync('phys_optics_waves', {
          mode: 'wave_2d',
          grid,
          wavelength: opt.waveLen,
          source_sep: opt.srcSep,
          phase_diff_rad: opt.phaseDiff,
          t: timeRef.current * 0.85,
          extent,
        });

        if (!offscreenRef.current) {
          offscreenRef.current = document.createElement('canvas');
        }
        const off = offscreenRef.current;
        if (off.width !== grid || off.height !== grid) {
          off.width = grid;
          off.height = grid;
        }
        const octx = off.getContext('2d');
        if (octx) {
          const img = octx.createImageData(grid, grid);
          const k = safeDiv(2 * Math.PI, opt.waveLen, 1);
          const omegaT = 2 * Math.PI * timeRef.current * 0.85;
          for (let iy = 0; iy < grid; iy++) {
            const y = -extent + (2 * extent * iy) / (grid - 1);
            for (let ix = 0; ix < grid; ix++) {
              const idx = iy * grid + ix;
              let u = 0;
              if (wasmField && wasmField.length === grid * grid) {
                u = wasmField[idx];
              } else {
                const x = -extent + (2 * extent * ix) / (grid - 1);
                const r1 = Math.max(0.28, Math.hypot(x + opt.srcSep * 0.5, y));
                const r2 = Math.max(0.28, Math.hypot(x - opt.srcSep * 0.5, y));
                u =
                  safeDiv(Math.sin(k * r1 - omegaT), safeSqrt(r1), 0) +
                  safeDiv(Math.sin(k * r2 - omegaT + opt.phaseDiff), safeSqrt(r2), 0);
              }
              const norm = Math.max(-1, Math.min(1, u * 0.72));
              const pIdx = idx * 4;
              if (norm >= 0) {
                img.data[pIdx] = Math.round(14 + norm * 120);
                img.data[pIdx + 1] = Math.round(35 + norm * 210);
                img.data[pIdx + 2] = Math.round(80 + norm * 175);
              } else {
                const n = -norm;
                img.data[pIdx] = Math.round(14 + n * 165);
                img.data[pIdx + 1] = Math.round(20 + n * 28);
                img.data[pIdx + 2] = Math.round(62 + n * 120);
              }
              img.data[pIdx + 3] = 255;
            }
          }
          octx.putImageData(img, 0, 0);
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(off, 0, 0, w, h);

          // Draw sources S1, S2 markers
          const s1x = w * (0.5 - opt.srcSep / (4 * extent));
          const s2x = w * (0.5 + opt.srcSep / (4 * extent));
          const sy = h * 0.5;
          for (const [sx, lbl] of [
            [s1x, 'S₁'],
            [s2x, 'S₂'],
          ] as const) {
            ctx.fillStyle = '#fbbf24';
            ctx.beginPath();
            ctx.arc(sx, sy, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
            ctx.fillText(lbl, sx - 6, sy - 10);
          }
        }
      }

      ctx.restore();
    },
    [mode, opt, isDark]
  );

  const { containerRef, canvasRef, redraw, resetClock } = useCanvasViewport({
    playing: playing && !reduceMotion && mode !== 'thin_lens',
    defaultWidth: 680,
    defaultHeight: 390,
    onFrame,
  });

  useEffect(() => {
    redraw();
  }, [mode, opt, isDark, redraw]);

  const handleDrag = (clientX: number, clientY: number, el: HTMLCanvasElement) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    if (mode === 'snell') {
      const cx = rect.width * 0.5;
      const cy = rect.height * 0.5;
      const dx = cx - (clientX - rect.left);
      const dy = Math.max(8, cy - (clientY - rect.top));
      const deg = clamp(Math.round((Math.atan2(Math.max(1, dx), dy) * 180) / Math.PI), 2, 88);
      setLocalAngle(deg);
      if (angleKey) setParam(angleKey, deg);
    } else if (mode === 'thin_lens') {
      const cx = rect.width * 0.5;
      const span = Math.max(55, Math.abs(opt.safeF) * 3.2, opt.dObj * 1.45);
      const pxPerCm = safeDiv(rect.width * 0.44, span, 1);
      const dCm = clamp(Number(safeDiv(cx - (clientX - rect.left), pxPerCm, 28).toFixed(1)), 4, 90);
      setLocalObjDist(dCm);
      if (distKey) setParam(distKey, dCm);
    }
  };

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border p-3 ${isDark ? 'border-slate-800 bg-slate-950/70 text-slate-100' : 'border-slate-200 bg-white text-slate-900'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'snell', label: 'Khúc xạ Snell / TIR' },
              { id: 'thin_lens', label: 'Thấu kính mỏng' },
              { id: 'young', label: 'Giao thoa Young' },
              { id: 'wave_2d', label: 'Sóng nước 2D' },
            ] as Array<{ id: OpticsMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                mode === m.id
                  ? 'bg-sky-600 text-white shadow-sm'
                  : isDark
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {m.id === 'wave_2d' ? <Waves className="h-3 w-3" /> : m.id === 'thin_lens' ? <Eye className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {mode !== 'thin_lens' && (
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-500"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? 'Tạm dừng' : 'Chạy sóng'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const defAngle = angleSpec ? angleSpec.default : 42;
              const defDist = distSpec ? distSpec.default : 28;
              setLocalAngle(defAngle);
              setLocalObjDist(defDist);
              if (angleKey) setParam(angleKey, defAngle);
              if (distKey) setParam(distKey, defDist);
              timeRef.current = 0;
              resetClock();
            }}
            className={`rounded-lg p-1.5 text-xs ${isDark ? 'bg-slate-800 hover:bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`}
            title="Đặt lại thí nghiệm quang học"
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
            draggingRef.current = true;
            handleDrag(e.clientX, e.clientY, e.currentTarget);
          }}
          onPointerMove={(e) => {
            if (draggingRef.current) handleDrag(e.clientX, e.clientY, e.currentTarget);
          }}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
          onPointerCancel={() => {
            draggingRef.current = false;
          }}
          className={`h-full w-full touch-none ${mode === 'snell' || mode === 'thin_lens' ? 'cursor-pointer' : ''}`}
        />
        {(mode === 'snell' || mode === 'thin_lens') && (
          <div className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-slate-900/75 px-2.5 py-1 text-[11px] text-slate-200 backdrop-blur">
            {mode === 'snell' ? 'Kéo nguồn tia laser để đổi góc tới i' : 'Kéo vật sáng AB ngang dọc trục chính'}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
        {mode === 'snell' && (
          <>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-rose-500/10 text-rose-300' : 'bg-rose-50 text-rose-800'}`}>
              <div className="text-[10px] opacity-75">Góc tới i</div>
              <div className="font-mono font-bold">{formatLabNumber(opt.incDeg, 1)}°</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-800'}`}>
              <div className="text-[10px] opacity-75">Góc khúc xạ r</div>
              <div className="font-mono font-bold">{opt.isTir ? 'Phản xạ toàn phần' : `${formatLabNumber(opt.refrDeg ?? 0, 1)}°`}</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-800'}`}>
              <div className="text-[10px] opacity-75">Góc giới hạn i_gh</div>
              <div className="font-mono font-bold">{opt.critDeg !== null ? `${formatLabNumber(opt.critDeg, 1)}°` : 'Không có'}</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
              <div className="text-[10px] opacity-75">Phản xạ Fresnel</div>
              <div className="font-mono font-bold">{formatLabNumber(opt.reflectance * 100, 1)}%</div>
            </div>
          </>
        )}
        {mode === 'thin_lens' && (
          <>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-800'}`}>
              <div className="text-[10px] opacity-75">Tiêu cự f</div>
              <div className="font-mono font-bold">{formatLabNumber(opt.safeF, 1)} cm</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
              <div className="text-[10px] opacity-75">Khoảng cách vật d</div>
              <div className="font-mono font-bold">{formatLabNumber(opt.dObj, 1)} cm</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-800'}`}>
              <div className="text-[10px] opacity-75">Vị trí ảnh d&apos;</div>
              <div className="font-mono font-bold">{Number.isFinite(opt.dImg) ? `${formatLabNumber(opt.dImg, 1)} cm` : 'Ở vô cực'}</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-indigo-500/10 text-indigo-300' : 'bg-indigo-50 text-indigo-800'}`}>
              <div className="text-[10px] opacity-75">Độ phóng đại k</div>
              <div className="font-mono font-bold">
                {Number.isFinite(opt.mag) ? `${formatLabNumber(opt.mag, 2)} (${opt.dImg > 0 ? 'Ảnh thật' : 'Ảnh ảo'})` : '∞'}
              </div>
            </div>
          </>
        )}
        {(mode === 'young' || mode === 'wave_2d') && (
          <>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-emerald-500/10 text-emerald-300' : 'bg-emerald-50 text-emerald-800'}`}>
              <div className="text-[10px] opacity-75">{mode === 'young' ? 'Bước sóng λ' : 'Bước sóng mặt nước'}</div>
              <div className="font-mono font-bold">{mode === 'young' ? `${Math.round(opt.lambdaNm)} nm` : `${formatLabNumber(opt.waveLen, 2)} cm`}</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-800'}`}>
              <div className="text-[10px] opacity-75">{mode === 'young' ? 'Khoảng vân i' : 'Khoảng cách S₁S₂'}</div>
              <div className="font-mono font-bold">{mode === 'young' ? `${formatLabNumber(opt.fringeMm, 3)} mm` : `${formatLabNumber(opt.srcSep, 2)} cm`}</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-800'}`}>
              <div className="text-[10px] opacity-75">{mode === 'young' ? 'Khoảng cách 2 khe a' : 'Độ lệch pha Δφ'}</div>
              <div className="font-mono font-bold">{mode === 'young' ? `${formatLabNumber(opt.slitSep, 2)} mm` : `${formatLabNumber(opt.phaseDiff, 2)} rad`}</div>
            </div>
            <div className={`rounded-xl px-3 py-2 ${isDark ? 'bg-indigo-500/10 text-indigo-300' : 'bg-indigo-50 text-indigo-800'}`}>
              <div className="text-[10px] opacity-75">{mode === 'young' ? 'Khoảng cách màn D' : 'Số cực đại trên S₁S₂'}</div>
              <div className="font-mono font-bold">
                {mode === 'young' ? `${formatLabNumber(opt.screenD, 2)} m` : `${2 * Math.floor(safeDiv(opt.srcSep, opt.waveLen, 0)) + 1} vân`}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default PhysicsOpticsWavesEngine;
