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
  Timer,
  TreePine,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '@/lib/api';
import { getGuestSessionId } from '@/lib/indexedDb';
import { useToast } from '@/contexts/ToastContext';
import { awardMetaLearnCoin } from '@/contexts/EconomyContext';
import { formatDurationSeconds } from '@/lib/format';

type AmbientTrack = 'off' | 'rain' | 'forest' | 'lofi';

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
  { id: '15/3', label: '15/3', focus: 15, brk: 3 },
  { id: '25/5', label: '25/5', focus: 25, brk: 5 },
  { id: '50/10', label: '50/10', focus: 50, brk: 10 },
  { id: '90/20', label: '90/20', focus: 90, brk: 20 },
];

const AMBIENT_TRACKS: Array<{
  id: Exclude<AmbientTrack, 'off'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'rain', label: 'Mưa nhẹ', icon: CloudRain },
  { id: 'forest', label: 'Rừng đêm', icon: TreePine },
  { id: 'lofi', label: 'Lo-fi không lời', icon: Music2 },
];

const STORAGE_KEY = 'metalearn_focus_bar_v2';

function playChime(ctx: AudioContext, f1: number, f2: number, vol = 0.12, dur = 0.75) {
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f1, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(f2, ctx.currentTime + 0.16);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(vol, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.05);
  } catch {
    // ignore audio errors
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

export interface StudyFocusBarProps {
  variant?: 'sidebar' | 'floating' | 'embedded' | 'topbar';
  onToggleZen?: () => void;
  zenMode?: boolean;
  /** When `variant="floating"`, keeps mobile clear of bottom navigation unless explicitly opted in. */
  showOnMobile?: boolean;
  className?: string;
}

export function StudyFocusBar({
  variant = 'floating',
  onToggleZen,
  zenMode = false,
  showOnMobile = false,
  className = '',
}: StudyFocusBarProps) {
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
  const [guardEnabled, setGuardEnabled] = useState<boolean>(saved?.guardEnabled ?? false);
  const [effectiveFocusSec, setEffectiveFocusSec] = useState<number>(0);
  const [totalElapsedSec, setTotalElapsedSec] = useState<number>(0);
  const [distractions, setDistractions] = useState<DistractionEvent[]>([]);

  // Strictly OFF by default — user explicitly opts in
  const [track, setTrack] = useState<AmbientTrack>('off');
  const [volume, setVolume] = useState<number>(0.35);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const stopFnsRef = useRef<Array<() => void>>([]);
  const endTimeRef = useRef<number | null>(null);
  const sessionStartIsoRef = useRef<string>('');
  const awayStartedMsRef = useRef<number | null>(null);
  const isDistractedNowRef = useRef<boolean>(false);
  const effectiveRef = useRef<number>(0);
  const totalRef = useRef<number>(0);
  const distractionsRef = useRef<DistractionEvent[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  effectiveRef.current = effectiveFocusSec;
  totalRef.current = totalElapsedSec;
  distractionsRef.current = distractions;

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ mode, presetId, focusMinutes, breakMinutes, goalTopic, secondsLeft, cycles, guardEnabled })
      );
    } catch {
      // ignore
    }
  }, [mode, presetId, focusMinutes, breakMinutes, goalTopic, secondsLeft, cycles, guardEnabled]);

  const stopAmbientAudio = useCallback(() => {
    for (const fn of stopFnsRef.current) {
      try {
        fn();
      } catch {
        // ignore
      }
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
      masterGainRef.current.gain.setTargetAtTime(volume * 0.25, audioCtxRef.current.currentTime, 0.08);
    }
  }, [volume]);

  const playAlertChime = useCallback((isWarning = false) => {
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const live = audioCtxRef.current;
      if (live && live.state !== 'closed') {
        live.resume?.().catch(() => {});
        playChime(live, isWarning ? 392 : 523.25, isWarning ? 293.66 : 659.25);
      } else {
        const ctx = new AudioCtx();
        ctx.resume?.().catch(() => {});
        playChime(ctx, isWarning ? 392 : 523.25, isWarning ? 293.66 : 659.25);
        window.setTimeout(() => ctx.close().catch(() => {}), 950);
      }
    } catch {
      // ignore
    }
  }, []);

  const selectTrack = useCallback(
    (next: AmbientTrack) => {
      stopAmbientAudio();
      setTrack(next);
      if (next === 'off') return;
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        ctx.resume?.().catch(() => {});
        const master = ctx.createGain();
        master.gain.value = volume * 0.25;
        master.connect(ctx.destination);
        audioCtxRef.current = ctx;
        masterGainRef.current = master;

        if (next === 'rain') {
          const sampleRate = ctx.sampleRate;
          const buffer = ctx.createBuffer(1, sampleRate * 3, sampleRate);
          const data = buffer.getChannelData(0);
          let b0 = 0;
          let b1 = 0;
          let b2 = 0;
          for (let i = 0; i < data.length; i++) {
            const w = Math.random() * 2 - 1;
            b0 = 0.996 * b0 + w * 0.032;
            b1 = 0.985 * b1 + w * 0.03;
            b2 = 0.94 * b2 + w * 0.045;
            data[i] = (b0 + b1 + b2) * 1.2;
          }
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 780;
          src.connect(filter);
          filter.connect(master);
          src.start();
          stopFnsRef.current.push(() => {
            src.stop();
            src.disconnect();
            filter.disconnect();
          });
        } else if (next === 'forest') {
          // Gentle night forest breeze + soft distant harmonic shimmer
          const sampleRate = ctx.sampleRate;
          const buffer = ctx.createBuffer(1, sampleRate * 4, sampleRate);
          const data = buffer.getChannelData(0);
          let last = 0;
          for (let i = 0; i < data.length; i++) {
            const w = Math.random() * 2 - 1;
            last = (last + 0.018 * w) / 1.018;
            const sway = 0.72 + 0.28 * Math.sin((i / sampleRate) * 0.45);
            data[i] = last * 2.4 * sway;
          }
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = 340;
          filter.Q.value = 0.7;
          src.connect(filter);
          filter.connect(master);
          src.start();

          // Soft night chime pulse every few seconds
          const chirpTimer = window.setInterval(() => {
            if (ctx.state !== 'running') return;
            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = 2850 + Math.random() * 240;
            g.gain.setValueAtTime(0.0001, now);
            g.gain.linearRampToValueAtTime(0.014, now + 0.05);
            g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
            osc.connect(g);
            g.connect(master);
            osc.start(now);
            osc.stop(now + 0.25);
          }, 2600);

          stopFnsRef.current.push(() => {
            window.clearInterval(chirpTimer);
            src.stop();
            src.disconnect();
            filter.disconnect();
          });
        } else {
          // Lo-fi instrumental warm chords
          const chords = [
            [261.63, 329.63, 392.0, 493.88],
            [220.0, 261.63, 329.63, 392.0],
            [174.61, 220.0, 261.63, 329.63],
            [196.0, 246.94, 293.66, 392.0],
          ];
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 460;
          filter.connect(master);
          let idx = 0;
          let voices: Array<{ osc: OscillatorNode; g: GainNode }> = [];
          const playChord = () => {
            const now = ctx.currentTime;
            voices.forEach(({ osc, g }) => {
              try {
                g.gain.setTargetAtTime(0.0001, now, 0.05);
                osc.stop(now + 0.25);
              } catch {
                // ignore
              }
            });
            voices = [];
            chords[idx++ % chords.length].forEach((f, i) => {
              const osc = ctx.createOscillator();
              const g = ctx.createGain();
              osc.type = i === 0 ? 'sine' : 'triangle';
              osc.frequency.value = f * 0.5;
              g.gain.setValueAtTime(0.001, now);
              g.gain.linearRampToValueAtTime(0.095, now + 0.75);
              g.gain.exponentialRampToValueAtTime(0.035, now + 3.6);
              osc.connect(g);
              g.connect(filter);
              osc.start();
              voices.push({ osc, g });
            });
          };
          playChord();
          const timer = window.setInterval(playChord, 3900);
          stopFnsRef.current.push(() => {
            window.clearInterval(timer);
            voices.forEach(({ osc, g }) => {
              try {
                osc.stop();
                osc.disconnect();
                g.disconnect();
              } catch {
                // ignore
              }
            });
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
    (completed: boolean) => {
      const total = Math.max(1, totalRef.current);
      const eff = Math.min(total, effectiveRef.current);
      const events = distractionsRef.current;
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
          strict_mode: false,
          broken_focus: false,
          ambient_track: track,
          distraction_events: events,
          completed,
          started_at: sessionStartIsoRef.current || new Date().toISOString(),
          ended_at: new Date().toISOString(),
        })
        .catch(() => {});
    },
    [goalTopic, presetId, focusMinutes, track]
  );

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
      sessionStartIsoRef.current = new Date().toISOString();
      endTimeRef.current = Date.now() + mins * 60 * 1000;
      setRunning(true);
      setExpanded(true);
      toast.info(`Đã bắt đầu phiên tập trung ${mins} phút.`);
    };
    window.addEventListener('metalearn:start-pomodoro', onQuickStart);
    return () => window.removeEventListener('metalearn:start-pomodoro', onQuickStart);
  }, [toast]);

  useEffect(() => {
    if (!expanded || variant === 'embedded') return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [expanded, variant]);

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

    const onVis = () => {
      if (!guardEnabled || mode !== 'focus') return;
      if (document.hidden) {
        awayStartedMsRef.current = Date.now();
        isDistractedNowRef.current = true;
      } else if (awayStartedMsRef.current !== null) {
        const awaySec = (Date.now() - awayStartedMsRef.current) / 1000;
        awayStartedMsRef.current = null;
        isDistractedNowRef.current = false;
        if (awaySec >= 5) {
          setDistractions((prev) => [
            ...prev,
            {
              reason: 'tab_switch',
              started_at: new Date(Date.now() - awaySec * 1000).toISOString(),
              duration_seconds: Math.round(awaySec),
            },
          ]);
          playAlertChime(true);
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);

    const t = window.setInterval(() => {
      if (endTimeRef.current === null) return;
      const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (mode === 'focus') {
        setTotalElapsedSec((prev) => prev + 1);
        if (!isDistractedNowRef.current) {
          setEffectiveFocusSec((prev) => prev + 1);
        }
      }
    }, 1000);

    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [running, mode, guardEnabled, secondsLeft, playAlertChime]);

  useEffect(() => {
    if (!running || secondsLeft > 0) return;
    playAlertChime(false);
    if (mode === 'focus') {
      persistSession(true);
      awardMetaLearnCoin({
        reason: 'pomodoro_complete',
        idempotencyKey: `pomo_${sessionStartIsoRef.current || Date.now()}_${focusMinutes}`,
        label: 'Hoàn thành phiên tập trung Pomodoro (+25 MLC)',
      });
      setCycles((c) => c + 1);
      const nextSec = breakMinutes * 60;
      endTimeRef.current = Date.now() + nextSec * 1000;
      setMode('break');
      setSecondsLeft(nextSec);
      toast.success('Hoàn thành phiên tập trung! Hãy nghỉ mắt vài phút nhé.');
    } else {
      const nextSec = focusMinutes * 60;
      endTimeRef.current = Date.now() + nextSec * 1000;
      setEffectiveFocusSec(0);
      setTotalElapsedSec(0);
      setDistractions([]);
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
  };

  const toggleRunning = () => {
    setRunning((prev) => {
      if (!prev) {
        const base = secondsLeft > 0 ? secondsLeft : (mode === 'focus' ? focusMinutes : breakMinutes) * 60;
        if (secondsLeft <= 0) setSecondsLeft(base);
        if (totalElapsedSec === 0) sessionStartIsoRef.current = new Date().toISOString();
        endTimeRef.current = Date.now() + base * 1000;
        return true;
      }
      endTimeRef.current = null;
      return false;
    });
  };

  const resetTimer = () => {
    if (totalElapsedSec >= 60 && mode === 'focus') {
      persistSession(false);
    }
    endTimeRef.current = null;
    setRunning(false);
    setEffectiveFocusSec(0);
    setTotalElapsedSec(0);
    setDistractions([]);
    setSecondsLeft((mode === 'focus' ? focusMinutes : breakMinutes) * 60);
  };

  const panelBody = (
    <>
      <div className="flex items-center justify-between">
        <div>
          <p className="font-semibold text-ink">Chế độ Học tập trung</p>
          <p className="text-[11px] text-ink-muted">
            Chu kỳ xong: <strong className="font-mono tabular-nums text-ink">{cycles}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={resetTimer}
          className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
          title="Đặt lại đồng hồ"
          aria-label="Đặt lại đồng hồ"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <input
        className="input py-1.5 text-xs"
        placeholder="Mục tiêu phiên học (tùy chọn)..."
        value={goalTopic}
        onChange={(e) => setGoalTopic(e.target.value)}
      />

      {/* Pomodoro presets */}
      <div className="grid grid-cols-4 gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p)}
            className={`rounded-lg border py-1.5 font-mono text-[11px] font-semibold transition-colors ${
              presetId === p.id
                ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950/60 dark:text-accent-300'
                : 'border-line text-ink-secondary hover:bg-surface-muted'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <label className="flex cursor-pointer items-center justify-between rounded-lg border border-line bg-surface-muted/40 px-2.5 py-2 text-[11px] text-ink-secondary">
        <span>Nhắc nhẹ khi rời tab học</span>
        <input
          type="checkbox"
          checked={guardEnabled}
          onChange={(e) => setGuardEnabled(e.target.checked)}
          className="h-3.5 w-3.5 rounded accent-accent-600"
        />
      </label>

      {onToggleZen && (
        <button
          type="button"
          onClick={() => onToggleZen()}
          className={`flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition-colors ${
            zenMode
              ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950/60 dark:text-accent-300'
              : 'border-line text-ink-secondary hover:bg-surface-muted'
          }`}
        >
          <Maximize2 className="h-3.5 w-3.5" />
          {zenMode ? 'Hiện lại thanh điều hướng' : 'Chế độ Tập trung sâu'}
        </button>
      )}

      {/* Opt-in Ambient Sound (OFF by default) */}
      <div className="space-y-2 border-t border-line pt-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-ink">Âm thanh nền</span>
          {track !== 'off' ? (
            <button
              type="button"
              onClick={() => selectTrack('off')}
              className="inline-flex items-center gap-1 rounded-md bg-status-danger/10 px-2 py-0.5 text-[11px] font-semibold text-status-danger hover:opacity-85"
            >
              <VolumeX className="h-3 w-3" />
              Tắt âm
            </button>
          ) : (
            <span className="text-[11px] text-ink-muted">Đang tắt</span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {AMBIENT_TRACKS.map((opt) => {
            const Icon = opt.icon;
            const active = track === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => selectTrack(active ? 'off' : opt.id)}
                className={`flex flex-col items-center gap-1 rounded-lg border px-1.5 py-2 text-center text-[10px] font-medium transition-colors ${
                  active
                    ? 'border-status-success bg-status-success/10 text-status-success'
                    : 'border-line text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="leading-tight">{opt.label}</span>
              </button>
            );
          })}
        </div>
        {track !== 'off' && (
          <div className="flex items-center gap-2 pt-0.5">
            <Volume2 className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="w-full accent-accent-600"
              aria-label="Âm lượng âm thanh nền"
            />
            <span className="w-8 text-right font-mono text-[10px] tabular-nums text-ink-muted">
              {Math.round(volume * 100)}%
            </span>
          </div>
        )}
      </div>
    </>
  );

  const popoverPanel = expanded && (
    <div
      className={`card w-72 max-w-[calc(100vw-24px)] space-y-3 p-4 text-xs shadow-2xl ${
        variant === 'sidebar'
          ? 'absolute bottom-0 left-full z-[70] ml-2'
          : variant === 'topbar'
          ? 'absolute right-0 top-full z-[70] mt-2'
          : 'absolute bottom-full left-0 z-[70] mb-2'
      }`}
    >
      {panelBody}
    </div>
  );

  if (variant === 'embedded') {
    return (
      <div
        ref={containerRef}
        data-tour-id="focus-study-bar"
        className={`space-y-3 text-xs ${className}`}
      >
        <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/60 px-3 py-2">
          <div className="flex items-center gap-2">
            <Timer className="h-4 w-4 text-accent-600" />
            <span className="font-mono text-base font-bold tabular-nums text-ink">
              {formatDurationSeconds(secondsLeft)}
            </span>
            <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
              {mode === 'focus' ? 'Tập trung' : 'Nghỉ ngơi'}
            </span>
          </div>
          <button
            type="button"
            onClick={toggleRunning}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent-600 px-3 text-xs font-semibold text-white hover:bg-accent-700"
            aria-label={running ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro'}
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{running ? 'Tạm dừng' : 'Bắt đầu'}</span>
          </button>
        </div>
        {panelBody}
      </div>
    );
  }

  if (variant === 'topbar') {
    return (
      <div ref={containerRef} data-tour-id="focus-study-bar" className={`relative ${className}`}>
        <div className="flex items-center gap-1.5 rounded-full border border-line bg-surface-muted/70 px-2 py-1">
          <button
            type="button"
            onClick={toggleRunning}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-600 text-white hover:bg-accent-700"
            title={running ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro'}
            aria-label={running ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro'}
          >
            {running ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="flex items-center gap-1 pr-1 text-xs font-medium text-ink"
            aria-expanded={expanded}
          >
            <Timer className="h-3.5 w-3.5 text-accent-600" />
            <span className="font-mono font-semibold tabular-nums">{formatDurationSeconds(secondsLeft)}</span>
            {track !== 'off' && <Volume2 className="h-3 w-3 text-status-success" />}
            {expanded ? (
              <ChevronUp className="h-3 w-3 text-ink-muted" />
            ) : (
              <ChevronDown className="h-3 w-3 text-ink-muted" />
            )}
          </button>
        </div>
        {popoverPanel}
      </div>
    );
  }

  if (variant === 'sidebar') {
    return (
      <div ref={containerRef} data-tour-id="focus-study-bar" className={`relative mb-2 ${className}`}>
        <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/60 px-2.5 py-1.5">
          <button
            type="button"
            onClick={toggleRunning}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-600 text-white hover:bg-accent-700"
            title={running ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro'}
            aria-label={running ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro'}
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="flex min-w-0 flex-1 items-center justify-between gap-1 text-xs font-medium text-ink"
            aria-expanded={expanded}
          >
            <span className="flex items-center gap-1.5">
              <Timer className="h-3.5 w-3.5 text-accent-600" />
              <span className="font-mono font-semibold tabular-nums">{formatDurationSeconds(secondsLeft)}</span>
              <span className="text-[10px] text-ink-muted">{mode === 'focus' ? 'Học' : 'Nghỉ'}</span>
            </span>
            <span className="flex items-center gap-1">
              {track !== 'off' && <Volume2 className="h-3 w-3 text-status-success" />}
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5 text-ink-muted" />
              )}
            </span>
          </button>
        </div>
        {popoverPanel}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-tour-id="focus-study-bar"
      className={`no-print fixed bottom-20 left-3 z-30 w-fit max-w-[calc(100vw-6rem)] lg:bottom-5 lg:left-5 ${
        showOnMobile ? 'block' : 'hidden lg:block'
      } ${className}`}
      data-no-print="true"
    >
      {popoverPanel}
      <div className="flex items-center gap-2 rounded-full border border-line bg-surface/95 px-2.5 py-1.5 shadow-md">
        <button
          type="button"
          onClick={toggleRunning}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-600 text-white hover:bg-accent-700"
          aria-label={running ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro'}
        >
          {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="flex items-center gap-1.5 pr-1 text-xs font-medium text-ink"
          aria-expanded={expanded}
        >
          <Timer className="h-3.5 w-3.5 text-accent-600" />
          <span className="font-mono font-semibold tabular-nums">{formatDurationSeconds(secondsLeft)}</span>
          {track !== 'off' && <Volume2 className="h-3 w-3 text-status-success" />}
          {expanded ? <ChevronDown className="h-3.5 w-3.5 text-ink-muted" /> : <ChevronUp className="h-3.5 w-3.5 text-ink-muted" />}
        </button>
      </div>
    </div>
  );
}
