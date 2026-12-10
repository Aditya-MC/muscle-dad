/**
 * Exercise library, split presets and routine helpers. A routine is a named workout ("Push")
 * with an ordered list of exercises; a weekly plan assigns a routine (or rest) to each weekday.
 * The muscles a day trains are derived from its exercises, so stats, catch-up and reminders keep
 * working on muscles while people plan in exercises.
 */
import { DEFAULT_MUSCLE_GROUPS } from './muscles.js';
import type { LoggedExercise, Routine, RoutineExercise } from './schemas.js';

const MUSCLE_ORDER: readonly string[] = DEFAULT_MUSCLE_GROUPS.map((m) => m.slug);

/** Slugs sorted like the muscle list (chest, back, shoulders, …), the order plans are stored in. */
export function inMuscleOrder(slugs: readonly string[]): string[] {
  const rank = (s: string) => {
    const i = MUSCLE_ORDER.indexOf(s);
    return i < 0 ? MUSCLE_ORDER.length : i;
  };
  return [...slugs].sort((a, b) => rank(a) - rank(b));
}

export interface LibraryExercise {
  name: string;
  /** Primary muscle slug: the one this exercise counts towards. */
  muscle: string;
}

const lib = (muscle: string, names: readonly string[]): LibraryExercise[] =>
  names.map((name) => ({ name, muscle }));

/** Built-in exercises, most common first within each muscle. People can add their own too. */
export const EXERCISE_LIBRARY: readonly LibraryExercise[] = [
  ...lib('chest', [
    'Bench press',
    'Incline dumbbell press',
    'Chest fly',
    'Dips',
    'Push-ups',
    'Incline bench press',
    'Dumbbell bench press',
    'Cable crossover',
    'Machine chest press',
  ]),
  ...lib('back', [
    'Deadlift',
    'Pull-ups',
    'Barbell row',
    'Lat pulldown',
    'Seated cable row',
    'Chin-ups',
    'Dumbbell row',
    'T-bar row',
    'Straight-arm pulldown',
  ]),
  ...lib('shoulders', [
    'Overhead press',
    'Dumbbell shoulder press',
    'Lateral raise',
    'Face pull',
    'Rear delt fly',
    'Arnold press',
    'Cable lateral raise',
    'Upright row',
  ]),
  ...lib('biceps', [
    'Barbell curl',
    'Dumbbell curl',
    'Hammer curl',
    'Preacher curl',
    'Incline dumbbell curl',
    'Cable curl',
  ]),
  ...lib('triceps', [
    'Tricep pushdown',
    'Overhead tricep extension',
    'Skull crushers',
    'Close-grip bench press',
    'Tricep dips',
    'Tricep kickback',
  ]),
  ...lib('quads', [
    'Back squat',
    'Front squat',
    'Leg press',
    'Leg extension',
    'Bulgarian split squat',
    'Hack squat',
    'Walking lunge',
    'Goblet squat',
  ]),
  ...lib('hamstrings', [
    'Romanian deadlift',
    'Leg curl',
    'Good morning',
    'Nordic curl',
    'Seated leg curl',
    'Stiff-leg deadlift',
  ]),
  ...lib('glutes', [
    'Hip thrust',
    'Glute bridge',
    'Cable kickback',
    'Sumo deadlift',
    'Step-up',
    'Hip abduction',
  ]),
  ...lib('calves', ['Standing calf raise', 'Seated calf raise', 'Leg press calf raise']),
  ...lib('core', [
    'Plank',
    'Hanging leg raise',
    'Cable crunch',
    'Ab wheel rollout',
    'Russian twist',
    'Dead bug',
  ]),
];

/** Exercise names per muscle slug, most common first (used for suggestions). */
export const EXERCISE_SUGGESTIONS: Record<string, readonly string[]> = EXERCISE_LIBRARY.reduce<
  Record<string, string[]>
>((acc, ex) => {
  (acc[ex.muscle] ??= []).push(ex.name);
  return acc;
}, {});

/** Case- and space-insensitive key so "Bench press" and "bench  Press" are one exercise. */
export function exerciseKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** The library muscle for a name, if it's a built-in exercise. */
export function libraryMuscle(name: string): string | undefined {
  const key = exerciseKey(name);
  return EXERCISE_LIBRARY.find((e) => exerciseKey(e.name) === key)?.muscle;
}

// ---------- routines ----------

/** Default target for a new exercise: 3 sets of 8–12. */
export const DEFAULT_TARGET = { sets: 3, repMin: 8, repMax: 12 } as const;

const ex = (name: string, sets = 3, repMin = 8, repMax = 12): RoutineExercise => ({
  name,
  muscle: libraryMuscle(name) ?? 'core',
  sets,
  repMin,
  repMax,
});

/** Muscles a routine trains: the picked ones, plus any its exercises work. No duplicates. */
export function routineMuscles(
  routine: (Pick<Routine, 'exercises'> & { muscles?: readonly string[] }) | null | undefined,
): string[] {
  return [
    ...new Set([...(routine?.muscles ?? []), ...(routine?.exercises.map((e) => e.muscle) ?? [])]),
  ];
}

/** "3 × 8–12", "4 × 5", "3 × 30" (reps or seconds, whatever the person uses). */
export function formatTarget(e: Pick<RoutineExercise, 'sets' | 'repMin' | 'repMax'>): string {
  const reps = e.repMin === e.repMax ? `${e.repMin}` : `${e.repMin}–${e.repMax}`;
  return `${e.sets} × ${reps}`;
}

/** A routine for a muscles-only day (plans made before routines existed). */
export function routineFromMuscles(slugs: readonly string[], names: readonly string[]): Routine {
  return {
    name: names.join(' + ').slice(0, 40) || 'Workout',
    muscles: [...slugs],
    exercises: slugs.flatMap((slug) =>
      (EXERCISE_SUGGESTIONS[slug] ?? []).slice(0, 2).map((name) => ({
        name,
        muscle: slug,
        ...DEFAULT_TARGET,
      })),
    ),
  };
}

/**
 * Muscles done after ticking exercises: a muscle in today's routine is done once every one of
 * its exercises is ticked. Muscles without exercises today (ticked by hand) are kept as they were.
 */
export function musclesFromExercises(
  routine: Pick<Routine, 'exercises'>,
  logged: readonly Pick<LoggedExercise, 'name' | 'muscle'>[],
  current: readonly string[],
): string[] {
  const done = new Set(logged.map((l) => `${l.muscle}:${exerciseKey(l.name)}`));
  // Only muscles that have exercises today are driven by ticks; the rest are ticked by hand.
  const inRoutine = [...new Set(routine.exercises.map((e) => e.muscle))];
  const kept = current.filter((m) => !inRoutine.includes(m));
  const complete = inRoutine.filter((m) =>
    routine.exercises
      .filter((e) => e.muscle === m)
      .every((e) => done.has(`${m}:${exerciseKey(e.name)}`)),
  );
  return [...kept, ...complete];
}

// ---------- split presets ----------

export interface SplitPreset {
  id: string;
  name: string;
  blurb: string;
  /** Routines by key; `layouts` place them on weekdays (Monday first, null = rest). */
  routines: Record<string, Omit<Routine, 'muscles'>>;
  /** Weekday layouts keyed by training days per week. */
  layouts: Record<number, readonly (string | null)[]>;
}

export const SPLIT_PRESETS: readonly SplitPreset[] = [
  {
    id: 'ppl',
    name: 'Push / Pull / Legs',
    blurb: 'Pushing muscles, pulling muscles, then legs. Great at 3 or 6 days.',
    routines: {
      push: {
        name: 'Push',
        exercises: [
          ex('Bench press', 4, 6, 10),
          ex('Overhead press', 3, 8, 10),
          ex('Incline dumbbell press'),
          ex('Lateral raise', 3, 12, 15),
          ex('Tricep pushdown', 3, 10, 12),
        ],
      },
      pull: {
        name: 'Pull',
        exercises: [
          ex('Pull-ups', 3, 6, 10),
          ex('Barbell row', 4, 6, 10),
          ex('Lat pulldown', 3, 10, 12),
          ex('Face pull', 3, 12, 15),
          ex('Barbell curl', 3, 10, 12),
        ],
      },
      legs: {
        name: 'Legs',
        exercises: [
          ex('Back squat', 4, 5, 8),
          ex('Romanian deadlift', 3, 8, 10),
          ex('Leg press', 3, 10, 12),
          ex('Leg curl', 3, 10, 12),
          ex('Standing calf raise', 4, 10, 15),
          ex('Hanging leg raise', 3, 10, 15),
        ],
      },
    },
    layouts: {
      3: ['push', null, 'pull', null, 'legs', null, null],
      4: ['push', 'pull', null, 'legs', 'push', null, null],
      5: ['push', 'pull', 'legs', null, 'push', 'pull', null],
      6: ['push', 'pull', 'legs', 'push', 'pull', 'legs', null],
    },
  },
  {
    id: 'upper-lower',
    name: 'Upper / Lower',
    blurb: 'Upper body one day, legs the next. Balanced and simple at 4 days.',
    routines: {
      upper: {
        name: 'Upper',
        exercises: [
          ex('Bench press', 4, 6, 10),
          ex('Barbell row', 4, 6, 10),
          ex('Overhead press', 3, 8, 10),
          ex('Lat pulldown', 3, 10, 12),
          ex('Dumbbell curl', 3, 10, 12),
          ex('Tricep pushdown', 3, 10, 12),
        ],
      },
      lower: {
        name: 'Lower',
        exercises: [
          ex('Back squat', 4, 5, 8),
          ex('Romanian deadlift', 3, 8, 10),
          ex('Walking lunge', 3, 10, 12),
          ex('Leg curl', 3, 10, 12),
          ex('Standing calf raise', 4, 10, 15),
          ex('Plank', 3, 30, 60),
        ],
      },
    },
    layouts: {
      2: ['upper', null, null, 'lower', null, null, null],
      3: ['upper', null, 'lower', null, 'upper', null, null],
      4: ['upper', 'lower', null, 'upper', 'lower', null, null],
    },
  },
  {
    id: 'full-body',
    name: 'Full body',
    blurb: 'Everything each session, alternating A and B. Best for 2–3 days.',
    routines: {
      a: {
        name: 'Full body A',
        exercises: [
          ex('Back squat', 3, 5, 8),
          ex('Bench press', 3, 6, 10),
          ex('Barbell row', 3, 6, 10),
          ex('Lateral raise', 3, 12, 15),
          ex('Plank', 3, 30, 60),
        ],
      },
      b: {
        name: 'Full body B',
        exercises: [
          ex('Deadlift', 3, 3, 5),
          ex('Overhead press', 3, 6, 10),
          ex('Pull-ups', 3, 6, 10),
          ex('Walking lunge', 3, 10, 12),
          ex('Hanging leg raise', 3, 10, 15),
        ],
      },
    },
    layouts: {
      2: ['a', null, null, 'b', null, null, null],
      3: ['a', null, 'b', null, 'a', null, null],
      4: ['a', 'b', null, 'a', 'b', null, null],
    },
  },
  {
    id: 'bro',
    name: 'Body part split',
    blurb: 'One or two muscle groups a day, lots of volume each. 5 days.',
    routines: {
      chest: {
        name: 'Chest',
        exercises: [
          ex('Bench press', 4, 6, 10),
          ex('Incline dumbbell press'),
          ex('Chest fly', 3, 10, 15),
          ex('Dips', 3, 8, 12),
        ],
      },
      back: {
        name: 'Back',
        exercises: [
          ex('Deadlift', 3, 3, 5),
          ex('Pull-ups', 3, 6, 10),
          ex('Barbell row', 3, 8, 10),
          ex('Seated cable row', 3, 10, 12),
        ],
      },
      shoulders: {
        name: 'Shoulders',
        exercises: [
          ex('Overhead press', 4, 6, 10),
          ex('Lateral raise', 4, 12, 15),
          ex('Rear delt fly', 3, 12, 15),
          ex('Face pull', 3, 12, 15),
        ],
      },
      legs: {
        name: 'Legs',
        exercises: [
          ex('Back squat', 4, 5, 8),
          ex('Leg press', 3, 10, 12),
          ex('Romanian deadlift', 3, 8, 10),
          ex('Leg curl', 3, 10, 12),
          ex('Standing calf raise', 4, 10, 15),
        ],
      },
      arms: {
        name: 'Arms',
        exercises: [
          ex('Barbell curl', 3, 8, 12),
          ex('Close-grip bench press', 3, 6, 10),
          ex('Hammer curl', 3, 10, 12),
          ex('Overhead tricep extension', 3, 10, 12),
          ex('Cable crunch', 3, 12, 15),
        ],
      },
    },
    layouts: {
      5: ['chest', 'back', 'shoulders', 'legs', 'arms', null, null],
    },
  },
];

/** Training days per week a preset supports, ascending. */
export function presetDayOptions(preset: SplitPreset): number[] {
  return Object.keys(preset.layouts)
    .map(Number)
    .sort((a, b) => a - b);
}

/** A full week (Monday first) for a preset at a number of days, each routine a fresh copy. */
export function buildPresetWeek(preset: SplitPreset, daysPerWeek: number): (Routine | null)[] {
  const layout = preset.layouts[daysPerWeek] ?? Object.values(preset.layouts)[0] ?? [];
  return Array.from({ length: 7 }, (_, i) => {
    const key = layout[i];
    const routine = key ? preset.routines[key] : undefined;
    return routine
      ? {
          name: routine.name,
          muscles: inMuscleOrder(routineMuscles(routine)),
          exercises: routine.exercises.map((e) => ({ ...e })),
        }
      : null;
  });
}
