import { useEffect, useRef, useState } from 'react';
import { Eraser, Grid, PenTool, Trash2, Undo2, X } from 'lucide-react';

interface ScratchpadCanvasProps {
  open: boolean;
  onClose: () => void;
}

const COLORS = ['#0f172a', '#dc2626', '#2563eb', '#059669', '#d97706'];

/**
 * Lightweight 60FPS HTML5 Canvas scratchpad drawer right beside the exam room.
 * Zero heavy dependencies; pointer events support mouse, stylus, and touch.
 */
export function ScratchpadCanvas({ open, onClose }: ScratchpadCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const historyRef = useRef<ImageData[]>([]);
  const [color, setColor] = useState(COLORS[0]);
  const [lineWidth, setLineWidth] = useState(2.5);
  const [eraser, setEraser] = useState(false);
  const [showGrid, setShowGrid] = useState(true);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width === 0 || Math.abs(canvas.width - rect.width * dpr) > 8) {
      const ctx = canvas.getContext('2d');
      let backup: ImageData | null = null;
      if (ctx && canvas.width > 0 && canvas.height > 0) {
        try {
          backup = ctx.getImageData(0, 0, canvas.width, canvas.height);
        } catch {
          backup = null;
        }
      }
      canvas.width = Math.max(300, Math.round(rect.width * dpr));
      canvas.height = Math.max(300, Math.round(rect.height * dpr));
      if (ctx) {
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (backup) {
          ctx.putImageData(backup, 0, 0);
        }
      }
    }
  }, [open]);

  if (!open) return null;

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    try {
      historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (historyRef.current.length > 20) historyRef.current.shift();
    } catch {
      // ignore
    }
    const { x, y } = getCoords(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
    ctx.strokeStyle = color;
    ctx.lineWidth = eraser ? lineWidth * 5 : lineWidth;
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const prev = historyRef.current.pop();
    if (prev) ctx.putImageData(prev, 0, 0);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    try {
      historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    } catch {
      // ignore
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  return (
    <div className="no-print fixed inset-y-0 right-0 z-[80] flex w-full max-w-md flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <PenTool className="h-4 w-4 text-accent-600 dark:text-accent-400" />
          Bảng nháp vẽ tay
        </div>
        <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800">
        <button
          type="button"
          onClick={() => setEraser(false)}
          className={`rounded-lg border px-2 py-1 ${!eraser ? 'border-accent-500 bg-accent-50 text-accent-700' : 'border-zinc-200 dark:border-zinc-700'}`}
          title="Bút vẽ"
        >
          <PenTool className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setEraser(true)}
          className={`rounded-lg border px-2 py-1 ${eraser ? 'border-accent-500 bg-accent-50 text-accent-700' : 'border-zinc-200 dark:border-zinc-700'}`}
          title="Tẩy"
        >
          <Eraser className="h-3.5 w-3.5" />
        </button>
        <div className="flex items-center gap-1 px-1">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setColor(c);
                setEraser(false);
              }}
              className={`h-5 w-5 rounded-full border-2 ${color === c && !eraser ? 'border-accent-500 scale-110' : 'border-white'}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
        <input
          type="range"
          min={1}
          max={8}
          step={0.5}
          value={lineWidth}
          onChange={(e) => setLineWidth(Number(e.target.value))}
          className="w-16 accent-accent-600"
          title="Cỡ nét"
        />
        <button
          type="button"
          onClick={() => setShowGrid((g) => !g)}
          className={`rounded-lg border px-2 py-1 ${showGrid ? 'border-zinc-400 bg-zinc-100 dark:bg-zinc-800' : 'border-zinc-200 dark:border-zinc-700'}`}
          title="Lưới ô ly"
        >
          <Grid className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={handleUndo} className="rounded-lg border border-zinc-200 px-2 py-1 dark:border-zinc-700" title="Hoàn tác">
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={handleClear} className="rounded-lg border border-zinc-200 px-2 py-1 text-rose-600 dark:border-zinc-700" title="Xóa hết">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div
        className="relative flex-1 overflow-hidden bg-white"
        style={
          showGrid
            ? {
                backgroundImage:
                  'linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }
            : undefined
        }
      >
        <canvas
          ref={canvasRef}
          onPointerDown={startDraw}
          onPointerMove={moveDraw}
          onPointerUp={endDraw}
          onPointerCancel={endDraw}
          onPointerLeave={endDraw}
          className="h-full w-full touch-none cursor-crosshair"
        />
      </div>
    </div>
  );
}

export default ScratchpadCanvas;
