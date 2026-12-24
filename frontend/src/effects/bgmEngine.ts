import { BGM_PACKS_CATALOG, getBgmPackById, type BgmPackConfig } from '@/catalog';

type WebkitAudioWindow = Window &
  typeof globalThis & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };

interface ActiveLayer {
  packId: string;
  gainNode: GainNode;
  cleanup: () => void;
}

/**
 * Persistent Web Audio procedural Focus BGM synthesizer supporting all 12 catalog soundscapes
 * with smooth crossfade transitions, seamless looping, and zero network dependency.
 */
export class FocusBgmEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private currentLayer: ActiveLayer | null = null;
  private volume = 0.35;
  private muted = false;

  private getOrCreateContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const w = window as WebkitAudioWindow;
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return null;
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new Ctor();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0.0001 : this.effectiveGain();
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private effectiveGain(): number {
    return Math.max(0.0001, Math.min(0.42, this.volume * 0.32));
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.35));
    this.applyMasterGain();
  }

  public setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.applyMasterGain();
  }

  private applyMasterGain(): void {
    if (!this.masterGain || !this.ctx || this.ctx.state === 'closed') return;
    const target = this.muted ? 0.0001 : this.effectiveGain();
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  public isRunning(): boolean {
    return this.currentLayer !== null;
  }

  public getActivePackId(): string | null {
    return this.currentLayer?.packId ?? null;
  }

  public start(packId: string, crossfadeSec = 0.75): boolean {
    const ctx = this.getOrCreateContext();
    if (!ctx || !this.masterGain) return false;

    const item = getBgmPackById(packId) ?? BGM_PACKS_CATALOG[0];
    if (!item) return false;

    // Crossfade out previous layer smoothly
    if (this.currentLayer) {
      const prev = this.currentLayer;
      this.currentLayer = null;
      const now = ctx.currentTime;
      try {
        prev.gainNode.gain.cancelScheduledValues(now);
        prev.gainNode.gain.setValueAtTime(Math.max(0.0001, prev.gainNode.gain.value), now);
        prev.gainNode.gain.linearRampToValueAtTime(0.0001, now + crossfadeSec);
      } catch {
        // node may already be disconnected
      }
      window.setTimeout(() => {
        try {
          prev.cleanup();
          prev.gainNode.disconnect();
        } catch {
          // ignore disposal errors
        }
      }, Math.ceil(crossfadeSec * 1000) + 80);
    }

    const layerGain = ctx.createGain();
    const now = ctx.currentTime;
    layerGain.gain.setValueAtTime(0.0001, now);
    layerGain.gain.linearRampToValueAtTime(1.0, now + Math.max(0.15, crossfadeSec));
    layerGain.connect(this.masterGain);

    const cleanup = this.buildSoundscape(ctx, layerGain, item.config);
    this.currentLayer = {
      packId: item.id,
      gainNode: layerGain,
      cleanup,
    };
    this.applyMasterGain();
    return true;
  }

  public stop(fadeSec = 0.35): void {
    const prev = this.currentLayer;
    this.currentLayer = null;
    if (!prev) return;
    if (this.ctx && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      try {
        prev.gainNode.gain.cancelScheduledValues(now);
        prev.gainNode.gain.setValueAtTime(Math.max(0.0001, prev.gainNode.gain.value), now);
        prev.gainNode.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      } catch {
        // ignore ramp error
      }
    }
    window.setTimeout(() => {
      try {
        prev.cleanup();
        prev.gainNode.disconnect();
      } catch {
        // ignore disposal error
      }
    }, Math.ceil(fadeSec * 1000) + 60);
  }

  public dispose(): void {
    this.stop(0.05);
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.masterGain = null;
  }

  private buildSoundscape(ctx: AudioContext, dest: GainNode, cfg: BgmPackConfig): () => void {
    const disposers: Array<() => void> = [];

    // 1. Optional atmospheric noise bed (rain / forest / ocean / cafe / aurora)
    if (cfg.noiseType !== 'none') {
      const durationSec = cfg.noiseType === 'ocean' ? 6 : 4;
      const buf = ctx.createBuffer(1, ctx.sampleRate * durationSec, ctx.sampleRate);
      const data = buf.getChannelData(0);

      if (cfg.noiseType === 'pink') {
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < data.length; i += 1) {
          const w = Math.random() * 2 - 1;
          b0 = 0.996 * b0 + w * 0.032;
          b1 = 0.985 * b1 + w * 0.03;
          b2 = 0.94 * b2 + w * 0.045;
          data[i] = (b0 + b1 + b2) * 1.1;
        }
      } else if (cfg.noiseType === 'ocean') {
        let last = 0;
        for (let i = 0; i < data.length; i += 1) {
          const w = Math.random() * 2 - 1;
          last = (last + 0.02 * w) / 1.02;
          const waveEnv = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin((i / data.length) * Math.PI * 2), 1.6);
          data[i] = last * 3.2 * waveEnv;
        }
      } else {
        // Warm brown noise for forest / cafe / deep_space
        let last = 0;
        for (let i = 0; i < data.length; i += 1) {
          const w = Math.random() * 2 - 1;
          last = (last + 0.018 * w) / 1.018;
          const sway = 0.78 + 0.22 * Math.sin((i / ctx.sampleRate) * 0.45);
          data[i] = last * 2.5 * sway;
        }
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = cfg.mode === 'forest' ? 'bandpass' : 'lowpass';
      filter.frequency.value = cfg.filterFreq;
      filter.Q.value = cfg.mode === 'forest' ? 0.75 : 0.9;

      const bedGain = ctx.createGain();
      bedGain.gain.value = cfg.mode === 'rain' || cfg.mode === 'ocean' ? 0.55 : 0.28;

      src.connect(filter);
      filter.connect(bedGain);
      bedGain.connect(dest);
      src.start();

      disposers.push(() => {
        src.stop();
        src.disconnect();
        filter.disconnect();
        bedGain.disconnect();
      });
    }

    // 2. Warm harmonic pad / melodic cycle for musical focus soundscapes
    const isMusical =
      cfg.mode !== 'rain' && cfg.mode !== 'ocean';

    if (isMusical) {
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = cfg.filterFreq;
      padFilter.Q.value = 1.1;
      padFilter.connect(dest);

      const chordProgressions: number[][] = [
        [1, 1.25, 1.5, 1.875],
        [0.89, 1.125, 1.333, 1.667],
        [0.75, 1, 1.25, 1.5],
        [0.84, 1.059, 1.25, 1.5],
      ];

      let step = 0;
      let activeOscs: Array<{ osc: OscillatorNode; g: GainNode }> = [];
      const beatMs = Math.max(2200, Math.round((60000 / Math.max(40, cfg.bpm)) * 4));

      const triggerChord = () => {
        if (ctx.state !== 'running') return;
        const now = ctx.currentTime;
        activeOscs.forEach(({ osc, g }) => {
          try {
            g.gain.setTargetAtTime(0.0001, now, 0.12);
            osc.stop(now + 0.45);
          } catch {
            // already stopped
          }
        });
        activeOscs = [];

        if (cfg.mode === 'forest') {
          // Distant gentle chime shimmer in night forest
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = cfg.rootFreq * 8 * cfg.scaleRatios[step % cfg.scaleRatios.length];
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.035, now + 0.06);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
          osc.connect(g);
          g.connect(padFilter);
          osc.start(now);
          osc.stop(now + 0.72);
          step += 1;
          return;
        }

        const chord = chordProgressions[step % chordProgressions.length];
        const durSec = beatMs / 1000;
        const octaveMult = cfg.mode === 'deep_space' ? 0.5 : cfg.mode === 'lofi' || cfg.mode === 'cafe' ? 0.5 : 0.75;

        chord.forEach((ratio, idx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = idx === 0 ? 'sine' : cfg.padWave;
          osc.frequency.value = cfg.rootFreq * octaveMult * ratio;
          const peak = cfg.mode === 'synthwave' ? 0.055 : 0.085;
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(peak, now + Math.min(0.9, durSec * 0.25));
          g.gain.exponentialRampToValueAtTime(0.018, now + durSec * 0.96);
          osc.connect(g);
          g.connect(padFilter);
          osc.start(now);
          activeOscs.push({ osc, g });
        });

        // Subtle melodic motif pluck for piano / zen_chime / dan_tranh / cosmic_symphony
        if (
          cfg.mode === 'piano' ||
          cfg.mode === 'zen_chime' ||
          cfg.mode === 'dan_tranh' ||
          cfg.mode === 'cosmic_symphony'
        ) {
          const noteRatio = cfg.scaleRatios[(step * 2 + 1) % cfg.scaleRatios.length];
          const melodyOsc = ctx.createOscillator();
          const melodyGain = ctx.createGain();
          melodyOsc.type = cfg.mode === 'dan_tranh' ? 'triangle' : 'sine';
          melodyOsc.frequency.value = cfg.rootFreq * 2 * noteRatio;
          const noteStart = now + 0.35;
          melodyGain.gain.setValueAtTime(0.0001, noteStart);
          melodyGain.gain.linearRampToValueAtTime(0.065, noteStart + 0.025);
          melodyGain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 1.4);
          melodyOsc.connect(melodyGain);
          melodyGain.connect(padFilter);
          melodyOsc.start(noteStart);
          melodyOsc.stop(noteStart + 1.5);
        }

        step += 1;
      };

      triggerChord();
      const timer = window.setInterval(triggerChord, beatMs);
      disposers.push(() => {
        window.clearInterval(timer);
        activeOscs.forEach(({ osc, g }) => {
          try {
            osc.stop();
            osc.disconnect();
            g.disconnect();
          } catch {
            // ignore
          }
        });
        padFilter.disconnect();
      });
    }

    return () => {
      for (const fn of disposers) {
        try {
          fn();
        } catch {
          // ignore cleanup failure
        }
      }
    };
  }
}

export const focusBgmEngine = new FocusBgmEngine();
