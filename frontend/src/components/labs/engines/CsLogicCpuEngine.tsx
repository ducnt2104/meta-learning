import React, { useEffect, useMemo, useState } from 'react';
import { Cpu, Pause, Play, RotateCcw, StepForward, ToggleLeft } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { simComputeSync } from '@/labs-catalog/wasmBridge';
import { useTheme } from '@/contexts/ThemeContext';

type LogicCpuMode = 'gates' | 'cpu_pipeline';
type CircuitPresetId = 'full_adder' | 'half_adder' | 'mux_2to1';

interface GateDef {
  id: string;
  kind: 'AND' | 'OR' | 'XOR' | 'NOT' | 'NAND';
  inputs: string[];
  x: number;
  y: number;
}

interface CircuitPreset {
  id: CircuitPresetId;
  label: string;
  inputs: string[];
  outputs: string[];
  gates: GateDef[];
}

const CIRCUITS: Record<CircuitPresetId, CircuitPreset> = {
  full_adder: {
    id: 'full_adder',
    label: 'Bộ cộng toàn phần (Full Adder)',
    inputs: ['A', 'B', 'Cin'],
    outputs: ['SUM', 'COUT'],
    gates: [
      { id: 'X1', kind: 'XOR', inputs: ['A', 'B'], x: 185, y: 72 },
      { id: 'A1', kind: 'AND', inputs: ['A', 'B'], x: 185, y: 186 },
      { id: 'SUM', kind: 'XOR', inputs: ['X1', 'Cin'], x: 340, y: 84 },
      { id: 'A2', kind: 'AND', inputs: ['X1', 'Cin'], x: 340, y: 158 },
      { id: 'COUT', kind: 'OR', inputs: ['A2', 'A1'], x: 465, y: 176 },
    ],
  },
  half_adder: {
    id: 'half_adder',
    label: 'Bộ cộng bán phần (Half Adder)',
    inputs: ['A', 'B'],
    outputs: ['SUM', 'CARRY'],
    gates: [
      { id: 'SUM', kind: 'XOR', inputs: ['A', 'B'], x: 295, y: 86 },
      { id: 'CARRY', kind: 'AND', inputs: ['A', 'B'], x: 295, y: 180 },
    ],
  },
  mux_2to1: {
    id: 'mux_2to1',
    label: 'Bộ dồn kênh 2→1 (MUX)',
    inputs: ['D0', 'D1', 'S'],
    outputs: ['Y'],
    gates: [
      { id: 'NS', kind: 'NOT', inputs: ['S'], x: 180, y: 188 },
      { id: 'G0', kind: 'AND', inputs: ['D0', 'NS'], x: 315, y: 84 },
      { id: 'G1', kind: 'AND', inputs: ['D1', 'S'], x: 315, y: 184 },
      { id: 'Y', kind: 'OR', inputs: ['G0', 'G1'], x: 455, y: 134 },
    ],
  },
};

const PIPELINE_STAGES = [
  { id: 'IF', title: 'IF · Fetch', desc: 'Nạp lệnh từ bộ nhớ theo thanh ghi PC' },
  { id: 'ID', title: 'ID · Decode', desc: 'Giải mã Opcode & đọc thanh ghi nguồn' },
  { id: 'EX', title: 'EX · Execute', desc: 'ALU thực hiện phép toán / tính địa chỉ' },
  { id: 'MEM', title: 'MEM · Memory', desc: 'Truy cập RAM (LOAD / STORE)' },
  { id: 'WB', title: 'WB · Writeback', desc: 'Ghi kết quả ngược về Register File' },
];

const PROGRAM_INSTRUCTIONS = [
  { code: 'LOAD R1, [0x10]', result: 'R1 ← 14' },
  { code: 'LOAD R2, [0x14]', result: 'R2 ← 28' },
  { code: 'ADD  R3, R1, R2', result: 'R3 ← 42' },
  { code: 'SUB  R4, R3, #7', result: 'R4 ← 35' },
  { code: 'STORE R4, [0x20]', result: 'MEM[0x20] ← 35' },
];

function evalGate(kind: GateDef['kind'], ins: boolean[]): boolean {
  if (kind === 'AND') return ins.length > 0 && ins.every(Boolean);
  if (kind === 'OR') return ins.some(Boolean);
  if (kind === 'NOT') return !ins[0];
  if (kind === 'NAND') return !(ins.length > 0 && ins.every(Boolean));
  return ins.reduce((acc, v) => acc !== v, false);
}

function evalCircuitFallback(preset: CircuitPreset, values: Record<string, boolean>) {
  const run = (inMap: Record<string, boolean>) => {
    const sig: Record<string, boolean> = { ...inMap };
    for (let pass = 0; pass <= preset.gates.length; pass++) {
      for (const g of preset.gates) {
        sig[g.id] = evalGate(g.kind, g.inputs.map((k) => Boolean(sig[k])));
      }
    }
    return sig;
  };
  const signals = run(values);
  const rowsCount = 1 << preset.inputs.length;
  const truth_table: Array<{ inputs: Record<string, number>; outputs: Record<string, number> }> = [];
  for (let mask = 0; mask < rowsCount; mask++) {
    const inBool: Record<string, boolean> = {};
    const inNum: Record<string, number> = {};
    preset.inputs.forEach((name, idx) => {
      const bit = ((mask >> (preset.inputs.length - 1 - idx)) & 1) === 1;
      inBool[name] = bit;
      inNum[name] = bit ? 1 : 0;
    });
    const outSig = run(inBool);
    const outNum: Record<string, number> = {};
    preset.outputs.forEach((o) => {
      outNum[o] = outSig[o] ? 1 : 0;
    });
    truth_table.push({ inputs: inNum, outputs: outNum });
  }
  return { signals, truth_table };
}

const DEFAULT_INPUT_BITS: Record<string, boolean> = {
  A: true,
  B: false,
  Cin: true,
  D0: true,
  D1: false,
  S: false,
};

export const CsLogicCpuEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
  onEngineEvent,
}) => {
  const { effectiveReducedMotion } = useTheme();
  const effectiveReduce = reduceMotion || effectiveReducedMotion;

  const initial = useMemo<{ mode: LogicCpuMode; preset: CircuitPresetId }>(() => {
    const s = `${item.scene} ${item.title}`.toLowerCase();
    if (s.includes('cpu') || s.includes('pipeline') || s.includes('von_neumann') || s.includes('fetch') || s.includes('vi xử lý')) {
      return { mode: 'cpu_pipeline', preset: 'full_adder' };
    }
    if (s.includes('half_adder') || s.includes('bán phần')) return { mode: 'gates', preset: 'half_adder' };
    if (s.includes('mux') || s.includes('dồn kênh')) return { mode: 'gates', preset: 'mux_2to1' };
    return { mode: 'gates', preset: 'full_adder' };
  }, [item.scene, item.title]);

  const [mode, setMode] = useState<LogicCpuMode>(initial.mode);
  const [presetId, setPresetId] = useState<CircuitPresetId>(initial.preset);
  const [inputBits, setInputBits] = useState<Record<string, boolean>>({ ...DEFAULT_INPUT_BITS });

  // CPU Pipeline state
  const [cycle, setCycle] = useState(1);
  const [cpuPlaying, setCpuPlaying] = useState(false);

  useEffect(() => {
    setMode(initial.mode);
    setPresetId(initial.preset);
  }, [initial]);

  // Reflect numeric 0/1 params from catalog sliders if present
  const effectiveInputs = useMemo(() => {
    const next = { ...inputBits };
    (['A', 'B', 'Cin', 'D0', 'D1', 'S'] as const).forEach((k) => {
      const lower = k.toLowerCase();
      if (k in params) next[k] = params[k] >= 0.5;
      else if (lower in params) next[k] = params[lower] >= 0.5;
    });
    return next;
  }, [inputBits, params]);

  const preset = CIRCUITS[presetId];

  const evalResult = useMemo(() => {
    const wasm = simComputeSync<{
      signals?: Record<string, boolean>;
      truth_table?: Array<{ inputs: Record<string, number>; outputs: Record<string, number> }>;
    }>('cs_logic_gates', {
      inputs: preset.inputs,
      outputs: preset.outputs,
      gates: preset.gates.map((g) => ({ id: g.id, kind: g.kind, inputs: g.inputs })),
      values: effectiveInputs,
    });
    if (wasm?.signals && Array.isArray(wasm.truth_table) && wasm.truth_table.length > 0) {
      return { signals: wasm.signals, truth_table: wasm.truth_table };
    }
    return evalCircuitFallback(preset, effectiveInputs);
  }, [preset, effectiveInputs]);

  const toggleBit = (name: string) => {
    const nextVal = !effectiveInputs[name];
    setInputBits((prev) => ({ ...prev, [name]: nextVal }));
    if (name in params) setParam(name, nextVal ? 1 : 0);
    else if (name.toLowerCase() in params) setParam(name.toLowerCase(), nextVal ? 1 : 0);
    onEngineEvent?.('input_toggled', { input: name, value: nextVal ? 1 : 0 });
  };

  useEffect(() => {
    if (effectiveReduce && cpuPlaying) {
      setCpuPlaying(false);
    }
  }, [effectiveReduce, cpuPlaying]);

  useEffect(() => {
    if (mode !== 'cpu_pipeline' || !cpuPlaying || effectiveReduce) return;
    const id = window.setInterval(() => {
      setCycle((c) => (c >= 9 ? 1 : c + 1));
    }, 950);
    return () => window.clearInterval(id);
  }, [mode, cpuPlaying, effectiveReduce]);

  const handleLocalReset = () => {
    setMode(initial.mode);
    setPresetId(initial.preset);
    setInputBits({ ...DEFAULT_INPUT_BITS });
    setCpuPlaying(false);
    setCycle(1);
    for (const p of item.preset_params) {
      setParam(p.key, p.default);
    }
  };

  // Input anchor coordinates on SVG
  const nodeCoords = useMemo(() => {
    const map: Record<string, { x: number; y: number }> = {};
    preset.inputs.forEach((name, idx) => {
      map[name] = { x: 54, y: preset.inputs.length === 2 ? 86 + idx * 94 : 62 + idx * 64 };
    });
    preset.gates.forEach((g) => {
      map[g.id] = { x: g.x, y: g.y };
    });
    return map;
  }, [preset]);

  return (
    <div
      className={`w-full rounded-2xl border overflow-hidden ${
        isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Top Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs ${
          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode('gates')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
              mode === 'gates'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <ToggleLeft className="w-3.5 h-3.5" /> Mạch cổng Logic
          </button>
          <button
            type="button"
            onClick={() => setMode('cpu_pipeline')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
              mode === 'cpu_pipeline'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" /> CPU Pipeline (5 tầng)
          </button>
        </div>

        {mode === 'gates' ? (
          <div className="flex items-center gap-1.5">
            <select
              value={presetId}
              onChange={(e) => setPresetId(e.target.value as CircuitPresetId)}
              className={`px-2 py-1 rounded-lg border text-[11px] ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300'
              }`}
            >
              {Object.values(CIRCUITS).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleLocalReset}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              }`}
              title="Đặt lại mạch cổng logic"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={effectiveReduce}
              onClick={() => setCpuPlaying((p) => !p)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500 text-slate-950 font-semibold disabled:opacity-40"
            >
              {cpuPlaying && !effectiveReduce ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {cpuPlaying && !effectiveReduce ? 'Dừng xung' : 'Chạy Clock'}
            </button>
            <button
              type="button"
              onClick={() => setCycle((c) => (c >= 9 ? 1 : c + 1))}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              }`}
            >
              <StepForward className="w-3.5 h-3.5" /> +1 Xung
            </button>
            <button
              type="button"
              onClick={handleLocalReset}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              }`}
              title="Đặt lại CPU Pipeline"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
            </button>
          </div>
        )}
      </div>

      {/* Main Content */}
      {mode === 'gates' ? (
        <div className="p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          {/* Interactive SVG Circuit */}
          <div className="lg:col-span-8">
            <svg
              viewBox="0 0 580 245"
              className={`w-full h-[255px] rounded-xl border ${
                isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              {/* Wires */}
              {preset.gates.map((g) =>
                g.inputs.map((src, sIdx) => {
                  const p1 = nodeCoords[src];
                  const p2 = { x: g.x - 32, y: g.y + (g.inputs.length === 1 ? 0 : sIdx === 0 ? -10 : 10) };
                  if (!p1) return null;
                  const high = Boolean(evalResult.signals[src]);
                  const midX = (p1.x + 28 + p2.x) * 0.5;
                  return (
                    <path
                      key={`${g.id}_${src}_${sIdx}`}
                      d={`M ${p1.x + 28} ${p1.y} L ${midX} ${p1.y} L ${midX} ${p2.y} L ${p2.x} ${p2.y}`}
                      fill="none"
                      stroke={high ? '#10b981' : isDark ? '#334155' : '#94a3b8'}
                      strokeWidth={high ? 3.2 : 2}
                      strokeDasharray={high && !reduceMotion ? '8 4' : undefined}
                    />
                  );
                }),
              )}

              {/* Output LEDs */}
              {preset.outputs.map((outId, idx) => {
                const src = nodeCoords[outId];
                if (!src) return null;
                const high = Boolean(evalResult.signals[outId]);
                const ledX = 542;
                const ledY = preset.outputs.length === 1 ? 134 : 84 + idx * 92;
                return (
                  <g key={outId}>
                    <line
                      x1={src.x + 32}
                      y1={src.y}
                      x2={ledX - 18}
                      y2={ledY}
                      stroke={high ? '#10b981' : isDark ? '#334155' : '#94a3b8'}
                      strokeWidth={high ? 3.2 : 2}
                    />
                    <circle
                      cx={ledX}
                      cy={ledY}
                      r={17}
                      fill={high ? '#10b981' : isDark ? '#1e293b' : '#cbd5e1'}
                      stroke={high ? '#6ee7b7' : '#64748b'}
                      strokeWidth={2.5}
                    />
                    <text
                      x={ledX}
                      y={ledY + 4}
                      textAnchor="middle"
                      fontSize="12"
                      fontWeight="800"
                      fill={high ? '#020617' : isDark ? '#94a3b8' : '#334155'}
                    >
                      {high ? '1' : '0'}
                    </text>
                    <text
                      x={ledX}
                      y={ledY - 23}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill={isDark ? '#cbd5e1' : '#334155'}
                    >
                      {outId}
                    </text>
                  </g>
                );
              })}

              {/* Clickable Input Switches */}
              {preset.inputs.map((name) => {
                const pos = nodeCoords[name];
                const high = Boolean(effectiveInputs[name]);
                return (
                  <g key={name} className="cursor-pointer" onClick={() => toggleBit(name)}>
                    <rect
                      x={pos.x - 32}
                      y={pos.y - 16}
                      width={60}
                      height={32}
                      rx={8}
                      fill={high ? '#06b6d4' : isDark ? '#1e293b' : '#e2e8f0'}
                      stroke={high ? '#67e8f9' : '#64748b'}
                      strokeWidth={2}
                    />
                    <text
                      x={pos.x - 2}
                      y={pos.y + 4}
                      textAnchor="middle"
                      fontSize="12"
                      fontWeight="800"
                      fill={high ? '#020617' : isDark ? '#f8fafc' : '#0f172a'}
                    >
                      {name}={high ? '1' : '0'}
                    </text>
                  </g>
                );
              })}

              {/* Logic Gates */}
              {preset.gates.map((g) => {
                const high = Boolean(evalResult.signals[g.id]);
                return (
                  <g key={g.id} transform={`translate(${g.x}, ${g.y})`}>
                    <rect
                      x={-32}
                      y={-21}
                      width={64}
                      height={42}
                      rx={10}
                      fill={isDark ? '#0f172a' : '#ffffff'}
                      stroke={high ? '#10b981' : '#06b6d4'}
                      strokeWidth={2.2}
                    />
                    <text
                      x={0}
                      y={-2}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="800"
                      fill={isDark ? '#f8fafc' : '#0f172a'}
                    >
                      {g.kind}
                    </text>
                    <text
                      x={0}
                      y={12}
                      textAnchor="middle"
                      fontSize="9"
                      fontFamily="monospace"
                      fill={high ? '#10b981' : '#94a3b8'}
                    >
                      {g.id}={high ? '1' : '0'}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="mt-1.5 text-[11px] opacity-75">
              Nhấp trực tiếp vào các công tắc đầu vào ({preset.inputs.join(', ')}) để bật/tắt mức logic 0 / 1!
            </div>
          </div>

          {/* Live Truth Table */}
          <div className="lg:col-span-4 overflow-x-auto">
            <div className="text-xs font-bold mb-1.5">Bảng chân trị (Truth Table)</div>
            <table className="w-full border-collapse text-center font-mono text-[11px]">
              <thead>
                <tr className={isDark ? 'bg-slate-900' : 'bg-slate-100'}>
                  {preset.inputs.map((inp) => (
                    <th key={inp} className="p-1.5 border border-slate-700/30">
                      {inp}
                    </th>
                  ))}
                  {preset.outputs.map((out) => (
                    <th key={out} className="p-1.5 border border-slate-700/30 text-emerald-400">
                      {out}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {evalResult.truth_table.map((row, idx) => {
                  const isMatch = preset.inputs.every((k) => Boolean(row.inputs[k]) === Boolean(effectiveInputs[k]));
                  return (
                    <tr
                      key={idx}
                      onClick={() => {
                        const updated: Record<string, boolean> = { ...inputBits };
                        preset.inputs.forEach((k) => {
                          updated[k] = Boolean(row.inputs[k]);
                        });
                        setInputBits(updated);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isMatch
                          ? 'bg-emerald-500/25 font-bold text-emerald-300'
                          : isDark
                            ? 'hover:bg-slate-900'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      {preset.inputs.map((k) => (
                        <td key={k} className="p-1 border border-slate-700/25">
                          {row.inputs[k]}
                        </td>
                      ))}
                      {preset.outputs.map((o) => (
                        <td key={o} className="p-1 border border-slate-700/25 font-bold">
                          {row.outputs[o]}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Animated 5-Stage CPU Pipeline View */
        <div className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-mono">
              Chu kỳ xung nhịp (Clock Cycle): <span className="text-cyan-400 font-bold text-sm">T = {cycle}</span>
            </div>
            <div className="flex flex-wrap gap-2 font-mono text-[11px]">
              <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-400">PC = 0x{(0x100 + Math.min(cycle - 1, 4) * 4).toString(16)}</span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">R1 = {cycle >= 5 ? 14 : 0}</span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">R2 = {cycle >= 6 ? 28 : 0}</span>
              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400">R3 = {cycle >= 7 ? 42 : 0}</span>
              <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-400">R4 = {cycle >= 8 ? 35 : 0}</span>
            </div>
          </div>

          {/* 5 Pipeline Stages Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {PIPELINE_STAGES.map((st, sIdx) => {
              const instIdx = cycle - 1 - sIdx;
              const activeInst = instIdx >= 0 && instIdx < PROGRAM_INSTRUCTIONS.length ? PROGRAM_INSTRUCTIONS[instIdx] : null;
              return (
                <div
                  key={st.id}
                  className={`p-2.5 rounded-xl border transition-all ${
                    activeInst
                      ? 'border-cyan-500 bg-cyan-500/15 shadow-sm'
                      : isDark
                        ? 'border-slate-800 bg-slate-900/50 opacity-60'
                        : 'border-slate-200 bg-slate-50 opacity-65'
                  }`}
                >
                  <div className="text-xs font-bold text-cyan-400">{st.title}</div>
                  <div className="text-[10px] opacity-75 mt-0.5 min-h-[28px]">{st.desc}</div>
                  <div
                    className={`mt-2 px-2 py-1 rounded font-mono text-[10px] font-semibold truncate ${
                      activeInst
                        ? isDark
                          ? 'bg-slate-950 text-emerald-300'
                          : 'bg-white text-emerald-700 border border-emerald-200'
                        : 'opacity-40'
                    }`}
                  >
                    {activeInst ? activeInst.code : 'NOP (rỗi)'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pipeline Timing Matrix */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse font-mono text-[11px]">
              <thead>
                <tr className={isDark ? 'bg-slate-900' : 'bg-slate-100'}>
                  <th className="p-1.5 text-left">Lệnh hợp ngữ (Assembly)</th>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((c) => (
                    <th key={c} className={`p-1.5 text-center ${c === cycle ? 'text-cyan-400 underline' : 'opacity-60'}`}>
                      T{c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PROGRAM_INSTRUCTIONS.map((inst, iIdx) => (
                  <tr key={inst.code} className="border-t border-slate-700/20">
                    <td className="p-1.5 font-semibold whitespace-nowrap">{inst.code}</td>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((c) => {
                      const stageIndex = c - 1 - iIdx;
                      const st = stageIndex >= 0 && stageIndex < 5 ? PIPELINE_STAGES[stageIndex].id : '';
                      const isCurrent = c === cycle && st !== '';
                      return (
                        <td
                          key={c}
                          className={`p-1 text-center ${
                            isCurrent
                              ? 'bg-cyan-500 text-slate-950 font-bold rounded'
                              : st && c < cycle
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'opacity-40'
                          }`}
                        >
                          {st || '·'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default CsLogicCpuEngine;
