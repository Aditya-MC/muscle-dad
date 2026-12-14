import { z } from 'zod';
import { addDays, eachDate, startOfWeek, weekdayIndex, type IsoDate } from './dates.js';
import {
  plannedOn,
  type DayLogInput,
  type MuscleRef,
  type PlanExtras,
  type PlanVersionInput,
} from './stats.js';
import { IsoDateSchema } from './schemas.js';

/**
 * Dad's recap: last week (shown on Mondays) or last month (shown on the 1st), compared with the
 * period before it. Same counting rules as stats: excused days skipped, a planned muscle is done
 * only if logged that day, accepted catch-ups count as planned. Both periods are fully in the
 * past, so there is no "today is pending" case.
 */
export type RecapPeriod = 'week' | 'month';
export type RecapTrend = 'up' | 'down' | 'steady' | 'first';

export interface RecapTotals {
  from: IsoDate;
  to: IsoDate;
  planned: number;
  done: number;
  /** floor(done / planned * 100), or null when nothing was planned. */
  percent: number | null;
  /** Training days (something planned, not excused) and how many were fully done. */
  sessions: number;
  sessionsComplete: number;
}

export interface RecapMuscle {
  slug: string;
  name: string;
  planned: number;
  done: number;
  percent: number;
  /** The same muscle in the period before, or null if it wasn't planned then. */
  prevPercent: number | null;
}

export interface RecapWeekday {
  /** 0 = Monday ... 6 = Sunday. */
  weekday: number;
  sessions: number;
  complete: number;
}

export interface RecapPr {
  exercise: string;
  muscle: string;
  weight: number;
  unit: 'kg' | 'lb';
  reps: number;
  achievedOn: IsoDate;
}

export interface Recap {
  period: RecapPeriod;
  current: RecapTotals;
  previous: RecapTotals;
  trend: RecapTrend;
  /** current.percent - previous.percent, or null on a first recap. */
  deltaPoints: number | null;
  /** Up to 3 muscles that improved the most (at least 20 points). */
  gains: RecapMuscle[];
  /** Up to 3 muscles that dropped (at least 20 points) or were missed entirely. */
  slips: RecapMuscle[];
  /** Per weekday that had training, in weekday order. */
  weekdays: RecapWeekday[];
  prs: RecapPr[];
  catchUp: { scheduled: number; done: number };
}

/** Points either way that still count as "steady". */
export const RECAP_STEADY_POINTS = 5;
const MUSCLE_CHANGE_POINTS = 20;
/** How many days into a week or month its recap stays on Today (unless closed). */
export const RECAP_SHOW_DAYS = 3;

const firstOfMonth = (d: IsoDate): IsoDate => `${d.slice(0, 7)}-01`;
const prevMonthStart = (first: IsoDate): IsoDate => firstOfMonth(addDays(first, -1));

/** The period the recap covers (the last complete week or month) and the one before it. */
export function recapRange(
  period: RecapPeriod,
  today: IsoDate,
): { current: { from: IsoDate; to: IsoDate }; previous: { from: IsoDate; to: IsoDate } } {
  if (period === 'week') {
    const from = addDays(startOfWeek(today), -7);
    return {
      current: { from, to: addDays(from, 6) },
      previous: { from: addDays(from, -7), to: addDays(from, -1) },
    };
  }
  const thisMonth = firstOfMonth(today);
  const from = prevMonthStart(thisMonth);
  const prevFrom = prevMonthStart(from);
  return {
    current: { from, to: addDays(thisMonth, -1) },
    previous: { from: prevFrom, to: addDays(from, -1) },
  };
}

/**
 * Which recaps Today may show, most important first: the month's in its first days, then the
 * week's in its first days. The caller drops any the person has already closed.
 */
export function recapsDue(today: IsoDate): RecapPeriod[] {
  const due: RecapPeriod[] = [];
  if (Number(today.slice(8, 10)) <= RECAP_SHOW_DAYS) due.push('month');
  if (weekdayIndex(today) < RECAP_SHOW_DAYS) due.push('week');
  return due;
}

const percentOf = (done: number, planned: number): number | null =>
  planned > 0 ? Math.floor((done / planned) * 100 + 1e-9) : null;

interface Tally {
  totals: RecapTotals;
  muscles: Map<string, { planned: number; done: number }>;
  weekdays: Map<number, RecapWeekday>;
  catchUp: { scheduled: number; done: number };
}

function tally(
  from: IsoDate,
  to: IsoDate,
  versions: PlanVersionInput[],
  extras: PlanExtras | undefined,
  logs: Map<IsoDate, DayLogInput>,
): Tally {
  const t: Tally = {
    totals: { from, to, planned: 0, done: 0, percent: null, sessions: 0, sessionsComplete: 0 },
    muscles: new Map(),
    weekdays: new Map(),
    catchUp: { scheduled: 0, done: 0 },
  };
  for (const date of eachDate(from, to)) {
    const log = logs.get(date);
    if (log?.excused) continue;
    const planned = plannedOn(versions, extras, date);
    if (planned.length === 0) continue;
    const logged = new Set(log?.muscles ?? []);
    let done = 0;
    for (const m of planned) {
      const entry = t.muscles.get(m) ?? { planned: 0, done: 0 };
      entry.planned += 1;
      if (logged.has(m)) {
        entry.done += 1;
        done += 1;
      }
      t.muscles.set(m, entry);
    }
    for (const m of extras?.[date] ?? []) {
      t.catchUp.scheduled += 1;
      if (logged.has(m)) t.catchUp.done += 1;
    }
    const complete = done === planned.length;
    t.totals.planned += planned.length;
    t.totals.done += done;
    t.totals.sessions += 1;
    if (complete) t.totals.sessionsComplete += 1;
    const wd = weekdayIndex(date);
    const day = t.weekdays.get(wd) ?? { weekday: wd, sessions: 0, complete: 0 };
    day.sessions += 1;
    if (complete) day.complete += 1;
    t.weekdays.set(wd, day);
  }
  t.totals.percent = percentOf(t.totals.done, t.totals.planned);
  return t;
}

export interface RecapInput {
  period: RecapPeriod;
  today: IsoDate;
  muscles: MuscleRef[];
  planVersions: PlanVersionInput[];
  /** Logs covering both periods. */
  logs: DayLogInput[];
  extras?: PlanExtras;
  /** Personal records; only those set in the reviewed period are kept. */
  prs?: RecapPr[];
}

/** The recap, or null when nothing was planned in the period (nothing to say). */
export function buildRecap(input: RecapInput): Recap | null {
  const { current: cur, previous: prev } = recapRange(input.period, input.today);
  const logs = new Map(input.logs.map((l) => [l.date, l]));
  const now = tally(cur.from, cur.to, input.planVersions, input.extras, logs);
  if (now.totals.planned === 0) return null;
  const before = tally(prev.from, prev.to, input.planVersions, input.extras, logs);

  const names = new Map(input.muscles.map((m) => [m.slug, m.name]));
  const rows: RecapMuscle[] = [...now.muscles].map(([slug, c]) => {
    const p = before.muscles.get(slug);
    return {
      slug,
      name: names.get(slug) ?? slug,
      planned: c.planned,
      done: c.done,
      percent: percentOf(c.done, c.planned) ?? 0,
      prevPercent: p ? percentOf(p.done, p.planned) : null,
    };
  });
  const change = (m: RecapMuscle) => (m.prevPercent === null ? 0 : m.percent - m.prevPercent);

  const gains = rows
    .filter((m) => m.prevPercent !== null && change(m) >= MUSCLE_CHANGE_POINTS)
    .sort((a, b) => change(b) - change(a) || a.name.localeCompare(b.name))
    .slice(0, 3);
  const slips = rows
    .filter((m) => m.done === 0 || (m.prevPercent !== null && change(m) <= -MUSCLE_CHANGE_POINTS))
    .sort((a, b) => a.percent - b.percent || change(a) - change(b) || a.name.localeCompare(b.name))
    .slice(0, 3);

  const pNow = now.totals.percent ?? 0;
  const pBefore = before.totals.percent;
  const deltaPoints = pBefore === null ? null : pNow - pBefore;
  const trend: RecapTrend =
    deltaPoints === null
      ? 'first'
      : deltaPoints >= RECAP_STEADY_POINTS
        ? 'up'
        : deltaPoints <= -RECAP_STEADY_POINTS
          ? 'down'
          : 'steady';

  return {
    period: input.period,
    current: now.totals,
    previous: before.totals,
    trend,
    deltaPoints,
    gains,
    slips,
    weekdays: [...now.weekdays.values()].sort((a, b) => a.weekday - b.weekday),
    prs: (input.prs ?? [])
      .filter((p) => p.achievedOn >= cur.from && p.achievedOn <= cur.to)
      .sort((a, b) => (a.achievedOn < b.achievedOn ? -1 : 1)),
    catchUp: now.catchUp,
  };
}

// ---------- API ----------

export const RecapQuerySchema = z.object({ period: z.enum(['week', 'month']) });

const TotalsSchema = z.object({
  from: IsoDateSchema,
  to: IsoDateSchema,
  planned: z.number().int(),
  done: z.number().int(),
  percent: z.number().int().nullable(),
  sessions: z.number().int(),
  sessionsComplete: z.number().int(),
});
const MuscleRowSchema = z.object({
  slug: z.string(),
  name: z.string(),
  planned: z.number().int(),
  done: z.number().int(),
  percent: z.number().int(),
  prevPercent: z.number().int().nullable(),
});

export const RecapSchema = z.object({
  period: z.enum(['week', 'month']),
  current: TotalsSchema,
  previous: TotalsSchema,
  trend: z.enum(['up', 'down', 'steady', 'first']),
  deltaPoints: z.number().int().nullable(),
  gains: z.array(MuscleRowSchema),
  slips: z.array(MuscleRowSchema),
  weekdays: z.array(
    z.object({ weekday: z.number().int(), sessions: z.number().int(), complete: z.number().int() }),
  ),
  prs: z.array(
    z.object({
      exercise: z.string(),
      muscle: z.string(),
      weight: z.number(),
      unit: z.enum(['kg', 'lb']),
      reps: z.number().int(),
      achievedOn: IsoDateSchema,
    }),
  ),
  catchUp: z.object({ scheduled: z.number().int(), done: z.number().int() }),
});
export const RecapResponseSchema = z.object({ recap: RecapSchema.nullable() });
export type RecapResponse = z.infer<typeof RecapResponseSchema>;
