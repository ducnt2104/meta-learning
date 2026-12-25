import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, Layers, Pause, Play, RotateCcw, Volume2, Waves } from 'lucide-react';
import type { LabEngineProps } from '@/labs-catalog/types';
import { simComputeSync } from '@/labs-catalog/wasmBridge';
import { useAudioOptional } from '@/contexts/AudioContext';
import { useCanvasViewport, type CanvasFrameInfo } from '@/hooks/useCanvasViewport';
import { clamp, safeDiv } from '../labMath';

type LangLabMode = 'ipa_acoustic' | 'tense_sentence';

interface VowelPoint {
  key: string;
  ipa: string;
  word: string;
  example: string;
  x: number; // SVG x inside vowel quad
  y: number; // SVG y inside vowel quad
  f1: number;
  f2: number;
  f3: number;
  rounded: boolean;
  heightVi: string;
  backnessVi: string;
}

const IPA_VOWELS: VowelPoint[] = [
  { key: 'i:', ipa: 'iː', word: 'see', example: 'see /siː/', x: 64, y: 36, f1: 270, f2: 2290, f3: 3010, rounded: false, heightVi: 'Khép (cao)', backnessVi: 'Hàng trước' },
  { key: 'I', ipa: 'ɪ', word: 'sit', example: 'sit /sɪt/', x: 102, y: 62, f1: 390, f2: 1990, f3: 2550, rounded: false, heightVi: 'Gần khép', backnessVi: 'Trước-giữa' },
  { key: 'e', ipa: 'e', word: 'bed', example: 'bed /bed/', x: 96, y: 108, f1: 530, f2: 1840, f3: 2480, rounded: false, heightVi: 'Nửa khép', backnessVi: 'Hàng trước' },
  { key: 'ae', ipa: 'æ', word: 'cat', example: 'cat /kæt/', x: 126, y: 162, f1: 660, f2: 1720, f3: 2410, rounded: false, heightVi: 'Gần mở', backnessVi: 'Hàng trước' },
  { key: 'schwa', ipa: 'ə', word: 'about', example: 'about /əˈbaʊt/', x: 182, y: 112, f1: 500, f2: 1500, f3: 2500, rounded: false, heightVi: 'Trung bình', backnessVi: 'Hàng giữa' },
  { key: 'ʌ', ipa: 'ʌ', word: 'cup', example: 'cup /kʌp/', x: 214, y: 150, f1: 640, f2: 1190, f3: 2390, rounded: false, heightVi: 'Nửa mở', backnessVi: 'Giữa-sau' },
  { key: 'a:', ipa: 'ɑː', word: 'father', example: 'father /ˈfɑːðə/', x: 262, y: 184, f1: 730, f2: 1090, f3: 2440, rounded: false, heightVi: 'Mở (thấp)', backnessVi: 'Hàng sau' },
  { key: 'o:', ipa: 'ɔː', word: 'law', example: 'law /lɔː/', x: 274, y: 132, f1: 570, f2: 840, f3: 2410, rounded: true, heightVi: 'Nửa mở (tròn môi)', backnessVi: 'Hàng sau' },
  { key: 'u:', ipa: 'uː', word: 'blue', example: 'blue /bluː/', x: 280, y: 38, f1: 300, f2: 870, f3: 2240, rounded: true, heightVi: 'Khép (tròn môi)', backnessVi: 'Hàng sau' },
];

const VN_TONES = [
  { id: 'ngang', label: 'Ngang (ma)', sample: 'ma' },
  { id: 'huyen', label: 'Huyền (mà)', sample: 'mà' },
  { id: 'sac', label: 'Sắc (má)', sample: 'má' },
  { id: 'hoi', label: 'Hỏi (mả)', sample: 'mả' },
  { id: 'nga', label: 'Ngã (mã)', sample: 'mã' },
  { id: 'nang', label: 'Nặng (mạ)', sample: 'mạ' },
] as const;

interface TenseSpec {
  id: string;
  name: string;
  formula: string;
  example: string;
  passive: string;
  span: [number, number]; // 0..100 on timeline (50 = NOW)
  point?: number;
}

const TENSE_SPECS: TenseSpec[] = [
  { id: 'past_simple', name: 'Past Simple', formula: 'S + V2/ed', example: 'She wrote an inspiring essay yesterday.', passive: 'An inspiring essay was written by her yesterday.', span: [18, 22], point: 20 },
  { id: 'past_cont', name: 'Past Continuous', formula: 'S + was/were + V-ing', example: 'They were analyzing the data at 8 PM.', passive: 'The data was being analyzed at 8 PM.', span: [14, 34] },
  { id: 'present_perf', name: 'Present Perfect', formula: 'S + have/has + V3/ed', example: 'We have completed three interactive labs.', passive: 'Three interactive labs have been completed by us.', span: [22, 50], point: 50 },
  { id: 'present_simple', name: 'Present Simple', formula: 'S + V(s/es)', example: 'Water boils at 100 degrees Celsius.', passive: 'The experiment is conducted every Monday.', span: [36, 64], point: 50 },
  { id: 'present_cont', name: 'Present Continuous', formula: 'S + am/is/are + V-ing', example: 'Students are building a neural model right now.', passive: 'A neural model is being built right now.', span: [44, 56] },
  { id: 'future_simple', name: 'Future Simple', formula: 'S + will + V0', example: 'She will present her research tomorrow.', passive: 'Her research will be presented tomorrow.', span: [74, 78], point: 76 },
  { id: 'future_perf', name: 'Future Perfect', formula: 'S + will have + V3', example: 'By June, we will have mastered all twelve tenses.', passive: 'By June, all twelve tenses will have been mastered.', span: [52, 86], point: 86 },
];

const SUBJECT_SLOTS = ['The students', 'Our team', 'She', 'The scientist'];
const AUX_SLOTS = ['will', 'have', 'are', 'should'];
const VERB_SLOTS: Record<string, string[]> = {
  will: ['design', 'present', 'evaluate'],
  have: ['designed', 'presented', 'evaluated'],
  are: ['designing', 'presenting', 'evaluating'],
  should: ['design', 'present', 'evaluate'],
};
const OBJECT_SLOTS = ['the solar prototype', 'a concise hypothesis', 'the acoustic waveform'];
const TIME_SLOTS = ['before Friday', 'during the seminar', 'for the final exam'];

function pickParam(params: Record<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    const v = params[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return fallback;
}

function fallbackF0Contour(tone: string, f0Base: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < 32; i++) {
    const u = i / 31;
    let f = f0Base;
    if (tone === 'huyen') f = f0Base * (0.95 - 0.25 * u);
    else if (tone === 'sac') f = f0Base * (0.98 + 0.45 * u * u);
    else if (tone === 'hoi') f = f0Base * (0.9 - 0.35 * Math.sin(Math.PI * u) + 0.12 * u);
    else if (tone === 'nga') f = f0Base * (0.95 - 0.18 * (1 - u) + 0.48 * u * u);
    else if (tone === 'nang') f = f0Base * (0.88 - 0.36 * u);
    else f = f0Base * (1.02 - 0.04 * u);
    out.push(f);
  }
  return out;
}

export const LangIpaSentenceLabEngine: React.FC<LabEngineProps> = ({
  item,
  params,
  setParam,
  reduceMotion,
  isDark,
  onEngineEvent,
}) => {
  const audio = useAudioOptional();

  const initialMode: LangLabMode = useMemo(() => {
    const s = `${item.scene} ${item.title}`.toLowerCase();
    if (
      s.includes('tense') ||
      s.includes('sentence') ||
      s.includes('clause') ||
      s.includes('conditional') ||
      s.includes('passive') ||
      s.includes('reported') ||
      s.includes('inversion') ||
      s.includes('thì') ||
      s.includes('câu')
    ) {
      return 'tense_sentence';
    }
    return 'ipa_acoustic';
  }, [item.scene, item.title]);

  const [mode, setMode] = useState<LangLabMode>(initialMode);
  const [vowelIdx, setVowelIdx] = useState(0);
  const [toneId, setToneId] = useState<string>('sac');
  const [tenseIdx, setTenseIdx] = useState(2);
  const [showPassive, setShowPassive] = useState(false);
  const [playing, setPlaying] = useState(!reduceMotion);

  // Sentence Slot Builder state
  const [subjIdx, setSubjIdx] = useState(0);
  const [auxIdx, setAuxIdx] = useState(0);
  const [verbIdx, setVerbIdx] = useState(0);
  const [objIdx, setObjIdx] = useState(0);
  const [timeIdx, setTimeIdx] = useState(0);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  // Cancel any active browser speechSynthesis utterance cleanly on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch (err) {
          console.warn('speechSynthesis cancel on unmount failed:', err);
        }
      }
    };
  }, []);

  const f0Base = clamp(pickParam(params, ['f0_hz', 'f0', 'pitch', 'freq'], 145), 85, 300);
  const selectedVowel = IPA_VOWELS[vowelIdx] ?? IPA_VOWELS[0];

  const acousticData = useMemo(() => {
    const wasm = simComputeSync<{
      waveform?: Array<{ amp: number }>;
      f0_contour?: Array<{ f0_hz: number }>;
      formants_hz?: number[];
      vn_tone_description?: string;
    }>('lang_acoustic_ipa', {
      phoneme: selectedVowel.key,
      vn_tone: toneId,
      f0_hz: f0Base,
      samples: 180,
    });
    if (wasm?.waveform && wasm.waveform.length > 20 && wasm.f0_contour) {
      return {
        wave: wasm.waveform.map((w) => w.amp),
        f0: wasm.f0_contour.map((c) => c.f0_hz),
        formants: wasm.formants_hz ?? [selectedVowel.f1, selectedVowel.f2, selectedVowel.f3],
        toneDesc: wasm.vn_tone_description ?? '',
      };
    }
    const wave: number[] = [];
    for (let i = 0; i < 160; i++) {
      const u = i / 159;
      const env = Math.min(1, u * 8) * Math.min(1, (1 - u) * 8);
      const s =
        0.55 * Math.sin(2 * Math.PI * (selectedVowel.f1 / 90) * u) +
        0.3 * Math.sin(2 * Math.PI * (selectedVowel.f2 / 140) * u) +
        0.15 * Math.sin(2 * Math.PI * (f0Base / 35) * u);
      wave.push(s * env);
    }
    return {
      wave,
      f0: fallbackF0Contour(toneId, f0Base),
      formants: [selectedVowel.f1, selectedVowel.f2, selectedVowel.f3],
      toneDesc: `Thanh ${toneId}`,
    };
  }, [selectedVowel, toneId, f0Base]);

  // Draw Acoustic Waveform + 6-Tone F0 Pitch Contour managed by useCanvasViewport (zero getBoundingClientRect in rAF)
  const drawAcousticFrame = useCallback(
    (ctx: CanvasRenderingContext2D, frame: CanvasFrameInfo) => {
      if (mode !== 'ipa_acoustic') return;
      const W = Math.max(280, frame.width);
      const H = Math.max(150, frame.height);
      const phase = frame.time * 3;

      ctx.fillStyle = isDark ? '#020617' : '#f8fafc';
      ctx.fillRect(0, 0, W, H);

      const midX = W * 0.52;

      // Left half: Acoustic Waveform
      ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
      ctx.font = '700 10px ui-sans-serif, system-ui';
      ctx.fillText(`Sóng âm thanh /${selectedVowel.ipa}/ (F1=${acousticData.formants[0]}Hz · F2=${acousticData.formants[1]}Hz)`, 10, 16);

      const wy = H * 0.56;
      ctx.strokeStyle = isDark ? '#1e293b' : '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(10, wy);
      ctx.lineTo(midX - 10, wy);
      ctx.stroke();

      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const wArr = acousticData.wave;
      const wDen = Math.max(1, wArr.length - 1);
      for (let i = 0; i < wArr.length; i++) {
        const idx = wArr.length > 0 ? (i + (frame.isAnimating && !reduceMotion ? Math.floor(phase * 16) : 0)) % wArr.length : 0;
        const x = 10 + safeDiv(i, wDen, 0) * Math.max(40, midX - 20);
        const y = wy - (wArr[idx] ?? 0) * (H * 0.34);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Right half: Vietnamese 6-Tone F0 Pitch Contour
      const rx = midX + 12;
      const rw = Math.max(60, W - rx - 12);
      ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
      ctx.fillText(`Đường nét cao độ F0 (${acousticData.toneDesc || toneId})`, rx, 16);

      ctx.strokeStyle = isDark ? '#1e293b' : '#cbd5e1';
      ctx.strokeRect(rx, 26, rw, Math.max(40, H - 40));

      const minF = f0Base * 0.45;
      const maxF = f0Base * 1.65;
      const fDen = Math.max(1, acousticData.f0.length - 1);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      acousticData.f0.forEach((f, i) => {
        const x = rx + safeDiv(i, fDen, 0) * rw;
        const norm = clamp(safeDiv(f - minF, maxF - minF, 0.5), 0, 1);
        const y = 26 + Math.max(40, H - 40) - norm * Math.max(40, H - 40);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    },
    [mode, isDark, reduceMotion, acousticData, selectedVowel, toneId, f0Base],
  );

  const viewport = useCanvasViewport({
    playing: mode === 'ipa_acoustic' && playing && !reduceMotion,
    defaultWidth: 640,
    defaultHeight: 155,
    onFrame: mode === 'ipa_acoustic' ? drawAcousticFrame : undefined,
  });
  const effectiveReduce = reduceMotion || viewport.effectiveReducedMotion;

  useEffect(() => {
    if (mode === 'ipa_acoustic') {
      viewport.redraw();
    }
  }, [mode, drawAcousticFrame, viewport.redraw]);

  const speak = (text: string, lang = 'en-US') => {
    const ok = audio?.speakVoice(text, lang);
    if (!ok && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        window.speechSynthesis.speak(u);
      } catch (err) {
        console.warn('Browser speechSynthesis unavailable:', err);
      }
    }
    onEngineEvent?.('pronounce', { text, lang });
  };

  const handleLocalReset = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (err) {
        console.warn('speechSynthesis cancel failed:', err);
      }
    }
    setMode(initialMode);
    setVowelIdx(0);
    setToneId('sac');
    setTenseIdx(2);
    setShowPassive(false);
    setSubjIdx(0);
    setAuxIdx(0);
    setVerbIdx(0);
    setObjIdx(0);
    setTimeIdx(0);
    setPlaying(!effectiveReduce);
    for (const p of item.preset_params) {
      setParam(p.key, p.default);
    }
    viewport.resetClock();
  };

  // Normalize tongue position inside vocal tract SVG from F1/F2
  const tongueX = 72 + ((2400 - selectedVowel.f2) / 1600) * 62; // front (left) -> back (right)
  const tongueY = 70 + ((selectedVowel.f1 - 250) / 520) * 44; // close (high) -> open (low)

  // Sentence slot builder string (handles She + has/is agreement automatically!)
  const rawSubj = SUBJECT_SLOTS[subjIdx];
  const rawAux = AUX_SLOTS[auxIdx];
  const agreedAux =
    rawSubj === 'She' || rawSubj === 'The scientist'
      ? rawAux === 'have'
        ? 'has'
        : rawAux === 'are'
          ? 'is'
          : rawAux
      : rawAux;
  const verbList = VERB_SLOTS[rawAux] ?? VERB_SLOTS.will;
  const builtSentence = `${rawSubj} ${agreedAux} ${verbList[verbIdx % verbList.length]} ${OBJECT_SLOTS[objIdx]} ${TIME_SLOTS[timeIdx]}.`;
  const activeTense = TENSE_SPECS[tenseIdx] ?? TENSE_SPECS[0];

  return (
    <div
      className={`w-full rounded-2xl border overflow-hidden ${
        isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Top Mode Switcher */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b text-xs ${
          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-rose-50/50 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode('ipa_acoustic')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
              mode === 'ipa_acoustic'
                ? 'bg-rose-500 text-white font-semibold'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <Waves className="w-3.5 h-3.5" /> Ngữ âm IPA & Sóng F0
          </button>
          <button
            type="button"
            onClick={() => setMode('tense_sentence')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
              mode === 'tense_sentence'
                ? 'bg-rose-500 text-white font-semibold'
                : isDark
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <Clock className="w-3.5 h-3.5" /> Trục Thì & Ghép Câu
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {mode === 'ipa_acoustic' && (
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              disabled={effectiveReduce}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
              } disabled:opacity-40`}
            >
              {playing && !effectiveReduce ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'Tạm dừng' : 'Chạy sóng'}
            </button>
          )}
          <button
            type="button"
            onClick={handleLocalReset}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'
            }`}
            title="Đặt lại phòng ngữ âm & câu"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
          </button>
          <button
            type="button"
            onClick={() =>
              mode === 'ipa_acoustic'
                ? speak(selectedVowel.word, 'en-US')
                : speak(showPassive ? activeTense.passive : activeTense.example, 'en-US')
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-semibold"
          >
            <Volume2 className="w-3.5 h-3.5" />
            Phát âm {mode === 'ipa_acoustic' ? `“${selectedVowel.word}”` : 'câu mẫu'}
          </button>
        </div>
      </div>

      {mode === 'ipa_acoustic' ? (
        <div className="p-3 space-y-3">
          {/* Upper row: IPA Vowel Quadrilateral + Articulatory Vocal Tract SVG */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Vowel Quadrilateral */}
            <div className="md:col-span-7">
              <svg
                viewBox="0 0 340 215"
                className={`w-full h-[205px] rounded-xl border ${
                  isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                {/* Trapezoid outline */}
                <polygon
                  points="52,28 292,28 292,192 135,192"
                  fill="none"
                  stroke={isDark ? '#475569' : '#94a3b8'}
                  strokeWidth={2}
                />
                <line x1={80} y1={84} x2={292} y2={84} stroke={isDark ? '#334155' : '#cbd5e1'} strokeDasharray="4 4" />
                <line x1={108} y1={140} x2={292} y2={140} stroke={isDark ? '#334155' : '#cbd5e1'} strokeDasharray="4 4" />
                <line x1={172} y1={28} x2={212} y2={192} stroke={isDark ? '#334155' : '#cbd5e1'} strokeDasharray="4 4" />

                <text x={54} y={18} fontSize="10" fontWeight="700" fill={isDark ? '#94a3b8' : '#64748b'}>Trước (Front)</text>
                <text x={156} y={18} fontSize="10" fontWeight="700" fill={isDark ? '#94a3b8' : '#64748b'}>Giữa</text>
                <text x={252} y={18} fontSize="10" fontWeight="700" fill={isDark ? '#94a3b8' : '#64748b'}>Sau (Back)</text>

                {IPA_VOWELS.map((v, idx) => {
                  const active = idx === vowelIdx;
                  return (
                    <g
                      key={v.key}
                      className="cursor-pointer"
                      onClick={() => {
                        setVowelIdx(idx);
                        speak(v.word, 'en-US');
                      }}
                    >
                      <circle
                        cx={v.x}
                        cy={v.y}
                        r={active ? 17 : 13}
                        fill={active ? '#f43f5e' : isDark ? '#1e293b' : '#ffffff'}
                        stroke={active ? '#fda4af' : '#f43f5e'}
                        strokeWidth={2}
                      />
                      <text
                        x={v.x}
                        y={v.y + 4}
                        textAnchor="middle"
                        fontSize="12"
                        fontWeight="800"
                        fill={active ? '#ffffff' : isDark ? '#f8fafc' : '#0f172a'}
                      >
                        {v.ipa}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Vocal Tract Cross-Section */}
            <div className="md:col-span-5 flex flex-col gap-2">
              <svg
                viewBox="0 0 210 155"
                className={`w-full h-[145px] rounded-xl border ${
                  isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                {/* Head profile & palate */}
                <path
                  d="M 35 135 L 35 92 Q 35 42 105 32 Q 165 28 175 88 L 175 142"
                  fill="none"
                  stroke={isDark ? '#64748b' : '#475569'}
                  strokeWidth={2.5}
                />
                {/* Lips */}
                <ellipse
                  cx={38}
                  cy={88}
                  rx={selectedVowel.rounded ? 11 : 5}
                  ry={selectedVowel.rounded ? 11 : 13}
                  fill="rgba(244,63,94,0.28)"
                  stroke="#f43f5e"
                  strokeWidth={2}
                />
                {/* Dynamic Tongue Body controlled by F1/F2 */}
                <path
                  d={`M 55 136 Q ${tongueX} ${tongueY - 30} ${tongueX + 42} 136 Z`}
                  fill="rgba(244,63,94,0.52)"
                  stroke="#f43f5e"
                  strokeWidth={2}
                />
                <circle cx={tongueX} cy={tongueY} r={4.5} fill="#facc15" />
                <text x={12} y={18} fontSize="9.5" fontWeight="700" fill={isDark ? '#cbd5e1' : '#334155'}>
                  Thiết diện cơ quan phát âm
                </text>
                <text x={12} y={148} fontSize="9" fill="#38bdf8">
                  Môi: {selectedVowel.rounded ? 'Tròn môi' : 'Dẹt / Mở'} · Lưỡi: {selectedVowel.heightVi}
                </text>
              </svg>

              <div className="flex flex-wrap gap-1">
                {VN_TONES.map((tn) => (
                  <button
                    key={tn.id}
                    type="button"
                    onClick={() => {
                      setToneId(tn.id);
                      speak(tn.sample, 'vi-VN');
                    }}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                      toneId === tn.id
                        ? 'border-sky-500 bg-sky-500/20 text-sky-400'
                        : isDark
                          ? 'border-slate-700 text-slate-300'
                          : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {tn.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Lower row: Live Acoustic Waveform & 6-Tone F0 Pitch Contour */}
          <div ref={viewport.containerRef} className="h-[155px] w-full rounded-xl overflow-hidden border border-slate-800/40">
            <canvas ref={viewport.canvasRef} className="w-full h-full block" />
          </div>
        </div>
      ) : (
        /* Interactive 12-Tense Timeline + Sentence Slot Builder */
        <div className="p-4 space-y-4">
          {/* Tense Selector Pills */}
          <div className="flex flex-wrap gap-1.5">
            {TENSE_SPECS.map((ts, idx) => (
              <button
                key={ts.id}
                type="button"
                onClick={() => setTenseIdx(idx)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                  tenseIdx === idx
                    ? 'border-rose-500 bg-rose-500 text-white'
                    : isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-300'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                {ts.name}
              </button>
            ))}
          </div>

          {/* Visual Timeline SVG */}
          <svg
            viewBox="0 0 600 96"
            className={`w-full h-[94px] rounded-xl border ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <line x1={30} y1={52} x2={570} y2={52} stroke={isDark ? '#475569' : '#94a3b8'} strokeWidth={2.5} />
            <line x1={300} y1={18} x2={300} y2={82} stroke="#10b981" strokeWidth={2} strokeDasharray="4 3" />
            <text x={45} y={80} fontSize="10" fontWeight="700" fill="#94a3b8">PAST</text>
            <text x={300} y={14} textAnchor="middle" fontSize="10" fontWeight="800" fill="#10b981">NOW</text>
            <text x={555} y={80} textAnchor="end" fontSize="10" fontWeight="700" fill="#94a3b8">FUTURE</text>

            {/* Active Tense Span Bar */}
            <rect
              x={30 + (activeTense.span[0] / 100) * 540}
              y={42}
              width={Math.max(14, ((activeTense.span[1] - activeTense.span[0]) / 100) * 540)}
              height={20}
              rx={10}
              fill="rgba(244, 63, 94, 0.35)"
              stroke="#f43f5e"
              strokeWidth={2}
            />
            {activeTense.point !== undefined && (
              <circle cx={30 + (activeTense.point / 100) * 540} cy={52} r={8} fill="#f43f5e" stroke="#ffffff" strokeWidth={2} />
            )}
          </svg>

          {/* Formula & Active/Passive Transformation Card */}
          <div
            className={`rounded-xl border p-3 text-xs space-y-1.5 ${
              isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-rose-50/40 border-rose-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-rose-500">
                {activeTense.name} · <code className="font-mono">{activeTense.formula}</code>
              </span>
              <button
                type="button"
                onClick={() => setShowPassive((v) => !v)}
                className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                  showPassive
                    ? 'border-sky-500 bg-sky-500/20 text-sky-400'
                    : isDark
                      ? 'border-slate-700'
                      : 'border-slate-300'
                }`}
              >
                {showPassive ? 'Chuyển Chủ động (Active)' : 'Đổi Bị động (Passive)'}
              </button>
            </div>
            <p className="text-sm font-medium">
              {showPassive ? activeTense.passive : activeTense.example}
            </p>
          </div>

          {/* Interactive Click-to-Cycle Sentence Slot Builder */}
          <div
            className={`rounded-xl border p-3 space-y-2 ${
              isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="inline-flex items-center gap-1 text-sky-400">
                <Layers className="w-3.5 h-3.5" /> Ghép khung câu tương tác (Nhấp từng khối để đổi từ)
              </span>
              <button
                type="button"
                onClick={() => speak(builtSentence, 'en-US')}
                className="inline-flex items-center gap-1 text-sky-400 hover:underline"
              >
                <Volume2 className="w-3.5 h-3.5" /> Đọc câu đã ghép
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setSubjIdx((i) => (i + 1) % SUBJECT_SLOTS.length)}
                className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 border border-sky-500/40 font-semibold text-sky-300"
              >
                {rawSubj}
              </button>
              <button
                type="button"
                onClick={() => setAuxIdx((i) => (i + 1) % AUX_SLOTS.length)}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 font-semibold text-amber-300"
              >
                {agreedAux}
              </button>
              <button
                type="button"
                onClick={() => setVerbIdx((i) => (i + 1) % verbList.length)}
                className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 font-semibold text-rose-300"
              >
                {verbList[verbIdx % verbList.length]}
              </button>
              <button
                type="button"
                onClick={() => setObjIdx((i) => (i + 1) % OBJECT_SLOTS.length)}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 font-semibold text-emerald-300"
              >
                {OBJECT_SLOTS[objIdx]}
              </button>
              <button
                type="button"
                onClick={() => setTimeIdx((i) => (i + 1) % TIME_SLOTS.length)}
                className="px-2.5 py-1.5 rounded-lg bg-purple-500/20 border border-purple-500/40 font-semibold text-purple-300"
              >
                {TIME_SLOTS[timeIdx]}
              </button>
            </div>
            <div className="text-xs font-mono opacity-85 pt-1">→ {builtSentence}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LangIpaSentenceLabEngine;
