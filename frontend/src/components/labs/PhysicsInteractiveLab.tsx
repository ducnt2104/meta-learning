import { useEffect, useRef, useState } from 'react';

type SimMode = 'circuit' | 'oscillation' | 'optics';

export default function PhysicsInteractiveLab() {
  const [mode, setMode] = useState<SimMode>('circuit');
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
        // Outer loop
        ctx.strokeRect(110, 50, 420, 170);
        if (topology === 'parallel') {
          ctx.beginPath(); ctx.moveTo(110, 135); ctx.lineTo(530, 135); ctx.stroke();
        }
        // Battery on left
        ctx.fillStyle = '#09090b'; ctx.fillRect(92, 110, 36, 50);
        ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(95, 125); ctx.lineTo(125, 125); ctx.stroke();
        ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(100, 145); ctx.lineTo(120, 145); ctx.stroke();
        ctx.fillStyle = '#fafafa'; ctx.font = 'bold 12px monospace';
        ctx.fillText(`${voltage}V`, 50, 140);

        // Resistor R1
        ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2;
        if (topology === 'series') {
          ctx.fillRect(210, 34, 90, 32); ctx.strokeRect(210, 34, 90, 32);
          ctx.fillRect(350, 34, 90, 32); ctx.strokeRect(350, 34, 90, 32);
          ctx.fillStyle = '#fff';
          ctx.fillText(`R1=${r1}Ω`, 228, 54); ctx.fillText(`R2=${r2}Ω`, 368, 54);
        } else {
          ctx.fillRect(275, 34, 90, 32); ctx.strokeRect(275, 34, 90, 32);
          ctx.fillRect(275, 119, 90, 32); ctx.strokeRect(275, 119, 90, 32);
          ctx.fillStyle = '#fff';
          ctx.fillText(`R1=${r1}Ω`, 292, 54); ctx.fillText(`R2=${r2}Ω`, 292, 139);
        }

        // Animated current charges
        const speed = Math.min(4.5, Math.max(0.4, totalI * 0.45));
        t += speed;
        ctx.fillStyle = '#facc15';
        for (let k = 0; k < 10; k++) {
          const p = ((t * 2 + k * 42) % 420);
          ctx.beginPath(); ctx.arc(110 + p, 220, 4, 0, Math.PI * 2); ctx.fill();
        }
        for (let k = 0; k < 8; k++) {
          const p1 = ((t * (i1 / Math.max(0.2, totalI)) * 2.4 + k * 52) % 420);
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath(); ctx.arc(530 - p1, 50, 3.5, 0, Math.PI * 2); ctx.fill();
          if (topology === 'parallel') {
            const p2 = ((t * (i2 / Math.max(0.2, totalI)) * 2.4 + k * 52) % 420);
            ctx.fillStyle = '#a78bfa';
            ctx.beginPath(); ctx.arc(530 - p2, 135, 3.5, 0, Math.PI * 2); ctx.fill();
          }
        }
      } else if (mode === 'oscillation') {
        t += 0.025;
        const x = amp * Math.cos(omega * t + phase);
        const cx = 135;
        const cy = 120;
        const px = cx + x * 14;
        // Wall + Spring
        ctx.strokeStyle = '#71717a'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(30, 80); ctx.lineTo(30, 160); ctx.stroke();
        ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(30, cy);
        const coils = 10;
        for (let i = 1; i <= coils; i++) {
          const sx = 30 + ((px - 30) * i) / coils;
          ctx.lineTo(sx, cy + (i % 2 === 0 ? -12 : 12));
        }
        ctx.lineTo(px, cy); ctx.stroke();
        // Mass block
        ctx.fillStyle = '#2563eb'; ctx.fillRect(px - 18, cy - 18, 36, 36);
        ctx.fillStyle = '#fafafa'; ctx.font = 'bold 11px monospace';
        ctx.fillText('m', px - 5, cy + 4);

        // Live x-t, v-t waveforms
        const gx = 260;
        ctx.strokeStyle = '#3f3f46'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(gx, cy); ctx.lineTo(W - 20, cy); ctx.stroke();
        ctx.beginPath(); ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2;
        for (let i = 0; i < 340; i++) {
          const tt = t - (340 - i) * 0.015;
          const yy = cy - amp * Math.cos(omega * tt + phase) * 14;
          if (i === 0) ctx.moveTo(gx + i, yy); else ctx.lineTo(gx + i, yy);
        }
        ctx.stroke();
        ctx.beginPath(); ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 1.6;
        for (let i = 0; i < 340; i++) {
          const tt = t - (340 - i) * 0.015;
          const yy = cy + amp * omega * Math.sin(omega * tt + phase) * 5;
          if (i === 0) ctx.moveTo(gx + i, yy); else ctx.lineTo(gx + i, yy);
        }
        ctx.stroke();
        ctx.fillStyle = '#22c55e'; ctx.fillText('x(t)', W - 55, 36);
        ctx.fillStyle = '#f59e0b'; ctx.fillText('v(t)', W - 55, 52);
        ctx.fillStyle = '#e4e4e7'; ctx.fillText(`x = ${x.toFixed(2)} cm`, 35, 36);
      } else {
        const axisY = H / 2;
        const lensX = W / 2;
        // Optical axis
        ctx.strokeStyle = '#52525b'; ctx.setLineDash([5, 5]); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(20, axisY); ctx.lineTo(W - 20, axisY); ctx.stroke();
        ctx.setLineDash([]);
        // Lens
        ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(lensX, 32); ctx.lineTo(lensX, H - 32); ctx.stroke();
        // Focus marks
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath(); ctx.arc(lensX - focal, axisY, 4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(lensX + focal, axisY, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillText('F', lensX - focal - 4, axisY + 18); ctx.fillText("F'", lensX + focal - 4, axisY + 18);
        // Object AB
        const objX = lensX - objDist;
        const objH = 56;
        ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(objX, axisY); ctx.lineTo(objX, axisY - objH); ctx.stroke();
        ctx.fillStyle = '#22c55e'; ctx.fillText('AB', objX - 10, axisY - objH - 8);
        // Rays & Image
        if (Number.isFinite(imgDist)) {
          const imgX = lensX + imgDist;
          const imgH = -objH * magnification;
          ctx.strokeStyle = '#facc15'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(objX, axisY - objH); ctx.lineTo(lensX, axisY - objH); ctx.lineTo(imgX, axisY + imgH); ctx.stroke();
          ctx.strokeStyle = '#f472b6';
          ctx.beginPath(); ctx.moveTo(objX, axisY - objH); ctx.lineTo(lensX, axisY); ctx.lineTo(imgX, axisY + imgH); ctx.stroke();
          ctx.strokeStyle = imgDist > 0 ? '#ef4444' : '#a78bfa'; ctx.lineWidth = 3;
          if (imgDist < 0) ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(imgX, axisY); ctx.lineTo(imgX, axisY + imgH); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = imgDist > 0 ? '#ef4444' : '#a78bfa';
          ctx.fillText(imgDist > 0 ? "A'B' (thật)" : "A'B' (ảo)", imgX - 24, axisY + imgH + (imgH > 0 ? 16 : -10));
        }
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [mode, topology, voltage, r1, r2, totalI, i1, i2, amp, omega, phase, lensType, focal, objDist, imgDist, magnification]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 rounded-xl bg-zinc-100 p-1 text-xs font-medium dark:bg-zinc-800 w-fit">
        {([['circuit', 'Mạch điện & Định luật Ôm'], ['oscillation', 'Dao động điều hòa'], ['optics', 'Thấu kính mỏng']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setMode(id)} className={`rounded-lg px-3 py-1.5 ${mode === id ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-500'}`}>{label}</button>
        ))}
      </div>

      <canvas ref={canvasRef} width={640} height={270} className="w-full rounded-xl border border-zinc-800 bg-zinc-950" />

      {mode === 'circuit' && (
        <div className="grid gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="space-y-1">
            <span className="font-medium">Cách mắc</span>
            <div className="flex gap-1">
              <button type="button" onClick={() => setTopology('series')} className={`rounded border px-2 py-1 ${topology === 'series' ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300' : 'border-zinc-300 dark:border-zinc-700'}`}>Nối tiếp</button>
              <button type="button" onClick={() => setTopology('parallel')} className={`rounded border px-2 py-1 ${topology === 'parallel' ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300' : 'border-zinc-300 dark:border-zinc-700'}`}>Song song</button>
            </div>
          </div>
          <label>U = <strong>{voltage} V</strong><input type="range" min={3} max={24} value={voltage} onChange={(e) => setVoltage(Number(e.target.value))} className="mt-1 w-full accent-accent-600" /></label>
          <label>R₁ = <strong>{r1} Ω</strong><input type="range" min={2} max={30} value={r1} onChange={(e) => setR1(Number(e.target.value))} className="mt-1 w-full accent-accent-600" /></label>
          <label>R₂ = <strong>{r2} Ω</strong><input type="range" min={2} max={30} value={r2} onChange={(e) => setR2(Number(e.target.value))} className="mt-1 w-full accent-accent-600" /></label>
          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap gap-4 border-t border-zinc-200 pt-2.5 font-mono dark:border-zinc-800">
            <span>R_tđ = <strong>{rEq.toFixed(2)} Ω</strong></span>
            <span>I = <strong>{totalI.toFixed(2)} A</strong></span>
            <span>I₁ = <strong>{i1.toFixed(2)} A</strong></span>
            <span>I₂ = <strong>{i2.toFixed(2)} A</strong></span>
            <span>P = <strong>{power.toFixed(2)} W</strong></span>
          </div>
        </div>
      )}

      {mode === 'oscillation' && (
        <div className="grid gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs sm:grid-cols-3 dark:border-zinc-800 dark:bg-zinc-900">
          <label>Biên độ A = <strong>{amp} cm</strong><input type="range" min={1} max={6} step={0.5} value={amp} onChange={(e) => setAmp(Number(e.target.value))} className="mt-1 w-full accent-accent-600" /></label>
          <label>Tần số góc ω = <strong>{omega} rad/s</strong><input type="range" min={0.5} max={5} step={0.5} value={omega} onChange={(e) => setOmega(Number(e.target.value))} className="mt-1 w-full accent-accent-600" /></label>
          <label>Pha ban đầu φ = <strong>{phase.toFixed(1)} rad</strong><input type="range" min={-3.1} max={3.1} step={0.1} value={phase} onChange={(e) => setPhase(Number(e.target.value))} className="mt-1 w-full accent-accent-600" /></label>
        </div>
      )}

      {mode === 'optics' && (
        <div className="grid gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs sm:grid-cols-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex gap-1 items-center">
            <button type="button" onClick={() => setLensType('converging')} className={`rounded border px-2 py-1 ${lensType === 'converging' ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300' : 'border-zinc-300 dark:border-zinc-700'}`}>Hội tụ</button>
            <button type="button" onClick={() => setLensType('diverging')} className={`rounded border px-2 py-1 ${lensType === 'diverging' ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300' : 'border-zinc-300 dark:border-zinc-700'}`}>Phân kỳ</button>
          </div>
          <label>Tiêu cự |f| = <strong>{focal} px</strong><input type="range" min={60} max={180} value={focal} onChange={(e) => setFocal(Number(e.target.value))} className="mt-1 w-full accent-accent-600" /></label>
          <label>Khoảng cách vật d = <strong>{objDist} px</strong><input type="range" min={40} max={280} value={objDist} onChange={(e) => setObjDist(Number(e.target.value))} className="mt-1 w-full accent-accent-600" /></label>
          <p className="sm:col-span-3 font-mono border-t border-zinc-200 pt-2 dark:border-zinc-800">
            1/f = 1/d + 1/d&apos; → d&apos; = <strong>{Number.isFinite(imgDist) ? `${imgDist.toFixed(1)} px` : '∞ (tia ló song song)'}</strong> • k = <strong>{Number.isFinite(magnification) ? magnification.toFixed(2) : '∞'}</strong> • Ảnh {Number.isFinite(imgDist) ? (imgDist > 0 ? 'THẬT, ngược chiều' : 'ẢO, cùng chiều') : 'ở vô cực'}
          </p>
        </div>
      )}
    </div>
  );
}
