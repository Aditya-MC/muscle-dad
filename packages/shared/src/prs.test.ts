import { describe, expect, it } from 'vitest';
import {
  CreatePrBodySchema,
  bestByExercise,
  estimatedOneRepMax,
  formatSet,
  isNewPr,
  toKg,
  type Pr,
} from './prs.js';
import { EXERCISE_SUGGESTIONS, exerciseKey } from './routines.js';
import { DEFAULT_MUSCLE_GROUPS } from './muscles.js';

let n = 0;
function pr(p: Partial<Pr>): Pr {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    muscle: 'chest',
    exercise: 'Bench press',
    weight: 100,
    unit: 'kg',
    reps: 5,
    achievedOn: '2026-11-01',
    note: null,
    createdAt: `2026-11-01T10:00:${String(n % 60).padStart(2, '0')}.000Z`,
    ...p,
  };
}

describe('PR helpers', () => {
  it('has suggestions for every seeded muscle', () => {
    for (const m of DEFAULT_MUSCLE_GROUPS)
      expect(EXERCISE_SUGGESTIONS[m.slug]?.length).toBeGreaterThan(2);
  });

  it('normalises exercise names', () => {
    expect(exerciseKey('  Bench   Press ')).toBe('bench press');
  });

  it('converts units and estimates 1RM', () => {
    expect(toKg(220.462, 'lb')).toBeCloseTo(100, 3);
    expect(estimatedOneRepMax(100, 1)).toBe(100);
    expect(estimatedOneRepMax(100, 30)).toBe(200);
  });

  it('picks the heaviest set per exercise across units and spellings', () => {
    const list = [
      pr({ weight: 100, reps: 5, achievedOn: '2026-10-01' }),
      pr({ exercise: 'bench  press', weight: 225, unit: 'lb', reps: 3, achievedOn: '2026-11-01' }), // ~102 kg
      pr({ weight: 102, reps: 1, achievedOn: '2026-11-10' }),
      pr({ muscle: 'triceps', exercise: 'Tricep pushdown', weight: 40, reps: 12 }),
    ];
    const result = bestByExercise(list);
    expect(result.map((r) => r.exercise)).toEqual(['Bench press', 'Tricep pushdown']);
    const bench = result[0];
    expect(bench?.best).toMatchObject({ weight: 225, unit: 'lb' });
    expect(bench?.history.map((h) => h.achievedOn)).toEqual([
      '2026-11-10',
      '2026-11-01',
      '2026-10-01',
    ]);
  });

  it('breaks weight ties by reps', () => {
    const [best] = bestByExercise([pr({ reps: 5 }), pr({ reps: 8 })]);
    expect(best?.best.reps).toBe(8);
  });

  it('detects a new PR', () => {
    const list = [pr({ weight: 100, reps: 5 })];
    expect(
      isNewPr({ muscle: 'chest', exercise: 'bench press', weight: 105, unit: 'kg', reps: 1 }, list),
    ).toBe(true);
    expect(
      isNewPr({ muscle: 'chest', exercise: 'Bench press', weight: 100, unit: 'kg', reps: 6 }, list),
    ).toBe(true);
    expect(
      isNewPr({ muscle: 'chest', exercise: 'Bench press', weight: 100, unit: 'kg', reps: 5 }, list),
    ).toBe(false);
    expect(
      isNewPr({ muscle: 'chest', exercise: 'Bench press', weight: 200, unit: 'lb', reps: 5 }, list),
    ).toBe(false);
    expect(
      isNewPr({ muscle: 'chest', exercise: 'Chest fly', weight: 10, unit: 'kg', reps: 5 }, list),
    ).toBe(true);
  });

  it('formats sets', () => {
    expect(formatSet({ weight: 100, unit: 'kg', reps: 5 })).toBe('100 kg × 5');
    expect(formatSet({ weight: 102.5, unit: 'kg', reps: 3 })).toBe('102.5 kg × 3');
    expect(formatSet({ weight: 0, unit: 'kg', reps: 12 })).toBe('Bodyweight × 12');
  });

  it('validates new PRs', () => {
    expect(
      CreatePrBodySchema.parse({
        muscle: 'chest',
        exercise: ' Bench press ',
        weight: '100',
        unit: 'kg',
        reps: '5',
        achievedOn: '2026-11-25',
      }),
    ).toMatchObject({ exercise: 'Bench press', weight: 100, reps: 5 });
    expect(
      CreatePrBodySchema.safeParse({
        muscle: 'chest',
        exercise: '',
        weight: 1,
        unit: 'kg',
        reps: 1,
        achievedOn: '2026-11-25',
      }).success,
    ).toBe(false);
    expect(
      CreatePrBodySchema.safeParse({
        muscle: 'chest',
        exercise: 'x',
        weight: -1,
        unit: 'kg',
        reps: 1,
        achievedOn: '2026-11-25',
      }).success,
    ).toBe(false);
    expect(
      CreatePrBodySchema.safeParse({
        muscle: 'chest',
        exercise: 'x',
        weight: 1,
        unit: 'st',
        reps: 1,
        achievedOn: '2026-11-25',
      }).success,
    ).toBe(false);
    expect(
      CreatePrBodySchema.safeParse({
        muscle: 'chest',
        exercise: 'x',
        weight: 1,
        unit: 'kg',
        reps: 1.5,
        achievedOn: '2026-11-25',
      }).success,
    ).toBe(false);
  });
});
