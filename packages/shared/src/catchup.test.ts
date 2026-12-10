import { describe, expect, it } from 'vitest';
import {
  buildTrainingProfile,
  catchUpWindow,
  muscleInfo,
  planCatchUp,
  type CatchUpInput,
} from './catchup.js';
import { addDays, diffDays, eachDate, weekdayIndex } from './dates.js';
import { computeStats, plannedOn, type DayLogInput, type PlanExtras } from './stats.js';
import type { Pr } from './prs.js';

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

const week = (map: Partial<Record<number, string[]>>) =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => map[d] ?? []);
const PLAN_FROM = '2026-09-01';

// 2026-11-30 is a Monday. Days this week: Mon 30, Tue 1, Wed 2, Thu 3, Fri 4, Sat 5, Sun 6.
const MON = '2026-11-30';

/** Perfect history: every planned muscle done on every planned day before `until`. */
function perfectHistory(
  days: string[][],
  from: string,
  until: string,
  skip: (date: string, m: string) => boolean = () => false,
): DayLogInput[] {
  const logs: DayLogInput[] = [];
  for (const date of eachDate(from, until)) {
    const muscles = (days[weekdayIndex(date)] ?? []).filter((m) => !skip(date, m));
    if (muscles.length) logs.push({ date, excused: false, muscles });
  }
  return logs;
}

function input(over: Partial<CatchUpInput> & { days: string[][]; today: string }): CatchUpInput {
  return {
    muscles: MUSCLES,
    planVersions: [{ effectiveFrom: PLAN_FROM, days: over.days }],
    logs: [],
    ...over,
  };
}

const at = (r: ReturnType<typeof planCatchUp>, slug: string) =>
  r.suggestions.find((s) => s.slug === slug);

describe('catchUpWindow', () => {
  it('uses the rest of the week, or the next 7 days late in the week', () => {
    expect(catchUpWindow('2026-12-02')).toEqual({ missedFrom: MON, until: '2026-12-06' });
    expect(catchUpWindow('2026-12-05')).toEqual({ missedFrom: MON, until: '2026-12-06' });
    expect(catchUpWindow('2026-12-06')).toEqual({ missedFrom: MON, until: '2026-12-12' });
  });
});

describe('planCatchUp: the classic case', () => {
  // Mon chest+triceps, Wed back+biceps, Fri legs. Missed all of Monday and Back on Wednesday.
  const days = week({
    0: ['chest', 'triceps'],
    2: ['back', 'biceps'],
    4: ['quads', 'hamstrings', 'glutes', 'calves'],
  });
  const today = '2026-12-03'; // Thursday
  const logs = perfectHistory(
    days,
    '2026-10-05',
    '2026-12-02',
    (d, m) => d === MON || (d === '2026-12-02' && m === 'back'),
  );

  it('finds the misses this week with reasons', () => {
    const r = planCatchUp(input({ days, today, logs }));
    expect(r.missed.map((m) => m.slug).sort()).toEqual(['back', 'chest', 'triceps']);
    expect(r.missed.find((m) => m.slug === 'back')?.reasons[0]).toBe('Missed on Wednesday.');
    expect(r.missed.every((m) => m.reasons.some((x) => x.includes('once a week')))).toBe(true);
  });

  it('is honest when the only days left are full: nothing is crammed in', () => {
    const r = planCatchUp(input({ days, today, logs }));
    expect(r.suggestions).toEqual([]);
    expect(r.unplaced.map((u) => u.slug).sort()).toEqual(['back', 'chest', 'triceps']);
    expect(r.unplaced[0]?.reason).toMatch(/already full/);
  });

  it('offers to push it, and then fits what it can, saying exactly how', () => {
    expect(planCatchUp(input({ days, today, logs })).canStretch).toBe(true);
    const r = planCatchUp(input({ days, today, logs, stretch: true }));
    expect(r.stretched).toBe(true);
    expect(r.canStretch).toBe(false);
    // Friday's leg day already has three big muscles: only small Triceps can squeeze in.
    const triceps = at(r, 'triceps');
    expect(triceps?.date).toBe('2026-12-04');
    expect(triceps?.stretch.join(' ')).toMatch(/Makes Friday 5 muscles; you usually finish 4/);
    expect(at(r, 'chest')).toBeUndefined();
    expect(at(r, 'back')).toBeUndefined();
  });

  it('with rest days allowed: groups sensibly and respects recovery', () => {
    const r = planCatchUp(input({ days, today, logs, allowRestDays: true }));
    const chest = at(r, 'chest');
    const triceps = at(r, 'triceps');
    expect(chest && triceps).toBeTruthy();
    expect(triceps?.date).toBe(chest?.date); // synergists together
    expect(triceps?.reasons.join(' ')).toMatch(/Pairs with Chest/);
    expect(at(r, 'back')).toBeTruthy();
    // Nothing lands on Friday's full leg day.
    expect(r.suggestions.some((s) => s.date === '2026-12-04')).toBe(false);
    for (const s of r.suggestions) expect(s.restDay).toBe(true);
  });
});

describe('planCatchUp: when a catch-up isn’t needed', () => {
  it('skips muscles planned again within 2 days', () => {
    const days = week({ 0: ['chest'], 3: ['chest'], 2: ['back'] });
    const r = planCatchUp(input({ days, today: '2026-12-02', logs: [] }));
    expect(r.notNeeded).toEqual([
      { slug: 'chest', name: 'Chest', reason: 'Already planned for Thursday.' },
    ]);
    expect(r.missed.map((m) => m.slug)).not.toContain('chest');
  });

  it('ignores misses already made up later in the week', () => {
    const days = week({ 0: ['chest'], 4: ['back'] });
    const logs = [{ date: '2026-12-01', excused: false, muscles: ['chest'] }];
    expect(planCatchUp(input({ days, today: '2026-12-02', logs })).missed).toEqual([]);
  });

  it('ignores excused days, today, dismissed muscles; reports already scheduled ones', () => {
    const days = week({ 0: ['chest'], 1: ['back'], 2: ['quads'], 4: ['shoulders'] });
    const logs = [{ date: MON, excused: true, muscles: [] }];
    const extras: PlanExtras = { '2026-12-04': ['back'] };
    const r = planCatchUp(input({ days, today: '2026-12-02', logs, extras, dismissed: [] }));
    expect(r.missed).toEqual([]);
    expect(r.scheduled).toEqual([{ slug: 'back', name: 'Back', date: '2026-12-04' }]);
    const dismissed = planCatchUp(
      input({ days, today: '2026-12-02', logs: [], dismissed: ['chest', 'back'] }),
    );
    expect(dismissed.missed).toEqual([]);
  });
});

describe('planCatchUp: adapts to the person', () => {
  // Mon back, Tue chest, Thu quads, Sat shoulders. Today Wed; Monday's back was missed.
  const days = week({ 0: ['back'], 1: ['chest'], 3: ['quads'], 5: ['shoulders'] });
  const today = '2026-12-02';

  it('prefers the days they actually show up: reliable Thursday over usually skipped Saturday', () => {
    const logs = perfectHistory(
      days,
      '2026-10-05',
      '2026-12-01',
      (d) => weekdayIndex(d) === 5 || d === MON,
    );
    const r = planCatchUp(input({ days, today, logs }));
    expect(at(r, 'back')?.date).toBe('2026-12-03');
    expect(at(r, 'back')?.reasons.join(' ')).toMatch(/You usually train on Thursdays/);
    expect(r.profile.reliableDays).toEqual(expect.arrayContaining([0, 1, 3]));
    expect(r.profile.reliableDays).not.toContain(5);
  });

  it('flips to Saturday for someone who always skips Thursdays (and says so)', () => {
    const logs = perfectHistory(
      days,
      '2026-10-05',
      '2026-12-01',
      (d) => weekdayIndex(d) === 3 || d === MON,
    );
    const r = planCatchUp(input({ days, today, logs }));
    expect(at(r, 'back')?.date).toBe('2026-12-05');
    expect(at(r, 'back')?.reasons.join(' ')).toMatch(/You usually train on Saturdays/);
  });

  it('with no history, recovery decides: Thursday leaves 4 days before Monday’s back session', () => {
    const r = planCatchUp(input({ days, today, logs: [] }));
    expect(at(r, 'back')?.date).toBe('2026-12-03');
    expect(at(r, 'back')?.reasons.join(' ')).toMatch(/Fully recovered/);
    expect(at(r, 'back')?.reasons.join(' ')).not.toMatch(/usually train/);
  });

  it('never loads a day past what they usually finish', () => {
    const lightDays = week({
      0: ['back', 'biceps'],
      2: ['chest', 'triceps'],
      4: ['quads', 'hamstrings'],
    });
    // They complete only 2 muscles per session.
    const logs = perfectHistory(lightDays, '2026-10-05', '2026-11-29');
    const p = buildTrainingProfile({
      today,
      planVersions: [{ effectiveFrom: PLAN_FROM, days: lightDays }],
      logs,
      muscles: MUSCLES,
    });
    expect(p.capacity).toBe(2);
    const r = planCatchUp(input({ days: lightDays, today: '2026-12-01', logs }));
    expect(r.suggestions).toEqual([]);
    expect(r.unplaced[0]?.reason).toMatch(/up to 2 muscles/);
  });

  it('puts weak spots first and says why', () => {
    const d2 = week({ 0: ['biceps', 'calves'], 3: ['chest'], 5: ['back'] });
    // Calves keep getting skipped; biceps are reliable.
    const logs = perfectHistory(d2, '2026-10-05', '2026-11-29', (_d, m) => m === 'calves').concat(
      [],
    );
    const r = planCatchUp(
      input({ days: d2, today: '2026-12-02', logs: logs.filter((l) => l.date !== MON) }),
    );
    const [first, second] = r.missed;
    expect(first?.slug).toBe('calves');
    expect(second?.slug).toBe('biceps');
    expect(first?.reasons.join(' ')).toMatch(/weak spots: you hit it 0%/);
    expect(r.profile.weakSpots).toContain('calves');
    expect(r.profile.strengths).toContain('biceps');
  });

  it('detects imbalance and stalled strength', () => {
    const d3 = week({ 0: ['chest'], 2: ['back'], 4: ['chest'] });
    const logs = perfectHistory(d3, '2026-11-02', '2026-11-29', (_d, m) => m === 'back');
    const prs: Pr[] = [
      {
        id: '00000000-0000-4000-8000-000000000001',
        muscle: 'back',
        exercise: 'Deadlift',
        weight: 150,
        unit: 'kg',
        reps: 3,
        achievedOn: '2026-09-01',
        note: null,
        createdAt: '2026-09-01T00:00:00Z',
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        muscle: 'back',
        exercise: 'Deadlift',
        weight: 140,
        unit: 'kg',
        reps: 3,
        achievedOn: '2026-11-20',
        note: null,
        createdAt: '2026-11-20T00:00:00Z',
      },
    ];
    const r = planCatchUp(input({ days: d3, today: '2026-12-03', logs, prs }));
    const back = r.missed.find((m) => m.slug === 'back');
    expect(r.profile.imbalance.back).toBe(1);
    expect(r.profile.stalled).toEqual(['back']);
    expect(back?.reasons.join(' ')).toMatch(/Trained less than Chest/);
    expect(back?.reasons.join(' ')).toMatch(/No new PR in 6 weeks/);
  });
});

describe('planCatchUp: training sense', () => {
  it('doesn’t pre-fatigue: triceps goes with Thursday’s chest, not the day before it', () => {
    const days = week({
      0: ['chest', 'triceps'],
      1: ['quads'],
      2: ['back', 'biceps'],
      3: ['chest', 'shoulders'],
      4: ['hamstrings'],
    });
    // Sessions of 3 muscles (plus core), so Thursday has room.
    const logs = perfectHistory(
      days,
      '2026-10-05',
      '2026-11-30',
      (d, m) => d === MON && m === 'triceps',
    ).map((l) => ({ ...l, muscles: [...l.muscles, 'core'] }));
    const r = planCatchUp(input({ days, today: '2026-12-01', logs }));
    expect(r.profile.capacity).toBe(3);
    expect(at(r, 'triceps')?.date).toBe('2026-12-03');
    expect(at(r, 'triceps')?.reasons.join(' ')).toMatch(/Pairs with Chest/);
  });
});

/* ---------------------------------------------------------------------------------------- */

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('planCatchUp: never breaks the rules (300 random plans)', () => {
  it('respects recovery, capacity, rest days and the window, and is deterministic', () => {
    const slugs = MUSCLES.map((m) => m.slug);
    for (let seed = 1; seed <= 300; seed += 1) {
      const rnd = mulberry32(seed);
      const days = week({});
      for (let d = 0; d < 7; d += 1) {
        const n = Math.floor(rnd() * 4);
        const pick = [...slugs].sort(() => rnd() - 0.5).slice(0, n);
        days[d] = pick;
      }
      const today = addDays('2026-11-30', Math.floor(rnd() * 7));
      const logs: DayLogInput[] = [];
      for (const date of eachDate('2026-10-05', addDays(today, -1))) {
        if (rnd() < 0.08) {
          logs.push({ date, excused: true, muscles: [] });
          continue;
        }
        const done = (days[weekdayIndex(date)] ?? []).filter(() => rnd() < 0.7);
        if (rnd() < 0.1) done.push(slugs[Math.floor(rnd() * slugs.length)] as string);
        if (done.length) logs.push({ date, excused: false, muscles: [...new Set(done)] });
      }
      const allowRestDays = rnd() < 0.5;
      // Every third plan is made in stretch mode: each limit may be passed by one step, and
      // any placement that does so must say how.
      const stretch = seed % 3 === 0;
      const extra = stretch ? 1 : 0;
      const inp = input({ days, today, logs, allowRestDays, stretch });
      const r = planCatchUp(inp);
      expect(planCatchUp(inp)).toEqual(r);

      const versions = inp.planVersions;
      const missedSlugs = new Set(r.missed.map((m) => m.slug));
      const seen = new Set<string>();
      for (const s of r.suggestions) {
        const ctx = `seed ${seed}: ${s.slug} on ${s.date}`;
        expect(missedSlugs.has(s.slug), ctx).toBe(true);
        expect(seen.has(s.slug), ctx).toBe(false);
        seen.add(s.slug);
        expect(s.date >= today && s.date <= r.until, ctx).toBe(true);
        const base = plannedOn(versions, undefined, s.date);
        if (!allowRestDays) expect(base.length, ctx).toBeGreaterThan(0);
        const sameDay = r.suggestions.filter((x) => x.date === s.date).map((x) => x.slug);
        expect(base.length + sameDay.length, ctx).toBeLessThanOrEqual(r.profile.capacity + extra);
        const large = [...base, ...sameDay].filter((m) => muscleInfo(m).size === 'large').length;
        if (muscleInfo(s.slug).size === 'large') expect(large, ctx).toBeLessThanOrEqual(2 + extra);
        if (!stretch) expect(s.stretch, ctx).toEqual([]);
        // Recovery against every logged and planned session of the same muscle.
        const rest = Math.max(1, muscleInfo(s.slug).minRestDays - extra);
        for (const l of logs) {
          if (!l.excused && l.muscles.includes(s.slug))
            expect(Math.abs(diffDays(s.date, l.date)), ctx).toBeGreaterThanOrEqual(rest);
        }
        for (const d of eachDate(today, addDays(r.until, 3))) {
          if (d !== s.date && plannedOn(versions, undefined, d).includes(s.slug)) {
            expect(Math.abs(diffDays(s.date, d)), ctx).toBeGreaterThanOrEqual(rest);
          }
        }
      }
    }
  });
});

describe('stats with accepted catch-ups', () => {
  const days = week({ 0: ['chest'] });
  const extras: PlanExtras = {
    '2026-12-01': ['back'],
    '2026-12-02': ['biceps'],
    '2026-12-03': ['core'],
  };

  it('count as planned on their date (skipping one is a miss) and report made-up totals', () => {
    const logs = [
      { date: '2026-12-01', excused: false, muscles: ['back'] },
      { date: '2026-12-03', excused: false, muscles: [] },
    ];
    const r = computeStats({
      today: '2026-12-03',
      windowDays: 7,
      muscles: MUSCLES,
      planVersions: [{ effectiveFrom: PLAN_FROM, days }],
      logs,
      extras,
    });
    const s = (slug: string) => r.muscles.find((m) => m.slug === slug);
    expect(s('back')).toMatchObject({ planned: 1, done: 1 });
    expect(s('biceps')).toMatchObject({ planned: 1, done: 0 }); // skipped catch-up = missed
    expect(s('core')).toMatchObject({ planned: 0, done: 0 }); // today: pending
    expect(r.catchUp).toEqual({ scheduled: 2, done: 1 });
  });
});
