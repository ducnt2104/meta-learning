import React, { Suspense, useMemo, useState } from 'react';
import { MermaidBlock } from '@/components/MermaidBlock';

const LazyScratchpad = React.lazy(() => import('@/components/ScratchpadCanvas'));

interface ElementInfo {
  z: number;
  sym: string;
  name: string;
  mass: string;
  period: number;
  group: number;
  category: 'metal' | 'nonmetal' | 'metalloid' | 'noble';
  config: string;
  en: string;
  ox: string;
}

const ELEMENTS: ElementInfo[] = [
  { z: 1, sym: 'H', name: 'Hiđro', mass: '1.008', period: 1, group: 1, category: 'nonmetal', config: '1s¹', en: '2.20', ox: '-1, +1' },
  { z: 2, sym: 'He', name: 'Heli', mass: '4.003', period: 1, group: 18, category: 'noble', config: '1s²', en: '—', ox: '0' },
  { z: 3, sym: 'Li', name: 'Liti', mass: '6.941', period: 2, group: 1, category: 'metal', config: '[He] 2s¹', en: '0.98', ox: '+1' },
  { z: 4, sym: 'Be', name: 'Beri', mass: '9.012', period: 2, group: 2, category: 'metal', config: '[He] 2s²', en: '1.57', ox: '+2' },
  { z: 5, sym: 'B', name: 'Bo', mass: '10.81', period: 2, group: 13, category: 'metalloid', config: '[He] 2s²2p¹', en: '2.04', ox: '+3' },
  { z: 6, sym: 'C', name: 'Cacbon', mass: '12.01', period: 2, group: 14, category: 'nonmetal', config: '[He] 2s²2p²', en: '2.55', ox: '-4, +2, +4' },
  { z: 7, sym: 'N', name: 'Nitơ', mass: '14.01', period: 2, group: 15, category: 'nonmetal', config: '[He] 2s²2p³', en: '3.04', ox: '-3..+5' },
  { z: 8, sym: 'O', name: 'Oxi', mass: '16.00', period: 2, group: 16, category: 'nonmetal', config: '[He] 2s²2p⁴', en: '3.44', ox: '-2, -1' },
  { z: 9, sym: 'F', name: 'Flo', mass: '19.00', period: 2, group: 17, category: 'nonmetal', config: '[He] 2s²2p⁵', en: '3.98', ox: '-1' },
  { z: 10, sym: 'Ne', name: 'Neon', mass: '20.18', period: 2, group: 18, category: 'noble', config: '[He] 2s²2p⁶', en: '—', ox: '0' },
  { z: 11, sym: 'Na', name: 'Natri', mass: '22.99', period: 3, group: 1, category: 'metal', config: '[Ne] 3s¹', en: '0.93', ox: '+1' },
  { z: 12, sym: 'Mg', name: 'Magie', mass: '24.31', period: 3, group: 2, category: 'metal', config: '[Ne] 3s²', en: '1.31', ox: '+2' },
  { z: 13, sym: 'Al', name: 'Nhôm', mass: '26.98', period: 3, group: 13, category: 'metal', config: '[Ne] 3s²3p¹', en: '1.61', ox: '+3' },
  { z: 14, sym: 'Si', name: 'Silic', mass: '28.09', period: 3, group: 14, category: 'metalloid', config: '[Ne] 3s²3p²', en: '1.90', ox: '-4, +4' },
  { z: 15, sym: 'P', name: 'Photpho', mass: '30.97', period: 3, group: 15, category: 'nonmetal', config: '[Ne] 3s²3p³', en: '2.19', ox: '-3, +3, +5' },
  { z: 16, sym: 'S', name: 'Lưu huỳnh', mass: '32.07', period: 3, group: 16, category: 'nonmetal', config: '[Ne] 3s²3p⁴', en: '2.58', ox: '-2, +4, +6' },
  { z: 17, sym: 'Cl', name: 'Clo', mass: '35.45', period: 3, group: 17, category: 'nonmetal', config: '[Ne] 3s²3p⁵', en: '3.16', ox: '-1, +1, +5, +7' },
  { z: 18, sym: 'Ar', name: 'Argon', mass: '39.95', period: 3, group: 18, category: 'noble', config: '[Ne] 3s²3p⁶', en: '—', ox: '0' },
  { z: 19, sym: 'K', name: 'Kali', mass: '39.10', period: 4, group: 1, category: 'metal', config: '[Ar] 4s¹', en: '0.82', ox: '+1' },
  { z: 20, sym: 'Ca', name: 'Canxi', mass: '40.08', period: 4, group: 2, category: 'metal', config: '[Ar] 4s²', en: '1.00', ox: '+2' },
  { z: 24, sym: 'Cr', name: 'Crom', mass: '52.00', period: 4, group: 6, category: 'metal', config: '[Ar] 3d⁵4s¹', en: '1.66', ox: '+2, +3, +6' },
  { z: 25, sym: 'Mn', name: 'Mangan', mass: '54.94', period: 4, group: 7, category: 'metal', config: '[Ar] 3d⁵4s²', en: '1.55', ox: '+2, +4, +7' },
  { z: 26, sym: 'Fe', name: 'Sắt', mass: '55.85', period: 4, group: 8, category: 'metal', config: '[Ar] 3d⁶4s²', en: '1.83', ox: '+2, +3' },
  { z: 29, sym: 'Cu', name: 'Đồng', mass: '63.55', period: 4, group: 11, category: 'metal', config: '[Ar] 3d¹⁰4s¹', en: '1.90', ox: '+1, +2' },
  { z: 30, sym: 'Zn', name: 'Kẽm', mass: '65.38', period: 4, group: 12, category: 'metal', config: '[Ar] 3d¹⁰4s²', en: '1.65', ox: '+2' },
  { z: 35, sym: 'Br', name: 'Brom', mass: '79.90', period: 4, group: 17, category: 'nonmetal', config: '[Ar] 3d¹⁰4s²4p⁵', en: '2.96', ox: '-1, +1, +5' },
  { z: 47, sym: 'Ag', name: 'Bạc', mass: '107.9', period: 5, group: 11, category: 'metal', config: '[Kr] 4d¹⁰5s¹', en: '1.93', ox: '+1' },
  { z: 53, sym: 'I', name: 'Iot', mass: '126.9', period: 5, group: 17, category: 'nonmetal', config: '[Kr] 4d¹⁰5s²5p⁵', en: '2.66', ox: '-1, +5, +7' },
  { z: 56, sym: 'Ba', name: 'Bari', mass: '137.3', period: 6, group: 2, category: 'metal', config: '[Xe] 6s²', en: '0.89', ox: '+2' },
  { z: 79, sym: 'Au', name: 'Vàng', mass: '197.0', period: 6, group: 11, category: 'metal', config: '[Xe] 4f¹⁴5d¹⁰6s¹', en: '2.54', ox: '+1, +3' },
  { z: 80, sym: 'Hg', name: 'Thủy ngân', mass: '200.6', period: 6, group: 12, category: 'metal', config: '[Xe] 4f¹⁴5d¹⁰6s²', en: '2.00', ox: '+1, +2' },
  { z: 82, sym: 'Pb', name: 'Chì', mass: '207.2', period: 6, group: 14, category: 'metal', config: '[Xe] 4f¹⁴5d¹⁰6s²6p²', en: '2.33', ox: '+2, +4' },
];

const CAT_CLS: Record<ElementInfo['category'], string> = {
  metal: 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200',
  nonmetal: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
  metalloid: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  noble: 'border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200',
};

export default function ChemistryPeriodicLab() {
  const [tab, setTab] = useState<'table' | 'mermaid' | 'scratch'>('table');
  const [catFilter, setCatFilter] = useState<'all' | ElementInfo['category']>('all');
  const [periodFilter, setPeriodFilter] = useState<number>(0);
  const [selected, setSelected] = useState<ElementInfo>(ELEMENTS[5]); // Carbon
  const [mermaidCode, setMermaidCode] = useState(
    'flowchart LR\n  A[Đề bài] --> B{Phân loại?}\n  B -->|Tối ưu con| C[Quy hoạch động]\n  B -->|Đường đi| D[Dijkstra / BFS]\n  C --> E[Kiểm thử biên]'
  );

  const filtered = useMemo(
    () =>
      ELEMENTS.filter((el) => {
        if (catFilter !== 'all' && el.category !== catFilter) return false;
        if (periodFilter > 0 && el.period !== periodFilter) return false;
        return true;
      }),
    [catFilter, periodFilter]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 rounded-xl bg-zinc-100 p-1 text-xs font-medium dark:bg-zinc-800 w-fit">
        <button type="button" onClick={() => setTab('table')} className={`rounded-lg px-3 py-1.5 ${tab === 'table' ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-500'}`}>Bảng tuần hoàn tương tác</button>
        <button type="button" onClick={() => setTab('mermaid')} className={`rounded-lg px-3 py-1.5 ${tab === 'mermaid' ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-500'}`}>Sơ đồ tư duy Mermaid</button>
        <button type="button" onClick={() => setTab('scratch')} className={`rounded-lg px-3 py-1.5 ${tab === 'scratch' ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-500'}`}>Bảng nháp vẽ tay</button>
      </div>

      {tab === 'table' && (
        <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {([['all', 'Tất cả'], ['metal', 'Kim loại'], ['nonmetal', 'Phi kim'], ['metalloid', 'Á kim'], ['noble', 'Khí hiếm']] as const).map(([k, lbl]) => (
                <button key={k} type="button" onClick={() => setCatFilter(k)} className={`rounded-lg border px-2.5 py-1 ${catFilter === k ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300' : 'border-zinc-200 dark:border-zinc-700'}`}>{lbl}</button>
              ))}
              <select value={periodFilter} onChange={(e) => setPeriodFilter(Number(e.target.value))} className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900">
                <option value={0}>Mọi chu kỳ</option>
                {[1, 2, 3, 4, 5, 6].map((p) => <option key={p} value={p}>Chu kỳ {p}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
              {filtered.map((el) => (
                <button
                  key={el.z}
                  type="button"
                  onClick={() => setSelected(el)}
                  className={`rounded-xl border p-2 text-left transition-transform hover:scale-[1.03] ${CAT_CLS[el.category]} ${selected.z === el.z ? 'ring-2 ring-accent-500' : ''}`}
                >
                  <p className="font-mono text-[10px] opacity-70">{el.z}</p>
                  <p className="text-lg font-bold leading-tight">{el.sym}</p>
                  <p className="truncate text-[10px]">{el.name}</p>
                </button>
              ))}
            </div>
          </div>
          <div className={`rounded-2xl border p-4 text-xs space-y-2 ${CAT_CLS[selected.category]}`}>
            <p className="font-mono text-xs opacity-75">Số hiệu Z = {selected.z} • Chu kỳ {selected.period} • Nhóm {selected.group}</p>
            <p className="text-3xl font-bold">{selected.sym} <span className="text-base font-medium">— {selected.name}</span></p>
            <div className="space-y-1 border-t border-current/20 pt-2 font-mono">
              <p>Nguyên tử khối: <strong>{selected.mass}</strong></p>
              <p>Cấu hình e: <strong>{selected.config}</strong></p>
              <p>Độ âm điện: <strong>{selected.en}</strong></p>
              <p>Số oxi hóa: <strong>{selected.ox}</strong></p>
            </div>
          </div>
        </div>
      )}

      {tab === 'mermaid' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <textarea className="input min-h-[200px] font-mono text-xs" value={mermaidCode} onChange={(e) => setMermaidCode(e.target.value)} />
          <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <MermaidBlock chart={mermaidCode} />
          </div>
        </div>
      )}

      {tab === 'scratch' && (
        <Suspense fallback={<p className="text-xs text-zinc-500">Đang tải bảng nháp...</p>}>
          <LazyScratchpad open onClose={() => setTab('table')} />
        </Suspense>
      )}
    </div>
  );
}
