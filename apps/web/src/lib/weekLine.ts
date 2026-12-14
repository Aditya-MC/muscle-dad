import { addDays, type DayEntry, type IsoDate } from '@muscle-dad/shared';

/** Days on the line: six days ago on the left, today on the right. */
export const WEEK_LINE_DAYS = 7;

export interface WeekLinePoint {
  date: IsoDate;
  /**
   * -1..1 around the middle of the ring. A training day goes up as its muscles get done
   * (all done = 1, half = 0, nothing = -1). Rest and excused days sit at 0.
   */
  value: number;
  /** A planned training day (not rest, not excused). */
  training: boolean;
}

export interface WeekLine {
  /** One point per day of the last 7, oldest first. Empty when none of them is a training day. */
  points: WeekLinePoint[];
  /** Training days in the window (today only once something is logged) and how many are complete. */
  trainingDays: number;
  completeDays: number;
  /** Every training day in the window fully done (today may still be in progress), at least two. */
  onTrack: boolean;
}

/**
 * The last 7 days, each on its own: up for a training day done, down for one missed, middle for
 * rest. Today never dips: until something is logged it sits in the middle, and a partial today
 * only goes up.
 */
export function weekLine(days: readonly DayEntry[], today: IsoDate): WeekLine {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const points: WeekLinePoint[] = [];
  let anyTraining = false;
  let trainingDays = 0;
  let completeDays = 0;
  let pastShort = 0;
  for (let i = WEEK_LINE_DAYS - 1; i >= 0; i -= 1) {
    const date = addDays(today, -i);
    const day = byDate.get(date);
    const training = Boolean(day && day.planned.length > 0 && !day.excused);
    let value = 0;
    if (training && day) {
      anyTraining = true;
      const done = day.planned.filter((m) => day.muscles.includes(m)).length / day.planned.length;
      if (date < today) {
        value = 2 * done - 1;
        trainingDays += 1;
        if (done >= 1) completeDays += 1;
        else pastShort += 1;
      } else {
        value = done;
        if (done > 0) trainingDays += 1;
        if (done >= 1) completeDays += 1;
      }
    }
    points.push({ date, value, training });
  }
  if (!anyTraining) return { points: [], trainingDays: 0, completeDays: 0, onTrack: false };
  return { points, trainingDays, completeDays, onTrack: pastShort === 0 && completeDays >= 2 };
}

/**
 * Smooth SVG path through points without overshoot (monotone cubic),
 * so the curve never bulges above "all done" or below "nothing".
 */
export function smoothPath(pts: readonly { x: number; y: number }[]): string {
  const n = pts.length;
  const p = (i: number) => pts[i] as { x: number; y: number };
  if (n === 0) return '';
  if (n === 1) return `M${p(0).x},${p(0).y}`;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i += 1) slopes.push((p(i + 1).y - p(i).y) / (p(i + 1).x - p(i).x));
  const s = (i: number) => slopes[i] ?? 0;
  const tangents = pts.map((_, i) => {
    if (i === 0) return s(0);
    if (i === n - 1) return s(n - 2);
    const a = s(i - 1);
    const b = s(i);
    // Harmonic mean of neighbouring slopes; flat at peaks and valleys (Fritsch–Butland).
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let d = `M${p(0).x},${p(0).y}`;
  for (let i = 0; i < n - 1; i += 1) {
    const h = (p(i + 1).x - p(i).x) / 3;
    const t0 = tangents[i] ?? 0;
    const t1 = tangents[i + 1] ?? 0;
    d += ` C${p(i).x + h},${p(i).y + h * t0} ${p(i + 1).x - h},${p(i + 1).y - h * t1} ${p(i + 1).x},${p(i + 1).y}`;
  }
  return d;
}
