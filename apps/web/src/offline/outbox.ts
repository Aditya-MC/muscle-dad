/**
 * Offline mutation queue ("outbox") in IndexedDB.
 *
 * - Every day-log change is written here first, then replayed in order. A log made in a
 *   signal-free gym is never lost; the queue survives reloads, updates and app restarts.
 * - Replay triggers: enqueue, `online`, app foreground, Background Sync (via the SW), app start,
 *   and a backoff timer (iOS has no Background Sync).
 * - Mutations are idempotent PUT/DELETEs carrying `clientUpdatedAt`; the server resolves
 *   conflicts last-write-wins per date. Newer queued changes for a date supersede older ones.
 * - Network errors, 5xx, 401 (session not yet restored) and 429 keep the entry and retry
 *   later. Other 4xx are permanent: the entry is marked failed and surfaced, never dropped
 *   silently. The user can retry or discard failed entries.
 * - Entries are tagged with the user id; switching accounts or logging out clears them.
 * - The schema is versioned (`v`) so future changes can migrate stored entries.
 */
import { useSyncExternalStore } from 'react';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { QueryClient } from '@tanstack/react-query';
import type { DayEntry, LogsResponse, PutLogBody, PutLogResponse } from '@muscle-dad/shared';
import { ApiError, NetworkError, api } from '../lib/api';
import { onClearUserData } from '../lib/session';
import { SYNC_TAG } from '../lib/sw-constants';

export const OUTBOX_SCHEMA_VERSION = 1;

export type OutboxOp =
  | { kind: 'putLog'; date: string; body: PutLogBody }
  | { kind: 'deleteLog'; date: string; clientUpdatedAt: string };

export interface OutboxEntry {
  /** Client-generated id. */
  id: string;
  v: number;
  seq: number;
  userId: string;
  /** Human-readable endpoint, e.g. "PUT /logs/2026-11-25". */
  endpoint: string;
  op: OutboxOp;
  createdAt: string;
  retries: number;
  status: 'pending' | 'failed';
  lastError?: string;
}

interface OutboxDB extends DBSchema {
  outbox: { key: string; value: OutboxEntry; indexes: { seq: number } };
}

export type OutboxEvent =
  | {
      type: 'synced';
      count: number;
      /** Some entries waited (offline or retried). */ delayed: boolean;
    }
  | { type: 'failed'; message: string; entry: OutboxEntry };

export interface OutboxState {
  pending: number;
  failed: OutboxEntry[];
  syncing: boolean;
}

const DB_NAME = 'md-offline';

let dbPromise: Promise<IDBPDatabase<OutboxDB>> | null = null;
function db(): Promise<IDBPDatabase<OutboxDB>> {
  dbPromise ??= openDB<OutboxDB>(DB_NAME, 1, {
    upgrade(database) {
      const store = database.createObjectStore('outbox', { keyPath: 'id' });
      store.createIndex('seq', 'seq');
    },
  });
  return dbPromise;
}

let entries: OutboxEntry[] = [];
let currentUser: string | null = null;
let queryClient: QueryClient | null = null;
let state: OutboxState = { pending: 0, failed: [], syncing: false };
let flushing: Promise<void> | null = null;
let rerun = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let ready: Promise<void> = Promise.resolve();
const stateListeners = new Set<() => void>();
const eventListeners = new Set<(e: OutboxEvent) => void>();

function mine(): OutboxEntry[] {
  return entries.filter((e) => e.userId === currentUser).sort((a, b) => a.seq - b.seq);
}

function publish(patch: Partial<OutboxState> = {}): void {
  const list = mine();
  state = {
    ...state,
    pending: list.filter((e) => e.status === 'pending').length,
    failed: list.filter((e) => e.status === 'failed'),
    ...patch,
  };
  for (const l of stateListeners) l();
}

function emit(e: OutboxEvent): void {
  for (const l of eventListeners) l(e);
}

/** Loads stored entries, migrating or surfacing anything from an unknown schema version. */
async function load(): Promise<void> {
  try {
    const all = await (await db()).getAll('outbox');
    entries = all.map((e) =>
      e.v === OUTBOX_SCHEMA_VERSION
        ? e
        : {
            ...e,
            v: OUTBOX_SCHEMA_VERSION,
            status: 'failed' as const,
            lastError: 'Saved by an older app version',
          },
    );
  } catch {
    entries = [];
  }
  publish();
}

const dateOf = (op: OutboxOp) => op.date;

export function sendOp(op: OutboxOp): Promise<PutLogResponse> {
  return op.kind === 'putLog'
    ? api<PutLogResponse>(`/logs/${op.date}`, {
        method: 'PUT',
        body: op.body,
        retries: 1,
        timeoutMs: 30_000,
      })
    : api<PutLogResponse>(
        `/logs/${op.date}?clientUpdatedAt=${encodeURIComponent(op.clientUpdatedAt)}`,
        { method: 'DELETE', retries: 1, timeoutMs: 30_000 },
      );
}

function endpointOf(op: OutboxOp): string {
  return op.kind === 'putLog' ? `PUT /logs/${op.date}` : `DELETE /logs/${op.date}`;
}

/** Overlays queued (not yet synced) changes on a logs response, so the UI reflects them. */
export function overlayPending(res: LogsResponse): LogsResponse {
  const list = mine().filter((e) => e.status === 'pending');
  if (list.length === 0) return res;
  const latest = new Map<string, OutboxEntry>();
  for (const e of list) latest.set(dateOf(e.op), e);
  return {
    ...res,
    days: res.days.map((d): DayEntry => {
      const e = latest.get(d.date);
      if (!e) return d;
      if (e.op.kind === 'deleteLog') {
        return {
          ...d,
          logged: false,
          excused: false,
          note: null,
          muscles: [],
          exercises: [],
          updatedAt: null,
        };
      }
      const { body } = e.op;
      return {
        ...d,
        logged: true,
        excused: body.excused,
        muscles: body.muscles,
        note: body.note === undefined ? d.note : body.note,
        exercises: body.exercises ?? d.exercises,
        updatedAt: body.clientUpdatedAt ?? d.updatedAt,
      };
    }),
  };
}

function scheduleRetry(attempt: number): void {
  if (retryTimer) clearTimeout(retryTimer);
  const delay = Math.min(60_000, 2_000 * 2 ** Math.min(attempt, 5));
  retryTimer = setTimeout(() => void outbox.flush(), delay);
}

async function requestBackgroundSync(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker?.ready;
    const sync = (
      reg as ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } }
    )?.sync;
    await sync?.register(SYNC_TAG);
  } catch {
    // Not supported (iOS) or not permitted: online/foreground listeners cover replay.
  }
}

async function runFlush(): Promise<void> {
  await ready;
  if (!currentUser) return;
  publish({ syncing: true });
  let synced = 0;
  let delayed = false;
  try {
    for (const entry of mine()) {
      if (entry.status !== 'pending') continue;
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
      try {
        const res = await sendOp(entry.op);
        await (await db()).delete('outbox', entry.id);
        entries = entries.filter((e) => e.id !== entry.id);
        synced += 1;
        if (entry.retries > 0 || Date.now() - Date.parse(entry.createdAt) > 5_000) delayed = true;
        // If a newer write won on the server, adopt the server's version of the day.
        if (!res.applied && queryClient) {
          queryClient.setQueriesData<LogsResponse>({ queryKey: ['logs'] }, (old) =>
            old
              ? { ...old, days: old.days.map((d) => (d.date === res.day.date ? res.day : d)) }
              : old,
          );
        }
      } catch (err) {
        const permanent = err instanceof ApiError && err.isPermanent;
        const updated: OutboxEntry = {
          ...entry,
          retries: entry.retries + 1,
          lastError: err instanceof Error ? err.message : 'Unknown error',
          status: permanent ? 'failed' : 'pending',
        };
        await (await db()).put('outbox', updated);
        entries = entries.map((e) => (e.id === entry.id ? updated : e));
        if (permanent) {
          emit({ type: 'failed', message: updated.lastError ?? 'Failed', entry: updated });
          continue; // other entries may still succeed
        }
        if (!(err instanceof NetworkError)) scheduleRetry(updated.retries);
        else void requestBackgroundSync();
        break; // transient: keep order, try again later
      }
    }
  } finally {
    publish({ syncing: false });
  }
  if (synced > 0) {
    void queryClient?.invalidateQueries({ queryKey: ['logs'] });
    void queryClient?.invalidateQueries({ queryKey: ['stats'] });
    // Logged top sets can become PRs on the server.
    void queryClient?.invalidateQueries({ queryKey: ['prs'] });
    emit({ type: 'synced', count: synced, delayed });
  }
}

export const outbox = {
  configure(qc: QueryClient): void {
    queryClient = qc;
  },

  /** Sets the signed-in user. Entries belonging to anyone else are deleted. */
  async setUser(userId: string | null): Promise<void> {
    currentUser = userId;
    ready = (async () => {
      await load();
      const foreign = entries.filter((e) => e.userId !== userId);
      if (userId && foreign.length > 0) {
        const database = await db();
        await Promise.all(foreign.map((e) => database.delete('outbox', e.id)));
        entries = entries.filter((e) => e.userId === userId);
      }
      publish();
    })();
    await ready;
    if (userId) void outbox.flush();
  },

  async enqueue(op: OutboxOp): Promise<void> {
    await ready;
    if (!currentUser) return;
    const database = await db();
    // A newer change for the same date supersedes queued older ones (LWW anyway).
    const superseded = mine().filter((e) => e.status === 'pending' && dateOf(e.op) === op.date);
    await Promise.all(superseded.map((e) => database.delete('outbox', e.id)));
    entries = entries.filter((e) => !superseded.includes(e));
    const entry: OutboxEntry = {
      id: crypto.randomUUID(),
      v: OUTBOX_SCHEMA_VERSION,
      seq: Date.now() * 1000 + Math.floor(Math.random() * 1000),
      userId: currentUser,
      endpoint: endpointOf(op),
      op,
      createdAt: new Date().toISOString(),
      retries: 0,
      status: 'pending',
    };
    await database.put('outbox', entry);
    entries.push(entry);
    publish();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      void requestBackgroundSync();
      return;
    }
    void outbox.flush();
  },

  /**
   * Replays the queue. Single-flight; a request arriving mid-flush schedules one more pass so
   * conditions that changed meanwhile (back online, new entries) are never missed.
   */
  flush(): Promise<void> {
    if (flushing) {
      rerun = true;
      return flushing;
    }
    flushing = (async () => {
      do {
        rerun = false;
        await runFlush();
      } while (rerun);
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  },

  /** Re-queues failed entries and replays. */
  async retryFailed(): Promise<void> {
    const database = await db();
    const failed = mine().filter((e) => e.status === 'failed');
    for (const e of failed) {
      const updated = { ...e, status: 'pending' as const };
      await database.put('outbox', updated);
      entries = entries.map((x) => (x.id === e.id ? updated : x));
    }
    publish();
    await outbox.flush();
  },

  async discard(id: string): Promise<void> {
    await (await db()).delete('outbox', id);
    entries = entries.filter((e) => e.id !== id);
    publish();
    void queryClient?.invalidateQueries({ queryKey: ['logs'] });
  },

  /** Deletes every entry (logout, account switch, explicit discard). */
  async clear(): Promise<void> {
    try {
      await (await db()).clear('outbox');
    } catch {
      // ignore
    }
    entries = [];
    publish();
  },

  overlayPending,

  getState: (): OutboxState => state,
  subscribe(fn: () => void): () => void {
    stateListeners.add(fn);
    return () => stateListeners.delete(fn);
  },
  onEvent(fn: (e: OutboxEvent) => void): () => void {
    eventListeners.add(fn);
    return () => eventListeners.delete(fn);
  },
};

onClearUserData(() => outbox.clear(), 'outbox');

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void outbox.flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void outbox.flush();
  });
}

export function useOutbox(): OutboxState {
  return useSyncExternalStore(outbox.subscribe, outbox.getState, outbox.getState);
}
