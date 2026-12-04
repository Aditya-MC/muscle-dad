import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  registerUser,
  resetDb,
  type TestContext,
  type TestUser,
} from './helpers.js';

let ctx: TestContext;
const clock = new Date('2026-12-04T12:00:00Z');

beforeAll(async () => {
  ctx = await createTestApp({ now: () => clock });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await resetDb(ctx.handle);
});

const bench = {
  muscle: 'chest',
  exercise: 'Bench press',
  weight: 100,
  unit: 'kg',
  reps: 5,
  achievedOn: '2026-12-01',
};

const create = (u: TestUser, payload: Record<string, unknown>) =>
  ctx.app.inject({ method: 'POST', url: '/api/v1/prs', headers: u.auth, payload });
const list = (u: TestUser) =>
  ctx.app.inject({ method: 'GET', url: '/api/v1/prs', headers: u.auth });

describe('personal records', () => {
  it('creates and lists PRs newest first', async () => {
    const u = await registerUser(ctx.app);
    const first = await create(u, bench);
    expect(first.statusCode).toBe(201);
    expect(first.json()).toMatchObject({ ...bench, note: null, id: expect.any(String) });
    await create(u, {
      ...bench,
      weight: 102.5,
      reps: 3,
      achievedOn: '2026-12-03',
      note: ' felt strong ',
    });
    const res = await list(u);
    expect(res.json().prs.map((p: { weight: number }) => p.weight)).toEqual([102.5, 100]);
    expect(res.json().prs[0].note).toBe('felt strong');
  });

  it('validates input', async () => {
    const u = await registerUser(ctx.app);
    expect((await create(u, { ...bench, muscle: 'wings' })).json().error.code).toBe(
      'unknown_muscle',
    );
    expect((await create(u, { ...bench, reps: 0 })).statusCode).toBe(400);
    expect((await create(u, { ...bench, unit: 'stone' })).statusCode).toBe(400);
    expect((await create(u, { ...bench, exercise: '   ' })).statusCode).toBe(400);
    expect((await create(u, { ...bench, achievedOn: '2026-12-10' })).json().error.code).toBe(
      'future_date',
    );
    expect((await create(u, { ...bench, weight: 0, exercise: 'Pull-ups' })).statusCode).toBe(201);
  });

  it('isolates users: B can’t list or delete A’s PRs', async () => {
    const a = await registerUser(ctx.app);
    const b = await registerUser(ctx.app);
    const id = (await create(a, bench)).json().id as string;
    expect((await list(b)).json().prs).toEqual([]);
    const steal = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/v1/prs/${id}`,
      headers: b.auth,
    });
    expect(steal.statusCode).toBe(404);
    expect((await list(a)).json().prs).toHaveLength(1);
    const del = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/v1/prs/${id}`,
      headers: a.auth,
    });
    expect(del.statusCode).toBe(204);
    expect((await list(a)).json().prs).toEqual([]);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/prs' })).statusCode).toBe(401);
  });

  it('is included in the export and deleted with the account', async () => {
    const u = await registerUser(ctx.app);
    await create(u, bench);
    const data = (
      await ctx.app.inject({ method: 'GET', url: '/api/v1/export', headers: u.auth })
    ).json();
    expect(data.personalRecords).toEqual([
      expect.objectContaining({ exercise: 'Bench press', weight: 100 }),
    ]);
    await ctx.app.inject({ method: 'DELETE', url: '/api/v1/me', headers: u.auth });
    const { rows } = await ctx.handle.pool.query('select count(*)::int as n from personal_records');
    expect(rows[0]).toEqual({ n: 0 });
  });
});
