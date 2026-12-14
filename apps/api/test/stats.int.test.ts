import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  registerUser,
  resetDb,
  type TestContext,
  type TestUser,
} from './helpers.js';

let clock = new Date('2026-11-25T12:00:00Z'); // Wednesday
let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestApp({ now: () => clock });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock = new Date('2026-11-25T12:00:00Z');
  await resetDb(ctx.handle);
});

const week = (map: Partial<Record<number, string[]>>) =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => map[d] ?? []);

async function setup(user: TestUser, days: string[][], from = '2026-10-01T12:00:00Z') {
  const saved = clock;
  clock = new Date(from);
  await ctx.app.inject({
    method: 'PUT',
    url: '/api/v1/plan',
    headers: user.auth,
    payload: { days },
  });
  clock = saved;
}
const log = (user: TestUser, date: string, muscles: string[], excused = false) =>
  ctx.app.inject({
    method: 'PUT',
    url: `/api/v1/logs/${date}`,
    headers: user.auth,
    payload: { muscles, excused },
  });
async function stats(user: TestUser, window = 28) {
  const res = await ctx.app.inject({
    method: 'GET',
    url: `/api/v1/stats?window=${window}`,
    headers: user.auth,
  });
  expect(res.statusCode).toBe(200);
  return res.json();
}
const muscle = (s: { muscles: Array<{ slug: string }> }, slug: string) =>
  s.muscles.find((m) => m.slug === slug) as Record<string, unknown>;

describe('GET /stats', () => {
  it('computes per-muscle hit rates and verdicts', async () => {
    const user = await registerUser(ctx.app);
    await setup(user, week({ 0: ['chest', 'triceps'], 2: ['back'] }));
    // Mondays in a 28-day window ending 11-25: 11-02, 11-09, 11-16, 11-23
    for (const d of ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'])
      await log(user, d, ['chest']);
    await log(user, '2026-11-23', ['chest', 'triceps']);
    const s = await stats(user);
    expect(s).toMatchObject({ today: '2026-11-25', windowDays: 28, windowStart: '2026-10-29' });
    expect(muscle(s, 'chest')).toMatchObject({
      planned: 4,
      done: 4,
      percent: 100,
      verdict: 'on_track',
    });
    expect(muscle(s, 'triceps')).toMatchObject({
      planned: 4,
      done: 1,
      percent: 25,
      verdict: 'missed',
    });
    // Past Wednesdays in window (10-29 is a Thursday): 11-04, 11-11, 11-18 missed; today pending
    expect(muscle(s, 'back')).toMatchObject({ planned: 3, done: 0, verdict: 'missed' });
  });

  it('acceptance 2: an excused day is removed from every stat', async () => {
    const user = await registerUser(ctx.app);
    await setup(user, week({ 0: ['chest'] }));
    const before = await stats(user);
    await log(user, '2026-11-23', [], true);
    const after = await stats(user);
    expect(muscle(after, 'chest').planned).toBe((muscle(before, 'chest').planned as number) - 1);
    expect(after.weekly[3].planned).toBe(before.weekly[3].planned - 1);
  });

  it('acceptance 3: today with nothing logged is never missed', async () => {
    const user = await registerUser(ctx.app);
    await setup(user, week({ 2: ['chest', 'back'] }));
    let s = await stats(user, 7); // 11-19..11-25 -> only Wednesday is today
    expect(muscle(s, 'chest')).toMatchObject({ planned: 0, done: 0, verdict: 'no_data' });
    await log(user, '2026-11-25', ['chest']);
    s = await stats(user, 7);
    expect(muscle(s, 'chest')).toMatchObject({ planned: 1, done: 1, verdict: 'on_track' });
    expect(muscle(s, 'back')).toMatchObject({ planned: 0, done: 0 });
  });

  it('acceptance 5: plan gaps and "not in your plan"', async () => {
    const user = await registerUser(ctx.app);
    await setup(user, week({ 0: ['chest', 'back'], 3: ['chest', 'quads'] }));
    const s = await stats(user);
    expect(muscle(s, 'core').verdict).toBe('not_in_plan');
    expect(s.planGaps.notPlanned).toContain('core');
    expect(s.planGaps.oncePerWeek).toEqual(['back', 'quads']);
    expect(s.planGaps.notPlanned).not.toContain('chest');
  });

  it('acceptance 7: window boundaries use the user timezone near midnight', async () => {
    // 23:30 UTC on Tue 11-24 is already Wed 11-25 in Tokyo.
    clock = new Date('2026-11-24T23:30:00Z');
    const tokyo = await registerUser(ctx.app, { timezone: 'Asia/Tokyo' });
    const utc = await registerUser(ctx.app, { timezone: 'UTC' });
    await setup(tokyo, week({ 1: ['chest'] }));
    await setup(utc, week({ 1: ['chest'] }));
    clock = new Date('2026-11-24T23:30:00Z');
    const t = await stats(tokyo, 14);
    const u = await stats(utc, 14);
    expect(t).toMatchObject({ today: '2026-11-25', windowStart: '2026-11-12' });
    expect(u).toMatchObject({ today: '2026-11-24', windowStart: '2026-11-11' });
    // For Tokyo, Tuesday 11-24 is a past day: unlogged -> missed. For UTC it's today: pending.
    expect(muscle(t, 'chest')).toMatchObject({ planned: 2, done: 0 });
    expect(muscle(u, 'chest')).toMatchObject({ planned: 1, done: 0 });
  });

  it('validates the window and is isolated per user', async () => {
    const a = await registerUser(ctx.app);
    const b = await registerUser(ctx.app);
    await setup(a, week({ 0: ['chest'] }));
    await log(a, '2026-11-23', ['chest']);
    expect(
      (await ctx.app.inject({ method: 'GET', url: '/api/v1/stats?window=2', headers: a.auth }))
        .statusCode,
    ).toBe(400);
    const sb = await stats(b);
    expect(
      sb.muscles.every(
        (m: { planned: number; verdict: string }) => m.planned === 0 && m.verdict === 'not_in_plan',
      ),
    ).toBe(true);
    expect(sb.streak).toBe(0);
  });
});

describe('export and account deletion', () => {
  it('exports only the caller’s data without secrets', async () => {
    const a = await registerUser(ctx.app);
    const b = await registerUser(ctx.app);
    await setup(a, week({ 0: ['chest'] }));
    await log(a, '2026-11-23', ['chest']);
    await log(b, '2026-11-23', ['back']);
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/export', headers: a.auth });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/attachment/);
    const data = res.json();
    expect(data.user.email).toBe(a.email);
    expect(data.dayLogs).toEqual([
      expect.objectContaining({ date: '2026-11-23', muscles: ['chest'] }),
    ]);
    expect(JSON.stringify(data)).not.toMatch(/password|hash|p256dh/i);
  });

  it('deletes the account and everything it owns', async () => {
    const a = await registerUser(ctx.app);
    const b = await registerUser(ctx.app);
    await setup(a, week({ 0: ['chest'] }));
    await log(a, '2026-11-23', ['chest']);
    await log(b, '2026-11-23', ['back']);
    const del = await ctx.app.inject({ method: 'DELETE', url: '/api/v1/me', headers: a.auth });
    expect(del.statusCode).toBe(204);
    const counts = await ctx.handle.pool.query(
      `select (select count(*) from users)::int as users, (select count(*) from day_logs)::int as logs,
              (select count(*) from plan_versions)::int as plans, (select count(*) from refresh_tokens where user_id = $1)::int as tokens`,
      [a.id],
    );
    expect(counts.rows[0]).toEqual({ users: 1, logs: 1, plans: 0, tokens: 0 });
    // The old access token is still signed, but the account is gone.
    expect(
      (await ctx.app.inject({ method: 'GET', url: '/api/v1/me', headers: a.auth })).statusCode,
    ).toBe(404);
    expect(
      (
        await ctx.app.inject({
          method: 'POST',
          url: '/api/v1/auth/refresh',
          cookies: { md_rt: a.refresh },
        })
      ).statusCode,
    ).toBe(401);
  });
});

describe('GET /recap', () => {
  const recap = async (user: TestUser, period: string) =>
    ctx.app.inject({ method: 'GET', url: `/api/v1/recap?period=${period}`, headers: user.auth });

  it('compares last week with the week before, with PRs from that week', async () => {
    const user = await registerUser(ctx.app);
    await setup(user, week({ 0: ['chest', 'triceps'], 2: ['back'] }));
    // Week before (Nov 9-15): only chest on Monday. Last week (Nov 16-22): everything.
    await log(user, '2026-11-09', ['chest']);
    await log(user, '2026-11-16', ['chest', 'triceps']);
    await log(user, '2026-11-18', ['back']);
    const pr = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/prs',
      headers: user.auth,
      payload: {
        muscle: 'back',
        exercise: 'Deadlift',
        weight: 140,
        unit: 'kg',
        reps: 5,
        achievedOn: '2026-11-18',
      },
    });
    expect(pr.statusCode).toBe(201);

    const res = await recap(user, 'week');
    expect(res.statusCode).toBe(200);
    const r = res.json().recap;
    expect(r.current).toMatchObject({ from: '2026-11-16', to: '2026-11-22', percent: 100 });
    expect(r.previous.percent).toBe(33);
    expect(r.trend).toBe('up');
    expect(r.gains.map((m: { slug: string }) => m.slug).sort()).toEqual(['back', 'triceps']);
    expect(r.prs).toEqual([expect.objectContaining({ exercise: 'Deadlift', weight: 140 })]);

    // Someone else sees only their own (empty) recap.
    const other = await registerUser(ctx.app);
    expect((await recap(other, 'week')).json()).toEqual({ recap: null });
  });

  it('reviews last month and rejects an unknown period', async () => {
    const user = await registerUser(ctx.app);
    await setup(user, week({ 0: ['chest'] }));
    await log(user, '2026-10-05', ['chest']);
    await log(user, '2026-10-12', ['chest']);
    const r = (await recap(user, 'month')).json().recap;
    expect(r.current).toMatchObject({ from: '2026-10-01', to: '2026-10-31', sessions: 4, done: 2 });
    expect(r.trend).toBe('first');
    expect((await recap(user, 'year')).statusCode).toBe(400);
  });
});
