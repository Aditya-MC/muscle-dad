import { describe, expect, it } from 'vitest';
import { DEFAULT_MUSCLE_GROUPS } from './muscles.js';
import {
  EXERCISE_LIBRARY,
  EXERCISE_SUGGESTIONS,
  SPLIT_PRESETS,
  buildPresetWeek,
  formatTarget,
  libraryMuscle,
  musclesFromExercises,
  presetDayOptions,
  routineFromMuscles,
  routineMuscles,
  inMuscleOrder,
} from './routines.js';
import {
  LoggedExerciseSchema,
  PutLogBodySchema,
  PutPlanBodySchema,
  RoutineSchema,
} from './schemas.js';

const SLUGS = DEFAULT_MUSCLE_GROUPS.map((m) => m.slug as string);

describe('exercise library', () => {
  it('covers every muscle and only known muscles', () => {
    for (const slug of SLUGS) expect(EXERCISE_SUGGESTIONS[slug]?.length).toBeGreaterThan(2);
    for (const e of EXERCISE_LIBRARY) expect(SLUGS).toContain(e.muscle);
  });

  it('has no duplicate names', () => {
    const names = EXERCISE_LIBRARY.map((e) => e.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it('looks muscles up case- and space-insensitively', () => {
    expect(libraryMuscle('  bench   PRESS ')).toBe('chest');
    expect(libraryMuscle('Underwater basket weaving')).toBeUndefined();
  });
});

describe('split presets', () => {
  for (const preset of SPLIT_PRESETS) {
    describe(preset.name, () => {
      it('uses only library exercises with valid targets', () => {
        for (const routine of Object.values(preset.routines)) {
          expect(RoutineSchema.safeParse(routine).success).toBe(true);
          for (const e of routine.exercises) expect(libraryMuscle(e.name)).toBe(e.muscle);
        }
      });

      it('lays out 7 days with the advertised number of training days', () => {
        for (const days of presetDayOptions(preset)) {
          const week = buildPresetWeek(preset, days);
          expect(week).toHaveLength(7);
          expect(week.filter(Boolean)).toHaveLength(days);
          expect(PutPlanBodySchema.safeParse({ routines: week }).success).toBe(true);
        }
      });

      it('never puts the same routine on back-to-back days', () => {
        for (const days of presetDayOptions(preset)) {
          const layout = preset.layouts[days] ?? [];
          for (let i = 0; i < 7; i += 1) {
            const a = layout[i];
            if (a) expect(layout[(i + 1) % 7]).not.toBe(a);
          }
        }
      });
    });
  }

  it('hands out fresh copies, so editing one day never changes another', () => {
    const preset = SPLIT_PRESETS[0]!;
    const week = buildPresetWeek(preset, 6);
    week[0]!.exercises[0]!.sets = 9;
    expect(week[3]!.exercises[0]!.sets).not.toBe(9);
    expect(Object.values(preset.routines)[0]!.exercises[0]!.sets).not.toBe(9);
  });
});

describe('routine helpers', () => {
  const push = {
    name: 'Push',
    exercises: [
      { name: 'Bench press', muscle: 'chest', sets: 3, repMin: 8, repMax: 12 },
      { name: 'Chest fly', muscle: 'chest', sets: 3, repMin: 12, repMax: 12 },
      { name: 'Tricep pushdown', muscle: 'triceps', sets: 3, repMin: 10, repMax: 12 },
    ],
  };

  it('formats targets', () => {
    expect(formatTarget(push.exercises[0]!)).toBe('3 × 8–12');
    expect(formatTarget(push.exercises[1]!)).toBe('3 × 12');
  });

  it('lists muscles in first-appearance order without duplicates', () => {
    expect(routineMuscles(push)).toEqual(['chest', 'triceps']);
    expect(routineMuscles(null)).toEqual([]);
  });

  it('builds a starter routine for a muscles-only day', () => {
    const r = routineFromMuscles(['chest', 'triceps'], ['Chest', 'Triceps']);
    expect(r.name).toBe('Chest + Triceps');
    expect(routineMuscles(r)).toEqual(['chest', 'triceps']);
    expect(RoutineSchema.safeParse(r).success).toBe(true);
  });

  describe('musclesFromExercises', () => {
    it('marks a muscle done only when all its exercises are ticked', () => {
      const one = [{ name: 'Bench press', muscle: 'chest' }];
      expect(musclesFromExercises(push, one, [])).toEqual([]);
      const both = [...one, { name: 'chest  FLY', muscle: 'chest' }];
      expect(musclesFromExercises(push, both, [])).toEqual(['chest']);
    });

    it('unmarks a routine muscle when one of its exercises is unticked', () => {
      expect(
        musclesFromExercises(push, [{ name: 'Bench press', muscle: 'chest' }], ['chest']),
      ).toEqual([]);
    });

    it('keeps muscles that have no exercises today (ticked by hand)', () => {
      const logged = [{ name: 'Tricep pushdown', muscle: 'triceps' }];
      expect(musclesFromExercises(push, logged, ['core'])).toEqual(['core', 'triceps']);
    });
  });
});

describe('schemas', () => {
  it('accepts either days or routines for a plan, not both or neither', () => {
    const days = Array.from({ length: 7 }, () => []);
    const routines = Array.from({ length: 7 }, () => null);
    expect(PutPlanBodySchema.safeParse({ days }).success).toBe(true);
    expect(PutPlanBodySchema.safeParse({ routines }).success).toBe(true);
    expect(PutPlanBodySchema.safeParse({ days, routines }).success).toBe(false);
    expect(PutPlanBodySchema.safeParse({}).success).toBe(false);
  });

  it('accepts a routine with muscle groups but no exercises yet', () => {
    const r = RoutineSchema.parse({ name: 'Legs', muscles: ['quads'], exercises: [] });
    expect(r.muscles).toEqual(['quads']);
  });

  it('counts picked muscles and exercise muscles together', () => {
    const r = {
      muscles: ['core'],
      exercises: [{ name: 'Bench press', muscle: 'chest', sets: 3, repMin: 8, repMax: 12 }],
    };
    expect(routineMuscles(r)).toEqual(['core', 'chest']);
    expect(inMuscleOrder(routineMuscles(r))).toEqual(['chest', 'core']);
  });

  it('rejects backwards rep ranges and empty routines', () => {
    const bad = { name: 'X', muscle: 'chest', sets: 3, repMin: 12, repMax: 8 };
    expect(RoutineSchema.safeParse({ name: 'A', exercises: [bad] }).success).toBe(false);
    expect(RoutineSchema.safeParse({ name: 'A', exercises: [] }).success).toBe(false);
  });

  it('needs weight and reps together on a logged exercise', () => {
    const base = { name: 'Bench press', muscle: 'chest' };
    expect(LoggedExerciseSchema.safeParse(base).success).toBe(true);
    expect(
      LoggedExerciseSchema.safeParse({ ...base, weight: 100, unit: 'kg', reps: 5 }).success,
    ).toBe(true);
    expect(LoggedExerciseSchema.safeParse({ ...base, weight: 100 }).success).toBe(false);
  });

  it('keeps exercises optional on a day log so muscle-only writes leave them alone', () => {
    const parsed = PutLogBodySchema.parse({ muscles: ['chest'], excused: false });
    expect(parsed.exercises).toBeUndefined();
  });
});
