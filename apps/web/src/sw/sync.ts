/// <reference lib="webworker" />
import { SW_MESSAGES, SYNC_TAG } from '../lib/sw-constants';

interface SyncEvent extends ExtendableEvent {
  tag: string;
}

/**
 * Background Sync: when connectivity returns, ask any open page to replay the outbox. The
 * queue itself (and the access token needed to send it) lives in the page, so the SW only
 * nudges. If no page is open, the replay happens on next app open (online/foreground hooks).
 */
export function registerSyncHandlers(self: ServiceWorkerGlobalScope): void {
  self.addEventListener('sync', (event) => {
    const e = event as SyncEvent;
    if (e.tag !== SYNC_TAG) return;
    e.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        for (const c of clients) c.postMessage({ type: SW_MESSAGES.replayOutbox });
      }),
    );
  });
}
