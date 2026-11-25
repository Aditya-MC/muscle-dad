import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  registerUser,
  resetDb,
  type TestContext,
  type TestUser,
} from './helpers.js';

// Wednesday 2026-11-25, midday UTC. Mondays: 11-23, 11-16.
let clock = new Date('2026-11-25T12:00:00Z');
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

async function putPlan(user: TestUser, days: string[][]) {
  return ctx.app.inject({
    method: 'PUT',
    url: '/api/v1/plan',
    headers: user.auth,
    payload: { days },
  });
}
async function putLog(user: TestUser, date: string, payload: Record<string, unknown>) {
  return ctx.app.inject({
    method: 'PUT',
    url: `/api/v1/logs/${date}`,
    headers: user.auth,
    payload,
  });
}
async function getLogs(user: TestUser, from: string, to: string) {
  return ctx.app.inject({
    method: 'GET',
    url: `/api/v1/logs?from=${from}&to=${to}`,
    headers: user.auth,
  });
}

describe('muscles', () => {
  it('lists seeded muscles in order', async () => {
    const user = await registerUser(ctx.app);
    const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/muscles', headers: user.auth });
    expect(res.statusCode).toBe(200);
    const { muscles } = res.json();
    expect(muscles).toHaveLength(10);
    expect(muscles[0]).toMatchObject({ slug: 'chest', name: 'Chest', sortOrder: 1 });
  });
});

describe('plan versioning', () => {
  it('starts empty and saves a version effective today', async () => {
    const user = await registerUser(ctx.app);
    const empty = await ctx.app.inject({ method: 'GET', url: '/api/v1/plan', headers: user.auth });
    expect(empty.json()).toEqual({ plan: null, today: '2026-11-25' });

    const res = await putPlan(user, week({ 0: ['triceps', 'chest'], 2: ['back'] }));
    expect(res.statusCode).toBe(200);
    expect(res.json().plan).toMatchObject({
      effectiveFrom: '2026-11-25',
      days: week({ 0: ['chest', 'triceps'], 2: ['back'] }), // sorted by muscle order
    });
  });

  it('editing on the same day updates the version; another day creates a new one', async () => {
    const user = await registerUser(ctx.app);
    await putPlan(user, week({ 0: ['chest'] }));
    await putPlan(user, week({ 0: ['back'] }));
    let history = await ctx.app.inject({
      method: 'GET',
      url: '/api/v1/plan/history',
      headers: user.auth,
    });
    expect(history.json().versions).toHaveLength(1);
    expect(history.json().versions[0].days[0]).toEqual(['back']);

    clock = new Date('2026-11-26T12:00:00Z');
    await putPlan(user, week({ 0: ['quads'] }));
    history = await ctx.app.inject({
      method: 'GET',
      url: '/api/v1/plan/history',
      headers: user.auth,
    });
    expect(history.json().versions.map((v: { effectiveFrom: string }) => v.effectiveFrom)).toEqual([
      '2026-11-26',
      '2026-11-25',
    ]);
  });

  it('acceptance 4: changing the plan keeps earlier dates on the old plan', async () => {
    const user = await registerUser(ctx.app);
    clock = new Date('2026-11-01T12:00:00Z');
    await putPlan(user, week({ 0: ['chest'] }));
    clock = new Date('2026-11-25T12:00:00Z');
    await putPlan(user, week({ 0: ['back'] }));
    clock = new Date('2026-12-01T12:00:00Z');
    const res = await getLogs(user, '2026-11-23', '2026-11-30');
    const days = res.json().days as Array<{ date: string; planned: string[] }>;
    expect(days.find((d) => d.date === '2026-11-23')?.planned).toEqual(['chest']);
    expect(days.find((d) => d.date === '2026-11-30')?.planned).toEqual(['back']);
  });

  it('rejects unknown muscles and malformed plans', async () => {
    const user = await registerUser(ctx.app);
    const unknown = await putPlan(user, week({ 0: ['wings'] }));
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json().error).toMatchObject({
      code: 'unknown_muscle',
      details: { unknown: ['wings'] },
    });
    const short = await ctx.app.inject({
      method: 'PUT',
      url: '/api/v1/plan',
      headers: user.auth,
      payload: { days: [[], []] },
    });
    expect(short.statusCode).toBe(400);
    expect(short.json().error.code).toBe('validation_error');
  });

  it('acceptance 7: "today" follows the user timezone near midnight', async () => {
    // 2026-11-25 12:00Z is already 26 Nov 02:00 in Kiritimati (+14) and 25 Nov 01:00 in Pago Pago (-11).
    const east = await registerUser(ctx.app, { timezone: 'Pacific/Kiritimati' });
    const west = await registerUser(ctx.app, { timezone: 'Pacific/Pago_Pago' });
    expect((await putPlan(east, week({ 0: ['chest'] }))).json().plan.effectiveFrom).toBe(
      '2026-11-26',
    );
    expect((await putPlan(west, week({ 0: ['chest'] }))).json().plan.effectiveFrom).toBe(
      '2026-11-25',
    );
    expect((await getLogs(east, '2026-11-25', '2026-11-26')).json().today).toBe('2026-11-26');
  });
});

describe('day logs', () => {
  it('acceptance 1: per-muscle logging resolves planned muscles for the date', async () => {
    const user = await registerUser(ctx.app);
    clock = new Date('2026-11-01T12:00:00Z');
    await putPlan(user, week({ 0: ['chest', 'triceps'] }));
    clock = new Date('2026-11-25T12:00:00Z');
    const put = await putLog(user, '2026-11-23', { muscles: ['chest'], excused: false });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({
      applied: true,
      day: { date: '2026-11-23', planned: ['chest', 'triceps'], muscles: ['chest'], logged: true },
    });
    const range = (await getLogs(user, '2026-11-22', '2026-11-24')).json().days;
    expect(range).toHaveLength(3);
    expect(range[0]).toMatchObject({ date: '2026-11-22', logged: false, planned: [], muscles: [] });
    expect(range[1]).toMatchObject({ date: '2026-11-23', muscles: ['chest'] });
  });

  it('is idempotent', async () => {
    const user = await registerUser(ctx.app);
    const body = { muscles: ['back', 'chest'], excused: false };
    await putLog(user, '2026-11-24', body);
    const second = await putLog(user, '2026-11-24', body);
    expect(second.json().day.muscles).toEqual(['chest', 'back']);
    const { rows } = await ctx.handle.pool.query('select count(*)::int as n from day_logs');
    expect(rows[0]).toEqual({ n: 1 });
  });

  it('resolves conflicts with last-write-wins on the client write time', async () => {
    const user = await registerUser(ctx.app);
    await putLog(user, '2026-11-24', {
      muscles: ['chest'],
      excused: false,
      clientUpdatedAt: '2026-11-25T11:00:00.000Z',
    });
    const stale = await putLog(user, '2026-11-24', {
      muscles: ['back'],
      excused: false,
      clientUpdatedAt: '2026-11-25T10:00:00.000Z',
    });
    expect(stale.json()).toMatchObject({ applied: false, day: { muscles: ['chest'] } });

    // A device clock running ahead is clamped to the server clock, so it can't lock out later writes.
    await putLog(user, '2026-11-24', {
      muscles: ['core'],
      excused: false,
      clientUpdatedAt: '2030-01-01T00:00:00.000Z',
    });
    clock = new Date('2026-11-25T12:05:00Z');
    const later = await putLog(user, '2026-11-24', { muscles: ['quads'], excused: false });
    expect(later.json()).toMatchObject({ applied: true, day: { muscles: ['quads'] } });
  });

  it('keeps the note when omitted and clears it with null', async () => {
    const user = await registerUser(ctx.app);
    await putLog(user, '2026-11-24', { muscles: [], excused: true, note: 'Flu' });
    expect((await putLog(user, '2026-11-24', { muscles: [], excused: true })).json().day.note).toBe(
      'Flu',
    );
    expect(
      (await putLog(user, '2026-11-24', { muscles: [], excused: true, note: null })).json().day
        .note,
    ).toBeNull();
  });

  it('rejects future dates, unknown muscles and bad dates', async () => {
    const user = await registerUser(ctx.app);
    expect((await putLog(user, '2026-11-26', { muscles: [], excused: false })).statusCode).toBe(
      200,
    ); // slack
    const future = await putLog(user, '2026-11-28', { muscles: [], excused: false });
    expect(future.statusCode).toBe(400);
    expect(future.json().error.code).toBe('future_date');
    expect(
      (await putLog(user, '2026-11-24', { muscles: ['wings'], excused: false })).json().error.code,
    ).toBe('unknown_muscle');
    expect((await putLog(user, '2026-02-30', { muscles: [], excused: false })).statusCode).toBe(
      400,
    );
    expect((await getLogs(user, '2026-11-25', '2026-11-01')).statusCode).toBe(400);
  });

  it('deletes a day, respecting newer writes', async () => {
    const user = await registerUser(ctx.app);
    await putLog(user, '2026-11-24', { muscles: ['chest'], excused: false });
    const stale = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/v1/logs/2026-11-24?clientUpdatedAt=2026-11-25T09:00:00.000Z',
      headers: user.auth,
    });
    expect(stale.json()).toMatchObject({ applied: false, day: { logged: true } });
    const del = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/v1/logs/2026-11-24',
      headers: user.auth,
    });
    expect(del.json()).toMatchObject({ applied: true, day: { logged: false, muscles: [] } });
    // Idempotent
    const again = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/v1/logs/2026-11-24',
      headers: user.auth,
    });
    expect(again.statusCode).toBe(200);
  });
});

describe('acceptance 6: users are isolated', () => {
  it('user B can never read or modify user A data', async () => {
    const a = await registerUser(ctx.app);
    const b = await registerUser(ctx.app);
    clock = new Date('2026-11-01T12:00:00Z');
    await putPlan(a, week({ 0: ['chest'] }));
    clock = new Date('2026-11-25T12:00:00Z');
    await putLog(a, '2026-11-23', { muscles: ['chest'], excused: false, note: 'A only' });

    expect(
      (await ctx.app.inject({ method: 'GET', url: '/api/v1/plan', headers: b.auth })).json().plan,
    ).toBeNull();
    expect(
      (await ctx.app.inject({ method: 'GET', url: '/api/v1/plan/history', headers: b.auth })).json()
        .versions,
    ).toEqual([]);
    const bView = (await getLogs(b, '2026-11-23', '2026-11-23')).json().days[0];
    expect(bView).toMatchObject({ logged: false, muscles: [], note: null, planned: [] });

    await putLog(b, '2026-11-23', { muscles: ['back'], excused: true, note: 'B' });
    await ctx.app.inject({ method: 'DELETE', url: '/api/v1/logs/2026-11-23', headers: b.auth });
    await putPlan(b, week({ 0: ['quads'] }));

    const aView = (await getLogs(a, '2026-11-23', '2026-11-23')).json().days[0];
    expect(aView).toMatchObject({
      logged: true,
      muscles: ['chest'],
      note: 'A only',
      planned: ['chest'],
    });
  });

  it('rejects tampered tokens and missing auth on every data endpoint', async () => {
    const a = await registerUser(ctx.app);
    const tampered = { authorization: `Bearer ${a.token.slice(0, -2)}xx` };
    const endpoints: Array<[method: 'GET' | 'PUT' | 'DELETE', url: string]> = [
      ['GET', '/api/v1/muscles'],
      ['GET', '/api/v1/plan'],
      ['PUT', '/api/v1/plan'],
      ['GET', '/api/v1/plan/history'],
      ['GET', '/api/v1/logs?from=2026-11-01&to=2026-11-02'],
      ['PUT', '/api/v1/logs/2026-11-01'],
      ['DELETE', '/api/v1/logs/2026-11-01'],
      ['GET', '/api/v1/me'],
    ];
    for (const [method, url] of endpoints) {
      expect((await ctx.app.inject({ method, url })).statusCode, `${method} ${url}`).toBe(401);
      expect(
        (await ctx.app.inject({ method, url, headers: tampered })).statusCode,
        `${method} ${url}`,
      ).toBe(401);
    }
  });
});
