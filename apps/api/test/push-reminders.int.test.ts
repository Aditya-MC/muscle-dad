import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PushPayload } from '@muscle-dad/shared';
import type { PushSender, PushTarget, SendResult } from '../src/lib/push-sender.js';
import {
  TEST_CRON_SECRET,
  createTestApp,
  registerUser,
  resetDb,
  type TestContext,
  type TestUser,
} from './helpers.js';

class FakeSender implements PushSender {
  readonly publicKey = 'BTestPublicKey';
  sent: Array<{ endpoint: string; payload: PushPayload }> = [];
  behaviour = new Map<string, 'gone' | 'fail'>();
  async send(target: PushTarget, payload: PushPayload): Promise<SendResult> {
    const b = this.behaviour.get(target.endpoint);
    if (b === 'gone') return { ok: false, gone: true, error: 'HTTP 410' };
    if (b === 'fail') return { ok: false, gone: false, error: 'HTTP 503' };
    // Small delay so concurrent job runs genuinely overlap.
    await new Promise((r) => setTimeout(r, 5));
    this.sent.push({ endpoint: target.endpoint, payload });
    return { ok: true };
  }
}

const sender = new FakeSender();
let clock = new Date('2026-11-25T12:00:00Z');
let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestApp({ now: () => clock, pushSender: sender });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  sender.sent = [];
  sender.behaviour.clear();
  clock = new Date('2026-11-25T12:00:00Z');
  await resetDb(ctx.handle);
});

const week = (map: Partial<Record<number, string[]>>) =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => map[d] ?? []);
const SETTINGS = {
  enabled: true,
  reminderTime: '07:00',
  quietStart: '22:00',
  quietEnd: '06:00',
  plannedReminder: true,
  neglectNudge: false,
  dadVoice: true,
};

let endpointN = 0;
async function setupUser(opts: {
  timezone: string;
  plan?: string[][];
  settings?: Partial<typeof SETTINGS>;
  planFrom?: string;
}): Promise<TestUser & { endpoint: string }> {
  const saved = clock;
  clock = new Date(opts.planFrom ?? '2026-10-01T12:00:00Z');
  const user = await registerUser(ctx.app, { timezone: opts.timezone });
  if (opts.plan) {
    await ctx.app.inject({
      method: 'PUT',
      url: '/api/v1/plan',
      headers: user.auth,
      payload: { days: opts.plan },
    });
  }
  clock = saved;
  await ctx.app.inject({
    method: 'PUT',
    url: '/api/v1/notification-settings',
    headers: user.auth,
    payload: { ...SETTINGS, ...opts.settings },
  });
  endpointN += 1;
  const endpoint = `https://push.example.com/sub/${endpointN}`;
  const sub = await ctx.app.inject({
    method: 'POST',
    url: '/api/v1/push/subscribe',
    headers: user.auth,
    payload: { endpoint, keys: { p256dh: 'p', auth: 'a' }, userAgent: 'test' },
  });
  expect(sub.statusCode).toBe(204);
  return { ...user, endpoint };
}

const runJob = (secret: string | null = TEST_CRON_SECRET, app = ctx.app) =>
  app.inject({
    method: 'POST',
    url: '/api/v1/jobs/reminders',
    headers: secret === null ? {} : { 'x-cron-secret': secret },
  });

describe('notification settings and subscriptions', () => {
  it('returns defaults, validates and persists settings per user', async () => {
    const a = await registerUser(ctx.app);
    const b = await registerUser(ctx.app);
    const get = (u: TestUser) =>
      ctx.app.inject({ method: 'GET', url: '/api/v1/notification-settings', headers: u.auth });
    expect((await get(a)).json()).toMatchObject({
      enabled: false,
      reminderTime: '07:00',
      dadVoice: true,
    });
    const bad = await ctx.app.inject({
      method: 'PUT',
      url: '/api/v1/notification-settings',
      headers: a.auth,
      payload: { ...SETTINGS, reminderTime: '25:00' },
    });
    expect(bad.statusCode).toBe(400);
    await ctx.app.inject({
      method: 'PUT',
      url: '/api/v1/notification-settings',
      headers: a.auth,
      payload: { ...SETTINGS, reminderTime: '18:30' },
    });
    expect((await get(a)).json().reminderTime).toBe('18:30');
    expect((await get(b)).json().reminderTime).toBe('07:00');
  });

  it('exposes the public key and isolates subscriptions', async () => {
    expect(
      (await ctx.app.inject({ method: 'GET', url: '/api/v1/push/public-key' })).json(),
    ).toEqual({
      publicKey: 'BTestPublicKey',
    });
    const a = await setupUser({ timezone: 'UTC' });
    const b = await registerUser(ctx.app);
    const steal = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/v1/push/subscribe',
      headers: b.auth,
      payload: { endpoint: a.endpoint },
    });
    expect(steal.statusCode).toBe(404);
    const mine = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/v1/push/subscribe',
      headers: a.auth,
      payload: { endpoint: a.endpoint },
    });
    expect(mine.statusCode).toBe(204);
    expect(
      (await ctx.app.inject({ method: 'POST', url: '/api/v1/push/subscribe', payload: {} }))
        .statusCode,
    ).toBe(401);
  });

  it('sends a test push and prunes gone subscriptions (404/410)', async () => {
    const a = await setupUser({ timezone: 'UTC' });
    const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/push/test', headers: a.auth });
    expect(res.json()).toEqual({ delivered: 1, failed: 0, removed: 0 });
    expect(sender.sent[0]?.payload).toMatchObject({ kind: 'test', url: '/today', tag: 'test' });

    sender.behaviour.set(a.endpoint, 'gone');
    expect(
      (await ctx.app.inject({ method: 'POST', url: '/api/v1/push/test', headers: a.auth })).json(),
    ).toEqual({
      delivered: 0,
      failed: 0,
      removed: 1,
    });
    const { rows } = await ctx.handle.pool.query(
      'select count(*)::int as n from push_subscriptions',
    );
    expect(rows[0]).toEqual({ n: 0 });
  });
});

describe('POST /jobs/reminders (acceptance 13)', () => {
  it('rejects a missing or wrong CRON_SECRET', async () => {
    expect((await runJob(null)).statusCode).toBe(401);
    expect((await runJob('wrong-secret-wrong-secret-0000')).statusCode).toBe(401);
    expect((await runJob()).statusCode).toBe(200);
  });

  it('fires at the user’s local reminder time within the grace window', async () => {
    // Tokyo is UTC+9. Wednesday 2026-11-25.
    await setupUser({ timezone: 'Asia/Tokyo', plan: week({ 2: ['chest', 'triceps'] }) });
    clock = new Date('2026-11-24T21:59:00Z'); // 06:59 Tokyo
    expect((await runJob()).json().sent).toBe(0);
    clock = new Date('2026-11-24T22:30:00Z'); // 07:30 Tokyo
    expect((await runJob()).json().sent).toBe(1);
    expect(sender.sent[0]?.payload).toMatchObject({
      kind: 'planned_reminder',
      body: 'Chest and Triceps are on the schedule today, champ.',
      url: '/today',
      tag: 'planned-2026-11-25',
    });
  });

  it('never fires after the grace window (no midnight surprises)', async () => {
    await setupUser({
      timezone: 'UTC',
      plan: week({ 2: ['chest'] }),
      settings: { reminderTime: '20:00' },
    });
    clock = new Date('2026-11-25T23:30:00Z');
    expect((await runJob()).json().sent).toBe(0);
  });

  it('skips users who already logged everything, and excused days', async () => {
    const u = await setupUser({ timezone: 'UTC', plan: week({ 2: ['chest', 'back'] }) });
    const ex = await setupUser({ timezone: 'UTC', plan: week({ 2: ['chest'] }) });
    clock = new Date('2026-11-25T07:10:00Z');
    await ctx.app.inject({
      method: 'PUT',
      url: '/api/v1/logs/2026-11-25',
      headers: u.auth,
      payload: { muscles: ['chest', 'back'], excused: false },
    });
    await ctx.app.inject({
      method: 'PUT',
      url: '/api/v1/logs/2026-11-25',
      headers: ex.auth,
      payload: { muscles: [], excused: true },
    });
    expect((await runJob()).json()).toMatchObject({ usersChecked: 2, sent: 0 });
  });

  it('only reminds about what is still left', async () => {
    const u = await setupUser({ timezone: 'UTC', plan: week({ 2: ['chest', 'back'] }) });
    clock = new Date('2026-11-25T07:10:00Z');
    await ctx.app.inject({
      method: 'PUT',
      url: '/api/v1/logs/2026-11-25',
      headers: u.auth,
      payload: { muscles: ['chest'], excused: false },
    });
    await runJob();
    expect(sender.sent[0]?.payload.body).toBe('Back is on the schedule today, champ.');
  });

  it('respects quiet hours', async () => {
    await setupUser({
      timezone: 'UTC',
      plan: week({ 2: ['chest'] }),
      settings: { quietStart: '06:00', quietEnd: '08:00' },
    });
    clock = new Date('2026-11-25T07:30:00Z');
    expect((await runJob()).json().sent).toBe(0);
    clock = new Date('2026-11-25T08:05:00Z');
    expect((await runJob()).json().sent).toBe(1);
  });

  it('handles DST boundaries (America/New_York spring forward)', async () => {
    // Sunday 2026-03-08: clocks jump 02:00 -> 03:00. 07:30 EDT = 11:30 UTC; the day before, 07:30 EST = 12:30 UTC.
    await setupUser({
      timezone: 'America/New_York',
      plan: week({ 5: ['chest'], 6: ['back'] }),
      planFrom: '2026-02-01T12:00:00Z',
    });
    clock = new Date('2026-03-07T12:30:00Z');
    expect((await runJob()).json().sent).toBe(1);
    clock = new Date('2026-03-08T10:59:00Z'); // 06:59 EDT
    expect((await runJob()).json().sent).toBe(0);
    clock = new Date('2026-03-08T11:30:00Z'); // 07:30 EDT
    expect((await runJob()).json().sent).toBe(1);
    expect(sender.sent.map((s) => s.payload.tag)).toEqual([
      'planned-2026-03-07',
      'planned-2026-03-08',
    ]);
  });

  it('sends each notification once even when called twice or concurrently', async () => {
    await setupUser({ timezone: 'UTC', plan: week({ 2: ['chest'] }) });
    await setupUser({ timezone: 'UTC', plan: week({ 2: ['back'] }) });
    clock = new Date('2026-11-25T07:30:00Z');
    const results = await Promise.all([runJob(), runJob(), runJob(), runJob()]);
    expect(results.every((r) => r.statusCode === 200)).toBe(true);
    expect(sender.sent).toHaveLength(2);
    await runJob();
    expect(sender.sent).toHaveLength(2);
  });

  it('adds at most one neglect nudge and never more than 2 notifications a day', async () => {
    // Chest planned every Monday since October, never logged -> "missed".
    await setupUser({
      timezone: 'UTC',
      plan: week({ 0: ['chest'], 2: ['back'] }),
      settings: { neglectNudge: true },
    });
    clock = new Date('2026-11-25T07:30:00Z');
    const first = (await runJob()).json();
    expect(first.sent).toBe(2);
    const kinds = sender.sent.map((s) => s.payload.kind).sort();
    expect(kinds).toEqual(['neglect_nudge', 'planned_reminder']);
    const nudge = sender.sent.find((s) => s.payload.kind === 'neglect_nudge');
    expect(nudge?.payload.body).toMatch(
      /^Your (chest|back) has been missing for \d+ days\. Dad noticed\.$/,
    );
    clock = new Date('2026-11-25T08:30:00Z');
    await runJob();
    expect(sender.sent).toHaveLength(2);
    const { rows } = await ctx.handle.pool.query('select count(*)::int as n from notification_log');
    expect(rows[0]).toEqual({ n: 2 });
  });

  it('uses plain copy when Dad voice is off', async () => {
    await setupUser({
      timezone: 'UTC',
      plan: week({ 2: ['chest'] }),
      settings: { dadVoice: false },
    });
    clock = new Date('2026-11-25T07:30:00Z');
    await runJob();
    expect(sender.sent[0]?.payload).toMatchObject({
      title: 'Today’s workout',
      body: 'Planned today: Chest.',
    });
  });

  it('releases the claim when delivery fails transiently, so a later ping retries', async () => {
    const u = await setupUser({ timezone: 'UTC', plan: week({ 2: ['chest'] }) });
    sender.behaviour.set(u.endpoint, 'fail');
    clock = new Date('2026-11-25T07:30:00Z');
    expect((await runJob()).json()).toMatchObject({ sent: 0, failed: 1 });
    sender.behaviour.clear();
    clock = new Date('2026-11-25T07:40:00Z');
    expect((await runJob()).json().sent).toBe(1);
  });

  it('works in bounded batches', async () => {
    for (let i = 0; i < 3; i += 1)
      await setupUser({ timezone: 'UTC', plan: week({ 2: ['chest'] }) });
    clock = new Date('2026-11-25T07:30:00Z');
    const small = await createTestApp({
      now: () => clock,
      pushSender: sender,
      reminderJob: { batchSize: 2 },
    });
    try {
      const res = (await runJob(TEST_CRON_SECRET, small.app)).json();
      expect(res).toMatchObject({ usersChecked: 3, sent: 3, hasMore: false });
      // A zero time budget stops after the first full batch and reports more work.
      const tiny = await createTestApp({
        now: () => clock,
        pushSender: sender,
        reminderJob: { batchSize: 2, timeBudgetMs: -1 },
      });
      try {
        expect((await runJob(TEST_CRON_SECRET, tiny.app)).json()).toMatchObject({
          usersChecked: 2,
          hasMore: true,
        });
      } finally {
        await tiny.close();
      }
    } finally {
      await small.close();
    }
  });
});
