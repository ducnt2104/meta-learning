import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

type SimMode = 'circuit' | 'oscillation' | 'optics' | 'projectile' | 'wave';

export default function PhysicsInteractiveLab() {
  const [mode, setMode] = useState<SimMode>('circuit');
  const [paused, setPaused] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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

  // Real physical calculations
  const rEq = topology === 'series' ? r1 + r2 : (r1 * r2) / (r1 + r2);
  const totalI = voltage / rEq;
  const i1 = topology === 'series' ? totalI : voltage / r1;
  const i2 = topology === 'series' ? totalI : voltage / r2;
  const power = voltage * totalI;

  const effF = lensType === 'converging' ? focal : -focal;
  const denom = objDist - effF;
  const imgDist = Math.abs(denom) < 2 ? Infinity : (objDist * effF) / denom;
  const magnification = Number.isFinite(imgDist) ? -imgDist / objDist : Infinity;

  const launchRad = (launchDeg * Math.PI) / 180;
  const vx = v0 * Math.cos(launchRad);
  const vy = v0 * Math.sin(launchRad);
  const flightTime = (2 * vy) / gravity;
  const maxHeight = (vy * vy) / (2 * gravity);
  const rangeDist = vx * flightTime;

  const waveSpeed = (wavelength / 100) * waveFreq; // m/s assuming 100px = 1m
  const wavePeriod = 1 / waveFreq;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let t = 0;
    const draw = () => {
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, W, H);

      if (mode === 'circuit') {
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
        ctx.fillText(`${voltage}V`, 50, 140);

        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        if (topology === 'series') {
          ctx.fillRect(210, 34, 90, 32);
          ctx.strokeRect(210, 34, 90, 32);
          ctx.fillRect(350, 34, 90, 32);
          ctx.strokeRect(350, 34, 90, 32);
          ctx.fillStyle = '#fff';
          ctx.fillText(`R1=${r1}Ω`, 228, 54);
          ctx.fillText(`R2=${r2}Ω`, 368, 54);
        } else {
          ctx.fillRect(275, 34, 90, 32);
          ctx.strokeRect(275, 34, 90, 32);
          ctx.fillRect(275, 119, 90, 32);
          ctx.strokeRect(275, 119, 90, 32);
          ctx.fillStyle = '#fff';
          ctx.fillText(`R1=${r1}Ω`, 292, 54);
          ctx.fillText(`R2=${r2}Ω`, 292, 139);
        }

        const speed = Math.min(4.5, Math.max(0.4, totalI * 0.45));
        if (!paused) t += speed;
        ctx.fillStyle = '#facc15';
        for (let k = 0; k < 10; k++) {
          const p = (t * 2 + k * 42) % 420;
          ctx.beginPath();
          ctx.arc(110 + p, 220, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let k = 0; k < 8; k++) {
          const p1 = (t * (i1 / Math.max(0.2, totalI)) * 2.4 + k * 52) % 420;
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(530 - p1, 50, 3.5, 0, Math.PI * 2);
          ctx.fill();
          if (topology === 'parallel') {
            const p2 = (t * (i2 / Math.max(0.2, totalI)) * 2.4 + k * 52) % 420;
            ctx.fillStyle = '#a78bfa';
            ctx.beginPath();
            ctx.arc(530 - p2, 135, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (mode === 'oscillation') {
        if (!paused) t += 0.025;
        const x = amp * Math.cos(omega * t + phase);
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
          const yy = cy - amp * Math.cos(omega * tt + phase) * 14;
          if (i === 0) ctx.moveTo(gx + i, yy);
          else ctx.lineTo(gx + i, yy);
        }
        ctx.stroke();
        ctx.beginPath();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 350; i++) {
          const tt = t - (350 - i) * 0.015;
          const yy = cy + amp * omega * Math.sin(omega * tt + phase) * 5;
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
        ctx.arc(lensX - focal, axisY, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(lensX + focal, axisY, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 12px monospace';
        ctx.fillText('F', lensX - focal - 4, axisY + 18);
        ctx.fillText("F'", lensX + focal - 4, axisY + 18);
        const objX = lensX - objDist;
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
          const imgX = lensX + imgDist;
          const imgH = -objH * magnification;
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
          ctx.fillText(imgDist > 0 ? "A'B' (thật)" : "A'B' (ảo)", imgX - 24, axisY + imgH + (imgH > 0 ? 16 : -10));
        }
      } else if (mode === 'projectile') {
        if (!paused) t += 0.032;
        const groundY = H - 36;
        const originX = 48;
        const scale = Math.min((W - 90) / Math.max(25, rangeDist * 1.08), (groundY - 35) / Math.max(12, maxHeight * 1.15));

        // Grid & ground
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

        // Parabolic path
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        const steps = 80;
        for (let i = 0; i <= steps; i++) {
          const tt = (flightTime * i) / steps;
          const x = vx * tt;
          const y = vy * tt - 0.5 * gravity * tt * tt;
          const px = originX + x * scale;
          const py = groundY - y * scale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Peak marker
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

        // Animated projectile ball
        const loopT = flightTime > 0 ? t % (flightTime + 0.65) : 0;
        const curT = Math.min(loopT, flightTime);
        const curX = originX + vx * curT * scale;
        const curY = groundY - (vy * curT - 0.5 * gravity * curT * curT) * scale;

        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(curX, curY, 7, 0, Math.PI * 2);
        ctx.fill();

        // Instantaneous velocity vector
        const curVy = vy - gravity * curT;
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(curX, curY);
        ctx.lineTo(curX + vx * 1.4, curY - curVy * 1.4);
        ctx.stroke();

        ctx.fillStyle = '#e4e4e7';
        ctx.fillText(`t = ${curT.toFixed(2)}s  L = ${rangeDist.toFixed(1)}m`, originX, 24);
      } else {
        // Mechanical Wave (Sóng cơ)
        if (!paused) t += 0.016;
        const midY = H / 2;
        const startX = 34;
        const endX = W - 26;

        // Equilibrium line
        ctx.strokeStyle = '#3f3f46';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(startX, midY);
        ctx.lineTo(endX, midY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Wave curve u(x,t) = A * cos(2*pi*(f*t - x/lambda))
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let px = startX; px <= endX; px += 2) {
          const x = px - startX;
          const y = midY - waveAmp * Math.cos(2 * Math.PI * (waveFreq * t - x / wavelength));
          if (px === startX) ctx.moveTo(px, y);
          else ctx.lineTo(px, y);
        }
        ctx.stroke();

        // Vibrating medium particles along x
        for (let x = 0; x <= endX - startX; x += 28) {
          const px = startX + x;
          const y = midY - waveAmp * Math.cos(2 * Math.PI * (waveFreq * t - x / wavelength));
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

        // Wavelength λ bracket at top
        const bracketY = 30;
        const x1 = startX + 30;
        const x2 = Math.min(endX - 10, x1 + wavelength);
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
        ctx.fillText(`λ = ${(wavelength / 100).toFixed(2)} m`, (x1 + x2) / 2 - 36, bracketY - 10);
      }

      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [
    mode,
    paused,
    topology,
    voltage,
    r1,
    r2,
    totalI,
    i1,
    i2,
    amp,
    omega,
    phase,
    lensType,
    focal,
    objDist,
    imgDist,
    magnification,
    v0,
    launchDeg,
    gravity,
    vx,
    vy,
    flightTime,
    maxHeight,
    rangeDist,
    waveAmp,
    waveFreq,
    wavelength,
  ]);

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

        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
        >
          {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          {paused ? 'Tiếp tục' : 'Tạm dừng'}
        </button>
      </div>

      <canvas ref={canvasRef} width={640} height={270} className="w-full rounded-xl border border-line bg-zinc-950" />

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
            U = <strong>{voltage} V</strong>
            <input type="range" min={3} max={24} value={voltage} onChange={(e) => setVoltage(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            R₁ = <strong>{r1} Ω</strong>
            <input type="range" min={2} max={30} value={r1} onChange={(e) => setR1(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            R₂ = <strong>{r2} Ω</strong>
            <input type="range" min={2} max={30} value={r2} onChange={(e) => setR2(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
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
            Tần số góc ω = <strong>{omega} rad/s</strong>
            <input type="range" min={0.5} max={5} step={0.5} value={omega} onChange={(e) => setOmega(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Pha ban đầu φ = <strong>{phase.toFixed(1)} rad</strong>
            <input type="range" min={-3.1} max={3.1} step={0.1} value={phase} onChange={(e) => setPhase(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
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
            Tiêu cự |f| = <strong>{focal} px</strong>
            <input type="range" min={60} max={180} value={focal} onChange={(e) => setFocal(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Khoảng cách vật d = <strong>{objDist} px</strong>
            <input type="range" min={40} max={280} value={objDist} onChange={(e) => setObjDist(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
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
            Vận tốc ban đầu v₀ = <strong>{v0} m/s</strong>
            <input type="range" min={8} max={40} step={1} value={v0} onChange={(e) => setV0(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Góc ném α = <strong>{launchDeg}°</strong>
            <input type="range" min={15} max={85} step={1} value={launchDeg} onChange={(e) => setLaunchDeg(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Gia tốc trọng trường g = <strong>{gravity} m/s²</strong>
            <select
              value={gravity}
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
            Tần số f = <strong>{waveFreq.toFixed(1)} Hz</strong>
            <input type="range" min={0.4} max={3.5} step={0.1} value={waveFreq} onChange={(e) => setWaveFreq(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <label>
            Bước sóng λ = <strong>{(wavelength / 100).toFixed(2)} m</strong>
            <input type="range" min={60} max={260} step={5} value={wavelength} onChange={(e) => setWavelength(Number(e.target.value))} className="mt-1 w-full accent-accent-600" />
          </label>
          <div className="flex flex-wrap gap-4 border-t border-line pt-2 font-mono sm:col-span-3">
            <span>Tốc độ truyền sóng v = λ·f = <strong>{waveSpeed.toFixed(2)} m/s</strong></span>
            <span>Chu kỳ T = 1/f = <strong>{wavePeriod.toFixed(2)} s</strong></span>
          </div>
        </div>
      )}
    </div>
  );
}
