import { describe, expect, it } from 'vitest';
import {
  clamp,
  FixedTimestepStepper,
  isFiniteNum,
  rk4Step,
  safeAcos,
  safeAsin,
  safeDiv,
  safeLog,
  safeLog10,
  safeMod,
  safeSqrt,
  safeTanDeg,
  sanitizeFinite,
} from '@/components/labs/labMath';
import { buildLitProfile } from '@/components/labs/engines/LitMindmapStudioEngine';
import {
  gradeQuickQuiz,
  normalizeLabProgressReward,
  sanitizeLabSlug,
  type QuickQuizQuestion,
} from '@/components/labs/LabQuickQuizCard';
import { NGU_VAN_LABS } from '@/labs-catalog/nguVan';

const EXTREME_INPUTS: readonly number[] = [
  0,
  -0,
  1,
  -1,
  90,
  -90,
  270,
  -270,
  1e-18,
  -1e-18,
  1e9,
  -1e9,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
];

describe('Phase 5 Interactive Labs — labMath Finite-Safe Invariants', () => {
  it('never produces NaN or Infinity across extreme inputs for all scalar guards', () => {
    for (const a of EXTREME_INPUTS) {
      expect(Number.isFinite(sanitizeFinite(a, 0))).toBe(true);
      expect(Number.isFinite(safeSqrt(a))).toBe(true);
      expect(safeSqrt(a)).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(safeLog(a, 0))).toBe(true);
      expect(Number.isFinite(safeLog10(a, 0))).toBe(true);
      expect(Number.isFinite(safeAcos(a))).toBe(true);
      expect(Number.isFinite(safeAsin(a))).toBe(true);
      expect(Number.isFinite(safeTanDeg(a, 1e4))).toBe(true);
      expect(Math.abs(safeTanDeg(a, 1e4))).toBeLessThanOrEqual(1e4);

      for (const b of EXTREME_INPUTS) {
        expect(Number.isFinite(safeDiv(a, b, 0))).toBe(true);
        expect(Number.isFinite(safeMod(a, b, 0))).toBe(true);
        expect(Number.isFinite(clamp(a, Math.min(0, b), Math.max(10, b)))).toBe(true);
      }
    }

    expect(isFiniteNum(42)).toBe(true);
    expect(isFiniteNum(Number.NaN)).toBe(false);
    expect(isFiniteNum(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isFiniteNum('42')).toBe(false);

    // Specific singular points
    expect(safeDiv(12, 0, -1)).toBe(-1);
    expect(safeTanDeg(0)).toBeCloseTo(0, 6);
    expect(safeTanDeg(45)).toBeCloseTo(1, 6);
    expect(safeTanDeg(90, 500)).toBe(500);
    expect(safeTanDeg(-90, 500)).toBe(-500);
    expect(safeTanDeg(270, 500)).toBe(-500);
    expect(safeAcos(2.5)).toBe(0);
    expect(safeAcos(-2.5)).toBeCloseTo(Math.PI, 6);
    expect(safeAsin(5)).toBeCloseTo(Math.PI / 2, 6);
    expect(safeAsin(-5)).toBeCloseTo(-Math.PI / 2, 6);
  });

  it('conserves mechanical energy with 4th-order RK4 far better than 1st-order Euler', () => {
    const omega = 2.0;
    const dt = 0.05;
    const steps = 600; // 30 seconds of oscillation
    const energy = (x: number, v: number) => 0.5 * v * v + 0.5 * omega * omega * x * x;

    let rk4State = [1.0, 0.0];
    let eulerX = 1.0;
    let eulerV = 0.0;
    const e0 = energy(1.0, 0.0);

    for (let i = 0; i < steps; i++) {
      rk4State = rk4Step(rk4State, dt, ([x, v]) => [v, -omega * omega * x]);

      const nextEulerX = eulerX + dt * eulerV;
      const nextEulerV = eulerV + dt * (-omega * omega * eulerX);
      eulerX = nextEulerX;
      eulerV = nextEulerV;
    }

    const eRk4 = energy(rk4State[0], rk4State[1]);
    const eEuler = energy(eulerX, eulerV);

    const rk4RelDrift = Math.abs(eRk4 - e0) / e0;
    const eulerRelDrift = Math.abs(eEuler - e0) / e0;

    expect(Number.isFinite(eRk4)).toBe(true);
    expect(rk4RelDrift).toBeLessThan(1e-4);
    expect(eulerRelDrift).toBeGreaterThan(0.5);
    expect(rk4RelDrift).toBeLessThan(eulerRelDrift * 1e-4);
  });

  it('conserves cyclotron kinetic energy in Lorentz magnetic field via RK4 and sanitizes malformed state', () => {
    const qOverM = 1.5;
    const bz = 2.0;
    let state = [0, 0, 1.0, 0.0]; // [x, y, vx, vy]
    const speedSq0 = state[2] * state[2] + state[3] * state[3];

    for (let i = 0; i < 400; i++) {
      state = rk4Step(state, 0.02, ([, , vx, vy]) => [vx, vy, qOverM * vy * bz, -qOverM * vx * bz]);
    }

    const speedSqEnd = state[2] * state[2] + state[3] * state[3];
    expect(Math.abs(speedSqEnd - speedSq0) / speedSq0).toBeLessThan(1e-4);

    // Malformed state must remain finite
    const recovered = rk4Step([Number.NaN, Number.POSITIVE_INFINITY], 0.016, () => [
      Number.NaN,
      Number.NEGATIVE_INFINITY,
    ]);
    expect(recovered.every((v) => Number.isFinite(v))).toBe(true);
  });

  it('clamps tab-switch dt spikes deterministically in FixedTimestepStepper', () => {
    const stepper = new FixedTimestepStepper({ fixedDt: 1 / 60, maxFrameDt: 0.05, maxSubSteps: 6 });
    let subStepsRan = 0;

    // 10-second background tab pause must clamp to 0.05s => at most 3 fixed steps
    const steps = stepper.advance(10.0, () => {
      subStepsRan += 1;
    });
    expect(steps).toBe(subStepsRan);
    expect(steps).toBeLessThanOrEqual(3);
    expect(stepper.simTime).toBeCloseTo(steps / 60, 6);

    // Non-finite frame dt does zero steps safely
    expect(stepper.advance(Number.NaN, () => { subStepsRan += 1; })).toBe(0);

    stepper.reset();
    expect(stepper.simTime).toBe(0);
  });

  it('guards Nernst, titration, genetics/ecology, circuit, and Carnot/adiabatic formulas on zero/negative/NaN inputs', () => {
    // 1. Nernst equation guard: E = E0 - (RT / nF) * ln(Q)
    for (const concA of [0, -1, Number.NaN, 1e-12, 2]) {
      for (const concC of [0, -1, Number.POSITIVE_INFINITY, 1]) {
        for (const n of [0, -2, Number.NaN, 2]) {
          const safeN = Math.max(1, sanitizeFinite(n, 2));
          const q = Math.max(
            1e-12,
            safeDiv(Math.max(1e-9, sanitizeFinite(concA, 1)), Math.max(1e-9, sanitizeFinite(concC, 1)), 1),
          );
          const eCell = 1.1 - safeDiv(8.31446 * 298.15, safeN * 96485.33, 0) * safeLog(q, 0);
          expect(Number.isFinite(eCell)).toBe(true);
        }
      }
    }

    // 2. Titration equivalence volume guard (baseM <= 0, acidM <= 0)
    for (const acidM of [0, -0.5, Number.NaN, 0.1]) {
      for (const baseM of [0, -0.1, Number.NaN, 0.2]) {
        const vEq = safeDiv(Math.max(0, sanitizeFinite(acidM, 0.1)) * 25, baseM, 25);
        expect(Number.isFinite(vEq)).toBe(true);
      }
    }

    // 3. Genetics / Lotka-Volterra normalization guards (/ maxPop, / (len - 1))
    expect(safeDiv(0, 1 - 1, 0)).toBe(0);
    expect(safeDiv(15, 0, 0)).toBe(0);
    expect(Number.isFinite(safeDiv(0.5, 0, 0))).toBe(true);

    // 4. Circuit parallel R_eq & Ohm's law guard when r1 = r2 = 0
    const rEqZero = safeDiv(0 * 0, 0 + 0, 1);
    const currentZero = safeDiv(12, rEqZero, 0);
    expect(Number.isFinite(rEqZero)).toBe(true);
    expect(Number.isFinite(currentZero)).toBe(true);

    // 5. Carnot & adiabatic/isothermal thermodynamics guards (Th <= 0, gamma <= 1, v2 <= v1)
    for (const th of [0, -300, Number.NaN, 600]) {
      const eff = clamp(1 - safeDiv(300, th, 1), 0, 1);
      expect(Number.isFinite(eff)).toBe(true);
    }
    for (const gamma of [1, 0.5, 0, Number.NaN, 1.4]) {
      const adiabaticWork = safeDiv(100 * (1 - 0.5), gamma - 1, 0);
      expect(Number.isFinite(adiabaticWork)).toBe(true);
    }
    for (const v2 of [0, -2, Number.NaN, 1, 4]) {
      const isoWork = 8.314 * 300 * safeLog(safeDiv(v2, 2, 1), 0);
      expect(Number.isFinite(isoWork)).toBe(true);
    }
  });
});

describe('Phase 5 Interactive Labs — LitMindmapStudioEngine Dynamic Derivation', () => {
  const TAY_TIEN_FORBIDDEN_RE = /tây tiến|pha luông|súng ngửi trời|dốc lên khúc khuỷu/i;

  it('keeps authentic Tây Tiến rhetoric ONLY when active work is actually Tây Tiến', () => {
    const tayTienLab = NGU_VAN_LABS.find((item) => item.title.toLowerCase().includes('tây tiến'));
    expect(tayTienLab).toBeDefined();

    const profile = buildLitProfile(tayTienLab!);
    const rhetText = profile.rhetorics.map((r) => `${r.phrase} ${r.device} ${r.effect}`).join(' ');
    expect(rhetText).toMatch(/Pha Luông/i);
    expect(rhetText).toMatch(/súng ngửi trời/i);
    expect(profile.arcNodes.length).toBeGreaterThanOrEqual(4);
    expect(profile.charNodes.length).toBeGreaterThanOrEqual(4);
  });

  it('never leaks hardcoded "Tây Tiến" rhetoric/imagery into ANY non-Tây-Tiến literary work', () => {
    const nonTayTienLabs = NGU_VAN_LABS.filter(
      (item) =>
        !item.title.toLowerCase().includes('tây tiến') &&
        !item.id.toLowerCase().includes('tay-tien') &&
        !item.title.toLowerCase().includes('quang dũng') &&
        // Exclude comparative essay labs whose own catalog prompt intentionally mentions Tây Tiến
        !item.summary.toLowerCase().includes('tây tiến') &&
        !item.guided_experiment_steps.some((st) => st.instruction.toLowerCase().includes('tây tiến')),
    );

    expect(nonTayTienLabs.length).toBeGreaterThanOrEqual(45);

    for (const item of nonTayTienLabs) {
      const profile = buildLitProfile(item);

      expect(profile.arcNodes.length, `${item.id} arcNodes`).toBeGreaterThanOrEqual(3);
      expect(profile.charNodes.length, `${item.id} charNodes`).toBeGreaterThanOrEqual(4);
      expect(profile.rhetorics.length, `${item.id} rhetorics`).toBeGreaterThanOrEqual(2);
      expect(profile.poemLines.length, `${item.id} poemLines`).toBeGreaterThanOrEqual(2);

      const serialized = [
        ...profile.arcNodes.map((n) => `${n.title} ${n.detail} ${n.quote}`),
        ...profile.charNodes.map((c) => `${c.name} ${c.role} ${c.traits}`),
        ...profile.rhetorics.map((r) => `${r.phrase} ${r.device} ${r.effect}`),
        ...profile.poemLines.map((l) => l.words.map((w) => w.text).join(' ')),
      ].join('\n');

      expect(
        TAY_TIEN_FORBIDDEN_RE.test(serialized),
        `Non-Tây-Tiến work "${item.id}" (${item.title}) leaked Tây Tiến content!`,
      ).toBe(false);
    }
  });

  it('derives dynamic arc stages from select preset_params when available (e.g. Thánh Gióng, Tấm Cám)', () => {
    const thanhGiong = NGU_VAN_LABS.find((item) => item.id === 'ngu-van-06-thanh-giong');
    expect(thanhGiong).toBeDefined();
    const tgProfile = buildLitProfile(thanhGiong!);
    expect(tgProfile.arcNodes[0].title).toMatch(/Phù Đổng/i);
    expect(tgProfile.arcNodes[2].title).toMatch(/giặc Ân/i);

    const tamCam = NGU_VAN_LABS.find((item) => item.id === 'ngu-van-06-tam-cam');
    expect(tamCam).toBeDefined();
    const tcProfile = buildLitProfile(tamCam!);
    expect(tcProfile.arcNodes.some((n) => /vàng anh|quả thị/i.test(n.title))).toBe(true);
  });
});

describe('Phase 5 Interactive Labs — LabQuickQuizCard Scoring & Reward Invariants', () => {
  const SAMPLE_QUESTIONS: QuickQuizQuestion[] = [
    {
      id: 'q1',
      question: '1 + 1 = ?',
      options: ['1', '2', '3', '4'],
      answerIndex: 1,
      explanation: '1 + 1 = 2.',
    },
    {
      id: 'q2',
      question: 'sin²θ + cos²θ = ?',
      options: ['0', '1', '2', '-1'],
      answerIndex: 1,
      explanation: 'Identity equals 1.',
    },
    {
      id: 'q3',
      question: 'v = λ·f with λ=2, f=3 => v = ?',
      options: ['5', '6', '1.5', '9'],
      answerIndex: 1,
      explanation: '2 × 3 = 6.',
    },
  ];

  it('requires all questions answered and enforces pass threshold accurately', () => {
    // Partial answers cannot pass even if answered subset is 100% right
    const partial = gradeQuickQuiz(SAMPLE_QUESTIONS, { q1: 1, q2: 1 });
    expect(partial.answeredCount).toBe(2);
    expect(partial.correctCount).toBe(2);
    expect(partial.allAnswered).toBe(false);
    expect(partial.passed).toBe(false);

    // Invalid/out-of-range answers are ignored cleanly
    const invalid = gradeQuickQuiz(SAMPLE_QUESTIONS, { q1: -1, q2: 99, q3: 1 });
    expect(invalid.answeredCount).toBe(1);
    expect(invalid.correctCount).toBe(1);
    expect(invalid.passed).toBe(false);

    // 2/3 correct fails default 100% threshold, passes 66% threshold
    const twoOfThree = gradeQuickQuiz(SAMPLE_QUESTIONS, { q1: 1, q2: 1, q3: 0 });
    expect(twoOfThree.scorePct).toBe(67);
    expect(twoOfThree.allAnswered).toBe(true);
    expect(twoOfThree.passed).toBe(false);
    expect(gradeQuickQuiz(SAMPLE_QUESTIONS, { q1: 1, q2: 1, q3: 0 }, 66).passed).toBe(true);

    // 3/3 correct passes cleanly
    const perfect = gradeQuickQuiz(SAMPLE_QUESTIONS, { q1: 1, q2: 1, q3: 1 });
    expect(perfect.correctCount).toBe(3);
    expect(perfect.scorePct).toBe(100);
    expect(perfect.passed).toBe(true);

    // Empty question list never passes
    expect(gradeQuickQuiz([], {}).passed).toBe(false);
  });

  it('sanitizes arbitrary Vietnamese lab titles into backend-safe ASCII slugs (<= 120 chars)', () => {
    const slug = sanitizeLabSlug('Mô phỏng Dao động Điều hòa — Vật lí 12!');
    expect(slug).toBe('mo-phong-dao-dong-dieu-hoa-vat-li-12');
    expect(slug).toMatch(/^[a-z0-9\-_.:/]{1,120}$/);

    const longSlug = sanitizeLabSlug('a'.repeat(250));
    expect(longSlug.length).toBeLessThanOrEqual(120);
    expect(sanitizeLabSlug('   !!!   ', 'virtual-lab-sandbox')).toBe('virtual-lab-sandbox');
  });

  it('normalizes one-time 30 MLC + 40 EXP reward vs idempotent repeat completion accurately', () => {
    const firstPass = normalizeLabProgressReward({
      ok: true,
      lab_id: 'legacy-physics',
      completed: true,
      quiz_passed: true,
      rewarded: true,
      already_rewarded: false,
      mlc_awarded: 30,
      exp_awarded: 40,
    });
    expect(firstPass).toEqual({
      completed: true,
      rewarded: true,
      alreadyRewarded: false,
      mlcAwarded: 30,
      expAwarded: 40,
    });

    const repeatPass = normalizeLabProgressReward({
      ok: true,
      lab_id: 'legacy-physics',
      completed: true,
      quiz_passed: true,
      rewarded: false,
      already_rewarded: true,
      mlc_awarded: 0,
      exp_awarded: 0,
    });
    expect(repeatPass).toEqual({
      completed: true,
      rewarded: false,
      alreadyRewarded: true,
      mlcAwarded: 0,
      expAwarded: 0,
    });

    expect(normalizeLabProgressReward(null)).toEqual({
      completed: false,
      rewarded: false,
      alreadyRewarded: false,
      mlcAwarded: 0,
      expAwarded: 0,
    });
  });
});
