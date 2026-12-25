import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import { MathText } from '@/components/MathText';
import { useCanvasViewport, type CanvasFrameInfo } from '@/hooks/useCanvasViewport';
import { clamp, safeDiv, safeMod, sanitizeFinite } from './labMath';
import { LabQuickQuizCard, type QuickQuizQuestion } from './LabQuickQuizCard';

type SimMode = 'circuit' | 'oscillation' | 'optics' | 'projectile' | 'wave';

interface PhysicsPreset {
  label: string;
  apply: () => void;
}

const PHYSICS_QUIZ: QuickQuizQuestion[] = [
  {
    id: 'phys-legacy-q1',
    question: 'Khi mắc song song hai điện trở $R_1 = 6\\,\\Omega$ và $R_2 = 12\\,\\Omega$ vào nguồn $U = 12\\,\\text{V}$, điện trở tương đương $R_{\\text{tđ}}$ bằng bao nhiêu?',
    options: ['$18\\,\\Omega$', '$9\\,\\Omega$', '$4\\,\\Omega$', '$3\\,\\Omega$'],
    answerIndex: 2,
    explanation: 'Với mạch song song: $R_{\\text{tđ}} = \\frac{R_1 R_2}{R_1 + R_2} = \\frac{6 \\cdot 12}{6 + 12} = 4\\,\\Omega$.',
  },
  {
    id: 'phys-legacy-q2',
    question: 'Trong chuyển động ném xiên (bỏ qua sức cản không khí), góc ném $\\alpha$ nào cho tầm xa $L$ lớn nhất với cùng vận tốc ban đầu $v_0$?',
    options: ['$30^\\circ$', '$45^\\circ$', '$60^\\circ$', '$75^\\circ$'],
    answerIndex: 1,
    explanation: 'Tầm xa $L = \\frac{v_0^2 \\sin(2\\alpha)}{g}$ đạt cực đại khi $\\sin(2\\alpha) = 1 \\Leftrightarrow \\alpha = 45^\\circ$.',
  },
  {
    id: 'phys-legacy-q3',
    question: 'Một sóng cơ có bước sóng $\\lambda = 1.4\\,\\text{m}$ và tần số $f = 2.0\\,\\text{Hz}$. Tốc độ truyền sóng $v$ bằng bao nhiêu?',
    options: ['$0.7\\,\\text{m/s}$', '$1.4\\,\\text{m/s}$', '$2.8\\,\\text{m/s}$', '$3.4\\,\\text{m/s}$'],
    answerIndex: 2,
    explanation: 'Áp dụng công thức truyền sóng $v = \\lambda \\cdot f = 1.4 \\times 2.0 = 2.8\\,\\text{m/s}$.',
  },
];

export default function PhysicsInteractiveLab() {
  const [mode, setMode] = useState<SimMode>('circuit');
  const [paused, setPaused] = useState(false);

  // Circuit (Series / Parallel / Ohm's law)
  const [topology, setTopology] = useState<'series' | 'parallel'>('parallel');
  const [voltage, setVoltage] = useState(12);
  const [r1, setR1] = useState(6);
  const [r2, setR2] = useState(12);

  // Harmonic Oscillation / Spring Pendulum
  const [amp, setAmp] = useState(4);
  const [omega, setOmega] = useState(2);
  const [phase, setPhase] = useState(0);

  // Thin Lens Optics
  const [lensType, setLensType] = useState<'converging' | 'diverging'>('converging');
  const [focal, setFocal] = useState(120);
  const [objDist, setObjDist] = useState(210);

  // Projectile Motion (Ném xiên)
  const [v0, setV0] = useState(22);
  const [launchDeg, setLaunchDeg] = useState(45);
  const [gravity, setGravity] = useState(9.8);

  // Mechanical Wave (Sóng cơ)
  const [waveAmp, setWaveAmp] = useState(42);
  const [waveFreq, setWaveFreq] = useState(1.2);
  const [wavelength, setWavelength] = useState(140);

  // Finite-safe physical calculations (zero NaN / div-by-zero)
  const safeR1 = Math.max(0.5, sanitizeFinite(r1, 6));
  const safeR2 = Math.max(0.5, sanitizeFinite(r2, 12));
  const safeVoltage = clamp(sanitizeFinite(voltage, 12), 0, 120);
  const rEq =
    topology === 'series'
      ? safeR1 + safeR2
      : safeDiv(safeR1 * safeR2, safeR1 + safeR2, 1);
  const totalI = safeDiv(safeVoltage, rEq, 0);
  const i1 = topology === 'series' ? totalI : safeDiv(safeVoltage, safeR1, 0);
  const i2 = topology === 'series' ? totalI : safeDiv(safeVoltage, safeR2, 0);
  const power = safeVoltage * totalI;

  const safeFocal = Math.max(20, sanitizeFinite(focal, 120));
  const safeObjDist = Math.max(10, sanitizeFinite(objDist, 210));
  const effF = lensType === 'converging' ? safeFocal : -safeFocal;
  const denom = safeObjDist - effF;
  const imgDist =
    Math.abs(denom) < 2 ? Number.POSITIVE_INFINITY : safeDiv(safeObjDist * effF, denom, 0);
  const magnification = Number.isFinite(imgDist)
    ? safeDiv(-imgDist, safeObjDist, 0)
    : Number.POSITIVE_INFINITY;

  const safeV0 = clamp(sanitizeFinite(v0, 22), 1, 100);
  const safeLaunchDeg = clamp(sanitizeFinite(launchDeg, 45), 5, 89);
  const safeGravity = Math.max(0.5, sanitizeFinite(gravity, 9.8));
  const launchRad = (safeLaunchDeg * Math.PI) / 180;
  const vx = safeV0 * Math.cos(launchRad);
  const vy = safeV0 * Math.sin(launchRad);
  const flightTime = safeDiv(2 * vy, safeGravity, 0);
  const maxHeight = safeDiv(vy * vy, 2 * safeGravity, 0);
  const rangeDist = vx * flightTime;

  const safeOmega = Math.max(0.1, sanitizeFinite(omega, 2));
  const oscPeriod = safeDiv(2 * Math.PI, safeOmega, 0);
  const oscVmax = Math.abs(amp) * safeOmega;

  const safeWaveFreq = Math.max(0.1, sanitizeFinite(waveFreq, 1.2));
  const safeWavelength = Math.max(20, sanitizeFinite(wavelength, 140));
  const waveSpeed = safeDiv(safeWavelength, 100, 1.4) * safeWaveFreq;
  const wavePeriod = safeDiv(1, safeWaveFreq, 0);

  const drawFrame = useCallback(
    (ctx: CanvasRenderingContext2D, frame: CanvasFrameInfo) => {
      const W = 640;
      const H = 270;
      const scaleX = safeDiv(frame.width, W, 1);
      const scaleY = safeDiv(frame.height, H, 1);

      ctx.save();
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, frame.width, frame.height);
      ctx.scale(scaleX, scaleY);

      if (mode === 'circuit') {
        const speed = clamp(totalI * 0.45, 0.4, 4.5);
        const t = frame.time * 60 * speed;

        ctx.strokeStyle = '#71717a';
        ctx.lineWidth = 3;
        ctx.strokeRect(110, 50, 420, 170);
        if (topology === 'parallel') {
          ctx.beginPath();
          ctx.moveTo(110, 135);
          ctx.lineTo(530, 135);
          ctx.stroke();
        }
        ctx.fillStyle = '#09090b';
        ctx.fillRect(92, 110, 36, 50);
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(95, 125);
        ctx.lineTo(125, 125);
        ctx.stroke();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(100, 145);
        ctx.lineTo(120, 145);
        ctx.stroke();
        ctx.fillStyle = '#fafafa';
        ctx.font = 'bold 12px monospace';
        ctx.fillText(`${safeVoltage}V`, 50, 140);

        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        if (topology === 'series') {
          ctx.fillRect(210, 34, 90, 32);
          ctx.strokeRect(210, 34, 90, 32);
          ctx.fillRect(350, 34, 90, 32);
          ctx.strokeRect(350, 34, 90, 32);
          ctx.fillStyle = '#fff';
          ctx.fillText(`R1=${safeR1}Ω`, 224, 54);
          ctx.fillText(`R2=${safeR2}Ω`, 364, 54);
        } else {
          ctx.fillRect(275, 34, 90, 32);
          ctx.strokeRect(275, 34, 90, 32);
          ctx.fillRect(275, 119, 90, 32);
          ctx.strokeRect(275, 119, 90, 32);
          ctx.fillStyle = '#fff';
          ctx.fillText(`R1=${safeR1}Ω`, 288, 54);
          ctx.fillText(`R2=${safeR2}Ω`, 288, 139);
        }

        ctx.fillStyle = '#facc15';
        for (let k = 0; k < 10; k++) {
          const p = safeMod(t * 2 + k * 42, 420);
          ctx.beginPath();
          ctx.arc(110 + p, 220, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        const safeDenI = Math.max(0.2, totalI);
        for (let k = 0; k < 8; k++) {
          const p1 = safeMod(t * safeDiv(i1, safeDenI, 0.5) * 2.4 + k * 52, 420);
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(530 - p1, 50, 3.5, 0, Math.PI * 2);
          ctx.fill();
          if (topology === 'parallel') {
            const p2 = safeMod(t * safeDiv(i2, safeDenI, 0.5) * 2.4 + k * 52, 420);
            ctx.fillStyle = '#a78bfa';
            ctx.beginPath();
            ctx.arc(530 - p2, 135, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (mode === 'oscillation') {
        const t = frame.time * 1.5;
        const x = amp * Math.cos(safeOmega * t + phase);
        const cx = 135;
        const cy = 135;
        const px = cx + x * 14;
        ctx.strokeStyle = '#71717a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(30, 95);
        ctx.lineTo(30, 175);
        ctx.stroke();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(30, cy);
        const coils = 10;
        for (let i = 1; i <= coils; i++) {
          const sx = 30 + ((px - 30) * i) / coils;
          ctx.lineTo(sx, cy + (i % 2 === 0 ? -12 : 12));
        }
        ctx.lineTo(px, cy);
        ctx.stroke();
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(px - 18, cy - 18, 36, 36);
        ctx.fillStyle = '#fafafa';
        ctx.font = 'bold 11px monospace';
        ctx.fillText('m', px - 5, cy + 4);

        const gx = 260;
        ctx.strokeStyle = '#3f3f46';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(gx, cy);
        ctx.lineTo(W - 20, cy);
        ctx.stroke();
        ctx.beginPath();
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 2;
        for (let i = 0; i < 350; i++) {
          const tt = t - (350 - i) * 0.015;
          const yy = cy - amp * Math.cos(safeOmega * tt + phase) * 14;
          if (i === 0) ctx.moveTo(gx + i, yy);
          else ctx.lineTo(gx + i, yy);
        }
        ctx.stroke();
        ctx.beginPath();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 350; i++) {
          const tt = t - (350 - i) * 0.015;
          const yy = cy + amp * safeOmega * Math.sin(safeOmega * tt + phase) * 5;
          if (i === 0) ctx.moveTo(gx + i, yy);
          else ctx.lineTo(gx + i, yy);
        }
        ctx.stroke();
        ctx.fillStyle = '#22c55e';
        ctx.fillText('x(t)', W - 55, 36);
        ctx.fillStyle = '#f59e0b';
        ctx.fillText('v(t)', W - 55, 52);
        ctx.fillStyle = '#e4e4e7';
        ctx.fillText(`x = ${x.toFixed(2)} cm`, 35, 36);
      } else if (mode === 'optics') {
        const axisY = H / 2;
        const lensX = W / 2;
        ctx.strokeStyle = '#52525b';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(20, axisY);
        ctx.lineTo(W - 20, axisY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(lensX, 32);
        ctx.lineTo(lensX, H - 32);
        ctx.stroke();
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(lensX - safeFocal, axisY, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(lensX + safeFocal, axisY, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 12px monospace';
        ctx.fillText('F', lensX - safeFocal - 4, axisY + 18);
        ctx.fillText("F'", lensX + safeFocal - 4, axisY + 18);
        const objX = lensX - safeObjDist;
        const objH = 56;
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(objX, axisY);
        ctx.lineTo(objX, axisY - objH);
        ctx.stroke();
        ctx.fillStyle = '#22c55e';
        ctx.fillText('AB', objX - 10, axisY - objH - 8);
        if (Number.isFinite(imgDist)) {
          const imgX = clamp(lensX + imgDist, -200, W + 200);
          const imgH = clamp(-objH * magnification, -140, 140);
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(objX, axisY - objH);
          ctx.lineTo(lensX, axisY - objH);
          ctx.lineTo(imgX, axisY + imgH);
          ctx.stroke();
          ctx.strokeStyle = '#f472b6';
          ctx.beginPath();
          ctx.moveTo(objX, axisY - objH);
          ctx.lineTo(lensX, axisY);
          ctx.lineTo(imgX, axisY + imgH);
          ctx.stroke();
          ctx.strokeStyle = imgDist > 0 ? '#ef4444' : '#a78bfa';
          ctx.lineWidth = 3;
          if (imgDist < 0) ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(imgX, axisY);
          ctx.lineTo(imgX, axisY + imgH);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = imgDist > 0 ? '#ef4444' : '#a78bfa';
          ctx.fillText(
            imgDist > 0 ? "A'B' (thật)" : "A'B' (ảo)",
            clamp(imgX - 24, 16, W - 90),
            clamp(axisY + imgH + (imgH > 0 ? 16 : -10), 20, H - 10),
          );
        }
      } else if (mode === 'projectile') {
        const t = frame.time * 1.9;
        const groundY = H - 36;
        const originX = 48;
        const scale = Math.min(
          safeDiv(W - 90, Math.max(25, rangeDist * 1.08), 5),
          safeDiv(groundY - 35, Math.max(12, maxHeight * 1.15), 5),
        );

        ctx.strokeStyle = '#27272a';
        ctx.lineWidth = 1;
        for (let gy = groundY - 40; gy > 20; gy -= 40) {
          ctx.beginPath();
          ctx.moveTo(originX, gy);
          ctx.lineTo(W - 24, gy);
          ctx.stroke();
        }
        ctx.strokeStyle = '#71717a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(24, groundY);
        ctx.lineTo(W - 24, groundY);
        ctx.stroke();

        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        const steps = 80;
        for (let i = 0; i <= steps; i++) {
          const tt = (flightTime * i) / steps;
          const x = vx * tt;
          const y = vy * tt - 0.5 * safeGravity * tt * tt;
          const px = originX + x * scale;
          const py = groundY - y * scale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        const peakX = originX + (rangeDist / 2) * scale;
        const peakY = groundY - maxHeight * scale;
        ctx.strokeStyle = '#f59e0b';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(peakX, groundY);
        ctx.lineTo(peakX, peakY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 11px monospace';
        ctx.fillText(`H = ${maxHeight.toFixed(1)}m`, peakX + 6, Math.max(22, peakY + 6));

        const loopT = flightTime > 0 ? safeMod(t, flightTime + 0.65) : 0;
        const curT = Math.min(loopT, flightTime);
        const curX = originX + vx * curT * scale;
        const curY = groundY - (vy * curT - 0.5 * safeGravity * curT * curT) * scale;

        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(curX, curY, 7, 0, Math.PI * 2);
        ctx.fill();

        const curVy = vy - safeGravity * curT;
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(curX, curY);
        ctx.lineTo(curX + vx * 1.4, curY - curVy * 1.4);
        ctx.stroke();

        ctx.fillStyle = '#e4e4e7';
        ctx.fillText(`t = ${curT.toFixed(2)}s  L = ${rangeDist.toFixed(1)}m`, originX, 24);
      } else {
        const t = frame.time;
        const midY = H / 2;
        const startX = 34;
        const endX = W - 26;

        ctx.strokeStyle = '#3f3f46';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(startX, midY);
        ctx.lineTo(endX, midY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let px = startX; px <= endX; px += 2) {
          const x = px - startX;
          const y = midY - waveAmp * Math.cos(2 * Math.PI * (safeWaveFreq * t - safeDiv(x, safeWavelength, 0)));
          if (px === startX) ctx.moveTo(px, y);
          else ctx.lineTo(px, y);
        }
        ctx.stroke();

        for (let x = 0; x <= endX - startX; x += 28) {
          const px = startX + x;
          const y = midY - waveAmp * Math.cos(2 * Math.PI * (safeWaveFreq * t - safeDiv(x, safeWavelength, 0)));
          ctx.strokeStyle = '#52525b';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px, midY);
          ctx.lineTo(px, y);
          ctx.stroke();
          ctx.fillStyle = x === 0 ? '#f43f5e' : '#facc15';
          ctx.beginPath();
          ctx.arc(px, y, x === 0 ? 5.5 : 3.8, 0, Math.PI * 2);
          ctx.fill();
        }

        const bracketY = 30;
        const x1 = startX + 30;
        const x2 = Math.min(endX - 10, x1 + safeWavelength);
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, bracketY - 6);
        ctx.lineTo(x1, bracketY + 6);
        ctx.moveTo(x1, bracketY);
        ctx.lineTo(x2, bracketY);
        ctx.moveTo(x2, bracketY - 6);
        ctx.lineTo(x2, bracketY + 6);
        ctx.stroke();
        ctx.fillStyle = '#4ade80';
        ctx.font = 'bold 12px monospace';
        ctx.fillText(`λ = ${(safeWavelength / 100).toFixed(2)} m`, (x1 + x2) / 2 - 36, bracketY - 10);
      }

      ctx.restore();
    },
    [
      mode,
      topology,
      safeVoltage,
      safeR1,
      safeR2,
      totalI,
      i1,
      i2,
      amp,
      safeOmega,
      phase,
      safeFocal,
      safeObjDist,
      imgDist,
      magnification,
      safeGravity,
      vx,
      vy,
      flightTime,
      maxHeight,
      rangeDist,
      waveAmp,
      safeWaveFreq,
      safeWavelength,
    ],
  );

  const isAnimatedMode = mode !== 'optics';
  const viewport = useCanvasViewport({
    playing: isAnimatedMode && !paused,
    defaultWidth: 640,
    defaultHeight: 270,
    onFrame: drawFrame,
  });

  useEffect(() => {
    viewport.redraw();
  }, [drawFrame, viewport.redraw]);

  const handleReset = () => {
    setPaused(false);
    if (mode === 'circuit') {
      setTopology('parallel');
      setVoltage(12);
      setR1(6);
      setR2(12);
    } else if (mode === 'oscillation') {
      setAmp(4);
      setOmega(2);
      setPhase(0);
    } else if (mode === 'optics') {
      setLensType('converging');
      setFocal(120);
      setObjDist(210);
    } else if (mode === 'projectile') {
      setV0(22);
      setLaunchDeg(45);
      setGravity(9.8);
    } else {
      setWaveAmp(42);
      setWaveFreq(1.2);
      setWavelength(140);
    }
    viewport.resetClock();
  };

  const presets = useMemo<PhysicsPreset[]>(() => {
    if (mode === 'circuit') {
      return [
        {
          label: 'Mạch song song 12V (6Ω || 12Ω)',
          apply: () => {
            setTopology('parallel');
            setVoltage(12);
            setR1(6);
            setR2(12);
          },
        },
        {
          label: 'Mạch nối tiếp phân áp 24V',
          apply: () => {
            setTopology('series');
            setVoltage(24);
            setR1(8);
            setR2(16);
          },
        },
        {
          label: 'Dòng lớn (R nhỏ song song)',
          apply: () => {
            setTopology('parallel');
            setVoltage(18);
            setR1(3);
            setR2(6);
          },
        },
      ];
    }
    if (mode === 'oscillation') {
      return [
        {
          label: 'Dao động chuẩn (A=4, ω=2)',
          apply: () => {
            setAmp(4);
            setOmega(2);
            setPhase(0);
          },
        },
        {
          label: 'Tần số cao (ω=4.5, φ=π/2)',
          apply: () => {
            setAmp(5);
            setOmega(4.5);
            setPhase(1.6);
          },
        },
      ];
    }
    if (mode === 'optics') {
      return [
        {
          label: 'Vật ngoài 2f (Ảnh thật, nhỏ)',
          apply: () => {
            setLensType('converging');
            setFocal(90);
            setObjDist(240);
          },
        },
        {
          label: 'Kính lúp d < f (Ảnh ảo lớn)',
          apply: () => {
            setLensType('converging');
            setFocal(130);
            setObjDist(75);
          },
        },
        {
          label: 'Thấu kính phân kỳ',
          apply: () => {
            setLensType('diverging');
            setFocal(110);
            setObjDist(180);
          },
        },
      ];
    }
    if (mode === 'projectile') {
      return [
        {
          label: 'Tầm xa cực đại (45°, Trái Đất)',
          apply: () => {
            setV0(24);
            setLaunchDeg(45);
            setGravity(9.8);
          },
        },
        {
          label: 'Ném trên Mặt Trăng (g=1.62)',
          apply: () => {
            setV0(14);
            setLaunchDeg(45);
            setGravity(1.62);
          },
        },
        {
          label: 'Ném góc cao (72°)',
          apply: () => {
            setV0(28);
            setLaunchDeg(72);
            setGravity(9.8);
          },
        },
      ];
    }
    return [
      {
        label: 'Sóng tiêu chuẩn (λ=1.4m, f=1.2Hz)',
        apply: () => {
          setWaveAmp(42);
          setWaveFreq(1.2);
          setWavelength(140);
        },
      },
      {
        label: 'Sóng tần số cao (f=2.8Hz)',
        apply: () => {
          setWaveAmp(52);
          setWaveFreq(2.8);
          setWavelength(100);
        },
      },
    ];
  }, [mode]);

  const activeFormula = useMemo(() => {
    if (mode === 'circuit') {
      return topology === 'series'
        ? '$$R_{\\text{tđ}} = R_1 + R_2, \\quad I = \\frac{U}{R_{\\text{tđ}}}, \\quad P = U \\cdot I$$'
        : '$$R_{\\text{tđ}} = \\frac{R_1 R_2}{R_1 + R_2}, \\quad I = I_1 + I_2 = \\frac{U}{R_1} + \\frac{U}{R_2}$$';
    }
    if (mode === 'oscillation') {
      return '$$x(t) = A\\cos(\\omega t + \\varphi), \\quad T = \\frac{2\\pi}{\\omega}, \\quad v_{\\max} = \\omega A$$';
    }
    if (mode === 'optics') {
      return '$$\\frac{1}{f} = \\frac{1}{d} + \\frac{1}{d\'}, \\quad k = -\\frac{d\'}{d}$$';
    }
    if (mode === 'projectile') {
      return '$$H = \\frac{v_0^2 \\sin^2\\alpha}{2g}, \\quad L = \\frac{v_0^2 \\sin(2\\alpha)}{g}, \\quad T = \\frac{2v_0 \\sin\\alpha}{g}$$';
    }
    return '$$u(x,t) = A\\cos\\!\\left(2\\pi\\left(ft - \\frac{x}{\\lambda}\\right)\\right), \\quad v = \\lambda f, \\quad T = \\frac{1}{f}$$';
  }, [mode, topology]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-surface-muted p-1 text-xs font-medium">
          {(
            [
              ['circuit', 'Mạch điện Ôm'],
              ['oscillation', 'Dao động lò xo'],
              ['optics', 'Thấu kính mỏng'],
              ['projectile', 'Ném xiên'],
              ['wave', 'Sóng cơ'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                mode === id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {isAnimatedMode && (
            <button
              type="button"
              disabled={viewport.effectiveReducedMotion}
              onClick={() => setPaused((p) => !p)}
              className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs disabled:opacity-45"
            >
              {paused || viewport.effectiveReducedMotion ? (
                <Play className="h-3.5 w-3.5" />
              ) : (
                <Pause className="h-3.5 w-3.5" />
              )}
              {paused || viewport.effectiveReducedMotion ? 'Tiếp tục' : 'Tạm dừng'}
            </button>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
            title="Đặt lại tham số & đồng hồ mô phỏng"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Đặt lại
          </button>
        </div>
      </div>

      {/* Presets Strip */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="inline-flex items-center gap-1 font-semibold text-ink-muted">
          <Sparkles className="h-3.5 w-3.5 text-accent-500" /> Kịch bản mẫu:
        </span>
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={p.apply}
            className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-accent-500 hover:bg-surface-muted hover:text-ink"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Responsive DPR-aware Canvas Viewport */}
      <div
        ref={viewport.containerRef}
        className="relative h-[260px] w-full overflow-hidden rounded-xl border border-line bg-zinc-950 sm:h-[300px]"
      >
        <canvas ref={viewport.canvasRef} className="block h-full w-full" />
      </div>

      {/* Mode Parameter Controls */}
      {mode === 'circuit' && (
        <div className="grid gap-3 rounded-xl border border-line bg-surface-muted/60 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <span className="font-medium text-ink">Cách mắc</span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setTopology('series')}
                className={`rounded border px-2 py-1 ${
                  topology === 'series'
                    ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300'
                    : 'border-line bg-surface'
                }`}
              >
                Nối tiếp
              </button>
              <button
                type="button"
                onClick={() => setTopology('parallel')}
                className={`rounded border px-2 py-1 ${
                  topology === 'parallel'
                    ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300'
                    : 'border-line bg-surface'
                }`}
              >
                Song song
              </button>
            </div>
          </div>
          <label>
            U = <strong>{safeVoltage} V</strong>
            <input type="range" min={3} max={24} value={safeVoltage} onChange={(e) => setVoltage(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            R₁ = <strong>{safeR1} Ω</strong>
            <input type="range" min={2} max={30} value={safeR1} onChange={(e) => setR1(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            R₂ = <strong>{safeR2} Ω</strong>
            <input type="range" min={2} max={30} value={safeR2} onChange={(e) => setR2(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <div className="flex flex-wrap gap-4 border-t border-line pt-2.5 font-mono sm:col-span-2 lg:col-span-4">
            <span>R_tđ = <strong>{rEq.toFixed(2)} Ω</strong></span>
            <span>I = <strong>{totalI.toFixed(2)} A</strong></span>
            <span>I₁ = <strong>{i1.toFixed(2)} A</strong></span>
            <span>I₂ = <strong>{i2.toFixed(2)} A</strong></span>
            <span>P = <strong>{power.toFixed(2)} W</strong></span>
          </div>
        </div>
      )}

      {mode === 'oscillation' && (
        <div className="grid gap-3 rounded-xl border border-line bg-surface-muted/60 p-4 text-xs sm:grid-cols-3">
          <label>
            Biên độ A = <strong>{amp} cm</strong>
            <input type="range" min={1} max={6} step={0.5} value={amp} onChange={(e) => setAmp(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Tần số góc ω = <strong>{safeOmega} rad/s</strong>
            <input type="range" min={0.5} max={5} step={0.5} value={safeOmega} onChange={(e) => setOmega(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Pha ban đầu φ = <strong>{phase.toFixed(1)} rad</strong>
            <input type="range" min={-3.1} max={3.1} step={0.1} value={phase} onChange={(e) => setPhase(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <div className="flex flex-wrap gap-4 border-t border-line pt-2 font-mono sm:col-span-3">
            <span>Chu kỳ T = <strong>{oscPeriod.toFixed(2)} s</strong></span>
            <span>Vận tốc cực đại v_max = <strong>{oscVmax.toFixed(2)} cm/s</strong></span>
          </div>
        </div>
      )}

      {mode === 'optics' && (
        <div className="grid gap-3 rounded-xl border border-line bg-surface-muted/60 p-4 text-xs sm:grid-cols-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setLensType('converging')}
              className={`rounded border px-2 py-1 ${
                lensType === 'converging'
                  ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300'
                  : 'border-line bg-surface'
              }`}
            >
              Hội tụ
            </button>
            <button
              type="button"
              onClick={() => setLensType('diverging')}
              className={`rounded border px-2 py-1 ${
                lensType === 'diverging'
                  ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300'
                  : 'border-line bg-surface'
              }`}
            >
              Phân kỳ
            </button>
          </div>
          <label>
            Tiêu cự |f| = <strong>{safeFocal} px</strong>
            <input type="range" min={60} max={180} value={safeFocal} onChange={(e) => setFocal(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Khoảng cách vật d = <strong>{safeObjDist} px</strong>
            <input type="range" min={40} max={280} value={safeObjDist} onChange={(e) => setObjDist(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <p className="border-t border-line pt-2 font-mono sm:col-span-3">
            1/f = 1/d + 1/d&apos; → d&apos; ={' '}
            <strong>{Number.isFinite(imgDist) ? `${imgDist.toFixed(1)} px` : '∞ (tia ló song song)'}</strong> • k ={' '}
            <strong>{Number.isFinite(magnification) ? magnification.toFixed(2) : '∞'}</strong> • Ảnh{' '}
            {Number.isFinite(imgDist) ? (imgDist > 0 ? 'THẬT, ngược chiều' : 'ẢO, cùng chiều') : 'ở vô cực'}
          </p>
        </div>
      )}

      {mode === 'projectile' && (
        <div className="grid gap-3 rounded-xl border border-line bg-surface-muted/60 p-4 text-xs sm:grid-cols-3">
          <label>
            Vận tốc ban đầu v₀ = <strong>{safeV0} m/s</strong>
            <input type="range" min={8} max={40} step={1} value={safeV0} onChange={(e) => setV0(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Góc ném α = <strong>{safeLaunchDeg}°</strong>
            <input type="range" min={15} max={85} step={1} value={safeLaunchDeg} onChange={(e) => setLaunchDeg(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Gia tốc trọng trường g = <strong>{safeGravity} m/s²</strong>
            <select
              value={safeGravity}
              onChange={(e) => setGravity(Number(e.target.value))}
              className="input mt-1 py-1 text-xs"
            >
              <option value={9.8}>Trái Đất (9.8 m/s²)</option>
              <option value={10}>Chuẩn làm tròn (10 m/s²)</option>
              <option value={1.62}>Mặt Trăng (1.62 m/s²)</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-4 border-t border-line pt-2 font-mono sm:col-span-3">
            <span>Tầm xa L = <strong>{rangeDist.toFixed(2)} m</strong></span>
            <span>Độ cao cực đại H = <strong>{maxHeight.toFixed(2)} m</strong></span>
            <span>Thời gian bay T = <strong>{flightTime.toFixed(2)} s</strong></span>
          </div>
        </div>
      )}

      {mode === 'wave' && (
        <div className="grid gap-3 rounded-xl border border-line bg-surface-muted/60 p-4 text-xs sm:grid-cols-3">
          <label>
            Biên độ sóng A = <strong>{waveAmp} px</strong>
            <input type="range" min={14} max={75} step={1} value={waveAmp} onChange={(e) => setWaveAmp(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Tần số f = <strong>{safeWaveFreq.toFixed(1)} Hz</strong>
            <input type="range" min={0.4} max={3.5} step={0.1} value={safeWaveFreq} onChange={(e) => setWaveFreq(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Bước sóng λ = <strong>{(safeWavelength / 100).toFixed(2)} m</strong>
            <input type="range" min={60} max={260} step={5} value={safeWavelength} onChange={(e) => setWavelength(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <div className="flex flex-wrap gap-4 border-t border-line pt-2 font-mono sm:col-span-3">
            <span>Tốc độ truyền sóng v = λ·f = <strong>{waveSpeed.toFixed(2)} m/s</strong></span>
            <span>Chu kỳ T = 1/f = <strong>{wavePeriod.toFixed(2)} s</strong></span>
          </div>
        </div>
      )}

      {/* Formula & Live Readout Panel */}
      <div className="rounded-xl border border-line bg-surface p-3.5 text-xs">
        <p className="mb-1.5 font-semibold text-ink-muted">Công thức vật lí trực tiếp</p>
        <div className="overflow-x-auto text-sm text-ink">
          <MathText text={activeFormula} />
        </div>
      </div>

      {/* Quick Verification Quiz */}
      <LabQuickQuizCard
        labId="legacy-physics"
        subject="vat_li"
        title="Kiểm tra nhanh Phòng thí nghiệm Vật lí (+30 MLC · +40 EXP)"
        questions={PHYSICS_QUIZ}
      />
    </div>
  );
}
