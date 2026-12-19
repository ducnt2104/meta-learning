import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ChevronDown,
  ChevronUp,
  CloudRain,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { formatDurationSeconds } from '@/lib/format';

type AudioTrack = 'off' | 'rain' | 'white' | 'lofi';

function playSoftChime(ctx: AudioContext) {
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
    osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.18); // E5
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.95);
  } catch {
    // ignore audio chime errors
  }
}

export function StudyFocusBar() {
  const location = useLocation();
  const isExamRoute = location.pathname.startsWith('/exam/');
  const [expanded, setExpanded] = useState(false);

  // Pomodoro state
  const [mode, setMode] = useState<'focus' | 'break'>('focus');
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [focusDraft, setFocusDraft] = useState('25');
  const [breakDraft, setBreakDraft] = useState('5');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [cycles, setCycles] = useState(0);

  // Ambient Web Audio API Synthesizer (zero external files, default OFF)
  const [track, setTrack] = useState<AudioTrack>('off');
  const [volume, setVolume] = useState(0.35);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const stopFnsRef = useRef<Array<() => void>>([]);
  const endTimeRef = useRef<number | null>(null);
  const chimeTimeoutRef = useRef<number | null>(null);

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

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (chimeTimeoutRef.current !== null) {
        window.clearTimeout(chimeTimeoutRef.current);
        chimeTimeoutRef.current = null;
      }
      stopAmbientAudio();
    };
  }, [stopAmbientAudio]);

  // Adjust live master volume smoothly
  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      masterGainRef.current.gain.setTargetAtTime(volume * 0.25, audioCtxRef.current.currentTime, 0.08);
    }
  }, [volume]);

  // Start / switch ambient track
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
        master.gain.value = volume * 0.25;
        master.connect(ctx.destination);
        audioCtxRef.current = ctx;
        masterGainRef.current = master;

        if (next === 'rain' || next === 'white') {
          const sampleRate = ctx.sampleRate;
          const bufferSize = sampleRate * 2;
          const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
          const data = buffer.getChannelData(0);
          let lastOut = 0;
          for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            if (next === 'rain') {
              // Warm brown/pink-ish noise
              lastOut = (lastOut + 0.03 * white) / 1.03;
              data[i] = lastOut * 2.4;
            } else {
              data[i] = white * 0.4;
            }
          }
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = true;

          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = next === 'rain' ? 780 : 1400;

          source.connect(filter);
          filter.connect(master);
          source.start();
          stopFnsRef.current.push(() => {
            source.stop();
            source.disconnect();
            filter.disconnect();
          });
        } else if (next === 'lofi') {
          // Gentle warm Lo-fi chord pad loop (Cmaj7 -> Am7 -> Fmaj7 -> G6)
          const chords = [
            [261.63, 329.63, 392.0, 493.88],
            [220.0, 261.63, 329.63, 392.0],
            [174.61, 220.0, 261.63, 329.63],
            [196.0, 246.94, 293.66, 329.63],
          ];
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 520;
          filter.connect(master);

          let chordIdx = 0;
          let activeVoices: Array<{ osc: OscillatorNode; g: GainNode }> = [];

          const fadeOutVoices = (voices: Array<{ osc: OscillatorNode; g: GainNode }>) => {
            const now = ctx.currentTime;
            voices.forEach(({ osc, g }) => {
              try {
                g.gain.cancelScheduledValues(now);
                g.gain.setTargetAtTime(0.0001, now, 0.05);
                osc.stop(now + 0.22);
              } catch {
                // ignore
              }
            });
          };

          const playChord = () => {
            const prev = activeVoices;
            activeVoices = [];
            fadeOutVoices(prev);
            const freqs = chords[chordIdx % chords.length];
            chordIdx++;
            freqs.forEach((f, idx) => {
              const osc = ctx.createOscillator();
              const g = ctx.createGain();
              osc.type = idx === 0 ? 'sine' : 'triangle';
              osc.frequency.value = f * 0.5;
              g.gain.setValueAtTime(0.001, ctx.currentTime);
              g.gain.linearRampToValueAtTime(0.11, ctx.currentTime + 0.8);
              g.gain.exponentialRampToValueAtTime(0.04, ctx.currentTime + 3.6);
              osc.connect(g);
              g.connect(filter);
              osc.start();
              activeVoices.push({ osc, g });
            });
          };

          playChord();
          const timer = window.setInterval(playChord, 3800);
          stopFnsRef.current.push(() => {
            window.clearInterval(timer);
            activeVoices.forEach(({ osc, g }) => {
              try {
                osc.stop();
                osc.disconnect();
                g.disconnect();
              } catch {
                // ignore
              }
            });
            activeVoices = [];
            filter.disconnect();
          });
        }
      } catch {
        setTrack('off');
      }
    },
    [stopAmbientAudio, volume]
  );

  // Wall-clock Pomodoro tick so background tab throttling never stalls the countdown
  useEffect(() => {
    if (!running) {
      endTimeRef.current = null;
      return;
    }
    if (endTimeRef.current === null) {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
    }
    const syncClock = () => {
      if (endTimeRef.current === null) return;
      const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };
    const t = window.setInterval(syncClock, 500);
    document.addEventListener('visibilitychange', syncClock);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', syncClock);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  useEffect(() => {
    if (!running || secondsLeft > 0) return;
    // Reuse live ambient AudioContext if present to avoid hitting browser AudioContext limits
    try {
      const liveCtx = audioCtxRef.current;
      if (liveCtx && liveCtx.state !== 'closed') {
        liveCtx.resume?.().catch(() => {});
        playSoftChime(liveCtx);
      } else {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          ctx.resume?.().catch(() => {});
          playSoftChime(ctx);
          chimeTimeoutRef.current = window.setTimeout(() => {
            chimeTimeoutRef.current = null;
            ctx.close().catch(() => {});
          }, 1200);
        }
      }
    } catch {
      // ignore
    }
    if (mode === 'focus') {
      const nextSec = breakMinutes * 60;
      endTimeRef.current = Date.now() + nextSec * 1000;
      setCycles((c) => c + 1);
      setMode('break');
      setSecondsLeft(nextSec);
    } else {
      const nextSec = focusMinutes * 60;
      endTimeRef.current = Date.now() + nextSec * 1000;
      setMode('focus');
      setSecondsLeft(nextSec);
    }
  }, [running, secondsLeft, mode, focusMinutes, breakMinutes]);

  const toggleRunning = () => {
    setRunning((prev) => {
      if (!prev) {
        const base = secondsLeft > 0 ? secondsLeft : (mode === 'focus' ? focusMinutes : breakMinutes) * 60;
        if (secondsLeft <= 0) setSecondsLeft(base);
        endTimeRef.current = Date.now() + base * 1000;
        return true;
      }
      endTimeRef.current = null;
      return false;
    });
  };

  const switchMode = (nextMode: 'focus' | 'break') => {
    endTimeRef.current = null;
    setRunning(false);
    setMode(nextMode);
    setSecondsLeft((nextMode === 'focus' ? focusMinutes : breakMinutes) * 60);
  };

  const resetTimer = () => {
    endTimeRef.current = null;
    setRunning(false);
    setSecondsLeft((mode === 'focus' ? focusMinutes : breakMinutes) * 60);
  };

  const commitFocusMinutes = (raw: string) => {
    const parsed = Number(raw);
    const v = Number.isFinite(parsed) && raw.trim() !== '' ? Math.min(90, Math.max(5, Math.round(parsed))) : 25;
    setFocusMinutes(v);
    setFocusDraft(String(v));
    if (mode === 'focus' && !running) setSecondsLeft(v * 60);
  };

  const commitBreakMinutes = (raw: string) => {
    const parsed = Number(raw);
    const v = Number.isFinite(parsed) && raw.trim() !== '' ? Math.min(30, Math.max(1, Math.round(parsed))) : 5;
    setBreakMinutes(v);
    setBreakDraft(String(v));
    if (mode === 'break' && !running) setSecondsLeft(v * 60);
  };

  return (
    <div
      className={`no-print fixed left-4 z-50 w-fit max-w-[calc(100vw-2rem)] ${
        isExamRoute ? 'bottom-16 lg:bottom-4' : 'bottom-4'
      }`}
      data-no-print="true"
    >
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white/95 shadow-lg dark:border-zinc-800 dark:bg-zinc-900/95">
        {/* Compact Pill */}
        <div className="flex items-center gap-2 px-3 py-2">
          <button
            type="button"
            onClick={toggleRunning}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-600 text-white hover:bg-accent-700"
            title={running ? 'Tạm dừng' : 'Bắt đầu Pomodoro'}
            aria-label={running ? 'Tạm dừng Pomodoro' : 'Bắt đầu Pomodoro'}
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="flex items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-100"
            aria-expanded={expanded}
            aria-label={expanded ? 'Thu gọn thanh tập trung' : 'Mở thanh tập trung Pomodoro'}
          >
            <Timer className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
            <span className="font-mono font-semibold tabular-nums">{formatDurationSeconds(secondsLeft)}</span>
            <span className="text-[11px] text-zinc-500">
              {mode === 'focus' ? 'Học' : 'Nghỉ'}
            </span>
            {track !== 'off' && <Volume2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />}
            {expanded ? <ChevronDown className="h-3.5 w-3.5 text-zinc-400" /> : <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />}
          </button>
        </div>

        {/* Expanded Panel */}
        {expanded && (
          <div className="w-72 space-y-3 border-t border-zinc-200 p-3.5 text-xs dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <div className="flex gap-1 rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
                <button
                  type="button"
                  onClick={() => switchMode('focus')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    mode === 'focus' ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-500'
                  }`}
                >
                  Học ({focusMinutes}p)
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('break')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    mode === 'break' ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100' : 'text-zinc-500'
                  }`}
                >
                  Nghỉ ({breakMinutes}p)
                </button>
              </div>
              <button
                type="button"
                onClick={resetTimer}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                title="Đặt lại đồng hồ"
                aria-label="Đặt lại đồng hồ Pomodoro"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-zinc-500">
                Phút học
                <input
                  type="number"
                  min={5}
                  max={90}
                  value={focusDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setFocusDraft(raw);
                    const n = Number(raw);
                    if (raw.trim() !== '' && Number.isFinite(n) && n >= 5 && n <= 90) {
                      setFocusMinutes(Math.round(n));
                      if (mode === 'focus' && !running) setSecondsLeft(Math.round(n) * 60);
                    }
                  }}
                  onBlur={(e) => commitFocusMinutes(e.target.value)}
                  className="input mt-1 py-1 text-xs tabular-nums"
                />
              </label>
              <label className="text-[11px] text-zinc-500">
                Phút nghỉ
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={breakDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setBreakDraft(raw);
                    const n = Number(raw);
                    if (raw.trim() !== '' && Number.isFinite(n) && n >= 1 && n <= 30) {
                      setBreakMinutes(Math.round(n));
                      if (mode === 'break' && !running) setSecondsLeft(Math.round(n) * 60);
                    }
                  }}
                  onBlur={(e) => commitBreakMinutes(e.target.value)}
                  className="input mt-1 py-1 text-xs tabular-nums"
                />
              </label>
            </div>

            <p className="text-[11px] text-zinc-500">
              Chu kỳ đã hoàn thành: <strong className="font-mono text-zinc-800 dark:text-zinc-200">{cycles}</strong>
            </p>

            {/* Ambient Web Audio Synth */}
            <div className="space-y-2 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-800 dark:text-zinc-200">Âm thanh nền (Web Audio)</span>
                {track !== 'off' && (
                  <button
                    type="button"
                    onClick={() => selectTrack('off')}
                    className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:underline"
                  >
                    <VolumeX className="h-3 w-3" /> Tắt
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'rain' as AudioTrack, label: 'Mưa nhẹ', icon: CloudRain },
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
                      className={`flex flex-col items-center gap-1 rounded-lg border py-1.5 text-[10px] font-medium transition-colors ${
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
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    className="w-full accent-emerald-600"
                    aria-label="Âm lượng âm thanh nền"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
