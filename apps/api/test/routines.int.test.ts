import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SPLIT_PRESETS, buildPresetWeek, type Routine } from '@muscle-dad/shared';
import {
  createTestApp,
  registerUser,
  resetDb,
  type TestContext,
  type TestUser,
} from './helpers.js';

// Wednesday 2026-11-25 (weekday 2), midday UTC.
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

const push: Routine = {
  name: 'Push',
  muscles: ['chest', 'shoulders', 'triceps'],
  exercises: [
    { name: 'Bench press', muscle: 'chest', sets: 4, repMin: 6, repMax: 10 },
    { name: 'Overhead press', muscle: 'shoulders', sets: 3, repMin: 8, repMax: 10 },
    { name: 'Tricep pushdown', muscle: 'triceps', sets: 3, repMin: 10, repMax: 12 },
    { name: 'Chest fly', muscle: 'chest', sets: 3, repMin: 12, repMax: 15 },
  ],
};
const weekWith = (routine: unknown, weekday = 2) =>
  Array.from({ length: 7 }, (_, i) => (i === weekday ? routine : null));

const req = (user: TestUser, method: 'GET' | 'PUT', url: string, payload?: unknown) =>
  ctx.app.inject({
    method,
    url: `/api/v1${url}`,
    headers: user.auth,
    ...(payload ? { payload: payload as Record<string, unknown> } : {}),
  });

describe('routine plans', () => {
  it('saves routines and derives each day’s muscles from the exercises', async () => {
    const user = await registerUser(ctx.app);
    const res = await req(user, 'PUT', '/plan', { routines: weekWith(push) });
    expect(res.statusCode).toBe(200);
    const { plan } = res.json();
    expect(plan.routines[2]).toEqual(push);
    expect(plan.routines[0]).toBeNull();
    // Muscle order follows the muscle sort order, duplicates collapse.
    expect(plan.days[2]).toEqual(['chest', 'shoulders', 'triceps']);

    const logs = (await req(user, 'GET', '/logs?from=2026-11-25&to=2026-11-25')).json();
    expect(logs.days[0].planned).toEqual(['chest', 'shoulders', 'triceps']);
  });

  it('round-trips every split preset', async () => {
    const user = await registerUser(ctx.app);
    for (const preset of SPLIT_PRESETS) {
      const days = Number(Object.keys(preset.layouts)[0]);
      const routines = buildPresetWeek(preset, days);
      const res = await req(user, 'PUT', '/plan', { routines });
      expect(res.statusCode).toBe(200);
      expect(res.json().plan.routines).toEqual(routines);
    }
  });

  it('keeps old versions’ routines when the plan changes later', async () => {
    const user = await registerUser(ctx.app);
    await req(user, 'PUT', '/plan', { routines: weekWith(push) });
    clock = new Date('2026-11-27T12:00:00Z');
    const pull: Routine = {
      name: 'Pull',
      muscles: ['back'],
      exercises: [{ name: 'Pull-ups', muscle: 'back', sets: 3, repMin: 6, repMax: 10 }],
    };
    await req(user, 'PUT', '/plan', { routines: weekWith(pull) });
    const { versions } = (await req(user, 'GET', '/plan/history')).json();
    expect(versions).toHaveLength(2);
    expect(versions[0].routines[2].name).toBe('Pull');
    expect(versions[1].routines[2]).toEqual(push);
  });

  it('editing on the same day replaces routines instead of piling them up', async () => {
    const user = await registerUser(ctx.app);
    await req(user, 'PUT', '/plan', { routines: weekWith(push) });
    const shorter = { ...push, muscles: ['chest'], exercises: push.exercises.slice(0, 1) };
    const res = await req(user, 'PUT', '/plan', { routines: weekWith(shorter) });
    expect(res.json().plan.routines[2]).toEqual(shorter);
    expect(res.json().plan.days[2]).toEqual(['chest']);
  });

  it('plans the picked muscle groups even before any exercises are added', async () => {
    const user = await registerUser(ctx.app);
    const legs = { name: 'Legs', muscles: ['glutes', 'quads'], exercises: [] };
    const res = await req(user, 'PUT', '/plan', { routines: weekWith(legs) });
    expect(res.statusCode).toBe(200);
    expect(res.json().plan.days[2]).toEqual(['quads', 'glutes']);
    expect(res.json().plan.routines[2]).toEqual({ ...legs, muscles: ['quads', 'glutes'] });
  });

  it('adds an exercise’s muscle to the day even if it wasn’t picked', async () => {
    const user = await registerUser(ctx.app);
    const r = {
      name: 'Chest',
      muscles: ['chest'],
      exercises: [{ name: 'Tricep pushdown', muscle: 'triceps', sets: 3, repMin: 10, repMax: 12 }],
    };
    const res = await req(user, 'PUT', '/plan', { routines: weekWith(r) });
    expect(res.json().plan.days[2]).toEqual(['chest', 'triceps']);
  });

  it('still accepts muscles-only plans (older clients), with no routines', async () => {
    const user = await registerUser(ctx.app);
    const days = Array.from({ length: 7 }, (_, i) => (i === 2 ? ['back'] : []));
    const res = await req(user, 'PUT', '/plan', { days });
    expect(res.statusCode).toBe(200);
    expect(res.json().plan.days[2]).toEqual(['back']);
    expect(res.json().plan.routines.every((r: unknown) => r === null)).toBe(true);
  });

  it('rejects unknown muscles, empty routines and backwards rep ranges', async () => {
    const user = await registerUser(ctx.app);
    const unknown = { name: 'X', exercises: [{ ...push.exercises[0], muscle: 'wings' }] };
    expect((await req(user, 'PUT', '/plan', { routines: weekWith(unknown) })).statusCode).toBe(400);
    const empty = { name: 'X', muscles: [], exercises: [] };
    expect((await req(user, 'PUT', '/plan', { routines: weekWith(empty) })).statusCode).toBe(400);
    const backwards = { name: 'X', exercises: [{ ...push.exercises[0], repMin: 12, repMax: 6 }] };
    expect((await req(user, 'PUT', '/plan', { routines: weekWith(backwards) })).statusCode).toBe(
      400,
    );
  });
});

describe('logging exercises', () => {
  it('stores ticked exercises with optional top sets, in order', async () => {
    const user = await registerUser(ctx.app);
    const exercises = [
      { name: 'Bench press', muscle: 'chest', weight: 100, unit: 'kg', reps: 5 },
      { name: 'Chest fly', muscle: 'chest' },
    ];
    const res = await req(user, 'PUT', '/logs/2026-11-25', {
      muscles: ['chest'],
      excused: false,
      exercises,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().day.exercises).toEqual(exercises);
  });

  it('leaves exercises alone when a write doesn’t mention them', async () => {
    const user = await registerUser(ctx.app);
    const exercises = [{ name: 'Bench press', muscle: 'chest' }];
    await req(user, 'PUT', '/logs/2026-11-25', { muscles: [], excused: false, exercises });
    const res = await req(user, 'PUT', '/logs/2026-11-25', { muscles: ['chest'], excused: false });
    expect(res.json().day.exercises).toEqual(exercises);
    const cleared = await req(user, 'PUT', '/logs/2026-11-25', {
      muscles: ['chest'],
      excused: false,
      exercises: [],
    });
    expect(cleared.json().day.exercises).toEqual([]);
  });

  it('rejects a weight without reps', async () => {
    const user = await registerUser(ctx.app);
    const res = await req(user, 'PUT', '/logs/2026-11-25', {
      muscles: [],
      excused: false,
      exercises: [{ name: 'Bench press', muscle: 'chest', weight: 100 }],
    });
    expect(res.statusCode).toBe(400);
  });

  it('turns a better top set into a PR, and never duplicates one', async () => {
    const user = await registerUser(ctx.app);
    const log = (weight: number, reps: number, date = '2026-11-25') =>
      req(user, 'PUT', `/logs/${date}`, {
        muscles: [],
        excused: false,
        exercises: [{ name: 'Bench press', muscle: 'chest', weight, unit: 'kg', reps }],
      });
    await log(100, 5, '2026-11-23');
    await log(100, 5); // same set again: not a new PR
    await log(90, 8); // lighter: not a PR
    await log(102.5, 3); // heavier: PR
    const { prs } = (await req(user, 'GET', '/prs')).json();
    expect(
      prs.map((p: { weight: number; reps: number; achievedOn: string }) => [
        p.weight,
        p.reps,
        p.achievedOn,
      ]),
    ).toEqual(
      expect.arrayContaining([
        [100, 5, '2026-11-23'],
        [102.5, 3, '2026-11-25'],
      ]),
    );
    expect(prs).toHaveLength(2);
  });

  it('keeps users’ exercise logs apart', async () => {
    const a = await registerUser(ctx.app);
    const b = await registerUser(ctx.app);
    await req(a, 'PUT', '/logs/2026-11-25', {
      muscles: [],
      excused: false,
      exercises: [{ name: 'Bench press', muscle: 'chest', weight: 100, unit: 'kg', reps: 5 }],
    });
    const bLogs = (await req(b, 'GET', '/logs?from=2026-11-25&to=2026-11-25')).json();
    expect(bLogs.days[0].exercises).toEqual([]);
    expect((await req(b, 'GET', '/prs')).json().prs).toEqual([]);
  });
});
