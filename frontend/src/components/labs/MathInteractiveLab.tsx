import React, { Suspense, useState } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { MathText } from '@/components/MathText';
import type { InteractiveGraphSpec } from '@/types/v2';
import { clamp, safeTanDeg } from './labMath';
import { LabQuickQuizCard, type QuickQuizQuestion } from './LabQuickQuizCard';

const LazyGraph = React.lazy(() => import('@/components/InteractiveGraphBlock'));

const PRESETS: Array<{ label: string; latex: string; spec: InteractiveGraphSpec }> = [
  {
    label: 'Parabol ax² + bx + c',
    latex: '$$y = ax^2 + bx + c, \\quad x_I = -\\frac{b}{2a}, \\quad \\Delta = b^2 - 4ac$$',
    spec: {
      title: 'Khảo sát hàm số bậc hai',
      expression: 'a*x^2 + b*x + c',
      parameters: [
        { name: 'a', min: -3, max: 3, step: 0.5, initial: 1 },
        { name: 'b', min: -5, max: 5, step: 0.5, initial: -2 },
        { name: 'c', min: -5, max: 5, step: 0.5, initial: -1 },
      ],
      x_range: [-6, 6],
      y_range: [-6, 8],
      points: [],
    },
  },
  {
    label: 'Bậc ba x³ - 3ax',
    latex: '$$y = x^3 - 3ax, \\quad y\' = 3(x^2 - a), \\quad x_{\\text{ct}} = \\pm\\sqrt{a}\\;(a > 0)$$',
    spec: {
      title: 'Cực trị hàm bậc ba',
      expression: 'x^3 - 3*a*x',
      parameters: [{ name: 'a', min: -2, max: 3, step: 0.25, initial: 1 }],
      x_range: [-4, 4],
      y_range: [-6, 6],
      points: [],
    },
  },
  {
    label: 'Lượng giác a·sin(bx)',
    latex: '$$y = a\\sin(bx), \\quad T = \\frac{2\\pi}{|b|}, \\quad y \\in [-|a|, |a|]$$',
    spec: {
      title: 'Hàm số tuần hoàn lượng giác',
      expression: 'a*sin(b*x)',
      parameters: [
        { name: 'a', min: 0.5, max: 4, step: 0.5, initial: 2 },
        { name: 'b', min: 0.5, max: 4, step: 0.5, initial: 1 },
      ],
      x_range: [-6.5, 6.5],
      y_range: [-5, 5],
      points: [],
    },
  },
  {
    label: 'Hàm mũ a·exp(bx)',
    latex: '$$y = a e^{bx}, \\quad y\' = ab e^{bx}, \\quad \\lim_{x \\to -\\infty} e^{x} = 0$$',
    spec: {
      title: 'Tăng trưởng theo hàm mũ',
      expression: 'a*exp(b*x)',
      parameters: [
        { name: 'a', min: 0.5, max: 3, step: 0.25, initial: 1 },
        { name: 'b', min: -1.5, max: 1.5, step: 0.25, initial: 0.5 },
      ],
      x_range: [-4, 4],
      y_range: [-1, 8],
      points: [],
    },
  },
];

const SPECIAL_ANGLES = [0, 30, 45, 60, 90, 120, 180, 270] as const;

const MATH_QUIZ: QuickQuizQuestion[] = [
  {
    id: 'math-legacy-q1',
    question: 'Hàm số bậc ba $y = x^3 - 3ax$ có hai điểm cực trị phân biệt khi và chỉ khi nào?',
    options: ['$a < 0$', '$a = 0$', '$a > 0$', 'Với mọi $a \\in \\mathbb{R}$'],
    answerIndex: 2,
    explanation: 'Đạo hàm $y\' = 3x^2 - 3a = 0 \\Leftrightarrow x^2 = a$ có hai nghiệm phân biệt khi và chỉ khi $a > 0$.',
  },
  {
    id: 'math-legacy-q2',
    question: 'Trên đường tròn lượng giác, giá trị $\\sin^2\\theta + \\cos^2\\theta$ luôn bằng bao nhiêu với mọi góc $\\theta$?',
    options: ['$0$', '$1$', '$2$', 'Phụ thuộc vào $\\theta$'],
    answerIndex: 1,
    explanation: 'Điểm $M(\\cos\\theta, \\sin\\theta)$ nằm trên đường tròn đơn vị bán kính $R = 1$, nên $\\sin^2\\theta + \\cos^2\\theta = 1$.',
  },
  {
    id: 'math-legacy-q3',
    question: 'Tại góc $\\theta = 90^\\circ$, giá trị $\\tan\\theta = \\frac{\\sin\\theta}{\\cos\\theta}$ có tính chất nào?',
    options: ['Bằng $0$', 'Bằng $1$', 'Không xác định vì $\\cos 90^\\circ = 0$', 'Bằng $-1$'],
    answerIndex: 2,
    explanation: 'Vì $\\cos 90^\\circ = 0$, mẫu số bằng $0$ nên $\\tan 90^\\circ$ không xác định (tiệm cận đứng).',
  },
];

export default function MathInteractiveLab() {
  const [tab, setTab] = useState<'plot' | 'circle'>('plot');
  const [presetIdx, setPresetIdx] = useState(0);
  const [angleDeg, setAngleDeg] = useState(45);
  const [resetNonce, setResetNonce] = useState(0);

  const safeAngle = clamp(angleDeg, 0, 360);
  const rad = (safeAngle * Math.PI) / 180;
  const sinV = Math.sin(rad);
  const cosV = Math.cos(rad);
  const isTanUndefined = Math.abs(cosV) < 1e-4;
  const tanSafe = safeTanDeg(safeAngle, 1e4);

  const cx = 140;
  const cy = 140;
  const r = 100;
  const px = cx + r * cosV;
  const py = cy - r * sinV;

  const handleReset = () => {
    if (tab === 'plot') {
      setPresetIdx(0);
      setResetNonce((n) => n + 1);
    } else {
      setAngleDeg(45);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex w-fit gap-1.5 rounded-xl bg-surface-muted p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('plot')}
            className={`rounded-lg px-3 py-1.5 transition-colors ${
              tab === 'plot' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Đồ thị hàm số & Tham số
          </button>
          <button
            type="button"
            onClick={() => setTab('circle')}
            className={`rounded-lg px-3 py-1.5 transition-colors ${
              tab === 'circle' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Đường tròn lượng giác
          </button>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
          title="Đặt lại tham số mặc định"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Đặt lại
        </button>
      </div>

      {tab === 'plot' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted">
              <Sparkles className="h-3.5 w-3.5 text-accent-500" /> Hàm mẫu:
            </span>
            {PRESETS.map((p, i) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setPresetIdx(i)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  presetIdx === i
                    ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/50 dark:text-accent-300'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <Suspense
            fallback={
              <div className="rounded-xl border border-line bg-surface-muted/40 p-8 text-center text-xs text-ink-muted">
                Đang tải đồ thị hàm số tương tác...
              </div>
            }
          >
            <LazyGraph key={`${presetIdx}-${resetNonce}`} spec={PRESETS[presetIdx].spec} />
          </Suspense>

          <div className="rounded-xl border border-line bg-surface p-3.5 text-xs">
            <p className="mb-1 font-semibold text-ink-muted">Công thức khảo sát trực tiếp</p>
            <div className="overflow-x-auto text-sm text-ink">
              <MathText text={PRESETS[presetIdx].latex} />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-ink-muted">
              <Sparkles className="h-3.5 w-3.5 text-accent-500" /> Góc đặc biệt:
            </span>
            {SPECIAL_ANGLES.map((deg) => (
              <button
                key={deg}
                type="button"
                onClick={() => setAngleDeg(deg)}
                className={`rounded-lg border px-2 py-1 font-mono text-xs font-semibold transition-colors ${
                  safeAngle === deg
                    ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950/60 dark:text-accent-300'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                {deg}°
              </button>
            ))}
          </div>

          <div className="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[300px_1fr]">
            <svg viewBox="0 0 280 280" className="mx-auto h-64 w-64 rounded-xl bg-surface-muted">
              <line x1={20} y1={cy} x2={260} y2={cy} stroke="#71717a" strokeWidth={1.5} />
              <line x1={cx} y1={20} x2={cx} y2={260} stroke="#71717a" strokeWidth={1.5} />
              <circle cx={cx} cy={cy} r={r} fill="none" stroke="#64748b" strokeWidth={2} />
              <line x1={cx} y1={cy} x2={px} y2={py} stroke="#4f46e5" strokeWidth={2.5} />
              <line x1={px} y1={cy} x2={px} y2={py} stroke="#ef4444" strokeWidth={2} strokeDasharray="4 3" />
              <line x1={cx} y1={py} x2={px} y2={py} stroke="#10b981" strokeWidth={2} strokeDasharray="4 3" />
              <circle cx={px} cy={py} r={5} fill="#4f46e5" />
            </svg>
            <div className="flex flex-col justify-center space-y-3 text-xs">
              <label className="text-ink">
                Góc lượng giác θ ={' '}
                <strong className="font-mono">
                  {safeAngle}° ({(safeAngle / 180).toFixed(2)}π rad)
                </strong>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={safeAngle}
                  onChange={(e) => setAngleDeg(Number(e.target.value))}
                  className="mt-2 w-full accent-accent-600"
                />
              </label>
              <div className="grid grid-cols-3 gap-2 font-mono">
                <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  sin θ = <strong>{sinV.toFixed(4)}</strong>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                  cos θ = <strong>{cosV.toFixed(4)}</strong>
                </div>
                <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-2.5 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300">
                  tan θ = <strong>{isTanUndefined ? 'Không xác định' : tanSafe.toFixed(4)}</strong>
                </div>
              </div>
              <div className="rounded-lg border border-line bg-surface-muted/40 p-2.5 text-ink">
                <MathText
                  text={`$$\\sin^2\\theta + \\cos^2\\theta = ${(sinV * sinV + cosV * cosV).toFixed(6)}$$`}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <LabQuickQuizCard
        labId="legacy-math"
        subject="toan"
        title="Kiểm tra nhanh Phòng thí nghiệm Toán học (+30 MLC · +40 EXP)"
        questions={MATH_QUIZ}
      />
    </div>
  );
}
