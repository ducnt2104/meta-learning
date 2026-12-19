import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CloudRain,
  Maximize2,
  Music2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Timer,
  Volume2,
  VolumeX,
  Wind,
  Waves,
} from 'lucide-react';
import { api } from '@/lib/api';
import { getGuestSessionId } from '@/lib/indexedDb';
import { useToast } from '@/contexts/ToastContext';
import { formatDurationSeconds } from '@/lib/format';

type AudioTrack = 'off' | 'brown' | 'pink' | 'white' | 'lofi';

interface DistractionEvent {
  reason: 'tab_switch' | 'window_blur' | 'afk';
  started_at: string;
  duration_seconds: number;
}

interface FocusPreset {
  id: string;
  label: string;
  focus: number;
  brk: number;
}

const PRESETS: FocusPreset[] = [
  { id: '15/3', label: '15/3 Sprint', focus: 15, brk: 3 },
  { id: '25/5', label: '25/5', focus: 25, brk: 5 },
  { id: '50/10', label: '50/10', focus: 50, brk: 10 },
  { id: '90/20', label: '90/20', focus: 90, brk: 20 },
];

const STORAGE_KEY = 'metalearn_deep_focus_v25';

function playTone(ctx: AudioContext, f1: number, f2: number, vol = 0.14, dur = 0.85) {
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f1, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(f2, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(vol, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.05);
  } catch {
    // ignore
  }
}

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function StudyFocusBar({
  variant = 'floating',
  onToggleZen,
  zenMode = false,
}: {
  variant?: 'sidebar' | 'floating';
  onToggleZen?: () => void;
  zenMode?: boolean;
}) {
  const toast = useToast();
  const saved = useRef(loadSavedState()).current;

  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<'focus' | 'break'>(saved?.mode === 'break' ? 'break' : 'focus');
  const [presetId, setPresetId] = useState<string>(saved?.presetId || '25/5');
  const [focusMinutes, setFocusMinutes] = useState<number>(saved?.focusMinutes || 25);
  const [breakMinutes, setBreakMinutes] = useState<number>(saved?.breakMinutes || 5);
  const [goalTopic, setGoalTopic] = useState<string>(saved?.goalTopic || '');
  const [secondsLeft, setSecondsLeft] = useState<number>(saved?.secondsLeft || 25 * 60);
  const [running, setRunning] = useState<boolean>(false);
  const [cycles, setCycles] = useState<number>(saved?.cycles || 0);

  // Deep Focus Distraction Guard
  const [strictMode, setStrictMode] = useState<boolean>(saved?.strictMode ?? false);
  const [maxDistractions, setMaxDistractions] = useState<number>(saved?.maxDistractions || 3);
  const [graceSec, setGraceSec] = useState<number>(saved?.graceSec || 5);
  const [guardEnabled, setGuardEnabled] = useState<boolean>(saved?.guardEnabled ?? true);
  const [effectiveFocusSec, setEffectiveFocusSec] = useState<number>(0);
  const [totalElapsedSec, setTotalElapsedSec] = useState<number>(0);
  const [distractions, setDistractions] = useState<DistractionEvent[]>([]);
  const [brokenFocus, setBrokenFocus] = useState<boolean>(false);
  const [lastSummary, setLastSummary] = useState<{ purity: number; count: number; effective: number; broken: boolean } | null>(null);

  // Zero-network Web Audio Synth
  const [track, setTrack] = useState<AudioTrack>('off');
  const [volume, setVolume] = useState(0.35);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const stopFnsRef = useRef<Array<() => void>>([]);
  const endTimeRef = useRef<number | null>(null);
  const sessionStartIsoRef = useRef<string>('');
  const awayStartedMsRef = useRef<number | null>(null);
  const lastActivityMsRef = useRef<number>(Date.now());
  const isDistractedNowRef = useRef<boolean>(false);
  const effectiveRef = useRef<number>(0);
  const totalRef = useRef<number>(0);
  const distractionsRef = useRef<DistractionEvent[]>([]);
  const brokenRef = useRef<boolean>(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  effectiveRef.current = effectiveFocusSec;
  totalRef.current = totalElapsedSec;
  distractionsRef.current = distractions;
  brokenRef.current = brokenFocus;

  const purityPercent =
    totalElapsedSec === 0 ? 100 : Math.round((Math.min(effectiveFocusSec, totalElapsedSec) / totalElapsedSec) * 1000) / 10;

  // Persist user preferences in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ mode, presetId, focusMinutes, breakMinutes, goalTopic, secondsLeft, cycles, strictMode, maxDistractions, graceSec, guardEnabled })
      );
    } catch {
      // ignore
    }
  }, [mode, presetId, focusMinutes, breakMinutes, goalTopic, secondsLeft, cycles, strictMode, maxDistractions, graceSec, guardEnabled]);

  const stopAmbientAudio = useCallback(() => {
    for (const fn of stopFnsRef.current) {
      try { fn(); } catch { /* ignore */ }
    }
    stopFnsRef.current = [];
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      masterGainRef.current = null;
    }
  }, []);

  useEffect(() => () => stopAmbientAudio(), [stopAmbientAudio]);

  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      masterGainRef.current.gain.setTargetAtTime(volume * 0.28, audioCtxRef.current.currentTime, 0.08);
    }
  }, [volume]);

  const playAlertChime = useCallback((isWarning = false) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const live = audioCtxRef.current;
      if (live && live.state !== 'closed') {
        live.resume?.().catch(() => {});
        playTone(live, isWarning ? 392 : 523.25, isWarning ? 293.66 : 659.25, isWarning ? 0.16 : 0.14);
      } else {
        const ctx = new AudioCtx();
        ctx.resume?.().catch(() => {});
        playTone(ctx, isWarning ? 392 : 523.25, isWarning ? 293.66 : 659.25, isWarning ? 0.16 : 0.14);
        window.setTimeout(() => ctx.close().catch(() => {}), 1100);
      }
    } catch {
      // ignore
    }
  }, []);

  const selectTrack = useCallback(
    (next: AudioTrack) => {
      stopAmbientAudio();
      setTrack(next);
      if (next === 'off') return;
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        ctx.resume?.().catch(() => {});
        const master = ctx.createGain();
        master.gain.value = volume * 0.28;
        master.connect(ctx.destination);
        audioCtxRef.current = ctx;
        masterGainRef.current = master;

        if (next === 'brown' || next === 'pink' || next === 'white') {
          const sampleRate = ctx.sampleRate;
          const bufferSize = sampleRate * 2;
          const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
          const data = buffer.getChannelData(0);
          let b0 = 0, b1 = 0, b2 = 0, lastOut = 0;
          for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            if (next === 'brown') {
              lastOut = (lastOut + 0.025 * white) / 1.025;
              data[i] = lastOut * 2.8;
            } else if (next === 'pink') {
              b0 = 0.997 * b0 + white * 0.029;
              b1 = 0.985 * b1 + white * 0.032;
              b2 = 0.95 * b2 + white * 0.048;
              data[i] = (b0 + b1 + b2 + white * 0.018) * 1.4;
            } else {
              data[i] = white * 0.35;
            }
          }
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = next === 'brown' ? 520 : next === 'pink' ? 980 : 1600;
          src.connect(filter);
          filter.connect(master);
          src.start();
          stopFnsRef.current.push(() => { src.stop(); src.disconnect(); filter.disconnect(); });
        } else {
          const chords = [
            [261.63, 329.63, 392.0, 493.88],
            [220.0, 261.63, 329.63, 392.0],
            [174.61, 220.0, 261.63, 392.0],
            [196.0, 246.94, 293.66, 392.0],
          ];
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 500;
          filter.connect(master);
          let idx = 0;
          let voices: Array<{ osc: OscillatorNode; g: GainNode }> = [];
          const playChord = () => {
            const now = ctx.currentTime;
            voices.forEach(({ osc, g }) => {
              try { g.gain.setTargetAtTime(0.0001, now, 0.05); osc.stop(now + 0.25); } catch { /* ignore */ }
            });
            voices = [];
            chords[idx++ % chords.length].forEach((f, i) => {
              const osc = ctx.createOscillator();
              const g = ctx.createGain();
              osc.type = i === 0 ? 'sine' : 'triangle';
              osc.frequency.value = f * 0.5;
              g.gain.setValueAtTime(0.001, now);
              g.gain.linearRampToValueAtTime(0.11, now + 0.7);
              g.gain.exponentialRampToValueAtTime(0.04, now + 3.5);
              osc.connect(g);
              g.connect(filter);
              osc.start();
              voices.push({ osc, g });
            });
          };
          playChord();
          const timer = window.setInterval(playChord, 3800);
          stopFnsRef.current.push(() => {
            window.clearInterval(timer);
            voices.forEach(({ osc, g }) => { try { osc.stop(); osc.disconnect(); g.disconnect(); } catch { /* ignore */ } });
            filter.disconnect();
          });
        }
      } catch {
        setTrack('off');
      }
    },
    [stopAmbientAudio, volume]
  );

  const persistSession = useCallback(
    (completed: boolean, broken: boolean) => {
      const total = Math.max(1, totalRef.current);
      const eff = Math.min(total, effectiveRef.current);
      const events = distractionsRef.current;
      const purity = Math.round((eff / total) * 1000) / 10;
      setLastSummary({ purity, count: events.length, effective: eff, broken });
      api
        .post('/api/focus/sessions', {
          guest_session_id: getGuestSessionId(),
          topic: goalTopic.trim(),
          preset: presetId,
          planned_seconds: focusMinutes * 60,
          total_session_seconds: total,
          effective_focus_seconds: eff,
          distraction_count: events.length,
          distraction_seconds: events.reduce((a, e) => a + e.duration_seconds, 0),
          strict_mode: strictMode,
          broken_focus: broken,
          ambient_track: track,
          distraction_events: events,
          completed,
          started_at: sessionStartIsoRef.current || new Date().toISOString(),
          ended_at: new Date().toISOString(),
        })
        .catch(() => {});
    },
    [goalTopic, presetId, focusMinutes, strictMode, track]
  );

  // Command Palette quick trigger hook
  useEffect(() => {
    const onQuickStart = (ev: Event) => {
      const detail = (ev as CustomEvent<{ minutes?: number; brk?: number }>).detail;
      const mins = detail?.minutes || 25;
      const brk = detail?.brk || 5;
      setMode('focus');
      setFocusMinutes(mins);
      setBreakMinutes(brk);
      setPresetId(`${mins}/${brk}`);
      setSecondsLeft(mins * 60);
      setEffectiveFocusSec(0);
      setTotalElapsedSec(0);
      setDistractions([]);
      setBrokenFocus(false);
      sessionStartIsoRef.current = new Date().toISOString();
      endTimeRef.current = Date.now() + mins * 60 * 1000;
      setRunning(true);
      setExpanded(true);
      toast.info(`Đã bắt đầu phiên Deep Focus ${mins} phút!`);
    };
    window.addEventListener('metalearn:start-pomodoro', onQuickStart);
    return () => window.removeEventListener('metalearn:start-pomodoro', onQuickStart);
  }, [toast]);

  // Close expanded popover on outside click
  useEffect(() => {
    if (!expanded) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [expanded]);

  // Wall-clock tick + Effective Focus vs Distraction/AFK Guard
  useEffect(() => {
    if (!running) {
      endTimeRef.current = null;
      return;
    }
    if (endTimeRef.current === null) {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
    }
    if (!sessionStartIsoRef.current) {
      sessionStartIsoRef.current = new Date().toISOString();
    }

    const markActivity = () => {
      lastActivityMsRef.current = Date.now();
    };
    const recordDistraction = (reason: 'tab_switch' | 'window_blur' | 'afk', durationSec: number) => {
      if (durationSec < graceSec) return;
      const ev: DistractionEvent = {
        reason,
        started_at: new Date(Date.now() - durationSec * 1000).toISOString(),
        duration_seconds: Math.round(durationSec),
      };
      setDistractions((prev) => {
        const next = [...prev, ev];
        if (strictMode && next.length >= maxDistractions && !brokenRef.current) {
          setBrokenFocus(true);
          toast.error(`Strict Mode: Rời màn hình ${next.length} lần — phiên đã đánh dấu gián đoạn (Broken Focus)!`);
        }
        return next;
      });
      playAlertChime(true);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification('MetaLearn Deep Focus', {
            body: `Bạn vừa rời phiên học ${Math.round(durationSec)}s. Quay lại để giữ Focus Purity Score cao nhé!`,
          });
        } catch { /* ignore */ }
      }
    };

    const handleAwayStart = () => {
      if (!guardEnabled || mode !== 'focus') return;
      if (awayStartedMsRef.current === null) {
        awayStartedMsRef.current = Date.now();
        isDistractedNowRef.current = true;
      }
    };
    const handleAwayEnd = (reason: 'tab_switch' | 'window_blur') => {
      if (awayStartedMsRef.current !== null) {
        const awaySec = (Date.now() - awayStartedMsRef.current) / 1000;
        awayStartedMsRef.current = null;
        isDistractedNowRef.current = false;
        if (guardEnabled && mode === 'focus' && awaySec >= graceSec) {
          recordDistraction(reason, awaySec);
        }
      }
    };

    const onVis = () => {
      if (document.hidden) handleAwayStart();
      else handleAwayEnd('tab_switch');
    };
    const onBlur = () => handleAwayStart();
    const onFocus = () => handleAwayEnd('window_blur');

    window.addEventListener('mousemove', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity, { passive: true });
    window.addEventListener('scroll', markActivity, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);

    const t = window.setInterval(() => {
      if (endTimeRef.current === null) return;
      const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (mode === 'focus') {
        setTotalElapsedSec((prev) => prev + 1);
        const isAfk = guardEnabled && Date.now() - lastActivityMsRef.current > 180_000; // >3 min idle
        if (!isDistractedNowRef.current && !isAfk) {
          setEffectiveFocusSec((prev) => prev + 1);
        } else if (isAfk && !isDistractedNowRef.current) {
          isDistractedNowRef.current = true;
          recordDistraction('afk', 180);
        }
      }
    }, 1000);

    return () => {
      window.clearInterval(t);
      window.removeEventListener('mousemove', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.removeEventListener('scroll', markActivity);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, mode, guardEnabled, graceSec, strictMode, maxDistractions]);

  // Complete cycle
  useEffect(() => {
    if (!running || secondsLeft > 0) return;
    playAlertChime(false);
    if (mode === 'focus') {
      persistSession(true, brokenRef.current);
      setCycles((c) => c + 1);
      const nextSec = breakMinutes * 60;
      endTimeRef.current = Date.now() + nextSec * 1000;
      setMode('break');
      setSecondsLeft(nextSec);
      toast.success('Hoàn thành 1 phiên tập trung! Nghỉ ngơi nhẹ nhàng nhé.');
    } else {
      const nextSec = focusMinutes * 60;
      endTimeRef.current = Date.now() + nextSec * 1000;
      setEffectiveFocusSec(0);
      setTotalElapsedSec(0);
      setDistractions([]);
      setBrokenFocus(false);
      sessionStartIsoRef.current = new Date().toISOString();
      setMode('focus');
      setSecondsLeft(nextSec);
    }
  }, [running, secondsLeft, mode, focusMinutes, breakMinutes, persistSession, playAlertChime, toast]);

  const applyPreset = (p: FocusPreset) => {
    endTimeRef.current = null;
    setRunning(false);
    setPresetId(p.id);
    setFocusMinutes(p.focus);
    setBreakMinutes(p.brk);
    setMode('focus');
    setSecondsLeft(p.focus * 60);
    setEffectiveFocusSec(0);
    setTotalElapsedSec(0);
    setDistractions([]);
    setBrokenFocus(false);
  };

  const toggleRunning = () => {
    setRunning((prev) => {
      if (!prev) {
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          Notification.requestPermission().catch(() => {});
        }
        const base = secondsLeft > 0 ? secondsLeft : (mode === 'focus' ? focusMinutes : breakMinutes) * 60;
        if (secondsLeft <= 0) setSecondsLeft(base);
        if (totalElapsedSec === 0) sessionStartIsoRef.current = new Date().toISOString();
        lastActivityMsRef.current = Date.now();
        endTimeRef.current = Date.now() + base * 1000;
        return true;
      }
      endTimeRef.current = null;
      return false;
    });
  };

  const resetTimer = () => {
    if (totalElapsedSec >= 60 && mode === 'focus') {
      persistSession(false, brokenFocus);
    }
    endTimeRef.current = null;
    setRunning(false);
    setEffectiveFocusSec(0);
    setTotalElapsedSec(0);
    setDistractions([]);
    setBrokenFocus(false);
    setSecondsLeft((mode === 'focus' ? focusMinutes : breakMinutes) * 60);
  };

  const popoverPanel = expanded && (
    <div
      className={`w-80 space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 text-xs shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 ${
        variant === 'sidebar'
          ? 'absolute bottom-0 left-full z-[90] ml-2'
          : 'absolute bottom-full left-0 z-[90] mb-2'
      }`}
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="font-semibold text-zinc-900 dark:text-zinc-100">Deep Focus Engine</p>
          <p className="text-[11px] text-zinc-500">
            Purity: <strong className={`font-mono ${purityPercent >= 85 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}`}>{purityPercent}%</strong> • Phân tâm: <strong className="font-mono">{distractions.length}</strong>
          </p>
        </div>
        <button type="button" onClick={resetTimer} className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" title="Đặt lại & lưu phiên">
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Goal Input */}
      <input
        className="input py-1.5 text-xs"
        placeholder="Mục tiêu phiên học (vd: DP C++ Knapsack)"
        value={goalTopic}
        onChange={(e) => setGoalTopic(e.target.value)}
      />

      {/* Presets */}
      <div className="grid grid-cols-4 gap-1">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p)}
            className={`rounded-lg border py-1 text-[10px] font-semibold transition-colors ${
              presetId === p.id
                ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/60 dark:text-accent-300'
                : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Focus / Break & Strict Guard */}
      <div className="space-y-1.5 rounded-xl border border-zinc-200 bg-zinc-50/70 p-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
        <label className="flex items-center justify-between text-[11px]">
          <span>Chống rời tab / AFK (ân hạn {graceSec}s)</span>
          <input type="checkbox" checked={guardEnabled} onChange={(e) => setGuardEnabled(e.target.checked)} className="rounded" />
        </label>
        <label className="flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1">
            <ShieldAlert className="h-3 w-3 text-rose-500" /> Strict Mode (tối đa {maxDistractions} lần)
          </span>
          <input type="checkbox" checked={strictMode} onChange={(e) => setStrictMode(e.target.checked)} className="rounded" />
        </label>
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[10px] text-zinc-500">Ân hạn (giây)</span>
          <div className="flex gap-1">
            {[5, 10].map((g) => (
              <button key={g} type="button" onClick={() => setGraceSec(g)} className={`rounded border px-2 py-0.5 text-[10px] ${graceSec === g ? 'border-accent-500 text-accent-600' : 'border-zinc-300 dark:border-zinc-700'}`}>{g}s</button>
            ))}
          </div>
          <span className="text-[10px] text-zinc-500">Max K</span>
          <input type="number" min={1} max={10} value={maxDistractions} onChange={(e) => setMaxDistractions(Math.max(1, Number(e.target.value) || 3))} className="w-10 rounded border border-zinc-300 bg-white px-1 py-0.5 text-center text-[10px] dark:border-zinc-700 dark:bg-zinc-900" />
        </div>
      </div>

      {onToggleZen && (
        <button
          type="button"
          onClick={() => {
            onToggleZen();
            if (!zenMode) document.documentElement.requestFullscreen?.().catch(() => {});
            else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
          }}
          className={`flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition-colors ${
            zenMode
              ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
              : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800'
          }`}
        >
          <Maximize2 className="h-3.5 w-3.5" />
          {zenMode ? 'Thoát chế độ Zen Focus' : 'Bật chế độ Zen Lock (Ẩn sidebar)'}
        </button>
      )}

      {brokenFocus && (
        <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          Phiên này đã bị đánh dấu <strong>Broken Focus</strong> do vượt quá {maxDistractions} lần rời tab.
        </p>
      )}

      {lastSummary && (
        <div className="rounded-lg bg-emerald-50/80 px-2.5 py-1.5 text-[11px] text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          Phiên gần nhất: Tập trung thực <strong>{formatDurationSeconds(lastSummary.effective)}</strong> • Purity <strong>{lastSummary.purity}%</strong> ({lastSummary.count} phân tâm)
        </div>
      )}

      {/* Ambient Web Audio Synth */}
      <div className="space-y-1.5 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-zinc-800 dark:text-zinc-200">Âm thanh nền (Web Audio)</span>
          {track !== 'off' && (
            <button type="button" onClick={() => selectTrack('off')} className="inline-flex items-center gap-1 text-[10px] text-rose-600 hover:underline">
              <VolumeX className="h-3 w-3" /> Tắt
            </button>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {[
            { id: 'brown' as AudioTrack, label: 'Mưa', icon: CloudRain },
            { id: 'pink' as AudioTrack, label: 'Pink', icon: Waves },
            { id: 'white' as AudioTrack, label: 'White', icon: Wind },
            { id: 'lofi' as AudioTrack, label: 'Lo-fi', icon: Music2 },
          ].map((opt) => {
            const Icon = opt.icon;
            const active = track === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => selectTrack(active ? 'off' : opt.id)}
                className={`flex flex-col items-center gap-0.5 rounded-lg border py-1.5 text-[10px] font-medium ${
                  active
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {opt.label}
              </button>
            );
          })}
        </div>
        {track !== 'off' && (
          <div className="flex items-center gap-2">
            <Volume2 className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <input type="range" min={0.05} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="w-full accent-emerald-600" />
          </div>
        )}
      </div>

      <p className="flex items-center justify-between text-[10px] text-zinc-400">
        <span>Chu kỳ hoàn thành: <strong className="font-mono text-zinc-700 dark:text-zinc-200">{cycles}</strong></span>
        <span className="inline-flex items-center gap-1"><Sparkles className="h-3 w-3" /> Zero-network audio</span>
      </p>
    </div>
  );

  if (variant === 'sidebar') {
    return (
      <div ref={containerRef} className="relative mb-2.5">
        <div className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${brokenFocus ? 'border-rose-300 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30' : 'border-zinc-200 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-900/90'}`}>
          <button
            type="button"
            onClick={toggleRunning}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-600 text-white hover:bg-accent-700"
            title={running ? 'Tạm dừng Deep Focus' : 'Bắt đầu Deep Focus'}
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="flex min-w-0 flex-1 items-center justify-between gap-1 text-xs font-medium text-zinc-800 dark:text-zinc-100"
            aria-expanded={expanded}
          >
            <span className="flex items-center gap-1.5">
              <Timer className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
              <span className="font-mono font-semibold tabular-nums">{formatDurationSeconds(secondsLeft)}</span>
              <span className="text-[10px] text-zinc-500">{mode === 'focus' ? 'Học' : 'Nghỉ'}</span>
            </span>
            <span className="flex items-center gap-1">
              {totalElapsedSec > 0 && (
                <span className="rounded bg-emerald-100 px-1 py-0.5 font-mono text-[9px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  {Math.round(purityPercent)}%
                </span>
              )}
              {track !== 'off' && <Volume2 className="h-3 w-3 text-emerald-500" />}
              {expanded ? <ChevronDown className="h-3.5 w-3.5 text-zinc-400" /> : <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />}
            </span>
          </button>
        </div>
        {popoverPanel}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="no-print fixed bottom-4 left-4 z-50 w-fit max-w-[calc(100vw-2rem)]" data-no-print="true">
      {popoverPanel}
      <div className="flex items-center gap-2 rounded-2xl border border-zinc-200 bg-white/95 px-3 py-2 shadow-lg dark:border-zinc-800 dark:bg-zinc-900/95">
        <button
          type="button"
          onClick={toggleRunning}
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-600 text-white hover:bg-accent-700"
          aria-label={running ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro'}
        >
          {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="flex items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-100"
        >
          <Timer className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
          <span className="font-mono font-semibold tabular-nums">{formatDurationSeconds(secondsLeft)}</span>
          <span className="text-[11px] text-zinc-500">{mode === 'focus' ? 'Học' : 'Nghỉ'}</span>
          {expanded ? <ChevronDown className="h-3.5 w-3.5 text-zinc-400" /> : <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />}
        </button>
      </div>
    </div>
  );
}
