import { addDays, diffDays, eachDate, startOfWeek, weekdayIndex, type IsoDate } from './dates.js';
import { verdictFor, type Verdict } from './verdicts.js';

/** Seven arrays of muscle slugs, index 0 = Monday ... 6 = Sunday. */
export type WeekPlan = string[][];

export interface PlanVersionInput {
  effectiveFrom: IsoDate;
  days: WeekPlan;
}

export interface DayLogInput {
  date: IsoDate;
  excused: boolean;
  muscles: string[];
}

export interface MuscleRef {
  slug: string;
  name: string;
}

export interface MuscleStat {
  slug: string;
  name: string;
  planned: number;
  done: number;
  /** done / planned, or null when nothing was counted. */
  rate: number | null;
  /** floor(rate * 100), so "80%" is never shown beside "Slipping". */
  percent: number | null;
  verdict: Verdict;
  /** How many weekdays the current plan schedules this muscle. */
  plannedPerWeek: number;
  /** Days since the muscle was last logged (any non-excused day up to today), or null if never. */
  daysSinceDone: number | null;
}

export interface WeekCompletion {
  weekStart: IsoDate;
  weekEnd: IsoDate;
  planned: number;
  done: number;
  rate: number | null;
}

export interface StatsResult {
  today: IsoDate;
  windowDays: number;
  windowStart: IsoDate;
  muscles: MuscleStat[];
  planGaps: { notPlanned: string[]; oncePerWeek: string[] };
  streak: number;
  weekly: WeekCompletion[];
  /** Accepted catch-up muscles in the window: how many were scheduled, how many got done. */
  catchUp: { scheduled: number; done: number };
}

/** One-off catch-up additions to the plan, by date (accepted catch-up suggestions). */
export type PlanExtras = Readonly<Record<IsoDate, readonly string[]>>;

export interface StatsInput {
  today: IsoDate;
  windowDays: number;
  muscles: MuscleRef[];
  planVersions: PlanVersionInput[];
  /** Logs covering at least the window, the last 4 weeks and the streak lookback. */
  logs: DayLogInput[];
  /** Accepted catch-ups; they count as planned on their date. */
  extras?: PlanExtras;
}

/** Plan versions sorted newest first. */
function sortVersions(versions: PlanVersionInput[]): PlanVersionInput[] {
  return [...versions].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1));
}

/** The plan version in effect on `date`: latest `effectiveFrom <= date`. */
export function planInEffect(versions: PlanVersionInput[], date: IsoDate): PlanVersionInput | null {
  let best: PlanVersionInput | null = null;
  for (const v of versions) {
    if (v.effectiveFrom <= date && (!best || v.effectiveFrom > best.effectiveFrom)) best = v;
  }
  return best;
}

export function plannedFor(versions: PlanVersionInput[], date: IsoDate): string[] {
  return planInEffect(versions, date)?.days[weekdayIndex(date)] ?? [];
}

/** Planned muscles for a date: the plan version in effect plus any accepted catch-ups. */
export function plannedOn(
  versions: PlanVersionInput[],
  extras: PlanExtras | undefined,
  date: IsoDate,
): string[] {
  const base = plannedFor(versions, date);
  const extra = extras?.[date];
  if (!extra || extra.length === 0) return base;
  return [...base, ...extra.filter((m) => !base.includes(m))];
}

export type DayStatusKind = 'rest' | 'future' | 'done' | 'partial' | 'excused' | 'missed' | 'today';

export interface DayStatus {
  kind: DayStatusKind;
  planned: number;
  done: number;
}

/** Calendar state for one date. `done` counts planned muscles that were logged. */
export function computeDayStatus(input: {
  date: IsoDate;
  today: IsoDate;
  planned: string[];
  log?: DayLogInput | null | undefined;
}): DayStatus {
  const { date, today, planned, log } = input;
  const logged = new Set(log?.muscles ?? []);
  const done = planned.filter((m) => logged.has(m)).length;
  const base = { planned: planned.length, done };
  if (date > today) return { kind: 'future', ...base };
  if (log?.excused) return { kind: 'excused', ...base };
  if (planned.length === 0) return { kind: 'rest', ...base };
  if (done === planned.length) return { kind: 'done', ...base };
  if (date === today) return { kind: 'today', ...base };
  return { kind: done > 0 ? 'partial' : 'missed', ...base };
}

interface Counted {
  planned: string[];
  done: string[];
}

/**
 * Which muscles count as planned/done on `date`, or null if the date is skipped entirely
 * (future or excused). Today counts only already-logged muscles.
 */
function countDate(
  date: IsoDate,
  today: IsoDate,
  versions: PlanVersionInput[],
  logs: Map<IsoDate, DayLogInput>,
  extras?: PlanExtras,
): Counted | null {
  if (date > today) return null;
  const log = logs.get(date);
  if (log?.excused) return null;
  const planned = plannedOn(versions, extras, date);
  const logged = new Set(log?.muscles ?? []);
  const done = planned.filter((m) => logged.has(m));
  if (date === today) return { planned: done, done };
  return { planned, done };
}

function computeStreak(
  today: IsoDate,
  versions: PlanVersionInput[],
  logs: Map<IsoDate, DayLogInput>,
  extras?: PlanExtras,
): number {
  const sorted = sortVersions(versions);
  const earliest = sorted.at(-1)?.effectiveFrom;
  if (!earliest) return 0;
  let streak = 0;
  for (let d = today; d >= earliest; d = addDays(d, -1)) {
    const log = logs.get(d);
    if (log?.excused) continue;
    const planned = plannedOn(sorted, extras, d);
    if (planned.length === 0) continue;
    const logged = new Set(log?.muscles ?? []);
    const complete = planned.every((m) => logged.has(m));
    if (complete) streak += 1;
    else if (d === today)
      continue; // today is pending, never a break
    else break;
  }
  return streak;
}

export function computeStats(input: StatsInput): StatsResult {
  const { today, windowDays, muscles, planVersions, logs, extras } = input;
  const versions = sortVersions(planVersions);
  const logMap = new Map(logs.map((l) => [l.date, l]));
  const windowStart = addDays(today, -(windowDays - 1));

  const planned = new Map<string, number>();
  const done = new Map<string, number>();
  for (const date of eachDate(windowStart, today)) {
    const c = countDate(date, today, versions, logMap, extras);
    if (!c) continue;
    for (const m of c.planned) planned.set(m, (planned.get(m) ?? 0) + 1);
    for (const m of c.done) done.set(m, (done.get(m) ?? 0) + 1);
  }

  const current = planInEffect(versions, today);
  const perWeek = new Map<string, number>();
  for (const day of current?.days ?? [])
    for (const m of day) perWeek.set(m, (perWeek.get(m) ?? 0) + 1);

  const lastDone = new Map<string, IsoDate>();
  for (const log of logs) {
    if (log.excused || log.date > today) continue;
    for (const m of log.muscles) {
      const prev = lastDone.get(m);
      if (!prev || log.date > prev) lastDone.set(m, log.date);
    }
  }

  const muscleStats: MuscleStat[] = muscles.map(({ slug, name }) => {
    const p = planned.get(slug) ?? 0;
    const d = done.get(slug) ?? 0;
    const rate = p > 0 ? d / p : null;
    const last = lastDone.get(slug);
    const plannedPerWeek = perWeek.get(slug) ?? 0;
    return {
      slug,
      name,
      planned: p,
      done: d,
      rate,
      percent: rate === null ? null : Math.floor(rate * 100 + 1e-9),
      verdict: verdictFor({ inCurrentPlan: plannedPerWeek > 0, planned: p, done: d }),
      plannedPerWeek,
      daysSinceDone: last ? diffDays(today, last) : null,
    };
  });

  const thisWeek = startOfWeek(today);
  const weekly: WeekCompletion[] = [3, 2, 1, 0].map((back) => {
    const weekStart = addDays(thisWeek, -7 * back);
    const weekEnd = addDays(weekStart, 6);
    let p = 0;
    let d = 0;
    for (const date of eachDate(weekStart, weekEnd)) {
      const c = countDate(date, today, versions, logMap, extras);
      if (!c) continue;
      p += c.planned.length;
      d += c.done.length;
    }
    return { weekStart, weekEnd, planned: p, done: d, rate: p > 0 ? d / p : null };
  });

  // Catch-ups count like planned muscles: past ones are made up or missed, today's only once done.
  let catchUpScheduled = 0;
  let catchUpDone = 0;
  for (const [date, list] of Object.entries(extras ?? {})) {
    if (date < windowStart || date > today) continue;
    const log = logMap.get(date);
    if (log?.excused) continue;
    const logged = new Set(log?.muscles ?? []);
    for (const m of list) {
      const isDone = logged.has(m);
      if (date === today && !isDone) continue;
      catchUpScheduled += 1;
      if (isDone) catchUpDone += 1;
    }
  }

  return {
    today,
    windowDays,
    windowStart,
    catchUp: { scheduled: catchUpScheduled, done: catchUpDone },
    muscles: muscleStats,
    planGaps: {
      notPlanned: muscleStats.filter((m) => m.plannedPerWeek === 0).map((m) => m.slug),
      oncePerWeek: muscleStats.filter((m) => m.plannedPerWeek === 1).map((m) => m.slug),
    },
    streak: computeStreak(today, versions, logMap, extras),
    weekly,
  };
}

/** Earliest date the stats need logs from: window, 4 weeks, and the streak lookback. */
export function statsLogsFrom(
  today: IsoDate,
  windowDays: number,
  streakLookbackDays = 365,
): IsoDate {
  const candidates = [
    addDays(today, -(windowDays - 1)),
    addDays(startOfWeek(today), -21),
    addDays(today, -streakLookbackDays),
  ];
  return candidates.sort()[0] ?? today;
}
