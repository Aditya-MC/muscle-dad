/**
 * Catch-up planner: when planned muscles were missed this week, suggest where to fit them in
 * the days left, without breaking recovery or overloading a day, adapted to the person's own
 * training history (which days they show up, how much they finish, what they keep missing,
 * imbalances, stalled strength).
 *
 * Pure and deterministic: same input, same output. Every suggestion carries its reasons.
 */
import {
  addDays,
  diffDays,
  eachDate,
  startOfWeek,
  weekdayIndex,
  WEEKDAY_NAMES,
  type IsoDate,
} from './dates.js';
import { toKg, type Pr } from './prs.js';
import { exerciseKey } from './routines.js';
import {
  plannedFor,
  plannedOn,
  type DayLogInput,
  type MuscleRef,
  type PlanExtras,
  type PlanVersionInput,
} from './stats.js';

/* ------------------------------------------------------------------------------------------ */
/* Muscle knowledge                                                                            */
/* ------------------------------------------------------------------------------------------ */

export type MuscleGroup = 'push' | 'pull' | 'legs' | 'core';

export interface MuscleInfo {
  group: MuscleGroup;
  size: 'large' | 'small';
  /** Minimum whole days between two sessions of this muscle (2 = e.g. Monday then Wednesday). */
  minRestDays: number;
  /** Days of rest that leave it fully fresh. */
  idealRestDays: number;
  /** Opposing muscle: pairing them in one session works well. */
  antagonist?: string;
}

export const MUSCLE_INFO: Record<string, MuscleInfo> = {
  chest: { group: 'push', size: 'large', minRestDays: 2, idealRestDays: 3, antagonist: 'back' },
  back: { group: 'pull', size: 'large', minRestDays: 2, idealRestDays: 3, antagonist: 'chest' },
  shoulders: { group: 'push', size: 'small', minRestDays: 2, idealRestDays: 2 },
  biceps: { group: 'pull', size: 'small', minRestDays: 2, idealRestDays: 2, antagonist: 'triceps' },
  triceps: { group: 'push', size: 'small', minRestDays: 2, idealRestDays: 2, antagonist: 'biceps' },
  quads: {
    group: 'legs',
    size: 'large',
    minRestDays: 2,
    idealRestDays: 3,
    antagonist: 'hamstrings',
  },
  hamstrings: {
    group: 'legs',
    size: 'large',
    minRestDays: 2,
    idealRestDays: 3,
    antagonist: 'quads',
  },
  glutes: { group: 'legs', size: 'large', minRestDays: 2, idealRestDays: 3 },
  calves: { group: 'legs', size: 'small', minRestDays: 1, idealRestDays: 2 },
  core: { group: 'core', size: 'small', minRestDays: 1, idealRestDays: 2 },
};

const DEFAULT_INFO: MuscleInfo = { group: 'core', size: 'small', minRestDays: 1, idealRestDays: 2 };
export const muscleInfo = (slug: string): MuscleInfo => MUSCLE_INFO[slug] ?? DEFAULT_INFO;

/**
 * Indirect load: training the key muscle also works these (0..1). Bench press hits triceps and
 * front delts; rows hit biceps; hinges hit glutes and hamstrings.
 */
export const SECONDARY_LOAD: Record<string, Record<string, number>> = {
  chest: { triceps: 0.5, shoulders: 0.5 },
  back: { biceps: 0.5, shoulders: 0.2, core: 0.2 },
  shoulders: { triceps: 0.3, chest: 0.2 },
  quads: { glutes: 0.5, core: 0.2, hamstrings: 0.1 },
  hamstrings: { glutes: 0.5, back: 0.3 },
  glutes: { hamstrings: 0.4, quads: 0.2 },
};
const load = (trained: string, on: string): number => SECONDARY_LOAD[trained]?.[on] ?? 0;

/** Antagonist pairs used for imbalance detection. */
const BALANCE_PAIRS: Array<[string, string]> = [
  ['chest', 'back'],
  ['biceps', 'triceps'],
  ['quads', 'hamstrings'],
];

/* ------------------------------------------------------------------------------------------ */
/* Personal training profile                                                                   */
/* ------------------------------------------------------------------------------------------ */

export interface TrainingProfile {
  lookbackDays: number;
  /** Muscles the person reliably completes in one session (personal day capacity). */
  capacity: number;
  /** Per weekday (0 = Monday): share of planned days they actually trained. Smoothed. */
  weekdayReliability: number[];
  /** Per muscle: planned-vs-done over the lookback (null = never planned). */
  hitRate: Record<string, number | null>;
  /** Per muscle: 0..1 how much less it was trained than its opposite in the last 28 days. */
  imbalance: Record<string, number>;
  /** Muscles with PRs but no new best in the last 6 weeks. */
  stalled: string[];
  /** Muscles they keep missing or whose strength stalled. */
  weakSpots: string[];
  /** Muscles they hit consistently. */
  strengths: string[];
  /** Weekdays (0 = Monday) with reliability >= 0.75 and enough data. */
  reliableDays: number[];
}

export interface ProfileInput {
  today: IsoDate;
  planVersions: PlanVersionInput[];
  extras?: PlanExtras;
  logs: DayLogInput[];
  prs?: readonly Pr[];
  muscles: MuscleRef[];
  lookbackDays?: number;
}

const STALL_DAYS = 42;

/** The last date each muscle set a new best (heaviest set per exercise, compared in kg). */
function lastImprovement(prs: readonly Pr[]): Map<string, IsoDate> {
  const best = new Map<string, { kg: number; reps: number }>();
  const last = new Map<string, IsoDate>();
  const sorted = [...prs].sort((a, b) =>
    a.achievedOn === b.achievedOn
      ? a.createdAt.localeCompare(b.createdAt)
      : a.achievedOn.localeCompare(b.achievedOn),
  );
  for (const p of sorted) {
    const key = `${p.muscle}:${exerciseKey(p.exercise)}`;
    const kg = toKg(p.weight, p.unit);
    const prev = best.get(key);
    if (!prev || kg > prev.kg + 1e-9 || (Math.abs(kg - prev.kg) < 1e-9 && p.reps > prev.reps)) {
      best.set(key, { kg, reps: p.reps });
      const m = last.get(p.muscle);
      if (!m || p.achievedOn > m) last.set(p.muscle, p.achievedOn);
    }
  }
  return last;
}

export function buildTrainingProfile(input: ProfileInput): TrainingProfile {
  const { today, planVersions, extras, logs, prs = [], muscles } = input;
  const lookbackDays = input.lookbackDays ?? 56;
  const logMap = new Map(logs.map((l) => [l.date, l]));
  const from = addDays(today, -lookbackDays);
  const yesterday = addDays(today, -1);

  const shown = Array(7).fill(0) as number[];
  const total = Array(7).fill(0) as number[];
  const finished: number[] = [];
  const planned = new Map<string, number>();
  const done = new Map<string, number>();

  for (const date of eachDate(from, yesterday)) {
    const log = logMap.get(date);
    if (log?.excused) continue;
    const plan = plannedOn(planVersions, extras, date);
    const logged = new Set(log?.muscles ?? []);
    if (logged.size > 0) finished.push(logged.size);
    if (plan.length === 0) continue;
    const wd = weekdayIndex(date);
    total[wd] = (total[wd] ?? 0) + 1;
    if (plan.some((m) => logged.has(m))) shown[wd] = (shown[wd] ?? 0) + 1;
    for (const m of plan) {
      planned.set(m, (planned.get(m) ?? 0) + 1);
      if (logged.has(m)) done.set(m, (done.get(m) ?? 0) + 1);
    }
  }

  // Laplace-smoothed: no data -> 0.5 (neutral), a couple of data points can't swing it to 0/1.
  const weekdayReliability = total.map((t, i) => ((shown[i] ?? 0) + 1) / (t + 2));

  const maxPlanned = Math.max(
    0,
    ...(planVersions.length ? plannedDays(planVersions, today).map((d) => d.length) : [0]),
  );
  let capacity: number;
  if (finished.length >= 4) {
    const sorted = [...finished].sort((a, b) => a - b);
    capacity = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))] ?? 3;
    capacity = Math.min(5, Math.max(2, capacity));
  } else {
    capacity = Math.min(4, Math.max(2, maxPlanned || 3));
  }

  const hitRate: Record<string, number | null> = {};
  for (const m of muscles) {
    const p = planned.get(m.slug) ?? 0;
    hitRate[m.slug] = p > 0 ? (done.get(m.slug) ?? 0) / p : null;
  }

  const recent = new Map<string, number>();
  for (const date of eachDate(addDays(today, -28), yesterday)) {
    const log = logMap.get(date);
    if (!log || log.excused) continue;
    for (const m of log.muscles) recent.set(m, (recent.get(m) ?? 0) + 1);
  }
  const imbalance: Record<string, number> = {};
  for (const [a, b] of BALANCE_PAIRS) {
    const ca = recent.get(a) ?? 0;
    const cb = recent.get(b) ?? 0;
    if (ca + cb < 2) continue;
    if (ca < cb) imbalance[a] = Math.min(1, (cb - ca) / cb);
    if (cb < ca) imbalance[b] = Math.min(1, (ca - cb) / ca);
  }

  const improved = lastImprovement(prs);
  const stalled = [...improved.entries()]
    .filter(([, date]) => diffDays(today, date) > STALL_DAYS)
    .map(([m]) => m)
    .sort();

  const currentSlugs = new Set(plannedDays(planVersions, today).flat());
  const weakSpots = muscles
    .map((m) => m.slug)
    .filter(
      (s) =>
        currentSlugs.has(s) &&
        (((planned.get(s) ?? 0) >= 2 && (hitRate[s] ?? 1) < 0.6) ||
          stalled.includes(s) ||
          (imbalance[s] ?? 0) >= 0.5),
    );
  const strengths = muscles
    .map((m) => m.slug)
    .filter(
      (s) => (planned.get(s) ?? 0) >= 3 && (hitRate[s] ?? 0) >= 0.85 && !weakSpots.includes(s),
    );
  const reliableDays = weekdayReliability
    .map((r, i) => ({ r, i }))
    .filter(({ r, i }) => (total[i] ?? 0) >= 3 && r >= 0.75)
    .map(({ i }) => i);

  return {
    lookbackDays,
    capacity,
    weekdayReliability,
    hitRate,
    imbalance,
    stalled,
    weakSpots,
    strengths,
    reliableDays,
  };
}

/** The current plan's seven days. */
function plannedDays(versions: PlanVersionInput[], today: IsoDate): string[][] {
  const monday = startOfWeek(today);
  return [0, 1, 2, 3, 4, 5, 6].map((i) => plannedFor(versions, addDays(monday, i)));
}

/* ------------------------------------------------------------------------------------------ */
/* Catch-up planning                                                                           */
/* ------------------------------------------------------------------------------------------ */

export interface CatchUpInput extends ProfileInput {
  /** Allow suggestions on rest days (default false). */
  allowRestDays?: boolean;
  /** Muscles the person dismissed for this window. */
  dismissed?: readonly string[];
  /** Most muscles to try to place (the rest are reported as not placed). */
  maxMuscles?: number;
  /**
   * The person said it's okay to push it: allow one muscle over their usual session size, a
   * third large muscle in a day, and one day less recovery (never under a day). Every
   * placement that relies on this says how in `stretch`.
   */
  stretch?: boolean;
}

export interface MissedMuscle {
  slug: string;
  name: string;
  missedOn: IsoDate[];
  priority: number;
  reasons: string[];
}

export interface CatchUpSuggestion {
  date: IsoDate;
  slug: string;
  name: string;
  /** Names of the muscles already planned that day. */
  joins: string[];
  restDay: boolean;
  score: number;
  reasons: string[];
  /** How this placement goes past the usual limits (only in stretch mode; empty otherwise). */
  stretch: string[];
}

export interface CatchUpResult {
  today: IsoDate;
  /** Misses are looked for from `missedFrom` to yesterday. */
  missedFrom: IsoDate;
  /** Suggestions are placed between today and `until`. */
  until: IsoDate;
  missed: MissedMuscle[];
  suggestions: CatchUpSuggestion[];
  /** Missed muscles that don't need a catch-up (they're planned again very soon). */
  notNeeded: Array<{ slug: string; name: string; reason: string }>;
  /** Missed muscles that already have an accepted catch-up in the window. */
  scheduled: Array<{ slug: string; name: string; date: IsoDate }>;
  /** Missed muscles with no safe slot. */
  unplaced: Array<{ slug: string; name: string; reason: string }>;
  /** True when this plan was made in stretch mode. */
  stretched: boolean;
  /** Not stretched, something couldn't be placed, and pushing it could help. */
  canStretch: boolean;
  profile: TrainingProfile;
}

const pct = (r: number) => `${Math.round(r * 100)}%`;
const dayName = (d: IsoDate) => WEEKDAY_NAMES[weekdayIndex(d)] ?? d;

/** Window: misses this week; slots for the rest of the week (or the next 7 days late in the week). */
export function catchUpWindow(today: IsoDate): { missedFrom: IsoDate; until: IsoDate } {
  const monday = startOfWeek(today);
  const sunday = addDays(monday, 6);
  const daysLeft = diffDays(sunday, today) + 1; // including today
  return { missedFrom: monday, until: daysLeft >= 2 ? sunday : addDays(today, 6) };
}

interface DaySlot {
  date: IsoDate;
  index: number;
  /** Plan + existing extras for the day. */
  base: string[];
  restDay: boolean;
  reliability: number;
}

export function planCatchUp(input: CatchUpInput): CatchUpResult {
  const { today, planVersions, extras, logs, muscles } = input;
  const names = new Map(muscles.map((m) => [m.slug, m.name]));
  const nameOf = (s: string) => names.get(s) ?? s;
  const profile = buildTrainingProfile(input);
  const { missedFrom, until } = catchUpWindow(today);
  const logMap = new Map(logs.map((l) => [l.date, l]));
  const dismissed = new Set(input.dismissed ?? []);

  /* 1. Misses this week (past days only; today is pending, never missed). */
  const missedOn = new Map<string, IsoDate[]>();
  for (const date of eachDate(missedFrom, addDays(today, -1))) {
    const log = logMap.get(date);
    if (log?.excused) continue;
    const logged = new Set(log?.muscles ?? []);
    for (const m of plannedOn(planVersions, extras, date)) {
      if (!logged.has(m)) missedOn.set(m, [...(missedOn.get(m) ?? []), date]);
    }
  }
  // Already made up: trained after the (last) miss, up to today.
  const lastTrained = new Map<string, IsoDate>();
  for (const l of logs) {
    if (l.excused || l.date > today) continue;
    for (const m of l.muscles)
      if (!lastTrained.has(m) || l.date > (lastTrained.get(m) as string))
        lastTrained.set(m, l.date);
  }
  for (const [m, dates] of [...missedOn]) {
    const last = lastTrained.get(m);
    if ((last && last > (dates.at(-1) as string)) || dismissed.has(m)) missedOn.delete(m);
  }

  /* 2. Schedule of planned sessions (plan + extras) from yesterday-ish to a few days past the window. */
  const horizonEnd = addDays(until, 3);
  const plannedDates = new Map<string, IsoDate[]>();
  for (const date of eachDate(today, horizonEnd)) {
    for (const m of plannedOn(planVersions, extras, date))
      plannedDates.set(m, [...(plannedDates.get(m) ?? []), date]);
  }

  const result: CatchUpResult = {
    today,
    missedFrom,
    until,
    missed: [],
    suggestions: [],
    notNeeded: [],
    scheduled: [],
    unplaced: [],
    stretched: Boolean(input.stretch),
    canStretch: false,
    profile,
  };

  /* 3. Priority (adapts to the person) and filtering. */
  const current = plannedDays(planVersions, today);
  const perWeek = new Map<string, number>();
  for (const d of current) for (const m of d) perWeek.set(m, (perWeek.get(m) ?? 0) + 1);

  const candidates: MissedMuscle[] = [];
  for (const [slug, dates] of missedOn) {
    const extraDates = Object.entries(extras ?? {})
      .filter(([d, list]) => d >= today && d <= until && list.includes(slug))
      .map(([d]) => d)
      .sort();
    if (extraDates[0]) {
      result.scheduled.push({ slug, name: nameOf(slug), date: extraDates[0] });
      continue;
    }
    const next = plannedDates.get(slug)?.find((d) => d >= today);
    if (next && diffDays(next, today) <= 2) {
      result.notNeeded.push({
        slug,
        name: nameOf(slug),
        reason:
          next === today ? 'Already on today’s plan.' : `Already planned for ${dayName(next)}.`,
      });
      continue;
    }

    const reasons = [`Missed on ${dates.map(dayName).join(' and ')}.`];
    let priority = 1;
    if ((perWeek.get(slug) ?? 0) === 1) {
      priority += 1.5;
      reasons.push('Only planned once a week, so missing it means a full week without it.');
    }
    const last = lastTrained.get(slug);
    const gap = last ? diffDays(today, last) : 21;
    priority += Math.min(gap, 21) / 7;
    if (gap >= 7)
      reasons.push(last ? `Last trained ${gap} days ago.` : 'Not trained in the last few weeks.');
    const hr = profile.hitRate[slug];
    if (hr !== null && hr !== undefined && hr < 0.8) {
      priority += (1 - hr) * 2;
      reasons.push(
        `One of your weak spots: you hit it ${pct(hr)} of the time over ${profile.lookbackDays / 7} weeks.`,
      );
    }
    const imb = profile.imbalance[slug] ?? 0;
    if (imb > 0.2) {
      priority += imb;
      const info = muscleInfo(slug);
      const other = info.antagonist ? nameOf(info.antagonist) : 'its opposite';
      reasons.push(`Trained less than ${other} lately; this evens things out.`);
    }
    if (profile.stalled.includes(slug)) {
      priority += 0.5;
      reasons.push('No new PR in 6 weeks; an extra session can help it move again.');
    }
    if (muscleInfo(slug).size === 'large') priority += 0.3;
    candidates.push({
      slug,
      name: nameOf(slug),
      missedOn: dates,
      priority: round2(priority),
      reasons,
    });
  }
  candidates.sort((a, b) => b.priority - a.priority || a.slug.localeCompare(b.slug));
  result.missed = candidates;

  /* 4. Day slots. */
  const slots: DaySlot[] = [];
  const todayLog = logMap.get(today);
  for (const date of eachDate(today, until)) {
    if (date === today && todayLog?.excused) continue;
    const planOnly = plannedFor(planVersions, date);
    const base = plannedOn(planVersions, extras, date);
    const restDay = planOnly.length === 0;
    if (restDay && base.length === 0 && !input.allowRestDays) continue;
    slots.push({
      date,
      index: slots.length,
      base,
      restDay,
      reliability: profile.weekdayReliability[weekdayIndex(date)] ?? 0.5,
    });
  }

  const toPlace = candidates.slice(0, input.maxMuscles ?? 6);
  for (const c of candidates.slice(input.maxMuscles ?? 6)) {
    result.unplaced.push({
      slug: c.slug,
      name: c.name,
      reason: 'Too many misses to fit in one week; start with the top ones.',
    });
  }

  /* 5. Search every assignment (muscle -> slot or skip) and keep the best. */
  // Stretch mode loosens each limit by one step; `stretchNotes` says which ones a placement uses.
  const extra = input.stretch ? 1 : 0;
  const dayOf = (slot: DaySlot, placed: Map<string, DaySlot>) => [
    ...slot.base,
    ...[...placed].filter(([, s]) => s.date === slot.date).map(([pm]) => pm),
  ];
  const doneOn = (m: string): IsoDate[] =>
    logs.filter((l) => !l.excused && l.date <= today && l.muscles.includes(m)).map((l) => l.date);

  function feasible(
    m: string,
    slot: DaySlot,
    placed: Map<string, DaySlot>,
  ): { ok: boolean; why?: string; gap: number } {
    const info = muscleInfo(m);
    const day = [
      ...slot.base,
      ...[...placed].filter(([, s]) => s.date === slot.date).map(([pm]) => pm),
    ];
    if (day.includes(m)) return { ok: false, why: 'already that day', gap: 0 };
    // Never push a day past what this person actually finishes in a session.
    if (day.length + 1 > profile.capacity + extra) return { ok: false, why: 'full', gap: 0 };
    if (
      info.size === 'large' &&
      day.filter((d) => muscleInfo(d).size === 'large').length >= 2 + extra
    ) {
      return { ok: false, why: 'full', gap: 0 };
    }
    const minRest = Math.max(1, info.minRestDays - extra);
    // Recovery against past sessions and every scheduled future session of the same muscle.
    const sessions = [...doneOn(m), ...(plannedDates.get(m) ?? [])];
    let gap = Number.POSITIVE_INFINITY;
    for (const s of sessions) {
      const g = Math.abs(diffDays(slot.date, s));
      if (s === slot.date) continue;
      gap = Math.min(gap, g);
      if (g < minRest) return { ok: false, why: 'recovery', gap: g };
    }
    return { ok: true, gap };
  }

  /** Plain-English notes on which usual limits a placement goes past (stretch mode only). */
  function stretchNotes(m: string, slot: DaySlot, placed: Map<string, DaySlot>, gap: number) {
    if (!input.stretch) return [];
    const info = muscleInfo(m);
    const day = dayOf(slot, placed);
    const when = slot.date === today ? 'today' : dayName(slot.date);
    const notes: string[] = [];
    if (day.length + 1 > profile.capacity) {
      notes.push(
        `Makes ${when} ${day.length + 1} muscles; you usually finish ${profile.capacity}.`,
      );
    }
    if (info.size === 'large' && day.filter((d) => muscleInfo(d).size === 'large').length >= 2) {
      notes.push(`A third big muscle ${slot.date === today ? 'today' : `on ${when}`}.`);
    }
    if (Number.isFinite(gap) && gap < info.minRestDays) {
      notes.push(
        `Only ${gap} day${gap === 1 ? '' : 's'} of rest before it; it usually gets ${info.minRestDays}.`,
      );
    }
    return notes;
  }

  function placementScore(
    m: string,
    slot: DaySlot,
    placed: Map<string, DaySlot>,
    gap: number,
  ): { score: number; reasons: string[] } {
    const info = muscleInfo(m);
    const reasons: string[] = [];
    const day = [
      ...slot.base,
      ...[...placed].filter(([, s]) => s.date === slot.date).map(([pm]) => pm),
    ];
    let score = 0;

    const same = day.filter(
      (d) => d !== m && muscleInfo(d).group === info.group && info.group !== 'core',
    );
    const opposite = info.antagonist && day.includes(info.antagonist) ? info.antagonist : undefined;
    const synergist = day.find((d) => load(d, m) >= 0.4);
    if (synergist) {
      score += 0.8;
      reasons.push(
        `Pairs with ${nameOf(synergist)}: it already works ${nameOf(m)}, so they recover together.`,
      );
    } else if (same.length) {
      score += Math.min(1.6, same.length * 0.8);
      reasons.push(`Fits your ${info.group} day with ${same.map(nameOf).join(' and ')}.`);
    }
    if (opposite) {
      score += 0.6;
      reasons.push(`Pairs with its opposite, ${nameOf(opposite)}.`);
    }
    if (info.group === 'core') score += 0.2;
    else if (day.length > 0 && !same.length && !opposite && !synergist) {
      const mixesLegs = (info.group === 'legs') !== day.some((d) => muscleInfo(d).group === 'legs');
      score -= mixesLegs ? 0.6 : 0.4;
    }

    // Don't pre-fatigue tomorrow's session (e.g. triceps the day before chest).
    const tomorrow = plannedOn(planVersions, extras, addDays(slot.date, 1));
    const hurt = tomorrow.find((p) => load(p, m) >= 0.4);
    if (hurt) {
      score -= 1.5;
      reasons.push(`Heads-up: the day before ${nameOf(hurt)}, which also works ${nameOf(m)}.`);
    }
    // Indirectly worked yesterday (e.g. triceps the day after chest).
    const yesterday = plannedOn(planVersions, extras, addDays(slot.date, -1)).concat(
      logMap.get(addDays(slot.date, -1))?.muscles ?? [],
    );
    if (yesterday.some((p) => load(p, m) >= 0.4)) score -= 0.5;

    if (gap >= info.idealRestDays) {
      score += 0.3;
      reasons.push(
        Number.isFinite(gap)
          ? `Fully recovered: ${gap} days clear of its nearest session.`
          : 'Fully recovered.',
      );
    }

    // Adapt to the person: favour days they reliably show up.
    score += (slot.reliability - 0.5) * 1.5;
    if (slot.reliability >= 0.75) {
      reasons.push(`You usually train on ${dayName(slot.date)}s (${pct(slot.reliability)}).`);
    } else if (slot.reliability <= 0.35) {
      reasons.push(`You often skip ${dayName(slot.date)}s, so this one is a stretch.`);
    }
    if (slot.restDay && slot.base.length === 0) {
      score -= 1;
      reasons.push('Uses a rest day (allowed in your settings).');
    }
    score -= 0.25 * Math.max(0, day.length + 1 - slot.base.length - 1);
    score += 0.05 * (slots.length - slot.index); // sooner is slightly better
    // Prefer the gentlest stretch: each limit passed costs, so safe slots still win.
    score -= 0.9 * stretchNotes(m, slot, placed, gap).length;
    return { score, reasons };
  }

  let best: { total: number; placed: Map<string, DaySlot> } = { total: 0, placed: new Map() };
  const why = new Map<string, Set<string>>();
  const optimistic = toPlace.map((c) => c.priority * 2 + 3);

  function search(i: number, placed: Map<string, DaySlot>, total: number): void {
    if (i === toPlace.length) {
      if (total > best.total + 1e-9) best = { total, placed: new Map(placed) };
      return;
    }
    const bound = total + optimistic.slice(i).reduce((a, b) => a + b, 0);
    if (bound <= best.total + 1e-9) return;
    const c = toPlace[i] as MissedMuscle;
    for (const slot of slots) {
      const f = feasible(c.slug, slot, placed);
      if (!f.ok) {
        why.set(c.slug, (why.get(c.slug) ?? new Set()).add(f.why ?? ''));
        continue;
      }
      const { score } = placementScore(c.slug, slot, placed, f.gap);
      const value = c.priority * 2 + score;
      if (value <= 0) continue;
      placed.set(c.slug, slot);
      search(i + 1, placed, total + value);
      placed.delete(c.slug);
    }
    search(i + 1, placed, total); // skip this muscle
  }
  search(0, new Map(), 0);

  /* 6. Explain the result. */
  for (const c of toPlace) {
    const slot = best.placed.get(c.slug);
    if (!slot) {
      const causes = why.get(c.slug) ?? new Set();
      const reason =
        slots.length === 0
          ? input.allowRestDays
            ? 'No days left this week.'
            : 'No training days left this week. Allow rest days in Settings to use them.'
          : causes.has('recovery') && !causes.has('full')
            ? 'Every day left is too close to another session of it; it would cut its recovery short.'
            : causes.has('full') && !causes.has('recovery')
              ? `The days left are already full (you usually finish up to ${profile.capacity} muscles a session).`
              : 'No day left this week works without cutting recovery short or overloading a session.';
      result.unplaced.push({ slug: c.slug, name: c.name, reason });
      if (!input.stretch && slots.length > 0 && (causes.has('recovery') || causes.has('full'))) {
        result.canStretch = true;
      }
      continue;
    }
    const others = new Map(best.placed);
    others.delete(c.slug);
    const f = feasible(c.slug, slot, others);
    const { score, reasons } = placementScore(c.slug, slot, others, f.gap);
    // The day's own plan, by name; other catch-ups on the same day are listed beside it.
    const joins = slot.base.map(nameOf);
    result.suggestions.push({
      date: slot.date,
      slug: c.slug,
      name: c.name,
      joins,
      restDay: slot.restDay && slot.base.length === 0,
      score: round2(score),
      reasons,
      stretch: stretchNotes(c.slug, slot, others, f.gap),
    });
  }
  result.suggestions.sort((a, b) => a.date.localeCompare(b.date) || a.slug.localeCompare(b.slug));
  return result;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
