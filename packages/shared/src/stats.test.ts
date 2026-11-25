import { describe, expect, it } from 'vitest';
import {
  computeDayStatus,
  computeStats,
  planInEffect,
  plannedFor,
  type DayLogInput,
  type PlanVersionInput,
  type WeekPlan,
} from './stats.js';
import { VERDICT_THRESHOLDS, verdictFor } from './verdicts.js';

const MUSCLES = [
  { slug: 'chest', name: 'Chest' },
  { slug: 'back', name: 'Back' },
  { slug: 'shoulders', name: 'Shoulders' },
  { slug: 'biceps', name: 'Biceps' },
  { slug: 'triceps', name: 'Triceps' },
  { slug: 'quads', name: 'Quads' },
  { slug: 'hamstrings', name: 'Hamstrings' },
  { slug: 'glutes', name: 'Glutes' },
  { slug: 'calves', name: 'Calves' },
  { slug: 'core', name: 'Core' },
];

/** Build a week plan from a partial weekday map (0 = Mon). */
function week(map: Partial<Record<number, string[]>>): WeekPlan {
  return [0, 1, 2, 3, 4, 5, 6].map((d) => map[d] ?? []);
}

// Wednesday 2026-11-25 is "today" in most tests. Mondays: 11-23, 11-16, 11-09, 11-02, 10-26.
const TODAY = '2026-11-25';

function stat(result: ReturnType<typeof computeStats>, slug: string) {
  const s = result.muscles.find((m) => m.slug === slug);
  if (!s) throw new Error(`no stat for ${slug}`);
  return s;
}

describe('plan versioning lookup', () => {
  const versions: PlanVersionInput[] = [
    { effectiveFrom: '2026-11-20', days: week({ 0: ['back'] }) },
    { effectiveFrom: '2026-01-01', days: week({ 0: ['chest', 'triceps'] }) },
  ];

  it('uses the latest version effective on or before the date', () => {
    expect(planInEffect(versions, '2026-11-20')?.effectiveFrom).toBe('2026-11-20');
    expect(planInEffect(versions, '2026-11-19')?.effectiveFrom).toBe('2026-01-01');
    expect(planInEffect(versions, '2025-12-31')).toBeNull();
  });

  it('resolves the weekday muscles of that version', () => {
    expect(plannedFor(versions, '2026-11-16')).toEqual(['chest', 'triceps']); // Monday, old plan
    expect(plannedFor(versions, '2026-11-23')).toEqual(['back']); // Monday, new plan
    expect(plannedFor(versions, '2026-11-24')).toEqual([]); // Tuesday rest
    expect(plannedFor(versions, '2025-12-29')).toEqual([]); // before any plan
  });
});

describe('acceptance 1: partial day counts per muscle', () => {
  const versions = [{ effectiveFrom: '2026-01-01', days: week({ 0: ['chest', 'triceps'] }) }];
  const logs: DayLogInput[] = [{ date: '2026-11-23', excused: false, muscles: ['chest'] }];

  it('calendar shows 1/2 partial for the past Monday', () => {
    const status = computeDayStatus({
      date: '2026-11-23',
      today: TODAY,
      planned: plannedFor(versions, '2026-11-23'),
      log: logs[0],
    });
    expect(status).toEqual({ kind: 'partial', planned: 2, done: 1 });
  });

  it('chest counts as done and triceps as missed', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 3,
      muscles: MUSCLES,
      planVersions: versions,
      logs,
    });
    // window 3 = 11-23..11-25 includes only Monday 11-23 as a planned day
    expect(stat(r, 'chest')).toMatchObject({ planned: 1, done: 1, rate: 1 });
    expect(stat(r, 'triceps')).toMatchObject({ planned: 1, done: 0, rate: 0 });
  });
});

describe('acceptance 2: excused days are removed from every stat', () => {
  const versions = [{ effectiveFrom: '2026-01-01', days: week({ 0: ['chest'], 2: ['back'] }) }];

  it('drops the day from hit rates, weekly completion and the streak', () => {
    const base = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [],
    });
    const excused = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [{ date: '2026-11-23', excused: true, muscles: [] }],
    });
    expect(stat(excused, 'chest').planned).toBe(stat(base, 'chest').planned - 1);
    const lastWeekBase = base.weekly.at(-1);
    const lastWeekExcused = excused.weekly.at(-1);
    expect(lastWeekExcused?.planned).toBe((lastWeekBase?.planned ?? 0) - 1);
  });

  it('an excused day with logged muscles still counts nothing', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 7,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [{ date: '2026-11-23', excused: true, muscles: ['chest'] }],
    });
    expect(stat(r, 'chest')).toMatchObject({ planned: 0, done: 0 });
  });

  it('streak treats excused days as neutral', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [
        { date: '2026-11-23', excused: true, muscles: [] }, // Mon excused
        { date: '2026-11-18', excused: false, muscles: ['back'] }, // Wed done
        { date: '2026-11-16', excused: false, muscles: ['chest'] }, // Mon done
        // 2026-11-11 Wed missed -> streak stops
      ],
    });
    expect(r.streak).toBe(2);
  });

  it('status is excused on the calendar', () => {
    expect(
      computeDayStatus({
        date: '2026-11-23',
        today: TODAY,
        planned: ['chest'],
        log: { date: '2026-11-23', excused: true, muscles: [] },
      }).kind,
    ).toBe('excused');
  });
});

describe('acceptance 3: today is never missed', () => {
  const versions = [{ effectiveFrom: '2026-01-01', days: week({ 2: ['chest', 'back', 'core'] }) }];

  it('counts nothing for today when nothing is logged', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 1,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [],
    });
    for (const slug of ['chest', 'back', 'core']) {
      expect(stat(r, slug)).toMatchObject({ planned: 0, done: 0, verdict: 'no_data' });
    }
  });

  it('counts only already-ticked muscles today', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 1,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [{ date: TODAY, excused: false, muscles: ['chest'] }],
    });
    expect(stat(r, 'chest')).toMatchObject({ planned: 1, done: 1, rate: 1 });
    expect(stat(r, 'back')).toMatchObject({ planned: 0, done: 0 });
  });

  it('calendar shows today, then done once complete', () => {
    expect(computeDayStatus({ date: TODAY, today: TODAY, planned: ['chest', 'back'] }).kind).toBe(
      'today',
    );
    expect(
      computeDayStatus({
        date: TODAY,
        today: TODAY,
        planned: ['chest', 'back'],
        log: { date: TODAY, excused: false, muscles: ['chest', 'back'] },
      }),
    ).toEqual({ kind: 'done', planned: 2, done: 2 });
  });

  it('an incomplete today does not break the streak', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [
        { date: '2026-11-18', excused: false, muscles: ['chest', 'back', 'core'] },
        { date: TODAY, excused: false, muscles: ['chest'] },
      ],
    });
    expect(r.streak).toBe(1);
  });

  it('a complete today adds to the streak', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [
        { date: '2026-11-18', excused: false, muscles: ['chest', 'back', 'core'] },
        { date: TODAY, excused: false, muscles: ['chest', 'back', 'core'] },
      ],
    });
    expect(r.streak).toBe(2);
  });
});

describe('acceptance 4: plan changes never rewrite history', () => {
  it('earlier dates keep using the old plan', () => {
    const versions = [
      { effectiveFrom: TODAY, days: week({ 0: ['back'] }) }, // changed today
      { effectiveFrom: '2026-01-01', days: week({ 0: ['chest'] }) },
    ];
    const r = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [{ date: '2026-11-23', excused: false, muscles: ['chest'] }],
    });
    // Mondays in window: 10-29..11-25 -> 11-02, 11-09, 11-16, 11-23 (all before the change)
    expect(stat(r, 'chest')).toMatchObject({ planned: 4, done: 1 });
    expect(stat(r, 'back')).toMatchObject({ planned: 0, done: 0 });
  });
});

describe('acceptance 5: plan gaps and not in plan', () => {
  const versions = [
    {
      effectiveFrom: '2026-01-01',
      days: week({ 0: ['chest', 'triceps'], 2: ['back', 'biceps'], 4: ['chest', 'back'] }),
    },
  ];
  const r = computeStats({
    today: TODAY,
    windowDays: 28,
    muscles: MUSCLES,
    planVersions: versions,
    logs: [],
  });

  it('marks muscles absent from the current plan', () => {
    expect(stat(r, 'quads').verdict).toBe('not_in_plan');
    expect(r.planGaps.notPlanned).toEqual([
      'shoulders',
      'quads',
      'hamstrings',
      'glutes',
      'calves',
      'core',
    ]);
  });

  it('lists once-a-week muscles', () => {
    expect(r.planGaps.oncePerWeek).toEqual(['biceps', 'triceps']);
    expect(stat(r, 'chest').plannedPerWeek).toBe(2);
  });

  it('a historically planned muscle dropped from the current plan is not in plan', () => {
    const r2 = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: [
        { effectiveFrom: TODAY, days: week({ 0: ['back'] }) },
        { effectiveFrom: '2026-01-01', days: week({ 0: ['chest'] }) },
      ],
      logs: [],
    });
    expect(stat(r2, 'chest')).toMatchObject({ verdict: 'not_in_plan', planned: 4 });
  });
});

describe('hit rate rules', () => {
  const versions = [{ effectiveFrom: '2026-01-01', days: week({ 0: ['chest'] }) }];

  it('ignores logged-but-unplanned muscles in the hit rate', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 7,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [{ date: '2026-11-23', excused: false, muscles: ['chest', 'calves'] }],
    });
    expect(stat(r, 'calves')).toMatchObject({ planned: 0, done: 0, verdict: 'not_in_plan' });
    expect(stat(r, 'calves').daysSinceDone).toBe(2);
  });

  it('skips dates before the first plan version', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: [{ effectiveFrom: '2026-11-17', days: week({ 0: ['chest'] }) }],
      logs: [],
    });
    expect(stat(r, 'chest').planned).toBe(1); // only 11-23
  });

  it('computes the window start from today', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [],
    });
    expect(r.windowStart).toBe('2026-10-29');
    expect(r.today).toBe(TODAY);
  });

  it('reports percent rounded down so the label never contradicts the verdict', () => {
    // 4 of 5 Mondays done -> 80% on track; 3 of 4 -> 75% slipping
    const logs = ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16'].map((date) => ({
      date,
      excused: false,
      muscles: ['chest'],
    }));
    const r = computeStats({
      today: TODAY,
      windowDays: 35,
      muscles: MUSCLES,
      planVersions: versions,
      logs,
    });
    expect(stat(r, 'chest')).toMatchObject({
      planned: 5,
      done: 4,
      percent: 80,
      verdict: 'on_track',
    });
  });

  it('flags days since a muscle was last done', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [{ date: '2026-11-16', excused: false, muscles: ['chest'] }],
    });
    expect(stat(r, 'chest').daysSinceDone).toBe(9);
    expect(stat(r, 'back').daysSinceDone).toBeNull();
  });
});

describe('verdicts', () => {
  it('uses the configured thresholds', () => {
    expect(VERDICT_THRESHOLDS).toEqual({ onTrack: 0.8, slipping: 0.5 });
    expect(verdictFor({ inCurrentPlan: true, planned: 10, done: 8 })).toBe('on_track');
    expect(verdictFor({ inCurrentPlan: true, planned: 10, done: 10 })).toBe('on_track');
    expect(verdictFor({ inCurrentPlan: true, planned: 10, done: 7 })).toBe('slipping');
    expect(verdictFor({ inCurrentPlan: true, planned: 10, done: 5 })).toBe('slipping');
    expect(verdictFor({ inCurrentPlan: true, planned: 10, done: 4 })).toBe('missed');
    expect(verdictFor({ inCurrentPlan: true, planned: 0, done: 0 })).toBe('no_data');
    expect(verdictFor({ inCurrentPlan: false, planned: 10, done: 10 })).toBe('not_in_plan');
  });

  it('79.x% is slipping, not on track', () => {
    expect(verdictFor({ inCurrentPlan: true, planned: 1000, done: 799 })).toBe('slipping');
  });
});

describe('weekly completion', () => {
  it('returns the last 4 Monday-starting weeks, oldest first', () => {
    const versions = [
      { effectiveFrom: '2026-01-01', days: week({ 0: ['chest', 'back'], 2: ['core'] }) },
    ];
    const r = computeStats({
      today: TODAY,
      windowDays: 14,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [
        { date: '2026-11-16', excused: false, muscles: ['chest', 'back'] },
        { date: '2026-11-18', excused: false, muscles: [] },
        { date: '2026-11-23', excused: false, muscles: ['chest'] },
      ],
    });
    expect(r.weekly.map((w) => w.weekStart)).toEqual([
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
    ]);
    expect(r.weekly[2]).toMatchObject({ planned: 3, done: 2 });
    // current week: Mon 11-23 (1 of 2), today Wed unlogged -> pending, not counted
    expect(r.weekly[3]).toMatchObject({ weekEnd: '2026-11-29', planned: 2, done: 1, rate: 0.5 });
  });

  it('a week with nothing planned has a null rate', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: [],
      logs: [],
    });
    expect(r.weekly.every((w) => w.rate === null && w.planned === 0)).toBe(true);
    expect(r.streak).toBe(0);
  });
});

describe('streak', () => {
  const versions = [{ effectiveFrom: '2026-11-01', days: week({ 0: ['chest'], 4: ['back'] }) }];

  it('counts consecutive complete planned days ignoring rest days', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: versions,
      logs: [
        { date: '2026-11-23', excused: false, muscles: ['chest'] },
        { date: '2026-11-20', excused: false, muscles: ['back'] },
        { date: '2026-11-16', excused: false, muscles: ['chest'] },
        { date: '2026-11-13', excused: false, muscles: [] },
      ],
    });
    expect(r.streak).toBe(3);
  });

  it('a partial day breaks the streak', () => {
    const r = computeStats({
      today: TODAY,
      windowDays: 28,
      muscles: MUSCLES,
      planVersions: [{ effectiveFrom: '2026-11-01', days: week({ 0: ['chest', 'back'] }) }],
      logs: [{ date: '2026-11-23', excused: false, muscles: ['chest'] }],
    });
    expect(r.streak).toBe(0);
  });

  it('stops at the first plan version', () => {
    const logs = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'].map((date) => ({
      date,
      excused: false,
      muscles: ['chest'],
    }));
    const r = computeStats({
      today: TODAY,
      windowDays: 7,
      muscles: MUSCLES,
      planVersions: [{ effectiveFrom: '2026-11-01', days: week({ 0: ['chest'] }) }],
      logs,
    });
    expect(r.streak).toBe(4);
  });
});

describe('day status', () => {
  it('covers every calendar state', () => {
    const base = { today: TODAY };
    expect(computeDayStatus({ ...base, date: '2026-11-26', planned: ['chest'] }).kind).toBe(
      'future',
    );
    expect(computeDayStatus({ ...base, date: '2026-11-24', planned: [] }).kind).toBe('rest');
    expect(computeDayStatus({ ...base, date: '2026-11-24', planned: ['chest'] })).toEqual({
      kind: 'missed',
      planned: 1,
      done: 0,
    });
    expect(
      computeDayStatus({
        ...base,
        date: '2026-11-24',
        planned: ['chest'],
        log: { date: '2026-11-24', excused: false, muscles: ['chest', 'core'] },
      }),
    ).toEqual({ kind: 'done', planned: 1, done: 1 });
  });
});
