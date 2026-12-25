/**
 * Pure Math & Physics Engine (decoupled from Canvas2D / Three.js rendering).
 * All functions are 100% deterministic, side-effect-free, and unit-tested
 * to guarantee zero formula/logic drift across interactive 2D/3D labs.
 */

export interface QuadraticAnalysis {
  valid: boolean;
  a: number;
  b: number;
  c: number;
  discriminant: number;
  vertexX: number;
  vertexY: number;
  axisOfSymmetry: number;
  opensUp: boolean;
  roots: number[];
  /** Human-readable Vietnamese sign rule ("Trong trái, ngoài cùng", etc.). */
  signSummary: string;
}

export function analyzeQuadratic(a: number, b: number, c: number): QuadraticAnalysis {
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || Math.abs(a) < 1e-9) {
    return {
      valid: false,
      a,
      b,
      c,
      discriminant: 0,
      vertexX: 0,
      vertexY: Number.isFinite(c) ? c : 0,
      axisOfSymmetry: 0,
      opensUp: true,
      roots: Math.abs(b) > 1e-9 ? [-c / b] : [],
      signSummary: 'Hàm bậc nhất (a = 0)',
    };
  }

  const discriminant = b * b - 4 * a * c;
  const vertexX = -b / (2 * a);
  const vertexY = -discriminant / (4 * a);
  const opensUp = a > 0;

  const roots: number[] = [];
  if (Math.abs(discriminant) < 1e-9) {
    roots.push(vertexX);
  } else if (discriminant > 0) {
    const sqrtD = Math.sqrt(discriminant);
    const r1 = (-b - sqrtD) / (2 * a);
    const r2 = (-b + sqrtD) / (2 * a);
    roots.push(Math.min(r1, r2), Math.max(r1, r2));
  }

  let signSummary: string;
  if (discriminant < -1e-9) {
    signSummary = opensUp
      ? 'Δ < 0, a > 0 ⇒ f(x) > 0 với mọi x ∈ ℝ'
      : 'Δ < 0, a < 0 ⇒ f(x) < 0 với mọi x ∈ ℝ';
  } else if (Math.abs(discriminant) <= 1e-9) {
    signSummary = opensUp
      ? 'Δ = 0, a > 0 ⇒ f(x) ≥ 0 với mọi x ∈ ℝ (bằng 0 tại đỉnh)'
      : 'Δ = 0, a < 0 ⇒ f(x) ≤ 0 với mọi x ∈ ℝ (bằng 0 tại đỉnh)';
  } else {
    signSummary = 'Δ > 0 ⇒ Trong khoảng 2 nghiệm trái dấu a, ngoài khoảng cùng dấu a';
  }

  return {
    valid: true,
    a,
    b,
    c,
    discriminant,
    vertexX,
    vertexY,
    axisOfSymmetry: vertexX,
    opensUp,
    roots,
    signSummary,
  };
}

/**
 * Given a desired parabola vertex (vx, vy) and fixed leading coefficient a ≠ 0,
 * solves for exact (b, c) so y = a(x - vx)^2 + vy = ax^2 + bx + c.
 * Used for direct drag manipulation of the orange vertex handle on canvas.
 */
export function quadraticCoeffsFromVertex(
  a: number,
  vertexX: number,
  vertexY: number
): { b: number; c: number } {
  const safeA = Math.abs(a) < 1e-6 ? 1 : a;
  const b = -2 * safeA * vertexX;
  const c = safeA * vertexX * vertexX + vertexY;
  return { b, c };
}

/** Centered finite difference numerical derivative f'(x). */
export function numericalDerivative(
  fn: (x: number) => number,
  x: number,
  h = 1e-4
): number {
  const step = Math.max(1e-6, Math.abs(h));
  const fPlus = fn(x + step);
  const fMinus = fn(x - step);
  if (!Number.isFinite(fPlus) || !Number.isFinite(fMinus)) return NaN;
  return (fPlus - fMinus) / (2 * step);
}

export interface CubicAnalysis {
  valid: boolean;
  inflectionX: number;
  inflectionY: number;
  extrema: Array<{ kind: 'max' | 'min'; x: number; y: number }>;
}

/** Exact analytical extrema and inflection point of f(x) = ax^3 + bx^2 + cx + d. */
export function analyzeCubic(a: number, b: number, c: number, d: number): CubicAnalysis {
  if (!Number.isFinite(a) || Math.abs(a) < 1e-9) {
    return { valid: false, inflectionX: 0, inflectionY: d, extrema: [] };
  }
  const evalFn = (x: number) => ((a * x + b) * x + c) * x + d;
  const inflectionX = -b / (3 * a);
  const inflectionY = evalFn(inflectionX);

  // f'(x) = 3ax^2 + 2bx + c = 0 => delta' = b^2 - 3ac
  const deltaPrime = b * b - 3 * a * c;
  const extrema: Array<{ kind: 'max' | 'min'; x: number; y: number }> = [];
  if (deltaPrime > 1e-9) {
    const s = Math.sqrt(deltaPrime);
    const x1 = (-b - s) / (3 * a);
    const x2 = (-b + s) / (3 * a);
    for (const x of [x1, x2].sort((u, v) => u - v)) {
      const f2 = 6 * a * x + 2 * b;
      extrema.push({
        kind: f2 < 0 ? 'max' : 'min',
        x,
        y: evalFn(x),
      });
    }
  }
  return { valid: true, inflectionX, inflectionY, extrema };
}

export interface ProjectileResult {
  vx: number;
  vy: number;
  flightTime: number;
  maxHeight: number;
  range: number;
  positionAt: (t: number) => { x: number; y: number; vx: number; vy: number };
}

/** Exact projectile kinematics with optional initial height h0 >= 0. */
export function computeProjectileMotion(
  v0: number,
  angleDeg: number,
  g = 9.81,
  h0 = 0
): ProjectileResult {
  const safeV0 = Math.max(0, v0);
  const safeG = Math.max(0.1, g);
  const safeH0 = Math.max(0, h0);
  const rad = (angleDeg * Math.PI) / 180;
  const vx = safeV0 * Math.cos(rad);
  const vy = safeV0 * Math.sin(rad);
  const flightTime = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * safeG * safeH0))) / safeG;
  const tPeak = Math.max(0, vy / safeG);
  const maxHeight = safeH0 + vy * tPeak - 0.5 * safeG * tPeak * tPeak;
  const range = vx * flightTime;

  return {
    vx,
    vy,
    flightTime,
    maxHeight,
    range,
    positionAt: (t: number) => {
      const tc = Math.max(0, Math.min(t, flightTime));
      return {
        x: vx * tc,
        y: Math.max(0, safeH0 + vy * tc - 0.5 * safeG * tc * tc),
        vx,
        vy: vy - safeG * tc,
      };
    },
  };
}

export interface HarmonicOscillatorState {
  omega: number;
  period: number;
  frequency: number;
  x: number;
  v: number;
  a: number;
  kineticEnergy: number;
  potentialEnergy: number;
  totalEnergy: number;
}

/** Exact simple harmonic oscillator x(t) = A cos(ωt + φ) with energy conservation. */
export function computeSpringHarmonic(
  massKg: number,
  stiffnessK: number,
  amplitudeM: number,
  phaseRad: number,
  tSec: number
): HarmonicOscillatorState {
  const m = Math.max(1e-4, massKg);
  const k = Math.max(1e-4, stiffnessK);
  const A = Math.abs(amplitudeM);
  const omega = Math.sqrt(k / m);
  const period = (2 * Math.PI) / omega;
  const frequency = 1 / period;
  const arg = omega * tSec + phaseRad;
  const x = A * Math.cos(arg);
  const v = -A * omega * Math.sin(arg);
  const a = -omega * omega * x;
  const kineticEnergy = 0.5 * m * v * v;
  const potentialEnergy = 0.5 * k * x * x;
  const totalEnergy = 0.5 * k * A * A;
  return { omega, period, frequency, x, v, a, kineticEnergy, potentialEnergy, totalEnergy };
}

export interface OhmsCircuitResult {
  rTotal: number;
  currentTotal: number;
  powerTotal: number;
  v1: number;
  v2: number;
  i1: number;
  i2: number;
}

/** Exact Ohm's Law & power calculations for 2-resistor series or parallel circuits. */
export function computeOhmsCircuit(
  voltageV: number,
  r1Ohm: number,
  r2Ohm: number,
  mode: 'series' | 'parallel'
): OhmsCircuitResult {
  const u = Math.max(0, voltageV);
  const r1 = Math.max(1e-3, r1Ohm);
  const r2 = Math.max(1e-3, r2Ohm);
  if (mode === 'series') {
    const rTotal = r1 + r2;
    const currentTotal = u / rTotal;
    return {
      rTotal,
      currentTotal,
      powerTotal: u * currentTotal,
      v1: currentTotal * r1,
      v2: currentTotal * r2,
      i1: currentTotal,
      i2: currentTotal,
    };
  }
  const rTotal = (r1 * r2) / (r1 + r2);
  const i1 = u / r1;
  const i2 = u / r2;
  const currentTotal = i1 + i2;
  return {
    rTotal,
    currentTotal,
    powerTotal: u * currentTotal,
    v1: u,
    v2: u,
    i1,
    i2,
  };
}

export interface ThinLensResult {
  dPrimeCm: number | null;
  magnification: number | null;
  isReal: boolean;
  isInverted: boolean;
  atFocus: boolean;
}

/** Gaussian thin lens formula 1/f = 1/d + 1/d' with safe handling at d = f. */
export function computeThinLens(focalLengthCm: number, objectDistCm: number): ThinLensResult {
  const f = focalLengthCm;
  const d = Math.max(1e-4, objectDistCm);
  if (Math.abs(d - f) < 1e-6) {
    return {
      dPrimeCm: null,
      magnification: null,
      isReal: false,
      isInverted: false,
      atFocus: true,
    };
  }
  const dPrimeCm = (d * f) / (d - f);
  const magnification = -dPrimeCm / d;
  return {
    dPrimeCm,
    magnification,
    isReal: dPrimeCm > 0,
    isInverted: magnification < 0,
    atFocus: false,
  };
}

export type PureSolidKind = 'cube' | 'pyramid' | 'prism' | 'cylinder' | 'cone' | 'sphere';

export function computeSolidGeometry(
  kind: PureSolidKind,
  radiusOrSide: number,
  height = radiusOrSide
): { volume: number; surfaceArea: number } {
  const r = Math.max(0, radiusOrSide);
  const h = Math.max(0, height);
  switch (kind) {
    case 'cube':
      return { volume: r * r * r, surfaceArea: 6 * r * r };
    case 'pyramid': {
      // Square pyramid base side r, height h
      const slant = Math.hypot(r / 2, h);
      return { volume: (r * r * h) / 3, surfaceArea: r * r + 2 * r * slant };
    }
    case 'prism': {
      // Equilateral triangular prism base side r, height h
      const baseArea = (Math.sqrt(3) / 4) * r * r;
      return { volume: baseArea * h, surfaceArea: 2 * baseArea + 3 * r * h };
    }
    case 'cylinder':
      return {
        volume: Math.PI * r * r * h,
        surfaceArea: 2 * Math.PI * r * (r + h),
      };
    case 'cone': {
      const slant = Math.hypot(r, h);
      return {
        volume: (Math.PI * r * r * h) / 3,
        surfaceArea: Math.PI * r * (r + slant),
      };
    }
    case 'sphere':
      return {
        volume: (4 / 3) * Math.PI * r * r * r,
        surfaceArea: 4 * Math.PI * r * r,
      };
  }
}
