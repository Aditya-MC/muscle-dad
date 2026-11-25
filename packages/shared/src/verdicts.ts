export const VERDICTS = ['on_track', 'slipping', 'missed', 'not_in_plan', 'no_data'] as const;
export type Verdict = (typeof VERDICTS)[number];

/** Hit-rate thresholds (inclusive lower bounds). */
export const VERDICT_THRESHOLDS = { onTrack: 0.8, slipping: 0.5 } as const;

export const DEFAULT_WINDOW_DAYS = 28;
export const WINDOW_OPTIONS = [14, 28, 90] as const;

export function verdictFor(input: {
  inCurrentPlan: boolean;
  planned: number;
  done: number;
}): Verdict {
  if (!input.inCurrentPlan) return 'not_in_plan';
  if (input.planned === 0) return 'no_data';
  const rate = input.done / input.planned;
  if (rate >= VERDICT_THRESHOLDS.onTrack) return 'on_track';
  if (rate >= VERDICT_THRESHOLDS.slipping) return 'slipping';
  return 'missed';
}

/** Severity for sorting ("needs attention" first). */
export const VERDICT_SEVERITY: Record<Verdict, number> = {
  missed: 0,
  slipping: 1,
  no_data: 2,
  on_track: 3,
  not_in_plan: 4,
};
