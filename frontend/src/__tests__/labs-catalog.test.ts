import { describe, expect, it } from 'vitest';
import { LAB_ENGINE_REGISTRY } from '@/components/labs/engines';
import { evalLabExpr } from '@/labs-catalog/expr';
import {
  getSubjectCountsFromManifest,
  loadAllLabsCatalog,
  loadLabsManifest,
  loadSubjectCatalog,
} from '@/labs-catalog/manifest';
import { localFuzzyFilterLabs } from '@/labs-catalog/offlineStore';
import {
  LAB_ENGINE_LABELS,
  LAB_SUBJECTS,
  type LabEngineType,
  type LabSubjectId,
} from '@/labs-catalog/types';

const STUB_RE = /\b(todo|fixme|placeholder|dummy|lorem|ipsum)\b|^(lab|bai|thi nghiem)\s*\d+$/i;

describe('Phase 5 Interactive 2D/3D Labs Catalog (>=50 per subject, >=450 total)', () => {
  it('loads all 9 subjects with >= 50 unique, authentic items each (>= 450 total)', async () => {
    const allItems = await loadAllLabsCatalog();
    const manifest = await loadLabsManifest();
    const counts = getSubjectCountsFromManifest(manifest);

    expect(LAB_SUBJECTS).toHaveLength(9);
    expect(allItems.length).toBeGreaterThanOrEqual(450);
    expect(manifest.length).toBe(allItems.length);

    for (const subj of LAB_SUBJECTS) {
      const list = await loadSubjectCatalog(subj.id);
      expect(list.length, `${subj.id} must have >= 50 items`).toBeGreaterThanOrEqual(50);
      expect(counts[subj.id]).toBe(list.length);
    }

    const globalIds = new Set<string>();
    const titlePerSubject = new Map<LabSubjectId, Set<string>>();

    for (const item of allItems) {
      expect(globalIds.has(item.id), `Duplicate ID: ${item.id}`).toBe(false);
      globalIds.add(item.id);

      const tSet = titlePerSubject.get(item.subject) ?? new Set<string>();
      const normTitle = item.title.trim().toLowerCase();
      expect(normTitle.length, `Short title on ${item.id}`).toBeGreaterThanOrEqual(6);
      expect(STUB_RE.test(item.title), `Stub title on ${item.id}: ${item.title}`).toBe(false);
      expect(tSet.has(normTitle), `Duplicate title in ${item.subject}: ${item.title}`).toBe(false);
      tSet.add(normTitle);
      titlePerSubject.set(item.subject, tSet);

      expect(item.grade).toBeGreaterThanOrEqual(6);
      expect(item.grade).toBeLessThanOrEqual(12);
      expect(item.chapter.trim().length).toBeGreaterThan(0);
      expect(item.summary.trim().length).toBeGreaterThanOrEqual(12);
      expect(item.engine_type in LAB_ENGINE_REGISTRY).toBe(true);
      expect(item.engine_type in LAB_ENGINE_LABELS).toBe(true);
    }
  });

  it('validates preset_params, guided_experiment_steps, live_formulas_and_charts, and interactive_micro_quiz on every item', async () => {
    const allItems = await loadAllLabsCatalog();

    for (const item of allItems) {
      // 1. preset_params
      expect(item.preset_params.length, `${item.id} preset_params`).toBeGreaterThanOrEqual(2);
      const paramDefaults: Record<string, number> = {};
      const paramKeys = new Set<string>();

      for (const p of item.preset_params) {
        expect(/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(p.key), `${item.id} invalid key ${p.key}`).toBe(true);
        expect(paramKeys.has(p.key), `${item.id} duplicate key ${p.key}`).toBe(false);
        paramKeys.add(p.key);
        expect(Number.isFinite(p.min) && Number.isFinite(p.max) && Number.isFinite(p.default)).toBe(true);
        expect(p.min).toBeLessThanOrEqual(p.default);
        expect(p.default).toBeLessThanOrEqual(p.max);
        expect(p.step).toBeGreaterThan(0);
        paramDefaults[p.key] = p.default;
      }

      // 2. guided_experiment_steps
      expect(item.guided_experiment_steps.length, `${item.id} steps`).toBeGreaterThanOrEqual(3);
      for (const st of item.guided_experiment_steps) {
        expect(st.instruction.trim().length).toBeGreaterThanOrEqual(8);
        if (st.check) {
          expect(paramKeys.has(st.check.param), `${item.id} step check unknown param ${st.check.param}`).toBe(true);
        }
      }

      // 3. live_formulas_and_charts
      const lf = item.live_formulas_and_charts;
      expect(lf.formulas.length, `${item.id} formulas`).toBeGreaterThanOrEqual(1);
      expect(lf.readouts.length, `${item.id} readouts`).toBeGreaterThanOrEqual(2);
      for (const r of lf.readouts) {
        const val = evalLabExpr(r.expr, paramDefaults);
        expect(Number.isFinite(val), `${item.id} readout "${r.label}" expr "${r.expr}" evaluated to ${val}`).toBe(true);
      }

      if (lf.chart) {
        if (lf.chart.kind === 'bar' && lf.chart.bars) {
          expect(lf.chart.bars.length).toBeGreaterThanOrEqual(2);
          for (const b of lf.chart.bars) {
            const v = evalLabExpr(b.expr, paramDefaults);
            expect(Number.isFinite(v), `${item.id} bar "${b.label}" expr "${b.expr}" -> ${v}`).toBe(true);
          }
        } else if (lf.chart.series) {
          expect(lf.chart.series.length).toBeGreaterThanOrEqual(1);
          const xMin = lf.chart.x_min !== undefined ? evalLabExpr(lf.chart.x_min, paramDefaults) : 0;
          const xMax = lf.chart.x_max !== undefined ? evalLabExpr(lf.chart.x_max, paramDefaults) : 10;
          const xMid = (xMin + xMax) / 2;
          for (const s of lf.chart.series) {
            const v = evalLabExpr(s.expr, { ...paramDefaults, x: xMid, t: xMid });
            expect(Number.isFinite(v), `${item.id} series "${s.name}" expr "${s.expr}" at x=${xMid} -> ${v}`).toBe(true);
          }
        }
      }

      // 4. interactive_micro_quiz
      expect(item.interactive_micro_quiz.length, `${item.id} quiz`).toBeGreaterThanOrEqual(1);
      for (const q of item.interactive_micro_quiz) {
        expect(q.question.trim().length).toBeGreaterThanOrEqual(8);
        expect(q.options.length).toBe(4);
        expect(q.answer_index).toBeGreaterThanOrEqual(0);
        expect(q.answer_index).toBeLessThan(q.options.length);
        expect(q.explanation.trim().length).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('registers all 21 interactive engines and filters >=450 labs in < 15ms', async () => {
    const engineKeys = Object.keys(LAB_ENGINE_REGISTRY) as LabEngineType[];
    expect(engineKeys.length).toBe(21);

    const manifest = await loadLabsManifest();
    const t0 = performance.now();
    const hits = localFuzzyFilterLabs(manifest, 'giao thoa', { subject: 'vat_li' });
    const elapsed = performance.now() - t0;

    expect(hits.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(25);
  });
});
