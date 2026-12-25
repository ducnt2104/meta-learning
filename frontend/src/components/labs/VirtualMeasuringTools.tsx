import React, { useEffect, useRef, useState } from 'react';
import { Compass, Gauge, Pause, Play, RotateCcw, Ruler, Timer, X } from 'lucide-react';

export type MeasuringToolId = 'ruler' | 'protractor' | 'stopwatch' | 'meter';

interface LiveReadoutRef {
  label: string;
  formatted: string;
  unit: string;
}

export interface VirtualMeasuringToolsProps {
  activeTools: Set<MeasuringToolId>;
  onCloseTool: (tool: MeasuringToolId) => void;
  liveReadouts: LiveReadoutRef[];
  subjectLabel: string;
}

function useDraggableOffset(initialX: number, initialY: number) {
  const [pos, setPos] = useState({ x: initialX, y: initialY });
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    ox: initialX,
    oy: initialY,
  });

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      sx: e.clientX,
      sy: e.clientY,
      ox: pos.x,
      oy: pos.y,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current.active) return;
    e.stopPropagation();
    setPos({
      x: Math.max(-20, Math.min(460, dragRef.current.ox + (e.clientX - dragRef.current.sx))),
      y: Math.max(0, Math.min(300, dragRef.current.oy + (e.clientY - dragRef.current.sy))),
    });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  return { pos, onPointerDown, onPointerMove, onPointerUp };
}

const VirtualRulerWidget: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const drag = useDraggableOffset(18, 22);
  const [angle, setAngle] = useState(0);

  return (
    <div
      style={{ transform: `translate3d(${drag.pos.x}px, ${drag.pos.y}px, 0) rotate(${angle}deg)` }}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      className="pointer-events-auto absolute left-0 top-0 z-20 w-[264px] cursor-grab select-none rounded-lg border border-amber-500/70 bg-amber-100/90 text-amber-950 shadow-lg backdrop-blur-sm active:cursor-grabbing dark:bg-amber-950/90 dark:text-amber-100"
    >
      <div className="flex items-center justify-between border-b border-amber-500/40 px-2 py-1 text-[10px] font-bold">
        <span className="inline-flex items-center gap-1">
          <Ruler className="h-3 w-3" /> Thước đo (cm ảo)
        </span>
        <div className="flex items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setAngle((a) => (a + 15) % 360)}
            className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] hover:bg-amber-500/35"
            title="Xoay thước +15°"
          >
            {angle}°
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-0.5 hover:bg-amber-500/25"
            aria-label="Đóng thước đo"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>
      <div className="relative h-9 px-2 pt-1">
        <div className="flex items-start justify-between">
          {Array.from({ length: 11 }).map((_, idx) => (
            <div key={idx} className="flex flex-col items-center">
              <div className={`w-px bg-current ${idx % 2 === 0 ? 'h-3.5' : 'h-2.5 opacity-70'}`} />
              <span className="mt-0.5 font-mono text-[9px] font-bold">{idx}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const VirtualProtractorWidget: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const drag = useDraggableOffset(180, 32);
  const [measureDeg, setMeasureDeg] = useState(45);

  const rad = (measureDeg * Math.PI) / 180;
  const cx = 100;
  const cy = 96;
  const r = 82;
  const x2 = cx + r * Math.cos(rad);
  const y2 = cy - r * Math.sin(rad);

  return (
    <div
      style={{ transform: `translate3d(${drag.pos.x}px, ${drag.pos.y}px, 0)` }}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      className="pointer-events-auto absolute left-0 top-0 z-20 w-[212px] cursor-grab select-none rounded-2xl border border-sky-500/60 bg-sky-50/85 p-2 text-sky-950 shadow-lg backdrop-blur-sm active:cursor-grabbing dark:bg-sky-950/85 dark:text-sky-100"
    >
      <div className="mb-1 flex items-center justify-between text-[10px] font-bold">
        <span className="inline-flex items-center gap-1">
          <Compass className="h-3 w-3" /> Thước đo góc: {measureDeg}°
        </span>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          className="rounded p-0.5 hover:bg-sky-500/20"
          aria-label="Đóng thước đo góc"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
      <svg viewBox="0 0 200 108" className="h-[100px] w-full">
        <path
          d="M 18 96 A 82 82 0 0 1 182 96 Z"
          fill="currentColor"
          fillOpacity={0.08}
          stroke="currentColor"
          strokeWidth="1.5"
        />
        {[0, 30, 45, 60, 90, 120, 135, 150, 180].map((deg) => {
          const a = (deg * Math.PI) / 180;
          const xOut = cx + r * Math.cos(a);
          const yOut = cy - r * Math.sin(a);
          const xIn = cx + (r - 8) * Math.cos(a);
          const yIn = cy - (r - 8) * Math.sin(a);
          return (
            <line
              key={deg}
              x1={xIn}
              y1={yIn}
              x2={xOut}
              y2={yOut}
              stroke="currentColor"
              strokeWidth={deg % 45 === 0 ? 1.5 : 0.9}
              opacity={0.75}
            />
          );
        })}
        <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="#f97316" strokeWidth="2.4" />
        <circle cx={cx} cy={cy} r="3.5" fill="#f97316" />
      </svg>
      <input
        type="range"
        min={0}
        max={180}
        step={1}
        value={measureDeg}
        onPointerDown={(e) => e.stopPropagation()}
        onChange={(e) => setMeasureDeg(Number(e.target.value))}
        className="w-full accent-orange-500"
        aria-label="Chỉnh góc đo"
      />
    </div>
  );
};

const VirtualStopwatchWidget: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const drag = useDraggableOffset(20, 150);
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const lastRef = useRef<number | null>(null);

  useEffect(() => {
    if (!running) {
      lastRef.current = null;
      return;
    }
    let raf = 0;
    const step = (ts: number) => {
      if (lastRef.current !== null) {
        setElapsedMs((e) => e + Math.min(100, ts - lastRef.current!));
      }
      lastRef.current = ts;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  const secs = (elapsedMs / 1000).toFixed(2);

  return (
    <div
      style={{ transform: `translate3d(${drag.pos.x}px, ${drag.pos.y}px, 0)` }}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      className="pointer-events-auto absolute left-0 top-0 z-20 w-[200px] cursor-grab select-none rounded-xl border border-emerald-500/60 bg-slate-900/90 p-2.5 text-emerald-100 shadow-xl backdrop-blur-sm active:cursor-grabbing"
    >
      <div className="flex items-center justify-between text-[10px] font-bold text-emerald-300">
        <span className="inline-flex items-center gap-1">
          <Timer className="h-3 w-3" /> Đồng hồ bấm giờ
        </span>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          className="rounded p-0.5 hover:bg-emerald-500/20"
          aria-label="Đóng đồng hồ bấm giờ"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
      <p className="my-1.5 text-center font-mono text-xl font-extrabold tabular-nums text-white">
        {secs} <span className="text-xs font-medium text-emerald-400">s</span>
      </p>
      <div className="flex items-center justify-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500"
        >
          {running ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {running ? 'Dừng' : 'Bấm'}
        </button>
        <button
          type="button"
          onClick={() => setLaps((prev) => [elapsedMs, ...prev].slice(0, 3))}
          className="rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-slate-700"
        >
          Ghi
        </button>
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            setElapsedMs(0);
            setLaps([]);
          }}
          className="rounded-lg bg-slate-800 p-1 text-slate-200 hover:bg-slate-700"
          aria-label="Đặt lại đồng hồ"
        >
          <RotateCcw className="h-3 w-3" />
        </button>
      </div>
      {laps.length > 0 && (
        <div className="mt-1.5 space-y-0.5 border-t border-emerald-500/25 pt-1 font-mono text-[10px] text-emerald-300/90">
          {laps.map((l, idx) => (
            <div key={idx} className="flex justify-between">
              <span>Mốc #{laps.length - idx}</span>
              <span>{(l / 1000).toFixed(2)}s</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const VirtualSensorMeterWidget: React.FC<{
  readouts: LiveReadoutRef[];
  subjectLabel: string;
  onClose: () => void;
}> = ({ readouts, subjectLabel, onClose }) => {
  const drag = useDraggableOffset(240, 150);
  return (
    <div
      style={{ transform: `translate3d(${drag.pos.x}px, ${drag.pos.y}px, 0)` }}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      className="pointer-events-auto absolute left-0 top-0 z-20 w-[224px] cursor-grab select-none rounded-xl border border-indigo-500/60 bg-slate-900/92 p-2.5 text-slate-100 shadow-xl backdrop-blur-sm active:cursor-grabbing"
    >
      <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold text-indigo-300">
        <span className="inline-flex items-center gap-1">
          <Gauge className="h-3 w-3" /> Đồng hồ đo ({subjectLabel})
        </span>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          className="rounded p-0.5 hover:bg-indigo-500/20"
          aria-label="Đóng đồng hồ đo"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
      <div className="space-y-1">
        {readouts.slice(0, 4).map((r) => (
          <div
            key={r.label}
            className="flex items-center justify-between gap-2 rounded-md bg-slate-800/80 px-2 py-1 text-[11px]"
          >
            <span className="truncate text-slate-300">{r.label}</span>
            <span className="shrink-0 font-mono font-bold text-amber-300">
              {r.formatted}
              {r.unit ? ` ${r.unit}` : ''}
            </span>
          </div>
        ))}
        {readouts.length === 0 && (
          <p className="text-[11px] text-slate-400">Chưa có đại lượng đo trực tiếp.</p>
        )}
      </div>
    </div>
  );
};

export const VirtualMeasuringTools: React.FC<VirtualMeasuringToolsProps> = ({
  activeTools,
  onCloseTool,
  liveReadouts,
  subjectLabel,
}) => {
  if (activeTools.size === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {activeTools.has('ruler') && <VirtualRulerWidget onClose={() => onCloseTool('ruler')} />}
      {activeTools.has('protractor') && (
        <VirtualProtractorWidget onClose={() => onCloseTool('protractor')} />
      )}
      {activeTools.has('stopwatch') && (
        <VirtualStopwatchWidget onClose={() => onCloseTool('stopwatch')} />
      )}
      {activeTools.has('meter') && (
        <VirtualSensorMeterWidget
          readouts={liveReadouts}
          subjectLabel={subjectLabel}
          onClose={() => onCloseTool('meter')}
        />
      )}
    </div>
  );
};
