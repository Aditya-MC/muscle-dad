import { addDays, startOfWeek, type DayEntry, type IsoDate } from '@muscle-dad/shared';

export interface WeekLinePoint {
  /** 0 = Monday ... 6 = Sunday. */
  index: number;
  /** 0..1 momentum: climbs with every training day done; 1 = every training day so far done. */
  value: number;
  /** A planned training day (not rest, not excused). */
  training: boolean;
}

export interface WeekLine {
  /** A start point, then Monday up to today. Empty when there's nothing to draw. */
  points: WeekLinePoint[];
  /** Training days so far (today only once something is logged) and how many are complete. */
  trainingDays: number;
  completeDays: number;
  /** Every training day so far fully done (today may still be in progress), at least two. */
  onTrack: boolean;
}

/** How far a training day with nothing logged pulls the line down, in days' worth of climb. */
const MISS_DROP = 0.5;

/**
 * This week's momentum, Monday to today. Each training day done lifts the line by its share of
 * the training days so far (a partial day lifts it partly), so a consistent week climbs and
 * peaks once today is done. Rest and
 * excused days hold it. Only a past training day with nothing logged dips it. Today never dips:
 * until something is logged it holds the level.
 */
export function weekLine(days: readonly DayEntry[], today: IsoDate): WeekLine {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const monday = startOfWeek(today);
  const week = Array.from({ length: 7 }, (_, i) => byDate.get(addDays(monday, i)));
  const isTraining = (d: DayEntry | undefined): d is DayEntry =>
    Boolean(d && d.planned.length > 0 && !d.excused);
  // Training days up to and including today: a perfect week so far peaks once today is done.
  const planned = week.filter((d, i) => isTraining(d) && addDays(monday, i) <= today).length;
  if (planned === 0) return { points: [], trainingDays: 0, completeDays: 0, onTrack: false };

  const step = 1 / planned;
  let level = 0;
  let trainingDays = 0;
  let completeDays = 0;
  let missed = 0;
  let pastPartial = 0;
  // The line starts from the floor just before Monday, so even day one reads as a climb.
  const points: WeekLinePoint[] = [{ index: -0.5, value: 0, training: false }];
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(monday, i);
    if (date > today) break;
    const day = week[i];
    const training = isTraining(day);
    if (training) {
      const done = day.planned.filter((m) => day.muscles.includes(m)).length / day.planned.length;
      if (done > 0) {
        level += step * done;
        trainingDays += 1;
        if (done >= 1) completeDays += 1;
        else if (date < today) pastPartial += 1;
      } else if (date < today) {
        level -= step * MISS_DROP;
        trainingDays += 1;
        missed += 1;
      }
    }
    level = Math.min(1, Math.max(0, level));
    points.push({ index: i, value: level, training });
  }
  // Today may still be in progress; every earlier training day must be fully done.
  const onTrack = missed === 0 && pastPartial === 0 && completeDays >= 2;
  return { points, trainingDays, completeDays, onTrack };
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
