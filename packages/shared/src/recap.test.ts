import { describe, expect, it } from 'vitest';
import { addDays, eachDate, weekdayIndex } from './dates.js';
import { buildRecap, recapRange, recapsDue, type RecapInput } from './recap.js';
import type { DayLogInput, WeekPlan } from './stats.js';

const MUSCLES = [
  { slug: 'chest', name: 'Chest' },
  { slug: 'back', name: 'Back' },
  { slug: 'triceps', name: 'Triceps' },
  { slug: 'quads', name: 'Quads' },
];

function week(map: Partial<Record<number, string[]>>): WeekPlan {
  return [0, 1, 2, 3, 4, 5, 6].map((d) => map[d] ?? []);
}

// Mon chest+triceps, Wed back, Fri quads.
const PLAN = week({ 0: ['chest', 'triceps'], 2: ['back'], 4: ['quads'] });
const versions = [{ effectiveFrom: '2026-01-05', days: PLAN }];

/** Logs every planned muscle from..to, except what `skip` drops. */
function logsFor(
  from: string,
  to: string,
  skip: (date: string, muscle: string) => boolean = () => false,
): DayLogInput[] {
  return eachDate(from, to)
    .map((date) => ({
      date,
      excused: false,
      muscles: (PLAN[weekdayIndex(date)] ?? []).filter((m) => !skip(date, m)),
    }))
    .filter((l) => (PLAN[weekdayIndex(l.date)] ?? []).length > 0);
}

const base = (over: Partial<RecapInput>): RecapInput => ({
  period: 'week',
  today: '2026-12-14', // Monday
  muscles: MUSCLES,
  planVersions: versions,
  logs: [],
  ...over,
});

describe('recapRange', () => {
  it('covers last Monday to Sunday, and the week before', () => {
    expect(recapRange('week', '2026-12-14')).toEqual({
      current: { from: '2026-12-07', to: '2026-12-13' },
      previous: { from: '2026-11-30', to: '2026-12-06' },
    });
    // Any day of the week reviews the same, last complete week.
    expect(recapRange('week', '2026-12-16').current.from).toBe('2026-12-07');
  });

  it('covers last calendar month, and the one before, across a year boundary', () => {
    expect(recapRange('month', '2027-01-01')).toEqual({
      current: { from: '2026-12-01', to: '2026-12-31' },
      previous: { from: '2026-11-01', to: '2026-11-30' },
    });
    expect(recapRange('month', '2026-03-02').current).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    });
  });
});

describe('recapsDue', () => {
  it('shows the week’s recap Monday to Wednesday, the month’s on its first three days', () => {
    expect(recapsDue('2026-12-14')).toEqual(['week']); // Monday
    expect(recapsDue('2026-12-16')).toEqual(['week']); // Wednesday
    expect(recapsDue('2026-12-17')).toEqual([]); // Thursday
    expect(recapsDue('2026-12-03')).toEqual(['month']); // Thursday the 3rd
    expect(recapsDue('2027-02-01')).toEqual(['month', 'week']); // Monday the 1st: month first
  });
});

describe('buildRecap', () => {
  it('says nothing when nothing was planned', () => {
    expect(buildRecap(base({ planVersions: [] }))).toBeNull();
  });

  it('reports a rise with the real numbers and what improved', () => {
    // Week before: only Monday done (2 of 4). Last week: everything (4 of 4).
    const logs = [
      ...logsFor('2026-11-30', '2026-12-06', (d) => d !== '2026-11-30'),
      ...logsFor('2026-12-07', '2026-12-13'),
    ];
    const r = buildRecap(base({ logs }));
    expect(r?.trend).toBe('up');
    expect(r?.current).toMatchObject({ planned: 4, done: 4, percent: 100, sessions: 3 });
    expect(r?.previous.percent).toBe(50);
    expect(r?.deltaPoints).toBe(50);
    expect(r?.gains.map((m) => m.slug).sort()).toEqual(['back', 'quads']);
    expect(r?.slips).toEqual([]);
  });

  it('reports a drop and lists missed muscles first', () => {
    const logs = [
      ...logsFor('2026-11-30', '2026-12-06'),
      ...logsFor('2026-12-07', '2026-12-13', (d, m) => m === 'back' || m === 'triceps'),
    ];
    const r = buildRecap(base({ logs }));
    expect(r?.trend).toBe('down');
    expect(r?.current.percent).toBe(50);
    expect(r?.current.sessionsComplete).toBe(1);
    expect(r?.slips.map((m) => m.slug)).toEqual(['back', 'triceps']);
    expect(r?.slips[0]).toMatchObject({ percent: 0, prevPercent: 100 });
    expect(r?.weekdays).toEqual([
      { weekday: 0, sessions: 1, complete: 0 },
      { weekday: 2, sessions: 1, complete: 0 },
      { weekday: 4, sessions: 1, complete: 1 },
    ]);
  });

  it('calls a small change steady, and a first period a first', () => {
    const steady = buildRecap(
      base({
        logs: [...logsFor('2026-11-30', '2026-12-06'), ...logsFor('2026-12-07', '2026-12-13')],
      }),
    );
    expect(steady?.trend).toBe('steady');
    expect(steady?.deltaPoints).toBe(0);

    const first = buildRecap(
      base({
        planVersions: [{ effectiveFrom: '2026-12-07', days: PLAN }],
        logs: logsFor('2026-12-07', '2026-12-13'),
      }),
    );
    expect(first?.trend).toBe('first');
    expect(first?.deltaPoints).toBeNull();
  });

  it('skips excused days, counts catch-ups, and keeps only the period’s PRs', () => {
    const logs = logsFor('2026-12-07', '2026-12-13', (d) => d === '2026-12-09');
    const excused = logs.map((l) => (l.date === '2026-12-09' ? { ...l, excused: true } : l));
    const r = buildRecap(
      base({
        logs: [...excused, { date: '2026-12-12', excused: false, muscles: ['back'] }],
        extras: { '2026-12-12': ['back'] },
        prs: [
          {
            exercise: 'Squat',
            muscle: 'quads',
            weight: 120,
            unit: 'kg',
            reps: 5,
            achievedOn: '2026-12-11',
          },
          {
            exercise: 'Bench',
            muscle: 'chest',
            weight: 90,
            unit: 'kg',
            reps: 5,
            achievedOn: '2026-12-01',
          },
        ],
      }),
    );
    // Mon 2 + Fri 1 + Sat catch-up 1; Wednesday excused.
    expect(r?.current).toMatchObject({ planned: 4, done: 4, sessions: 3 });
    expect(r?.catchUp).toEqual({ scheduled: 1, done: 1 });
    expect(r?.prs.map((p) => p.exercise)).toEqual(['Squat']);
  });

  it('reviews a whole month against the month before', () => {
    const logs = [
      ...logsFor('2026-10-01', '2026-10-31', (d, m) => m === 'quads'),
      ...logsFor('2026-11-01', '2026-11-30'),
    ];
    const r = buildRecap(base({ period: 'month', today: '2026-12-01', logs }));
    expect(r?.current.from).toBe('2026-11-01');
    expect(r?.current.percent).toBe(100);
    expect(r?.trend).toBe('up');
    expect(r?.gains[0]).toMatchObject({ slug: 'quads', percent: 100, prevPercent: 0 });
    expect(r?.weekdays.find((d) => d.weekday === 4)?.sessions).toBe(4);
    expect(addDays(r?.current.to ?? '', 1)).toBe('2026-12-01');
  });
});
