import {
  getBackgroundById,
  getClickEffectById,
  getCursorTrailById,
  getTaskEffectById,
} from '../catalog';
import type {
  BackgroundConfig,
  ClickEffectConfig,
  CursorTrailConfig,
  EffectIntensity,
  TaskEffectConfig,
} from '../catalog/types';

export type DeviceTier = 'low' | 'mid' | 'high';

export interface DevicePerformanceProfile {
  tier: DeviceTier;
  recommendedIntensity: EffectIntensity;
  maxDpr: number;
  particleScale: number;
  reducedMotion: boolean;
  isSmallTouch: boolean;
}

export interface CanvasEngineConfig {
  backgroundId?: string | null;
  cursorTrailId?: string | null;
  clickEffectId?: string | null;
  taskEffectId?: string | null;
  enableBackground: boolean;
  enableCursorTrail: boolean;
  enableClickEffect: boolean;
  enableTaskEffect: boolean;
  intensity: EffectIntensity;
  lowSpecMode: boolean;
}

const INTENSITY_MULTIPLIER: Record<EffectIntensity, number> = {
  off: 0,
  low: 0.35,
  normal: 0.7,
  max: 1.0,
};

export const TASK_EFFECT_EVENT = 'metalearn:task-effect';
export const COIN_FLY_EVENT = 'metalearn:coin-fly';

export function detectDeviceTier(): DevicePerformanceProfile {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      tier: 'mid',
      recommendedIntensity: 'normal',
      maxDpr: 1.5,
      particleScale: 0.7,
      reducedMotion: false,
      isSmallTouch: false,
    };
  }

  const reducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const coarsePointer = Boolean(
    window.matchMedia && window.matchMedia('(pointer: coarse)').matches,
  );
  const isSmallTouch = coarsePointer && window.innerWidth <= 820;
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4;

  if (reducedMotion) {
    return {
      tier: 'low',
      recommendedIntensity: 'off',
      maxDpr: 1.25,
      particleScale: 0,
      reducedMotion: true,
      isSmallTouch,
    };
  }

  if (cores <= 4 || memory <= 4 || isSmallTouch) {
    return {
      tier: 'low',
      recommendedIntensity: 'low',
      maxDpr: 1.5,
      particleScale: 0.35,
      reducedMotion: false,
      isSmallTouch,
    };
  }

  if (cores <= 8 && memory <= 8) {
    return {
      tier: 'mid',
      recommendedIntensity: 'normal',
      maxDpr: 1.75,
      particleScale: 0.7,
      reducedMotion: false,
      isSmallTouch: false,
    };
  }

  return {
    tier: 'high',
    recommendedIntensity: 'max',
    maxDpr: 2.0,
    particleScale: 1.0,
    reducedMotion: false,
    isSmallTouch: false,
  };
}

// Particle shape codes for branch-fast rendering without object allocations
const SHAPE_DOT = 0;
const SHAPE_RING = 1;
const SHAPE_STAR = 2;
const SHAPE_PETAL = 3;
const SHAPE_RECT = 4;
const SHAPE_CRYSTAL = 5;
const SHAPE_HEART = 6;
const SHAPE_FEATHER = 7;
const SHAPE_BINARY = 8;
const SHAPE_HEX = 9;
const SHAPE_BOLT = 10;
const SHAPE_SLASH = 11;
const SHAPE_BUTTERFLY = 12;
const SHAPE_COIN = 13;
const SHAPE_RIBBON_SEG = 14;
const SHAPE_MAGIC_RING = 15;
const SHAPE_LOTUS_PETAL = 16;

interface PooledParticle {
  active: boolean;
  shape: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  size: number;
  endSize: number;
  alpha: number;
  color: string;
  secondaryColor: string;
  age: number;
  life: number;
  rotation: number;
  vRot: number;
  glow: number;
  aux: number;
  // Bezier flight support for coins
  isBezier: boolean;
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  ex: number;
  ey: number;
}

interface BgEntity {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  speed: number;
  colorIdx: number;
  charCode: number;
}

interface TrailPoint {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  color: string;
  size: number;
}

const MAX_PARTICLES = 640;
const MAX_BG_ENTITIES = 90;
const MAX_TRAIL_POINTS = 28;

function createEmptyParticle(): PooledParticle {
  return {
    active: false,
    shape: SHAPE_DOT,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    ax: 0,
    ay: 0,
    size: 4,
    endSize: 0,
    alpha: 1,
    color: '#38BDF8',
    secondaryColor: '#FFFFFF',
    age: 0,
    life: 500,
    rotation: 0,
    vRot: 0,
    glow: 0,
    aux: 0,
    isBezier: false,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
    ex: 0,
    ey: 0,
  };
}

function createEmptyBgEntity(): BgEntity {
  return {
    x: 0,
    y: 0,
    z: 0.5,
    vx: 0,
    vy: 0,
    size: 2,
    phase: 0,
    speed: 1,
    colorIdx: 0,
    charCode: 48,
  };
}

class UnifiedCanvasEngine {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private rafId: number | null = null;
  private lastTs = 0;
  private elapsedSec = 0;
  private paused = false;

  private readonly pool: PooledParticle[] = Array.from({ length: MAX_PARTICLES }, createEmptyParticle);
  private poolCursor = 0;
  private activeParticleCount = 0;

  private readonly bgEntities: BgEntity[] = Array.from({ length: MAX_BG_ENTITIES }, createEmptyBgEntity);
  private bgModeSeeded: string | null = null;

  private readonly trailPoints: TrailPoint[] = Array.from({ length: MAX_TRAIL_POINTS }, () => ({
    x: 0,
    y: 0,
    age: 9999,
    maxAge: 350,
    color: '#38BDF8',
    size: 4,
  }));
  private trailWriteIdx = 0;
  private lastPointerX = -9999;
  private lastPointerY = -9999;
  private lastTrailEmitMs = 0;

  private profile: DevicePerformanceProfile = detectDeviceTier();
  private config: CanvasEngineConfig = {
    backgroundId: null,
    cursorTrailId: null,
    clickEffectId: null,
    taskEffectId: null,
    enableBackground: true,
    enableCursorTrail: true,
    enableClickEffect: true,
    enableTaskEffect: true,
    intensity: 'normal',
    lowSpecMode: false,
  };

  private bgConfig: BackgroundConfig | null = null;
  private trailConfig: CursorTrailConfig | null = null;
  private clickConfig: ClickEffectConfig | null = null;
  private taskConfig: TaskEffectConfig | null = null;
  private boundListeners = false;

  public attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.profile = detectDeviceTier();
    this.handleResize();
    this.bindGlobalListeners();
    this.ensureLoopState();
  }

  public detach(): void {
    this.stopLoop();
    this.unbindGlobalListeners();
    this.canvas = null;
    this.ctx = null;
  }

  public updateConfig(next: CanvasEngineConfig): void {
    this.config = { ...next };
    this.bgConfig = next.enableBackground ? getBackgroundById(next.backgroundId)?.config ?? null : null;
    this.trailConfig = next.enableCursorTrail
      ? getCursorTrailById(next.cursorTrailId)?.config ?? null
      : null;
    this.clickConfig = next.enableClickEffect
      ? getClickEffectById(next.clickEffectId)?.config ?? null
      : null;
    this.taskConfig = next.enableTaskEffect
      ? getTaskEffectById(next.taskEffectId)?.config ?? null
      : null;

    if (this.bgConfig && this.bgModeSeeded !== this.bgConfig.mode) {
      this.seedBgEntities(this.bgConfig);
    }
    this.handleResize();
    this.ensureLoopState();
  }

  private getEffectiveScale(): number {
    if (this.config.lowSpecMode || this.profile.reducedMotion) return 0;
    const requested = INTENSITY_MULTIPLIER[this.config.intensity] ?? 0.7;
    if (requested <= 0) return 0;
    return Math.min(requested, Math.max(0.35, this.profile.particleScale));
  }

  private isEngineAllowed(): boolean {
    return this.getEffectiveScale() > 0 && Boolean(this.canvas && this.ctx);
  }

  private ensureLoopState(): void {
    if (!this.isEngineAllowed() || this.paused) {
      this.stopLoop();
      if (this.ctx && this.width > 0 && this.height > 0 && !this.isEngineAllowed()) {
        this.ctx.clearRect(0, 0, this.width, this.height);
      }
      return;
    }

    const needsContinuousLoop =
      Boolean(this.bgConfig) || this.activeParticleCount > 0 || this.hasAliveTrailPoints();

    if (needsContinuousLoop && this.rafId === null) {
      this.lastTs = 0;
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  }

  private hasAliveTrailPoints(): boolean {
    for (let i = 0; i < MAX_TRAIL_POINTS; i += 1) {
      if (this.trailPoints[i].age < this.trailPoints[i].maxAge) return true;
    }
    return false;
  }

  private stopLoop(): void {
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private acquireSlot(): PooledParticle {
    // Try to find an inactive slot first, else overwrite oldest ring cursor
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const idx = (this.poolCursor + i) % MAX_PARTICLES;
      if (!this.pool[idx].active) {
        this.poolCursor = (idx + 1) % MAX_PARTICLES;
        this.pool[idx].active = true;
        this.pool[idx].isBezier = false;
        this.pool[idx].age = 0;
        this.pool[idx].ax = 0;
        this.pool[idx].ay = 0;
        this.pool[idx].glow = 0;
        this.pool[idx].aux = 0;
        this.activeParticleCount += 1;
        return this.pool[idx];
      }
    }
    const slot = this.pool[this.poolCursor];
    this.poolCursor = (this.poolCursor + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.isBezier = false;
    slot.age = 0;
    slot.ax = 0;
    slot.ay = 0;
    slot.glow = 0;
    slot.aux = 0;
    return slot;
  }

  private seedBgEntities(cfg: BackgroundConfig): void {
    this.bgModeSeeded = cfg.mode;
    const w = Math.max(320, this.width || (typeof window !== 'undefined' ? window.innerWidth : 1280));
    const h = Math.max(320, this.height || (typeof window !== 'undefined' ? window.innerHeight : 720));

    for (let i = 0; i < MAX_BG_ENTITIES; i += 1) {
      const e = this.bgEntities[i];
      e.x = Math.random() * w;
      e.y = Math.random() * h;
      e.z = 0.25 + Math.random() * 0.75;
      e.phase = Math.random() * Math.PI * 2;
      e.speed = 0.5 + Math.random() * 1.1;
      e.colorIdx = i % 3;
      e.charCode = Math.random() > 0.5 ? 48 + Math.floor(Math.random() * 10) : 65 + Math.floor(Math.random() * 6);

      switch (cfg.mode) {
        case 'sakura':
          e.vx = -0.35 - Math.random() * 0.65;
          e.vy = 0.45 + Math.random() * 0.8;
          e.size = 4 + Math.random() * 5;
          break;
        case 'snow':
          e.vx = (Math.random() - 0.5) * 0.35;
          e.vy = 0.4 + Math.random() * 0.85;
          e.size = 1.6 + Math.random() * 3.2;
          break;
        case 'embers':
          e.vx = (Math.random() - 0.5) * 0.45;
          e.vy = -0.55 - Math.random() * 1.1;
          e.size = 1.5 + Math.random() * 3.0;
          break;
        case 'bubbles':
          e.vx = (Math.random() - 0.5) * 0.25;
          e.vy = -0.35 - Math.random() * 0.65;
          e.size = 4 + Math.random() * 11;
          break;
        case 'meteors':
          e.vx = -4.2 - Math.random() * 3.8;
          e.vy = 2.6 + Math.random() * 2.4;
          e.size = 18 + Math.random() * 38;
          break;
        case 'matrix':
          e.vx = 0;
          e.vy = 1.6 + Math.random() * 2.8;
          e.size = 11 + Math.random() * 4;
          break;
        case 'neural':
          e.vx = (Math.random() - 0.5) * 0.55;
          e.vy = (Math.random() - 0.5) * 0.55;
          e.size = 2 + Math.random() * 2.2;
          break;
        case 'fireflies':
          e.vx = (Math.random() - 0.5) * 0.4;
          e.vy = (Math.random() - 0.5) * 0.4;
          e.size = 2 + Math.random() * 3.4;
          break;
        case 'prism':
          e.vx = (Math.random() - 0.5) * 0.35;
          e.vy = (Math.random() - 0.5) * 0.35;
          e.size = 14 + Math.random() * 24;
          break;
        default:
          e.vx = (Math.random() - 0.5) * 0.3;
          e.vy = (Math.random() - 0.5) * 0.3;
          e.size = 1.2 + Math.random() * 2.6;
          break;
      }
    }
  }

  private readonly handleResize = (): void => {
    if (!this.canvas || typeof window === 'undefined') return;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    const rawDpr = window.devicePixelRatio || 1;
    this.dpr = Math.min(rawDpr, this.profile.maxDpr);
    this.canvas.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(this.height * this.dpr));
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    if (this.ctx) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    if (this.bgConfig) {
      this.seedBgEntities(this.bgConfig);
    }
  };

  private readonly handleVisibility = (): void => {
    if (typeof document === 'undefined') return;
    this.paused = document.visibilityState === 'hidden';
    if (this.paused) {
      this.stopLoop();
    } else {
      this.lastTs = 0;
      this.ensureLoopState();
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.trailConfig || !this.isEngineAllowed() || this.paused) return;
    this.emitTrailAt(e.clientX, e.clientY);
  };

  private readonly handleTouchMove = (e: TouchEvent): void => {
    if (!this.trailConfig || !this.isEngineAllowed() || this.paused) return;
    const t = e.touches[0];
    if (t) this.emitTrailAt(t.clientX, t.clientY);
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.clickConfig || !this.isEngineAllowed() || this.paused) return;
    this.emitClickBurst(e.clientX, e.clientY, this.clickConfig);
  };

  private readonly handleTaskCustomEvent = (e: Event): void => {
    const detail = (e as CustomEvent<{ effectId?: string; x?: number; y?: number }>).detail ?? {};
    this.triggerTaskEffect(detail.effectId, detail.x, detail.y);
  };

  private readonly handleCoinCustomEvent = (e: Event): void => {
    const detail = (
      e as CustomEvent<{ fromX: number; fromY: number; toX: number; toY: number; amount?: number }>
    ).detail;
    if (!detail) return;
    this.triggerCoinFly(detail.fromX, detail.fromY, detail.toX, detail.toY, detail.amount);
  };

  private bindGlobalListeners(): void {
    if (typeof window === 'undefined' || this.boundListeners) return;
    this.boundListeners = true;
    window.addEventListener('resize', this.handleResize, { passive: true });
    document.addEventListener('visibilitychange', this.handleVisibility);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    window.addEventListener('touchmove', this.handleTouchMove, { passive: true });
    window.addEventListener('pointerdown', this.handlePointerDown, { passive: true });
    window.addEventListener(TASK_EFFECT_EVENT, this.handleTaskCustomEvent);
    window.addEventListener(COIN_FLY_EVENT, this.handleCoinCustomEvent);
  }

  private unbindGlobalListeners(): void {
    if (typeof window === 'undefined' || !this.boundListeners) return;
    this.boundListeners = false;
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('touchmove', this.handleTouchMove);
    window.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener(TASK_EFFECT_EVENT, this.handleTaskCustomEvent);
    window.removeEventListener(COIN_FLY_EVENT, this.handleCoinCustomEvent);
  }

  private emitTrailAt(x: number, y: number): void {
    const cfg = this.trailConfig;
    if (!cfg) return;
    const scale = this.getEffectiveScale();
    if (scale <= 0) return;

    const nowMs = Date.now();
    const minInterval = scale < 0.5 ? 28 : 14;
    if (nowMs - this.lastTrailEmitMs < minInterval) return;

    const dx = x - this.lastPointerX;
    const dy = y - this.lastPointerY;
    if (dx * dx + dy * dy < 16) return;

    this.lastPointerX = x;
    this.lastPointerY = y;
    this.lastTrailEmitMs = nowMs;

    const color = cfg.colors[Math.floor(Math.random() * cfg.colors.length)] ?? '#38BDF8';
    const secondary = cfg.colors[(Math.floor(Math.random() * cfg.colors.length) + 1) % cfg.colors.length] ?? color;

    if (cfg.style === 'ribbon' || cfg.style === 'ink') {
      const pt = this.trailPoints[this.trailWriteIdx];
      this.trailWriteIdx = (this.trailWriteIdx + 1) % MAX_TRAIL_POINTS;
      pt.x = x;
      pt.y = y;
      pt.age = 0;
      pt.maxAge = cfg.lifeMs;
      pt.color = color;
      pt.size = cfg.size;
      if (cfg.style === 'ink' && Math.random() < 0.35) {
        const drop = this.acquireSlot();
        drop.shape = SHAPE_DOT;
        drop.x = x + (Math.random() - 0.5) * 6;
        drop.y = y + (Math.random() - 0.5) * 6;
        drop.vx = (Math.random() - 0.5) * 0.9;
        drop.vy = 0.2 + Math.random() * 0.7;
        drop.ay = cfg.gravity * 0.6;
        drop.size = cfg.size * 0.65;
        drop.endSize = 0.5;
        drop.alpha = 0.85;
        drop.color = color;
        drop.secondaryColor = secondary;
        drop.life = cfg.lifeMs * 0.9;
        drop.glow = cfg.glow;
      }
      this.ensureLoopState();
      return;
    }

    const emitCount = scale >= 0.9 ? 2 : 1;
    for (let i = 0; i < emitCount; i += 1) {
      const p = this.acquireSlot();
      p.x = x + (Math.random() - 0.5) * 6;
      p.y = y + (Math.random() - 0.5) * 6;
      p.vx = (Math.random() - 0.5) * 1.4 - dx * 0.025;
      p.vy = (Math.random() - 0.5) * 1.4 - dy * 0.025;
      p.ay = cfg.gravity;
      p.size = cfg.size * (0.75 + Math.random() * 0.5);
      p.endSize = cfg.style === 'rings' || cfg.style === 'smoke' ? cfg.size * 2.8 : 0.4;
      p.alpha = cfg.style === 'smoke' ? 0.35 : 0.9;
      p.color = color;
      p.secondaryColor = secondary;
      p.life = cfg.lifeMs * (0.8 + Math.random() * 0.4);
      p.rotation = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 0.12;
      p.glow = cfg.glow;
      p.aux = Math.random() > 0.5 ? 1 : 0;

      switch (cfg.style) {
        case 'bubbles':
          p.shape = SHAPE_RING;
          p.endSize = p.size * 1.5;
          break;
        case 'petals':
          p.shape = SHAPE_PETAL;
          break;
        case 'pixels':
          p.shape = SHAPE_RECT;
          break;
        case 'binary':
          p.shape = SHAPE_BINARY;
          break;
        case 'prism':
          p.shape = SHAPE_CRYSTAL;
          break;
        case 'sparkles':
          p.shape = SHAPE_STAR;
          break;
        case 'rings':
          p.shape = SHAPE_RING;
          p.vx *= 0.2;
          p.vy *= 0.2;
          break;
        case 'feathers':
          p.shape = SHAPE_FEATHER;
          break;
        case 'comet':
          p.shape = SHAPE_RIBBON_SEG;
          p.size = cfg.size * 1.25;
          break;
        case 'plasma':
          p.shape = SHAPE_STAR;
          p.vx *= 1.5;
          p.vy *= 1.5;
          break;
        default:
          p.shape = SHAPE_DOT;
          break;
      }
    }
    this.ensureLoopState();
  }

  private emitClickBurst(x: number, y: number, cfg: ClickEffectConfig): void {
    const scale = this.getEffectiveScale();
    if (scale <= 0) return;

    const count = Math.max(4, Math.round(cfg.count * scale));
    const pickColor = (i: number) => cfg.colors[i % cfg.colors.length] ?? '#38BDF8';

    // Always spawn central pulse/ring for radar, energy_ring, soundwave, shock_hex, nova
    if (
      cfg.burst === 'radar' ||
      cfg.burst === 'energy_ring' ||
      cfg.burst === 'soundwave' ||
      cfg.burst === 'shock_hex' ||
      cfg.burst === 'nova'
    ) {
      const rings = cfg.burst === 'soundwave' || cfg.burst === 'radar' ? 2 : 1;
      for (let r = 0; r < rings; r += 1) {
        const ring = this.acquireSlot();
        ring.shape = cfg.burst === 'shock_hex' ? SHAPE_HEX : SHAPE_RING;
        ring.x = x;
        ring.y = y;
        ring.vx = 0;
        ring.vy = 0;
        ring.size = 6 + r * 8;
        ring.endSize = cfg.radius * (1.1 + r * 0.32);
        ring.alpha = 0.85;
        ring.color = pickColor(r);
        ring.secondaryColor = pickColor(r + 1);
        ring.life = cfg.lifeMs * (0.85 + r * 0.25);
        ring.rotation = r * 0.5;
        ring.vRot = cfg.burst === 'shock_hex' ? 0.03 : 0;
        ring.glow = 0.55;
      }
    }

    for (let i = 0; i < count; i += 1) {
      const p = this.acquireSlot();
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = (cfg.radius / Math.max(180, cfg.lifeMs)) * (10 + Math.random() * 14);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.color = pickColor(i);
      p.secondaryColor = pickColor(i + 1);
      p.life = cfg.lifeMs * (0.75 + Math.random() * 0.35);
      p.alpha = 0.95;
      p.rotation = angle;
      p.vRot = (Math.random() - 0.5) * 0.16;
      p.glow = 0.5;

      switch (cfg.burst) {
        case 'petals':
          p.shape = SHAPE_PETAL;
          p.size = 5 + Math.random() * 4;
          p.endSize = 1.5;
          p.ay = 0.05;
          break;
        case 'confetti':
          p.shape = SHAPE_RECT;
          p.size = 5 + Math.random() * 4;
          p.endSize = 2;
          p.ay = 0.09;
          break;
        case 'lightning':
          p.shape = SHAPE_BOLT;
          p.size = cfg.radius * (0.45 + Math.random() * 0.35);
          p.endSize = p.size * 1.1;
          p.vx *= 0.25;
          p.vy *= 0.25;
          p.glow = 0.8;
          break;
        case 'crystal':
          p.shape = SHAPE_CRYSTAL;
          p.size = 6 + Math.random() * 5;
          p.endSize = 1;
          p.ay = 0.03;
          break;
        case 'hearts':
          p.shape = SHAPE_HEART;
          p.size = 6 + Math.random() * 4;
          p.endSize = 2;
          p.vy -= 1.2;
          p.ay = -0.02;
          break;
        case 'nova':
          p.shape = SHAPE_STAR;
          p.size = 6 + Math.random() * 5;
          p.endSize = 0.8;
          p.glow = 0.85;
          break;
        case 'ink_splash':
          p.shape = SHAPE_DOT;
          p.size = 4 + Math.random() * 6;
          p.endSize = 1.2;
          p.ay = 0.04;
          p.glow = 0.15;
          break;
        case 'glitch':
          p.shape = SHAPE_RECT;
          p.size = 8 + Math.random() * 8;
          p.endSize = 2;
          p.vx = (Math.random() - 0.5) * 6;
          p.vy = (Math.random() - 0.5) * 2.2;
          p.aux = 1;
          break;
        case 'lotus':
          p.shape = SHAPE_LOTUS_PETAL;
          p.size = 7 + Math.random() * 4;
          p.endSize = 2;
          p.vx *= 0.65;
          p.vy *= 0.65;
          break;
        case 'fire_sparks':
          p.shape = SHAPE_RIBBON_SEG;
          p.size = 6 + Math.random() * 5;
          p.endSize = 1;
          p.ay = 0.07;
          p.glow = 0.8;
          break;
        default:
          p.shape = SHAPE_DOT;
          p.size = 3.5 + Math.random() * 3;
          p.endSize = 0.5;
          break;
      }
    }
    this.ensureLoopState();
  }

  public triggerTaskEffect(effectId?: string, originX?: number, originY?: number): void {
    if (!this.config.enableTaskEffect || !this.isEngineAllowed() || this.paused) return;
    const cfg = (effectId ? getTaskEffectById(effectId)?.config : null) ?? this.taskConfig;
    if (!cfg) return;

    const scale = this.getEffectiveScale();
    const ox = originX ?? this.width * 0.5;
    const oy = originY ?? this.height * 0.42;
    const count = Math.max(12, Math.round(cfg.count * scale));
    const pick = (i: number) => cfg.colors[i % cfg.colors.length] ?? '#FACC15';

    if (cfg.screenShake && !this.config.lowSpecMode && !this.profile.reducedMotion && typeof document !== 'undefined') {
      const root = document.documentElement;
      root.classList.remove('ml-screen-shake');
      void root.offsetWidth;
      root.classList.add('ml-screen-shake');
      window.setTimeout(() => root.classList.remove('ml-screen-shake'), 320);
    }

    // Center focal ring for magic_circle, shockwave, starburst
    if (cfg.pattern === 'magic_circle' || cfg.pattern === 'shockwave' || cfg.pattern === 'starburst') {
      for (let r = 0; r < 2; r += 1) {
        const ring = this.acquireSlot();
        ring.shape = cfg.pattern === 'magic_circle' ? SHAPE_MAGIC_RING : SHAPE_RING;
        ring.x = ox;
        ring.y = oy;
        ring.size = 18 + r * 20;
        ring.endSize = 150 + r * 60;
        ring.alpha = 0.92;
        ring.color = pick(r);
        ring.secondaryColor = pick(r + 1);
        ring.life = cfg.durationMs * 0.78;
        ring.vRot = r === 0 ? 0.04 : -0.03;
        ring.glow = 0.8;
      }
    }

    if (cfg.pattern === 'energy_slash') {
      for (let s = 0; s < 3; s += 1) {
        const slash = this.acquireSlot();
        slash.shape = SHAPE_SLASH;
        slash.x = ox + (s - 1) * 28;
        slash.y = oy + (s - 1) * 14;
        slash.size = 150 + s * 28;
        slash.endSize = 220;
        slash.rotation = -0.65 + s * 0.48;
        slash.alpha = 0.95;
        slash.color = pick(s);
        slash.secondaryColor = '#FFFFFF';
        slash.life = cfg.durationMs * 0.52;
        slash.glow = 0.95;
      }
    }

    for (let i = 0; i < count; i += 1) {
      const p = this.acquireSlot();
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 2.4 + Math.random() * 6.8;
      p.color = pick(i);
      p.secondaryColor = pick(i + 1);
      p.life = cfg.durationMs * (0.65 + Math.random() * 0.45);
      p.alpha = 1;
      p.rotation = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 0.2;
      p.glow = 0.65;

      switch (cfg.pattern) {
        case 'confetti_cannon':
          p.shape = SHAPE_RECT;
          p.x = ox + (Math.random() - 0.5) * 30;
          p.y = oy + 20;
          p.vx = (Math.random() - 0.5) * 11;
          p.vy = -6 - Math.random() * 9;
          p.ay = 0.22;
          p.size = 6 + Math.random() * 5;
          p.endSize = 5;
          p.glow = 0.2;
          break;
        case 'coin_rain':
          p.shape = SHAPE_COIN;
          p.x = ox + (Math.random() - 0.5) * Math.min(this.width * 0.6, 420);
          p.y = Math.max(20, oy - 160 - Math.random() * 140);
          p.vx = (Math.random() - 0.5) * 2.4;
          p.vy = 1.5 + Math.random() * 3.5;
          p.ay = 0.16;
          p.size = 8 + Math.random() * 4;
          p.endSize = 7;
          p.glow = 0.7;
          break;
        case 'butterflies':
          p.shape = SHAPE_BUTTERFLY;
          p.x = ox + (Math.random() - 0.5) * 80;
          p.y = oy + (Math.random() - 0.5) * 60;
          p.vx = Math.cos(angle) * (1.2 + Math.random() * 2.4);
          p.vy = -1.2 - Math.random() * 2.6;
          p.ay = -0.015;
          p.size = 8 + Math.random() * 5;
          p.endSize = 6;
          break;
        case 'phoenix_feathers':
          p.shape = SHAPE_FEATHER;
          p.x = ox + (Math.random() - 0.5) * 100;
          p.y = oy + (Math.random() - 0.5) * 60;
          p.vx = Math.cos(angle) * (1.5 + Math.random() * 3.5);
          p.vy = -2.2 - Math.random() * 3.4;
          p.ay = 0.06;
          p.size = 9 + Math.random() * 6;
          p.endSize = 4;
          p.glow = 0.85;
          break;
        case 'lightning':
          p.shape = i % 3 === 0 ? SHAPE_BOLT : SHAPE_STAR;
          p.x = ox;
          p.y = oy;
          p.vx = Math.cos(angle) * speed * 1.1;
          p.vy = Math.sin(angle) * speed * 1.1;
          p.size = i % 3 === 0 ? 55 + Math.random() * 45 : 5 + Math.random() * 4;
          p.endSize = 2;
          p.glow = 0.9;
          break;
        case 'meteor_shower':
          p.shape = SHAPE_RIBBON_SEG;
          p.x = this.width * (0.25 + Math.random() * 0.85);
          p.y = -20 - Math.random() * 140;
          p.vx = -6.5 - Math.random() * 5;
          p.vy = 4.2 + Math.random() * 3.8;
          p.size = 12 + Math.random() * 10;
          p.endSize = 2;
          p.glow = 0.9;
          break;
        case 'prism_shatter':
          p.shape = SHAPE_CRYSTAL;
          p.x = ox;
          p.y = oy;
          p.vx = Math.cos(angle) * speed * 1.25;
          p.vy = Math.sin(angle) * speed * 1.25;
          p.ay = 0.08;
          p.size = 8 + Math.random() * 7;
          p.endSize = 1;
          p.glow = 0.85;
          break;
        case 'vortex':
          p.shape = SHAPE_STAR;
          p.x = ox + Math.cos(angle) * (15 + Math.random() * 40);
          p.y = oy + Math.sin(angle) * (15 + Math.random() * 40);
          p.vx = -Math.sin(angle) * speed * 1.1;
          p.vy = Math.cos(angle) * speed * 1.1;
          p.aux = 1;
          p.size = 5 + Math.random() * 5;
          p.endSize = 1;
          break;
        case 'ribbons':
          p.shape = SHAPE_RIBBON_SEG;
          p.x = ox;
          p.y = oy;
          p.vx = Math.cos(angle) * speed;
          p.vy = Math.sin(angle) * speed - 2.5;
          p.ay = 0.12;
          p.size = 10 + Math.random() * 6;
          p.endSize = 3;
          break;
        default: {
          // fireworks, starburst, shockwave, magic_circle sparks
          p.shape = i % 2 === 0 ? SHAPE_STAR : SHAPE_DOT;
          p.x = ox;
          p.y = oy;
          p.vx = Math.cos(angle) * speed * 1.15;
          p.vy = Math.sin(angle) * speed * 1.15;
          p.ay = cfg.pattern === 'fireworks' ? 0.11 : 0.02;
          p.size = 4.5 + Math.random() * 4.5;
          p.endSize = 0.6;
          p.glow = 0.85;
          break;
        }
      }
    }

    this.ensureLoopState();
  }

  public triggerCoinFly(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    amount = 10,
  ): void {
    if (!this.isEngineAllowed() || this.paused) return;
    const scale = this.getEffectiveScale();
    const coinCount = Math.max(4, Math.min(18, Math.round(Math.max(6, Math.min(16, amount / 3)) * scale)));

    for (let i = 0; i < coinCount; i += 1) {
      const p = this.acquireSlot();
      p.shape = SHAPE_COIN;
      p.isBezier = true;
      p.sx = fromX + (Math.random() - 0.5) * 28;
      p.sy = fromY + (Math.random() - 0.5) * 22;
      p.ex = toX;
      p.ey = toY;
      p.cx = (p.sx + p.ex) * 0.5 + (Math.random() - 0.5) * 160;
      p.cy = Math.min(p.sy, p.ey) - 70 - Math.random() * 90;
      p.x = p.sx;
      p.y = p.sy;
      p.size = 9;
      p.endSize = 6;
      p.color = '#FACC15';
      p.secondaryColor = '#F59E0B';
      p.alpha = 1;
      p.age = -i * 42; // Stagger launch cleanly
      p.life = 680 + Math.random() * 200;
      p.glow = 0.85;
      p.vRot = 0.25;
    }
    this.ensureLoopState();
  }

  private readonly tick = (ts: number): void => {
    this.rafId = null;
    if (!this.ctx || !this.canvas || this.paused || !this.isEngineAllowed()) return;

    if (this.lastTs === 0) {
      this.lastTs = ts;
    }
    const dtMs = Math.min(48, Math.max(4, ts - this.lastTs));
    this.lastTs = ts;
    this.elapsedSec += dtMs * 0.001;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    const scale = this.getEffectiveScale();

    // 1. Background layer
    if (this.bgConfig) {
      this.renderBackground(ctx, this.bgConfig, dtMs, scale);
    }

    // 2. Continuous ribbon / ink cursor trail
    if (this.trailConfig && (this.trailConfig.style === 'ribbon' || this.trailConfig.style === 'ink')) {
      this.renderTrailRibbon(ctx, this.trailConfig, dtMs);
    }

    // 3. Pooled particles (cursor particles + click bursts + task celebrations + flying coins)
    this.updateAndRenderParticles(ctx, dtMs);

    const shouldContinue =
      Boolean(this.bgConfig) || this.activeParticleCount > 0 || this.hasAliveTrailPoints();

    if (shouldContinue) {
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  };

  private renderBackground(
    ctx: CanvasRenderingContext2D,
    cfg: BackgroundConfig,
    dtMs: number,
    scale: number,
  ): void {
    const w = this.width;
    const h = this.height;
    const t = this.elapsedSec * cfg.speed;
    const [c0, c1, c2] = cfg.palette;
    const baseAlpha = cfg.opacity * (0.65 + 0.35 * scale);
    const activeEntities = Math.max(12, Math.floor(MAX_BG_ENTITIES * cfg.density * scale));

    ctx.save();

    switch (cfg.mode) {
      case 'mesh':
      case 'nebula': {
        const blobs = cfg.mode === 'nebula' ? 4 : 3;
        ctx.globalAlpha = baseAlpha;
        for (let i = 0; i < blobs; i += 1) {
          const bx = w * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * (0.35 + i * 0.12) + i * 2.1)));
          const by = h * (0.2 + 0.6 * (0.5 + 0.5 * Math.cos(t * (0.28 + i * 0.1) + i * 1.7)));
          const r = Math.min(w, h) * (cfg.mode === 'nebula' ? 0.42 : 0.38);
          const grad = ctx.createRadialGradient(bx, by, 0, bx, by, r);
          const col = cfg.palette[i % 3];
          grad.addColorStop(0, col);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(bx, by, r, 0, Math.PI * 2);
          ctx.fill();
        }
        if (cfg.mode === 'nebula') {
          for (let i = 0; i < Math.min(activeEntities, 42); i += 1) {
            const e = this.bgEntities[i];
            const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.6 + e.phase));
            ctx.globalAlpha = baseAlpha * twinkle;
            ctx.fillStyle = cfg.palette[e.colorIdx];
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.size * 0.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }

      case 'aurora': {
        ctx.globalAlpha = baseAlpha * 0.85;
        for (let band = 0; band < 3; band += 1) {
          ctx.beginPath();
          const yBase = h * (0.18 + band * 0.18);
          ctx.moveTo(0, yBase);
          const step = Math.max(40, w / 16);
          for (let x = 0; x <= w + step; x += step) {
            const y =
              yBase +
              Math.sin(x * 0.004 + t * (0.7 + band * 0.25) + band) * 46 +
              Math.cos(x * 0.009 - t * 0.5) * 20;
            ctx.lineTo(x, y);
          }
          ctx.lineTo(w, yBase + 130);
          ctx.lineTo(0, yBase + 130);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, yBase - 40, 0, yBase + 130);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(0.45, cfg.palette[band]);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.fill();
        }
        break;
      }

      case 'waves': {
        ctx.globalAlpha = baseAlpha * 0.7;
        for (let layer = 0; layer < 3; layer += 1) {
          ctx.beginPath();
          const yBase = h - 70 - layer * 36;
          ctx.moveTo(0, h);
          const step = Math.max(36, w / 22);
          for (let x = 0; x <= w + step; x += step) {
            const y =
              yBase + Math.sin(x * 0.0055 + t * (0.9 + layer * 0.25) + layer * 1.4) * (18 + layer * 6);
            ctx.lineTo(x, y);
          }
          ctx.lineTo(w, h);
          ctx.closePath();
          ctx.fillStyle = cfg.palette[layer];
          ctx.fill();
        }
        break;
      }

      case 'synthgrid': {
        const horizon = h * 0.56;
        ctx.strokeStyle = c0;
        ctx.lineWidth = 1;
        ctx.globalAlpha = baseAlpha * 0.75;
        // Horizontal scrolling depth lines
        const rows = 12;
        const scroll = (t * 0.45) % 1;
        for (let r = 0; r < rows; r += 1) {
          const prog = (r + scroll) / rows;
          const y = horizon + prog * prog * (h - horizon);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
        // Perspective vertical lines
        ctx.strokeStyle = c1;
        const cols = 14;
        for (let c = -cols / 2; c <= cols / 2; c += 1) {
          ctx.beginPath();
          ctx.moveTo(w * 0.5 + c * 24, horizon);
          ctx.lineTo(w * 0.5 + c * (w / 5), h);
          ctx.stroke();
        }
        // Horizon glow bar
        const grad = ctx.createLinearGradient(0, horizon - 28, 0, horizon + 28);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(0.5, c2);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, horizon - 28, w, 56);
        break;
      }

      case 'honeycomb': {
        const r = 34;
        const dx = r * 1.732;
        const dy = r * 1.5;
        ctx.lineWidth = 1;
        const cols = Math.min(28, Math.ceil(w / dx) + 1);
        const rows = Math.min(18, Math.ceil(h / dy) + 1);
        for (let row = 0; row < rows; row += 1) {
          for (let col = 0; col < cols; col += 1) {
            const cx = col * dx + (row % 2 === 1 ? dx * 0.5 : 0);
            const cy = row * dy;
            const pulse = 0.25 + 0.75 * Math.max(0, Math.sin(t * 0.9 + (col + row) * 0.45));
            ctx.globalAlpha = baseAlpha * 0.55 * pulse;
            ctx.strokeStyle = cfg.palette[(col + row) % 3];
            this.strokeHex(ctx, cx, cy, r * 0.88);
          }
        }
        break;
      }

      case 'neural': {
        const count = Math.min(activeEntities, 48);
        const linkDist = Math.min(170, w * 0.18);
        const linkDistSq = linkDist * linkDist;
        const step = dtMs * 0.06 * cfg.speed;

        for (let i = 0; i < count; i += 1) {
          const e = this.bgEntities[i];
          e.x += e.vx * step;
          e.y += e.vy * step;
          if (e.x < 0 || e.x > w) e.vx *= -1;
          if (e.y < 0 || e.y > h) e.vy *= -1;
        }

        ctx.lineWidth = 1;
        for (let i = 0; i < count; i += 1) {
          const a = this.bgEntities[i];
          for (let j = i + 1; j < count; j += 1) {
            const b = this.bgEntities[j];
            const ddx = a.x - b.x;
            const ddy = a.y - b.y;
            const dSq = ddx * ddx + ddy * ddy;
            if (dSq < linkDistSq) {
              ctx.globalAlpha = baseAlpha * (1 - Math.sqrt(dSq) / linkDist) * 0.7;
              ctx.strokeStyle = c1;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
          ctx.globalAlpha = baseAlpha;
          ctx.fillStyle = cfg.palette[a.colorIdx];
          ctx.beginPath();
          ctx.arc(a.x, a.y, a.size, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'matrix': {
        const count = Math.min(activeEntities, 45);
        const step = dtMs * 0.065 * cfg.speed;
        ctx.font = '600 12px monospace';
        for (let i = 0; i < count; i += 1) {
          const e = this.bgEntities[i];
          e.y += e.vy * step;
          if (e.y > h + 20) {
            e.y = -20;
            e.x = Math.random() * w;
          }
          ctx.globalAlpha = baseAlpha * 0.85;
          ctx.fillStyle = cfg.palette[e.colorIdx];
          const ch = String.fromCharCode(e.charCode + (Math.floor(t * 4 + i) % 8));
          ctx.fillText(ch, e.x, e.y);
        }
        break;
      }

      case 'meteors': {
        const count = Math.min(Math.max(6, Math.floor(activeEntities * 0.35)), 24);
        const step = dtMs * 0.065 * cfg.speed;
        ctx.lineCap = 'round';
        for (let i = 0; i < count; i += 1) {
          const e = this.bgEntities[i];
          e.x += e.vx * step;
          e.y += e.vy * step;
          if (e.x < -80 || e.y > h + 80) {
            e.x = w * (0.2 + Math.random() * 1.1);
            e.y = -30 - Math.random() * 140;
          }
          ctx.globalAlpha = baseAlpha;
          const tailX = e.x - e.vx * 8;
          const tailY = e.y - e.vy * 8;
          const grad = ctx.createLinearGradient(e.x, e.y, tailX, tailY);
          grad.addColorStop(0, cfg.palette[e.colorIdx]);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();
        }
        break;
      }

      case 'starfield': {
        const count = Math.min(activeEntities, 75);
        const cx = w * 0.5;
        const cy = h * 0.5;
        const step = dtMs * 0.00035 * cfg.speed;
        for (let i = 0; i < count; i += 1) {
          const e = this.bgEntities[i];
          e.z -= step * e.speed;
          if (e.z <= 0.06) {
            e.z = 1;
            e.x = Math.random() * w;
            e.y = Math.random() * h;
          }
          const sx = cx + (e.x - cx) / e.z;
          const sy = cy + (e.y - cy) / e.z;
          if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
          const radius = Math.max(0.7, (1 - e.z) * 3.2);
          ctx.globalAlpha = baseAlpha * (1 - e.z * 0.6);
          ctx.fillStyle = cfg.palette[e.colorIdx];
          ctx.beginPath();
          ctx.arc(sx, sy, radius, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'prism': {
        const count = Math.min(activeEntities, 20);
        const step = dtMs * 0.05 * cfg.speed;
        for (let i = 0; i < count; i += 1) {
          const e = this.bgEntities[i];
          e.x += e.vx * step;
          e.y += e.vy * step;
          if (e.x < -40) e.x = w + 40;
          if (e.x > w + 40) e.x = -40;
          if (e.y < -40) e.y = h + 40;
          if (e.y > h + 40) e.y = -40;
          ctx.save();
          ctx.translate(e.x, e.y);
          ctx.rotate(t * 0.4 * e.speed + e.phase);
          ctx.globalAlpha = baseAlpha * 0.6;
          ctx.strokeStyle = cfg.palette[e.colorIdx];
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(0, -e.size);
          ctx.lineTo(e.size * 0.85, e.size * 0.65);
          ctx.lineTo(-e.size * 0.85, e.size * 0.65);
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
        }
        break;
      }

      default: {
        // sakura, snow, embers, fireflies, bubbles
        const step = dtMs * 0.06 * cfg.speed;
        for (let i = 0; i < activeEntities; i += 1) {
          const e = this.bgEntities[i];
          const sway = Math.sin(t * 1.4 + e.phase) * 0.45;
          e.x += (e.vx + sway) * step;
          e.y += e.vy * step;

          if (e.y > h + 20) {
            e.y = -20;
            e.x = Math.random() * w;
          } else if (e.y < -20) {
            e.y = h + 20;
            e.x = Math.random() * w;
          }
          if (e.x < -20) e.x = w + 20;
          if (e.x > w + 20) e.x = -20;

          const col = cfg.palette[e.colorIdx];
          if (cfg.mode === 'sakura') {
            ctx.save();
            ctx.translate(e.x, e.y);
            ctx.rotate(t * e.speed + e.phase);
            ctx.globalAlpha = baseAlpha;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.ellipse(0, 0, e.size, e.size * 0.55, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else if (cfg.mode === 'bubbles') {
            ctx.globalAlpha = baseAlpha * 0.8;
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
            ctx.stroke();
          } else if (cfg.mode === 'fireflies') {
            const pulse = 0.25 + 0.75 * Math.abs(Math.sin(t * 2.1 + e.phase));
            ctx.globalAlpha = baseAlpha * pulse;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.globalAlpha = baseAlpha;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }
    }

    ctx.restore();
  }

  private renderTrailRibbon(
    ctx: CanvasRenderingContext2D,
    cfg: CursorTrailConfig,
    dtMs: number,
  ): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    let prev: TrailPoint | null = null;
    for (let i = 0; i < MAX_TRAIL_POINTS; i += 1) {
      const idx = (this.trailWriteIdx + i) % MAX_TRAIL_POINTS;
      const pt = this.trailPoints[idx];
      if (pt.age < pt.maxAge) {
        pt.age += dtMs;
        const lifeRatio = Math.max(0, 1 - pt.age / pt.maxAge);
        if (prev && prev.age < prev.maxAge) {
          const dx = pt.x - prev.x;
          const dy = pt.y - prev.y;
          if (dx * dx + dy * dy < 16000) {
            ctx.globalAlpha = lifeRatio * (cfg.style === 'ink' ? 0.65 : 0.78);
            ctx.strokeStyle = pt.color;
            ctx.lineWidth = Math.max(1, pt.size * lifeRatio * (cfg.style === 'ink' ? 1.45 : 1.2));
            if (cfg.glow > 0.35 && this.profile.tier !== 'low') {
              ctx.shadowBlur = cfg.glow * 12;
              ctx.shadowColor = pt.color;
            } else {
              ctx.shadowBlur = 0;
            }
            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(pt.x, pt.y);
            ctx.stroke();
          }
        }
        prev = pt;
      } else {
        prev = null;
      }
    }

    ctx.restore();
  }

  private updateAndRenderParticles(ctx: CanvasRenderingContext2D, dtMs: number): void {
    const dtScale = dtMs * 0.06;
    const allowShadow = this.profile.tier !== 'low' && !this.config.lowSpecMode;
    let aliveCount = 0;

    ctx.save();
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.age += dtMs;
      if (p.age < 0) {
        aliveCount += 1;
        continue;
      }
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      aliveCount += 1;

      const prog = p.age / p.life;
      const inv = 1 - prog;

      if (p.isBezier) {
        const ease = 1 - Math.pow(1 - prog, 2.2);
        const om = 1 - ease;
        p.x = om * om * p.sx + 2 * om * ease * p.cx + ease * ease * p.ex;
        p.y = om * om * p.sy + 2 * om * ease * p.cy + ease * ease * p.ey;
      } else {
        p.vx += p.ax * dtScale;
        p.vy += p.ay * dtScale;
        if (p.shape === SHAPE_STAR && p.aux === 1) {
          // gentle vortex inward curl
          const tmpVx = p.vx;
          p.vx = tmpVx * 0.97 - p.vy * 0.06;
          p.vy = p.vy * 0.97 + tmpVx * 0.06;
        } else {
          p.vx *= 0.985;
          p.vy *= 0.985;
        }
        p.x += p.vx * dtScale;
        p.y += p.vy * dtScale;
      }

      p.rotation += p.vRot * dtScale;
      const sz = p.size + (p.endSize - p.size) * prog;
      const alpha = p.alpha * (p.isBezier ? Math.min(1, inv * 2.2) : inv);

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      if (allowShadow && p.glow > 0.35) {
        ctx.shadowBlur = p.glow * 10;
        ctx.shadowColor = p.color;
      }

      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;

      switch (p.shape) {
        case SHAPE_RING:
          ctx.lineWidth = Math.max(1.2, 3 * inv);
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(1, sz), 0, Math.PI * 2);
          ctx.stroke();
          break;

        case SHAPE_HEX:
          ctx.lineWidth = Math.max(1.2, 2.5 * inv);
          this.strokeHex(ctx, 0, 0, Math.max(2, sz));
          break;

        case SHAPE_MAGIC_RING:
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(4, sz), 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = p.secondaryColor;
          this.strokeHex(ctx, 0, 0, Math.max(4, sz * 0.82));
          break;

        case SHAPE_STAR:
          this.fillStar4(ctx, Math.max(1.5, sz));
          break;

        case SHAPE_PETAL:
        case SHAPE_LOTUS_PETAL:
          ctx.beginPath();
          ctx.ellipse(0, 0, Math.max(1.5, sz), Math.max(1, sz * 0.52), 0, 0, Math.PI * 2);
          ctx.fill();
          break;

        case SHAPE_RECT:
          ctx.fillRect(-sz * 0.5, -sz * (p.aux === 1 ? 0.2 : 0.5), sz, sz * (p.aux === 1 ? 0.4 : 0.7));
          break;

        case SHAPE_CRYSTAL:
          ctx.beginPath();
          ctx.moveTo(0, -sz);
          ctx.lineTo(sz * 0.65, 0);
          ctx.lineTo(0, sz);
          ctx.lineTo(-sz * 0.65, 0);
          ctx.closePath();
          ctx.fill();
          break;

        case SHAPE_HEART: {
          const s = sz * 0.45;
          ctx.beginPath();
          ctx.moveTo(0, s);
          ctx.bezierCurveTo(-s * 1.6, -s * 0.4, -s * 0.8, -s * 1.8, 0, -s * 0.6);
          ctx.bezierCurveTo(s * 0.8, -s * 1.8, s * 1.6, -s * 0.4, 0, s);
          ctx.fill();
          break;
        }

        case SHAPE_FEATHER:
          ctx.beginPath();
          ctx.ellipse(0, 0, Math.max(2, sz * 1.3), Math.max(1, sz * 0.32), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = p.secondaryColor;
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(-sz * 1.1, 0);
          ctx.lineTo(sz * 1.1, 0);
          ctx.stroke();
          break;

        case SHAPE_BINARY:
          ctx.font = `700 ${Math.max(8, Math.round(sz * 1.9))}px monospace`;
          ctx.fillText(p.aux === 1 ? '1' : '0', -3, 3);
          break;

        case SHAPE_BOLT:
          ctx.lineWidth = Math.max(1.5, 2.8 * inv);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(sz * 0.4, -sz * 0.12);
          ctx.lineTo(sz * 0.65, sz * 0.14);
          ctx.lineTo(sz, 0);
          ctx.stroke();
          break;

        case SHAPE_SLASH:
          ctx.lineWidth = Math.max(2, 6 * inv);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-sz * 0.5, 0);
          ctx.quadraticCurveTo(0, -14 * inv, sz * 0.5, 0);
          ctx.stroke();
          break;

        case SHAPE_BUTTERFLY: {
          const flap = 0.45 + 0.55 * Math.abs(Math.sin(p.age * 0.024));
          ctx.beginPath();
          ctx.ellipse(-sz * 0.45, 0, sz * 0.55 * flap, sz * 0.38, -0.3, 0, Math.PI * 2);
          ctx.ellipse(sz * 0.45, 0, sz * 0.55 * flap, sz * 0.38, 0.3, 0, Math.PI * 2);
          ctx.fill();
          break;
        }

        case SHAPE_COIN: {
          const spin = Math.max(0.25, Math.abs(Math.cos(p.rotation)));
          ctx.beginPath();
          ctx.ellipse(0, 0, sz * spin, sz, 0, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = p.secondaryColor;
          ctx.stroke();
          ctx.fillStyle = '#FFFBEB';
          ctx.beginPath();
          ctx.ellipse(0, 0, sz * 0.35 * spin, sz * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          break;
        }

        case SHAPE_RIBBON_SEG:
          ctx.lineWidth = Math.max(1.5, sz * 0.35);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-sz, 0);
          ctx.lineTo(sz * 0.4, 0);
          ctx.stroke();
          break;

        default:
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(0.8, sz), 0, Math.PI * 2);
          ctx.fill();
          break;
      }

      ctx.restore();
    }

    ctx.restore();
    this.activeParticleCount = aliveCount;
  }

  private strokeHex(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }

  private fillStar4(ctx: CanvasRenderingContext2D, r: number): void {
    const inner = r * 0.32;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const rad = i % 2 === 0 ? r : inner;
      const a = (Math.PI / 4) * i;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
}

export const canvasEngine = new UnifiedCanvasEngine();

export function dispatchTaskEffect(
  effectId?: string,
  originX?: number,
  originY?: number,
): void {
  canvasEngine.triggerTaskEffect(effectId, originX, originY);
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    // Allow external observers (e.g. analytics or preview panels) to notice without double-spawning
  }
}

export function dispatchCoinFly(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  amount = 15,
): void {
  canvasEngine.triggerCoinFly(fromX, fromY, toX, toY, amount);
}
