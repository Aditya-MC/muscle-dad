import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  registerUser,
  resetDb,
  type TestContext,
  type TestUser,
} from './helpers.js';

// Thursday 2026-12-03 (Monday is 2026-11-30).
let clock = new Date('2026-12-03T12:00:00Z');
let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestApp({ now: () => clock });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock = new Date('2026-12-03T12:00:00Z');
  await resetDb(ctx.handle);
});

const week = (map: Partial<Record<number, string[]>>) =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => map[d] ?? []);
const PLAN = week({
  0: ['chest', 'triceps'],
  2: ['back', 'biceps'],
  4: ['quads', 'hamstrings', 'glutes', 'calves'],
});

async function setup(): Promise<TestUser> {
  const u = await registerUser(ctx.app);
  clock = new Date('2026-10-01T12:00:00Z');
  await ctx.app.inject({
    method: 'PUT',
    url: '/api/v1/plan',
    headers: u.auth,
    payload: { days: PLAN },
  });
  clock = new Date('2026-12-03T12:00:00Z');
  // This week: Monday skipped entirely, Wednesday only biceps.
  await ctx.app.inject({
    method: 'PUT',
    url: '/api/v1/logs/2026-12-02',
    headers: u.auth,
    payload: { muscles: ['biceps'], excused: false },
  });
  return u;
}

const get = (u: TestUser, rest = false) =>
  ctx.app.inject({ method: 'GET', url: `/api/v1/catchup?allowRestDays=${rest}`, headers: u.auth });
const accept = (u: TestUser, items: Array<{ date: string; muscle: string }>) =>
  ctx.app.inject({
    method: 'POST',
    url: '/api/v1/catchup/accept',
    headers: u.auth,
    payload: { items },
  });

describe('GET /catchup', () => {
  it('finds this week’s misses and is honest when no training day has room', async () => {
    const u = await setup();
    const res = await get(u);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({
      today: '2026-12-03',
      missedFrom: '2026-11-30',
      until: '2026-12-06',
    });
    expect(body.missed.map((m: { slug: string }) => m.slug).sort()).toEqual([
      'back',
      'chest',
      'triceps',
    ]);
    expect(body.suggestions).toEqual([]);
    expect(body.unplaced).toHaveLength(3);
  });

  it('suggests slots on rest days when allowed, with reasons', async () => {
    const u = await setup();
    const body = (await get(u, true)).json();
    expect(body.suggestions.length).toBe(3);
    for (const s of body.suggestions) {
      expect(s.date >= '2026-12-03' && s.date <= '2026-12-06').toBe(true);
      expect(s.date).not.toBe('2026-12-04'); // Friday's leg day is full
      expect(s.reasons.length).toBeGreaterThan(0);
    }
    const chest = body.suggestions.find((s: { slug: string }) => s.slug === 'chest');
    const triceps = body.suggestions.find((s: { slug: string }) => s.slug === 'triceps');
    expect(triceps.date).toBe(chest.date);
  });
});

describe('accepting catch-ups', () => {
  it('adds them to that day’s plan, logs, stats and the next suggestion run', async () => {
    const u = await setup();
    expect(
      (
        await accept(u, [
          { date: '2026-12-03', muscle: 'chest' },
          { date: '2026-12-03', muscle: 'triceps' },
        ])
      ).statusCode,
    ).toBe(204);
    // Idempotent
    expect((await accept(u, [{ date: '2026-12-03', muscle: 'chest' }])).statusCode).toBe(204);

    const logs = (
      await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/logs?from=2026-12-03&to=2026-12-03',
        headers: u.auth,
      })
    ).json();
    expect(logs.days[0]).toMatchObject({
      planned: ['chest', 'triceps'],
      extras: ['chest', 'triceps'],
    });

    const next = (await get(u, true)).json();
    expect(next.scheduled.map((s: { slug: string }) => s.slug).sort()).toEqual([
      'chest',
      'triceps',
    ]);
    expect(next.missed.map((m: { slug: string }) => m.slug)).toEqual(['back']);

    // Doing it counts; stats report the made-up catch-ups.
    await ctx.app.inject({
      method: 'PUT',
      url: '/api/v1/logs/2026-12-03',
      headers: u.auth,
      payload: { muscles: ['chest', 'triceps'], excused: false },
    });
    const stats = (
      await ctx.app.inject({ method: 'GET', url: '/api/v1/stats?window=7', headers: u.auth })
    ).json();
    expect(stats.catchUp).toEqual({ scheduled: 2, done: 2 });

    // Removing today's catch-up works; it's gone from the plan.
    const del = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/v1/catchup/accept',
      headers: u.auth,
      payload: { date: '2026-12-03', muscle: 'chest' },
    });
    expect(del.statusCode).toBe(204);
    const after = (
      await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/logs?from=2026-12-03&to=2026-12-03',
        headers: u.auth,
      })
    ).json();
    expect(after.days[0].extras).toEqual(['triceps']);
  });

  it('validates the window and muscles', async () => {
    const u = await setup();
    expect((await accept(u, [{ date: '2026-12-02', muscle: 'chest' }])).json().error.code).toBe(
      'outside_window',
    );
    expect((await accept(u, [{ date: '2026-12-09', muscle: 'chest' }])).json().error.code).toBe(
      'outside_window',
    );
    expect((await accept(u, [{ date: '2026-12-05', muscle: 'wings' }])).json().error.code).toBe(
      'unknown_muscle',
    );
    expect((await accept(u, [])).statusCode).toBe(400);
  });

  it('dismissed muscles stop being suggested this week', async () => {
    const u = await setup();
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/catchup/dismiss',
      headers: u.auth,
      payload: { muscle: 'back' },
    });
    expect(res.statusCode).toBe(204);
    const body = (await get(u, true)).json();
    expect(body.missed.map((m: { slug: string }) => m.slug)).not.toContain('back');
  });

  it('is isolated per user', async () => {
    const a = await setup();
    const b = await registerUser(ctx.app);
    await accept(a, [{ date: '2026-12-05', muscle: 'back' }]);
    const bLogs = (
      await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/logs?from=2026-12-05&to=2026-12-05',
        headers: b.auth,
      })
    ).json();
    expect(bLogs.days[0].extras).toEqual([]);
    const steal = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/v1/catchup/accept',
      headers: b.auth,
      payload: { date: '2026-12-05', muscle: 'back' },
    });
    expect(steal.statusCode).toBe(404);
    const aLogs = (
      await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/logs?from=2026-12-05&to=2026-12-05',
        headers: a.auth,
      })
    ).json();
    expect(aLogs.days[0].extras).toEqual(['back']);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/catchup' })).statusCode).toBe(401);
  });
});
