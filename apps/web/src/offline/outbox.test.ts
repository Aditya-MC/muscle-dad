import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { LogsResponse } from '@muscle-dad/shared';
import { outbox, overlayPending } from './outbox';
import { tokenStore } from '../lib/api';

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
let handler: Handler;
const calls: Array<{ method: string; url: string; body: unknown }> = [];

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
const ok = (date: string) =>
  json(200, {
    applied: true,
    day: {
      date,
      planned: [],
      muscles: [],
      excused: false,
      note: null,
      logged: true,
      updatedAt: null,
    },
  });

function setOnline(v: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
}

beforeEach(async () => {
  calls.length = 0;
  handler = (url) => ok(url.split('/logs/')[1]?.split('?')[0] ?? '');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input);
      calls.push({
        method: init.method ?? 'GET',
        url,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      return handler(url, init);
    }),
  );
  tokenStore.set('token');
  setOnline(true);
  outbox.configure(new QueryClient());
  await outbox.clear();
  await outbox.setUser('user-a');
  await outbox.flush();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const put = (date: string, muscles: string[]) =>
  outbox.enqueue({
    kind: 'putLog',
    date,
    body: { muscles, excused: false, clientUpdatedAt: new Date().toISOString() },
  });

describe('outbox', () => {
  it('sends immediately when online and empties the queue', async () => {
    await put('2026-11-25', ['chest']);
    await outbox.flush();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(['PUT /api/v1/logs/2026-11-25']);
    expect(outbox.getState().pending).toBe(0);
  });

  it('queues offline, persists across a reload, and replays in order when back online', async () => {
    setOnline(false);
    await put('2026-11-23', ['chest']);
    await put('2026-11-24', ['back']);
    expect(calls).toHaveLength(0);
    expect(outbox.getState().pending).toBe(2);

    // Simulate an app restart: state is reloaded from IndexedDB.
    await outbox.setUser('user-a');
    expect(outbox.getState().pending).toBe(2);

    setOnline(true);
    await outbox.flush();
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/logs/2026-11-23', '/api/v1/logs/2026-11-24']);
    expect(outbox.getState().pending).toBe(0);
  });

  it('collapses multiple queued changes for the same date to the newest', async () => {
    setOnline(false);
    await put('2026-11-25', ['chest']);
    await put('2026-11-25', ['chest', 'back']);
    expect(outbox.getState().pending).toBe(1);
    setOnline(true);
    await outbox.flush();
    expect(calls).toHaveLength(1);
    expect((calls[0]?.body as { muscles: string[] }).muscles).toEqual(['chest', 'back']);
  });

  it('keeps entries on transient failures (server asleep, 503) and retries later', async () => {
    handler = () => json(503, { error: { code: 'unavailable', message: 'waking' } });
    await put('2026-11-25', ['chest']);
    await outbox.flush();
    expect(outbox.getState().pending).toBe(1);
    expect(outbox.getState().failed).toHaveLength(0);
    handler = (url) => ok(url.split('/logs/')[1] ?? '');
    await outbox.flush();
    expect(outbox.getState().pending).toBe(0);
  });

  it('surfaces permanent 4xx failures instead of dropping them, and continues with the rest', async () => {
    const events: string[] = [];
    const off = outbox.onEvent((e) => events.push(e.type));
    handler = (url) =>
      url.includes('2026-11-20')
        ? json(400, { error: { code: 'future_date', message: 'Nope' } })
        : ok(url.split('/logs/')[1] ?? '');
    setOnline(false);
    await put('2026-11-20', ['chest']);
    await put('2026-11-21', ['back']);
    setOnline(true);
    await outbox.flush();
    off();
    const s = outbox.getState();
    expect(s.pending).toBe(0);
    expect(s.failed).toHaveLength(1);
    expect(s.failed[0]).toMatchObject({
      endpoint: 'PUT /logs/2026-11-20',
      lastError: 'Nope',
      status: 'failed',
    });
    expect(events).toEqual(['failed', 'synced']);

    await outbox.discard(s.failed[0]?.id ?? '');
    expect(outbox.getState().failed).toHaveLength(0);
  });

  it('overlays pending changes onto fetched logs', async () => {
    setOnline(false);
    await put('2026-11-25', ['chest']);
    const res: LogsResponse = {
      today: '2026-11-25',
      days: [
        {
          date: '2026-11-25',
          planned: ['chest'],
          muscles: [],
          exercises: [],
          excused: false,
          note: null,
          logged: false,
          updatedAt: null,
          extras: [],
        },
      ],
    };
    expect(overlayPending(res).days[0]).toMatchObject({ muscles: ['chest'], logged: true });
  });

  it('never exposes another user’s queue (acceptance 10)', async () => {
    setOnline(false);
    await put('2026-11-25', ['chest']);
    await outbox.setUser('user-b');
    expect(outbox.getState().pending).toBe(0);
    await outbox.setUser('user-a');
    expect(outbox.getState().pending).toBe(0); // deleted on the switch, not just hidden
  });

  it('clear() wipes everything (logout)', async () => {
    setOnline(false);
    await put('2026-11-25', ['chest']);
    await outbox.clear();
    expect(outbox.getState().pending).toBe(0);
  });
});
