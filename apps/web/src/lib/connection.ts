import { useSyncExternalStore } from 'react';

/**
 * Connectivity state for the UI: browser online/offline, and whether some request has been
 * waiting long enough that the server is probably waking up (Render free tier cold start).
 */
export interface ConnectionState {
  online: boolean;
  /** Number of requests currently waiting longer than the "slow" threshold. */
  slow: number;
}

let state: ConnectionState = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  slow: 0,
};
const listeners = new Set<() => void>();

function set(next: Partial<ConnectionState>): void {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => set({ online: true }));
  window.addEventListener('offline', () => set({ online: false }));
}

export const connection = {
  get: () => state,
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  slowStart: () => set({ slow: state.slow + 1 }),
  slowEnd: () => set({ slow: Math.max(0, state.slow - 1) }),
  /** A response arrived, so the server is reachable even if `navigator.onLine` lied. */
  reachable: () => {
    if (!state.online) set({ online: true });
  },
};

export function useConnection(): ConnectionState {
  return useSyncExternalStore(connection.subscribe, connection.get, connection.get);
}
