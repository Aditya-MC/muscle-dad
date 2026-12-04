import { z } from 'zod';
import { IsoDateSchema, SlugSchema } from './schemas.js';

/**
 * Suggested exercises per muscle group (client-side suggestions only; users can type any name).
 * Keyed by muscle slug.
 */
export const EXERCISE_SUGGESTIONS: Record<string, readonly string[]> = {
  chest: ['Bench press', 'Incline dumbbell press', 'Chest fly', 'Dips', 'Push-ups'],
  back: ['Deadlift', 'Pull-ups', 'Barbell row', 'Lat pulldown', 'Seated cable row'],
  shoulders: ['Overhead press', 'Dumbbell shoulder press', 'Lateral raise', 'Face pull'],
  biceps: ['Barbell curl', 'Dumbbell curl', 'Hammer curl', 'Preacher curl'],
  triceps: [
    'Tricep pushdown',
    'Overhead tricep extension',
    'Skull crushers',
    'Close-grip bench press',
  ],
  quads: ['Back squat', 'Front squat', 'Leg press', 'Leg extension', 'Bulgarian split squat'],
  hamstrings: ['Romanian deadlift', 'Leg curl', 'Good morning', 'Nordic curl'],
  glutes: ['Hip thrust', 'Glute bridge', 'Cable kickback', 'Sumo deadlift'],
  calves: ['Standing calf raise', 'Seated calf raise', 'Leg press calf raise'],
  core: ['Plank', 'Hanging leg raise', 'Cable crunch', 'Ab wheel rollout'],
};

export const WEIGHT_UNITS = ['kg', 'lb'] as const;
export type WeightUnit = (typeof WEIGHT_UNITS)[number];

export const CreatePrBodySchema = z.object({
  muscle: SlugSchema,
  exercise: z.string().trim().min(1, 'Enter an exercise').max(60, 'Use at most 60 characters'),
  /** 0 is allowed for bodyweight lifts. */
  weight: z.coerce.number().min(0, 'Weight can’t be negative').max(2000, 'That’s too heavy'),
  unit: z.enum(WEIGHT_UNITS),
  reps: z.coerce
    .number()
    .int('Whole reps only')
    .min(1, 'At least 1 rep')
    .max(100, 'At most 100 reps'),
  achievedOn: IsoDateSchema,
  note: z.string().trim().max(200).optional(),
});
export type CreatePrBody = z.infer<typeof CreatePrBodySchema>;

export const PrSchema = z.object({
  id: z.string().uuid(),
  muscle: z.string(),
  exercise: z.string(),
  weight: z.number(),
  unit: z.enum(WEIGHT_UNITS),
  reps: z.number().int(),
  achievedOn: IsoDateSchema,
  note: z.string().nullable(),
  createdAt: z.string(),
});
export type Pr = z.infer<typeof PrSchema>;

export const PrListResponseSchema = z.object({ prs: z.array(PrSchema) });
export type PrListResponse = z.infer<typeof PrListResponseSchema>;

export const PrIdParamSchema = z.object({ id: z.string().uuid() });

const LB_PER_KG = 2.20462;

/** Weight in kg, so lifts logged in different units compare fairly. */
export function toKg(weight: number, unit: WeightUnit): number {
  return unit === 'kg' ? weight : weight / LB_PER_KG;
}

/** Estimated one-rep max (Epley). Used to rank lifts with different rep counts. */
export function estimatedOneRepMax(weight: number, reps: number): number {
  return reps <= 1 ? weight : weight * (1 + reps / 30);
}

/** Case- and space-insensitive key so "Bench press" and "bench  Press" are one exercise. */
export function exerciseKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface ExerciseBest {
  key: string;
  exercise: string;
  muscle: string;
  /** The heaviest set (by kg, then reps, then most recent). */
  best: Pr;
  /** All entries, newest first. */
  history: Pr[];
}

function compareSets(a: Pr, b: Pr): number {
  return (
    toKg(b.weight, b.unit) - toKg(a.weight, a.unit) ||
    b.reps - a.reps ||
    (b.achievedOn < a.achievedOn ? -1 : b.achievedOn > a.achievedOn ? 1 : 0)
  );
}

/** Groups PR entries by exercise and picks each exercise's best set. Sorted by exercise name. */
export function bestByExercise(prs: readonly Pr[]): ExerciseBest[] {
  const groups = new Map<string, Pr[]>();
  for (const pr of prs) {
    const key = `${pr.muscle}:${exerciseKey(pr.exercise)}`;
    const list = groups.get(key) ?? [];
    list.push(pr);
    groups.set(key, list);
  }
  return [...groups.entries()]
    .map(([key, list]) => {
      const sorted = [...list].sort(compareSets);
      const history = [...list].sort((a, b) =>
        a.achievedOn === b.achievedOn
          ? b.createdAt.localeCompare(a.createdAt)
          : b.achievedOn.localeCompare(a.achievedOn),
      );
      const best = sorted[0] as Pr;
      return {
        key,
        exercise: history[0]?.exercise ?? best.exercise,
        muscle: best.muscle,
        best,
        history,
      };
    })
    .sort((a, b) => a.exercise.localeCompare(b.exercise));
}

/** True when `candidate` would beat every existing entry for the same exercise. */
export function isNewPr(
  candidate: Pick<Pr, 'muscle' | 'exercise' | 'weight' | 'unit' | 'reps'>,
  prs: readonly Pr[],
): boolean {
  const key = exerciseKey(candidate.exercise);
  const same = prs.filter((p) => p.muscle === candidate.muscle && exerciseKey(p.exercise) === key);
  const kg = toKg(candidate.weight, candidate.unit);
  return same.every((p) => {
    const pk = toKg(p.weight, p.unit);
    return kg > pk + 1e-9 || (Math.abs(kg - pk) < 1e-9 && candidate.reps > p.reps);
  });
}

/** "100 kg × 5", "0 kg × 12" shown as "Bodyweight × 12". */
export function formatSet(pr: Pick<Pr, 'weight' | 'unit' | 'reps'>): string {
  const w = Number.isInteger(pr.weight)
    ? String(pr.weight)
    : pr.weight.toFixed(1).replace(/\.0$/, '');
  return pr.weight === 0 ? `Bodyweight × ${pr.reps}` : `${w} ${pr.unit} × ${pr.reps}`;
}
