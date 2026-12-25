/**
 * Deterministic fixed-timestep & finite-safe mathematics utilities for Interactive 2D/3D Labs.
 * Guarantees zero NaN / ±Infinity propagation on extreme or malformed slider inputs.
 */

export function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function sanitizeFinite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

export function clamp(value: number, min: number, max: number): number {
  const safeMin = sanitizeFinite(min, 0);
  const safeMax = sanitizeFinite(max, safeMin);
  const lo = Math.min(safeMin, safeMax);
  const hi = Math.max(safeMin, safeMax);
  if (!Number.isFinite(value)) return lo;
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

export function safeDiv(
  num: number,
  den: number,
  fallback = 0,
  minAbsDen = 1e-9
): number {
  if (!Number.isFinite(num) || !Number.isFinite(den)) return fallback;
  if (Math.abs(den) < minAbsDen) return fallback;
  const out = num / den;
  return Number.isFinite(out) ? out : fallback;
}

export function safeSqrt(x: number): number {
  if (!Number.isFinite(x) || x <= 0) return 0;
  return Math.sqrt(x);
}

export function safeLog(x: number, fallback = 0, minX = 1e-12): number {
  if (!Number.isFinite(x)) return fallback;
  const clamped = Math.max(minX, x);
  const out = Math.log(clamped);
  return Number.isFinite(out) ? out : fallback;
}

export function safeLog10(x: number, fallback = 0, minX = 1e-12): number {
  if (!Number.isFinite(x)) return fallback;
  const clamped = Math.max(minX, x);
  const out = Math.log10(clamped);
  return Number.isFinite(out) ? out : fallback;
}

export function safeAcos(x: number): number {
  return Math.acos(clamp(x, -1, 1));
}

export function safeAsin(x: number): number {
  return Math.asin(clamp(x, -1, 1));
}

export function safeTanDeg(deg: number, maxAbs = 1e4): number {
  if (!Number.isFinite(deg)) return 0;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  if (Math.abs(cos) < 1e-6) {
    const sinSign = Math.sin(rad) >= 0 ? 1 : -1;
    return sinSign * Math.abs(maxAbs);
  }
  const raw = Math.sin(rad) / cos;
  return clamp(raw, -Math.abs(maxAbs), Math.abs(maxAbs));
}

export function safeMod(x: number, period: number, fallback = 0): number {
  if (!Number.isFinite(x) || !Number.isFinite(period) || Math.abs(period) < 1e-9) {
    return fallback;
  }
  const p = Math.abs(period);
  const r = ((x % p) + p) % p;
  return Number.isFinite(r) ? r : fallback;
}

export type OdeDerivFn = (
  state: readonly number[],
  tOffset: number
) => readonly number[];

/**
 * 4th-order Runge-Kutta (RK4) fixed-step ODE integrator.
 * Preserves energy & phase accuracy far better than 1st-order Euler while sanitizing non-finite values.
 */
export function rk4Step(
  state: readonly number[],
  dt: number,
  derivFn: OdeDerivFn
): number[] {
  const n = state.length;
  const safeState = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    safeState[i] = sanitizeFinite(state[i], 0);
  }
  const h = sanitizeFinite(dt, 0);
  if (h === 0 || n === 0) return safeState;

  const k1 = derivFn(safeState, 0);

  const s2 = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    s2[i] = safeState[i] + 0.5 * h * sanitizeFinite(k1[i], 0);
  }
  const k2 = derivFn(s2, 0.5 * h);

  const s3 = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    s3[i] = safeState[i] + 0.5 * h * sanitizeFinite(k2[i], 0);
  }
  const k3 = derivFn(s3, 0.5 * h);

  const s4 = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    s4[i] = safeState[i] + h * sanitizeFinite(k3[i], 0);
  }
  const k4 = derivFn(s4, h);

  const next = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const val =
      safeState[i] +
      (h / 6) *
        (sanitizeFinite(k1[i], 0) +
          2 * sanitizeFinite(k2[i], 0) +
          2 * sanitizeFinite(k3[i], 0) +
          sanitizeFinite(k4[i], 0));
    next[i] = sanitizeFinite(val, safeState[i]);
  }
  return next;
}

export interface FixedTimestepOptions {
  fixedDt?: number;
  maxFrameDt?: number;
  maxSubSteps?: number;
}

/**
 * Deterministic fixed-timestep accumulator:
 * - Clamps raw frame delta to `<= maxFrameDt` (default 0.05s) preventing tab-switch explosion
 * - Steps simulation in exact `fixedDt` (default 1/60s) increments
 */
export class FixedTimestepStepper {
  readonly fixedDt: number;
  readonly maxFrameDt: number;
  readonly maxSubSteps: number;
  private accumulator = 0;
  private elapsed = 0;

  constructor(options: FixedTimestepOptions = {}) {
    this.fixedDt = clamp(options.fixedDt ?? 1 / 60, 1 / 240, 0.1);
    this.maxFrameDt = clamp(options.maxFrameDt ?? 0.05, this.fixedDt, 0.25);
    this.maxSubSteps = Math.max(1, Math.min(20, Math.floor(options.maxSubSteps ?? 6)));
  }

  get simTime(): number {
    return this.elapsed;
  }

  reset(initialTime = 0): void {
    this.accumulator = 0;
    this.elapsed = sanitizeFinite(initialTime, 0);
  }

  advance(
    rawFrameDtSec: number,
    onStep: (dt: number, simTime: number) => void
  ): number {
    const clampedFrame = clamp(sanitizeFinite(rawFrameDtSec, 0), 0, this.maxFrameDt);
    this.accumulator += clampedFrame;
    let steps = 0;
    while (this.accumulator >= this.fixedDt && steps < this.maxSubSteps) {
      this.elapsed += this.fixedDt;
      this.accumulator -= this.fixedDt;
      onStep(this.fixedDt, this.elapsed);
      steps += 1;
    }
    if (steps === this.maxSubSteps && this.accumulator > this.fixedDt) {
      this.accumulator = 0;
    }
    return steps;
  }
}
