import { SOUND_PACKS_CATALOG, getSoundPackById } from '../catalog';
import { getCachedPhase2ItemById, isPhase2ItemId } from '../catalog/phase2ExpansionLoader';
import type { SoundEventType, SoundPackConfig } from '../catalog/types';

type WebkitWindow = Window &
  typeof globalThis & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let masterMuted = false;
let masterVolume = 0.45;
let activePackId: string = SOUND_PACKS_CATALOG[0]?.id ?? 'sound_phim_co_blue';
let unlockBound = false;

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as WebkitWindow;
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function getOrCreateContext(): AudioContext | null {
  const Ctor = getAudioContextClass();
  if (!Ctor) return null;
  try {
    if (!audioCtx) {
      audioCtx = new Ctor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  try {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buf;
    return buf;
  } catch {
    return null;
  }
}

export function ensureAudioUnlocked(): void {
  if (typeof window === 'undefined' || unlockBound) return;
  unlockBound = true;

  const unlock = () => {
    const ctx = getOrCreateContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('touchstart', unlock, true);
  };

  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true, passive: true });
  window.addEventListener('touchstart', unlock, { capture: true, passive: true });
}

export function setSoundMuted(muted: boolean): void {
  masterMuted = Boolean(muted);
}

export function isSoundMuted(): boolean {
  return masterMuted;
}

export function setSoundMasterVolume(volume: number): void {
  masterVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.45));
}

export function getSoundMasterVolume(): number {
  return masterVolume;
}

export function setActiveSoundPack(packId?: string | null): void {
  if (packId && (getSoundPackById(packId) || isPhase2ItemId(packId))) {
    activePackId = packId;
  } else if (SOUND_PACKS_CATALOG[0]) {
    activePackId = SOUND_PACKS_CATALOG[0].id;
  }
}

export function getActiveSoundPack(): string {
  return activePackId;
}

const P2_WAVES: OscillatorType[] = ['sine', 'triangle', 'sawtooth', 'square'];

export function buildPhase2SoundRecipe(packId: string): SoundPackConfig {
  const base = SOUND_PACKS_CATALOG[0].config;
  const cached = getCachedPhase2ItemById(packId);
  const h = Math.abs(hashSimple(packId));
  const wave: OscillatorType = cached?.wave ?? P2_WAVES[h % P2_WAVES.length];
  const subWave: OscillatorType = P2_WAVES[(h + 1) % P2_WAVES.length];
  const baseFreq = cached?.base_freq ?? 320 + (h % 380);
  return {
    ...base,
    wave,
    subWave,
    baseFreq,
    clickFreq: baseFreq * 1.45,
    coinFreqs: [baseFreq * 1.5, baseFreq * 1.875, baseFreq * 2.25],
    chordIntervals: [1, 1.25, 1.5],
    filterFreq: 2200 + (h % 2600),
    filterQ: 1.4 + (h % 4) * 0.4,
    decayMs: 110 + (h % 140),
  };
}

function resolveRecipe(packId?: string): SoundPackConfig {
  const id = packId ?? activePackId;
  const legacy = getSoundPackById(id);
  if (legacy) return legacy.config;
  if (isPhase2ItemId(id)) return buildPhase2SoundRecipe(id);
  return SOUND_PACKS_CATALOG[0].config;
}

interface ToneOptions {
  freq: number;
  endFreq?: number;
  wave: OscillatorType;
  startTime: number;
  attackSec: number;
  decaySec: number;
  gain: number;
  filterFreq: number;
  filterQ: number;
  filterType?: BiquadFilterType;
}

function triggerTone(ctx: AudioContext, opts: ToneOptions): void {
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();

  osc.type = opts.wave;
  osc.frequency.setValueAtTime(Math.max(40, opts.freq), opts.startTime);
  if (opts.endFreq !== undefined && opts.endFreq !== opts.freq) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.endFreq),
      opts.startTime + Math.max(0.015, opts.decaySec * 0.85),
    );
  }

  filter.type = opts.filterType ?? 'lowpass';
  filter.frequency.setValueAtTime(Math.min(18000, Math.max(120, opts.filterFreq)), opts.startTime);
  filter.Q.setValueAtTime(Math.max(0.4, Math.min(12, opts.filterQ)), opts.startTime);

  const safeGain = Math.max(0.0005, Math.min(0.6, opts.gain));
  amp.gain.setValueAtTime(0.0001, opts.startTime);
  amp.gain.linearRampToValueAtTime(safeGain, opts.startTime + Math.max(0.002, opts.attackSec));
  amp.gain.exponentialRampToValueAtTime(
    0.0001,
    opts.startTime + Math.max(0.02, opts.attackSec + opts.decaySec),
  );

  osc.connect(filter);
  filter.connect(amp);
  amp.connect(ctx.destination);

  osc.start(opts.startTime);
  osc.stop(opts.startTime + opts.attackSec + opts.decaySec + 0.03);
}

function triggerNoiseBurst(
  ctx: AudioContext,
  startTime: number,
  durationSec: number,
  gain: number,
  centerFreq: number,
  q = 2.0,
): void {
  const buf = getNoiseBuffer(ctx);
  if (!buf || gain <= 0.001) return;

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(Math.min(14000, Math.max(200, centerFreq)), startTime);
  filter.Q.setValueAtTime(q, startTime);

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, startTime);
  amp.gain.linearRampToValueAtTime(Math.min(0.4, gain), startTime + 0.003);
  amp.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.015, durationSec));

  src.connect(filter);
  filter.connect(amp);
  amp.connect(ctx.destination);

  src.start(startTime);
  src.stop(startTime + durationSec + 0.02);
}

function synthClick(ctx: AudioContext, cfg: SoundPackConfig, vol: number, now: number): void {
  const atk = Math.max(0.001, cfg.attackMs / 1000);
  const dec = Math.max(0.028, Math.min(0.18, cfg.decayMs / 1000));

  let endFreq = cfg.clickFreq * 0.78;
  if (cfg.style === 'water') {
    endFreq = cfg.clickFreq * 1.55;
  } else if (cfg.style === 'laser' || cfg.style === 'scifi') {
    endFreq = cfg.clickFreq * 0.45;
  } else if (cfg.style === 'crystal' || cfg.style === 'bell' || cfg.style === 'windchime') {
    endFreq = cfg.clickFreq * 1.02;
  } else if (cfg.style === 'percussion') {
    endFreq = cfg.clickFreq * 0.42;
  } else if (cfg.style === 'chiptune' || cfg.style === 'arcade') {
    endFreq = cfg.clickFreq * 1.25;
  }

  triggerTone(ctx, {
    freq: cfg.clickFreq,
    endFreq,
    wave: cfg.wave,
    startTime: now,
    attackSec: atk,
    decaySec: dec,
    gain: vol * 0.34,
    filterFreq: cfg.filterFreq,
    filterQ: cfg.filterQ,
  });

  // Secondary harmonic / sub-thock character
  triggerTone(ctx, {
    freq: cfg.style === 'mechanical' ? cfg.baseFreq * 0.55 : cfg.clickFreq * cfg.harmonicRatio,
    endFreq: cfg.style === 'mechanical' ? cfg.baseFreq * 0.38 : cfg.clickFreq * cfg.harmonicRatio,
    wave: cfg.subWave,
    startTime: now + 0.004,
    attackSec: atk,
    decaySec: dec * 0.72,
    gain: vol * 0.16,
    filterFreq: cfg.filterFreq * 0.9,
    filterQ: cfg.filterQ,
  });

  if (cfg.noiseMix > 0.04) {
    triggerNoiseBurst(
      ctx,
      now,
      cfg.style === 'mechanical' ? 0.028 : 0.045,
      vol * cfg.noiseMix * 0.55,
      cfg.style === 'percussion' ? 680 : cfg.filterFreq * 0.85,
      cfg.style === 'mechanical' ? 3.0 : 1.6,
    );
  }
}

function synthSuccess(ctx: AudioContext, cfg: SoundPackConfig, vol: number, now: number): void {
  const atk = Math.max(0.003, cfg.attackMs / 1000);
  const dec = Math.max(0.11, Math.min(0.38, cfg.decayMs / 1000));
  const intervals = cfg.chordIntervals.length >= 2 ? cfg.chordIntervals.slice(0, 3) : [1, 1.25, 1.5];

  intervals.forEach((ratio, idx) => {
    const t = now + idx * 0.062;
    const freq = cfg.baseFreq * ratio;
    triggerTone(ctx, {
      freq,
      wave: cfg.wave,
      startTime: t,
      attackSec: atk,
      decaySec: dec,
      gain: vol * 0.28,
      filterFreq: cfg.filterFreq * 1.15,
      filterQ: cfg.filterQ,
    });
    triggerTone(ctx, {
      freq: freq * cfg.harmonicRatio,
      wave: cfg.subWave,
      startTime: t + 0.008,
      attackSec: atk,
      decaySec: dec * 0.8,
      gain: vol * 0.11,
      filterFreq: cfg.filterFreq * 1.25,
      filterQ: Math.max(1, cfg.filterQ * 0.8),
    });
  });
}

function synthError(ctx: AudioContext, cfg: SoundPackConfig, vol: number, now: number): void {
  const base = Math.max(140, Math.min(340, cfg.baseFreq * 0.52));
  triggerTone(ctx, {
    freq: base * 1.06,
    endFreq: base * 0.84,
    wave: cfg.wave === 'sine' ? 'triangle' : cfg.wave,
    startTime: now,
    attackSec: 0.005,
    decaySec: 0.14,
    gain: vol * 0.28,
    filterFreq: Math.min(1400, cfg.filterFreq * 0.5),
    filterQ: 1.5,
  });
  triggerTone(ctx, {
    freq: base * 0.89,
    endFreq: base * 0.72,
    wave: cfg.subWave,
    startTime: now + 0.09,
    attackSec: 0.005,
    decaySec: 0.18,
    gain: vol * 0.24,
    filterFreq: Math.min(1100, cfg.filterFreq * 0.4),
    filterQ: 1.2,
  });
}

function synthUnlock(ctx: AudioContext, cfg: SoundPackConfig, vol: number, now: number): void {
  const atk = Math.max(0.003, cfg.attackMs / 1000);
  const dec = Math.max(0.16, Math.min(0.48, (cfg.decayMs / 1000) * 1.3));
  const notes = [...cfg.chordIntervals, 2.0].slice(0, 4);

  notes.forEach((ratio, idx) => {
    const t = now + idx * 0.055;
    const f = cfg.baseFreq * ratio;
    triggerTone(ctx, {
      freq: f,
      wave: cfg.wave,
      startTime: t,
      attackSec: atk,
      decaySec: dec,
      gain: vol * 0.26,
      filterFreq: cfg.filterFreq * 1.35,
      filterQ: cfg.filterQ,
    });
    triggerTone(ctx, {
      freq: f * 2,
      wave: 'sine',
      startTime: t + 0.012,
      attackSec: 0.004,
      decaySec: dec * 0.65,
      gain: vol * 0.1,
      filterFreq: 7200,
      filterQ: 1.5,
    });
  });
}

function synthComplete(ctx: AudioContext, cfg: SoundPackConfig, vol: number, now: number): void {
  const atk = Math.max(0.004, cfg.attackMs / 1000);
  const dec = Math.max(0.22, Math.min(0.6, (cfg.decayMs / 1000) * 1.5));
  const seq = cfg.chordIntervals.length >= 3 ? cfg.chordIntervals : [1, 1.25, 1.5, 2];

  seq.forEach((ratio, idx) => {
    const t = now + idx * 0.075;
    const freq = cfg.baseFreq * ratio;
    triggerTone(ctx, {
      freq,
      wave: cfg.wave,
      startTime: t,
      attackSec: atk,
      decaySec: dec,
      gain: vol * 0.25,
      filterFreq: cfg.filterFreq * 1.4,
      filterQ: cfg.filterQ,
    });
    triggerTone(ctx, {
      freq: freq * cfg.harmonicRatio,
      wave: cfg.subWave,
      startTime: t + 0.01,
      attackSec: atk,
      decaySec: dec * 0.78,
      gain: vol * 0.12,
      filterFreq: cfg.filterFreq * 1.5,
      filterQ: Math.max(1, cfg.filterQ * 0.85),
    });
  });

  // Final sparkling octave crest
  const crestTime = now + seq.length * 0.075 + 0.02;
  triggerTone(ctx, {
    freq: cfg.baseFreq * 2,
    endFreq: cfg.baseFreq * 2.02,
    wave: 'sine',
    startTime: crestTime,
    attackSec: 0.006,
    decaySec: dec * 1.15,
    gain: vol * 0.22,
    filterFreq: 8000,
    filterQ: 1.2,
  });

  if (cfg.style === 'firework' || cfg.style === 'percussion' || cfg.noiseMix >= 0.25) {
    triggerNoiseBurst(ctx, now + 0.08, 0.14, vol * 0.22, cfg.filterFreq * 0.7, 1.4);
    triggerNoiseBurst(ctx, crestTime, 0.16, vol * 0.18, cfg.filterFreq * 1.1, 2.0);
  }
}

function synthCoin(ctx: AudioContext, cfg: SoundPackConfig, vol: number, now: number): void {
  const [f1, f2, f3] = cfg.coinFreqs;
  const freqs = [f1, f2, f3];
  freqs.forEach((freq, i) => {
    const t = now + i * 0.052;
    triggerTone(ctx, {
      freq,
      endFreq: freq * 1.015,
      wave: i === 2 ? 'sine' : cfg.wave,
      startTime: t,
      attackSec: 0.002,
      decaySec: i === 2 ? 0.22 : 0.095,
      gain: vol * (i === 2 ? 0.28 : 0.24),
      filterFreq: Math.max(3200, cfg.filterFreq * 1.3),
      filterQ: Math.max(1.5, cfg.filterQ),
    });
  });
}

export function playSound(
  event: SoundEventType,
  packId?: string,
  volume?: number,
): void {
  if (masterMuted) return;
  const effectiveVolume = Math.max(
    0,
    Math.min(1, (volume !== undefined ? volume : 1) * masterVolume),
  );
  if (effectiveVolume <= 0.002) return;

  const ctx = getOrCreateContext();
  if (!ctx) return;

  try {
    const cfg = resolveRecipe(packId);
    const now = ctx.currentTime + 0.004;

    switch (event) {
      case 'click':
        synthClick(ctx, cfg, effectiveVolume, now);
        break;
      case 'success':
        synthSuccess(ctx, cfg, effectiveVolume, now);
        break;
      case 'error':
        synthError(ctx, cfg, effectiveVolume, now);
        break;
      case 'unlock':
        synthUnlock(ctx, cfg, effectiveVolume, now);
        break;
      case 'complete':
        synthComplete(ctx, cfg, effectiveVolume, now);
        break;
      case 'coin':
        synthCoin(ctx, cfg, effectiveVolume, now);
        break;
    }
  } catch {
    // Never throw in restricted audio / test environments
  }
}

export function previewSoundPack(packId: string, volume = 0.9): void {
  if (typeof window !== 'undefined' && packId && !getSoundPackById(packId) && isPhase2ItemId(packId)) {
    const recipe = buildPhase2SoundRecipe(packId);
    previewCustomSynthVoice(recipe.wave, recipe.baseFreq, volume);
    return;
  }
  const prevMuted = masterMuted;
  masterMuted = false;
  try {
    playSound('click', packId, volume);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (!prevMuted) {
          playSound('coin', packId, volume * 0.9);
        }
      }, 150);
    }
  } finally {
    masterMuted = prevMuted;
  }
}

export type SfxEventName =
  | SoundEventType
  | 'correct'
  | 'wrong'
  | 'quest'
  | 'gift'
  | 'levelup';

function synthQuest(ctx: AudioContext, cfg: SoundPackConfig, vol: number, now: number): void {
  const notes = [1, 1.25, 1.5, 1.875, 2];
  notes.forEach((ratio, idx) => {
    const t = now + idx * 0.055;
    triggerTone(ctx, {
      freq: cfg.baseFreq * ratio,
      wave: cfg.wave,
      startTime: t,
      attackSec: 0.004,
      decaySec: 0.24,
      gain: vol * 0.24,
      filterFreq: Math.max(3600, cfg.filterFreq * 1.25),
      filterQ: cfg.filterQ,
    });
  });
}

function synthGift(ctx: AudioContext, cfg: SoundPackConfig, vol: number, now: number): void {
  const shimmer = [1.5, 1.875, 2, 2.5];
  shimmer.forEach((ratio, idx) => {
    const t = now + idx * 0.068;
    triggerTone(ctx, {
      freq: cfg.baseFreq * ratio,
      endFreq: cfg.baseFreq * ratio * 1.015,
      wave: 'sine',
      startTime: t,
      attackSec: 0.003,
      decaySec: 0.3,
      gain: vol * 0.25,
      filterFreq: 7200,
      filterQ: 2.0,
    });
  });
  triggerNoiseBurst(ctx, now + 0.06, 0.12, vol * 0.12, 4200, 2.2);
}

function synthLevelUp(ctx: AudioContext, cfg: SoundPackConfig, vol: number, now: number): void {
  const fanfare = [1, 1.25, 1.5, 2, 2.5, 3];
  fanfare.forEach((ratio, idx) => {
    const t = now + idx * 0.062;
    const isPeak = idx === fanfare.length - 1;
    triggerTone(ctx, {
      freq: cfg.baseFreq * ratio,
      wave: isPeak ? 'sine' : cfg.wave,
      startTime: t,
      attackSec: 0.004,
      decaySec: isPeak ? 0.52 : 0.22,
      gain: vol * (isPeak ? 0.3 : 0.22),
      filterFreq: Math.max(4800, cfg.filterFreq * 1.45),
      filterQ: cfg.filterQ,
    });
  });
}

/**
 * Zero-latency semantic SFX trigger mapped to the active or specified sound pack.
 */
export function playSfx(
  event: SfxEventName,
  opts?: { packId?: string; volume?: number },
): void {
  if (masterMuted) return;
  const vol = Math.max(
    0,
    Math.min(1, (opts?.volume !== undefined ? opts.volume : 1) * masterVolume),
  );
  if (vol <= 0.002) return;

  if (event === 'click' || event === 'success' || event === 'error' || event === 'unlock' || event === 'complete' || event === 'coin') {
    playSound(event, opts?.packId, opts?.volume);
    return;
  }
  if (event === 'correct') {
    playSound('success', opts?.packId, opts?.volume);
    return;
  }
  if (event === 'wrong') {
    playSound('error', opts?.packId, opts?.volume);
    return;
  }

  const ctx = getOrCreateContext();
  if (!ctx) return;

  try {
    const cfg = resolveRecipe(opts?.packId);
    const now = ctx.currentTime + 0.004;
    if (event === 'quest') {
      synthQuest(ctx, cfg, vol, now);
    } else if (event === 'gift') {
      synthGift(ctx, cfg, vol, now);
    } else if (event === 'levelup') {
      synthLevelUp(ctx, cfg, vol, now);
    }
  } catch {
    // Web Audio unavailable in headless / restricted environments
  }
}

function hashSimple(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h;
}

/**
 * Zero-latency Web Audio API procedural synthesizer for Phase 2 expansion sound/BGM items.
 */
export function previewCustomSynthVoice(
  wave: OscillatorType = 'sine',
  baseFreq = 523.25,
  volumeOverride?: number
): void {
  const ctx = getOrCreateContext();
  if (!ctx) return;
  const vol = Math.max(0.05, Math.min(0.65, volumeOverride ?? masterVolume));
  const now = ctx.currentTime + 0.004;
  const chord = [1, 1.25, 1.5, 2];

  chord.forEach((ratio, idx) => {
    const start = now + idx * 0.055;
    triggerTone(ctx, {
      freq: Math.max(120, Math.min(1800, baseFreq * ratio)),
      wave,
      startTime: start,
      attackSec: 0.008,
      decaySec: 0.22,
      gain: vol * (0.28 - idx * 0.04),
      filterFreq: 3200,
      filterQ: 1.6,
    });
  });
}
