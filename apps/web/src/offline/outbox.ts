import type { QueryClient } from '@tanstack/react-query';
import type { PutLogBody, PutLogResponse } from '@muscle-dad/shared';
import { api } from '../lib/api';

export type OutboxOp =
  | { kind: 'putLog'; date: string; body: PutLogBody }
  | { kind: 'deleteLog'; date: string; clientUpdatedAt: string };

type Listener = (event: { type: 'synced' } | { type: 'failed'; message: string }) => void;

let queryClient: QueryClient | null = null;
const listeners = new Set<Listener>();

export async function sendOp(op: OutboxOp): Promise<PutLogResponse> {
  return op.kind === 'putLog'
    ? api<PutLogResponse>(`/logs/${op.date}`, { method: 'PUT', body: op.body })
    : api<PutLogResponse>(
        `/logs/${op.date}?clientUpdatedAt=${encodeURIComponent(op.clientUpdatedAt)}`,
        { method: 'DELETE' },
      );
}

/** Mutation outbox. Phase 7: sends immediately. Replaced by the IndexedDB queue later. */
export const outbox = {
  configure(qc: QueryClient) {
    queryClient = qc;
  },
  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  async enqueue(op: OutboxOp): Promise<void> {
    try {
      await sendOp(op);
      void queryClient?.invalidateQueries({ queryKey: ['stats'] });
      for (const l of listeners) l({ type: 'synced' });
    } catch (err) {
      for (const l of listeners)
        l({ type: 'failed', message: err instanceof Error ? err.message : 'Failed' });
    }
  },
};
