/** Shared between the page and the service worker. */
export const API_CACHE = 'md-api';
export const MUSCLES_CACHE = 'md-muscles';
export const SYNC_TAG = 'md-outbox';

export const SW_MESSAGES = {
  skipWaiting: 'SKIP_WAITING',
  clearApiCaches: 'CLEAR_API_CACHES',
  /** SW -> page: please replay the outbox (Background Sync fired). */
  replayOutbox: 'REPLAY_OUTBOX',
  /** SW -> page: the push subscription changed. */
  resubscribe: 'PUSH_RESUBSCRIBE',
} as const;
