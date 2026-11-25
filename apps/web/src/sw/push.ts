/// <reference lib="webworker" />
import { PushPayloadSchema } from '@muscle-dad/shared';
import { SW_MESSAGES } from '../lib/sw-constants';

/**
 * Shows pushed notifications, focuses or opens the app on click (deep link from data.url),
 * and asks the page to re-subscribe if the browser rotates the subscription.
 */
export function registerPushHandlers(self: ServiceWorkerGlobalScope): void {
  self.addEventListener('push', (event) => {
    let data: unknown = null;
    try {
      data = event.data?.json();
    } catch {
      data = null;
    }
    const parsed = PushPayloadSchema.safeParse(data);
    const payload = parsed.success
      ? parsed.data
      : {
          kind: 'test' as const,
          title: 'Muscle Dad',
          body: event.data?.text() ?? '',
          tag: 'generic',
          url: '/today',
        };
    event.waitUntil(
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: payload.tag,
        data: { url: payload.url },
      }),
    );
  });

  self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const raw = (event.notification.data as { url?: string } | null)?.url ?? '/today';
    // Only same-origin paths.
    const target = new URL(raw.startsWith('/') ? raw : '/today', self.location.origin).href;
    event.waitUntil(
      (async () => {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of windows) {
          if (new URL(client.url).origin !== self.location.origin) continue;
          const focused = await client.focus();
          await focused.navigate(target).catch(() => undefined);
          return;
        }
        await self.clients.openWindow(target);
      })(),
    );
  });

  self.addEventListener('pushsubscriptionchange', (event) => {
    // The page holds the auth token, so it re-subscribes and re-registers with the API.
    (event as ExtendableEvent).waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        for (const c of clients) c.postMessage({ type: SW_MESSAGES.resubscribe });
      }),
    );
  });
}
