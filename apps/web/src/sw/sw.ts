/// <reference lib="webworker" />
/**
 * Service worker (vite-plugin-pwa injectManifest).
 * - Precaches the app shell so the app opens instantly and fully offline.
 * - Runtime caching: assets/fonts cache-first, GET /muscles stale-while-revalidate,
 *   GET /plan, /logs, /stats network-first with a short timeout and cache fallback.
 * - Never caches /auth/* or any non-GET request.
 * - Updates wait for user consent (SKIP_WAITING message).
 */
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { API_CACHE, MUSCLES_CACHE, SW_MESSAGES } from '../lib/sw-constants';
import { registerPushHandlers } from './push';
import { registerSyncHandlers } from './sync';

declare const self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
clientsClaim();

// SPA navigations are served from the precached shell, except API routes.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }),
);

const isApi = (url: URL, path: string) =>
  url.origin === self.location.origin && url.pathname.startsWith(`/api/v1${path}`);
const only200 = {
  cacheWillUpdate: async ({ response }: { response: Response }) =>
    response.status === 200 ? response : null,
};

registerRoute(
  ({ url, request }) => request.method === 'GET' && isApi(url, '/muscles'),
  new StaleWhileRevalidate({ cacheName: MUSCLES_CACHE, plugins: [only200] }),
);

registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    (isApi(url, '/plan') ||
      isApi(url, '/logs') ||
      isApi(url, '/stats') ||
      isApi(url, '/catchup') ||
      isApi(url, '/prs')),
  new NetworkFirst({
    cacheName: API_CACHE,
    networkTimeoutSeconds: 4,
    plugins: [only200, new ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 30 * 24 * 3600 })],
  }),
);

// Static assets not in the precache (other font subsets, splash images): cache-first.
registerRoute(
  ({ request, url }) =>
    url.origin === self.location.origin &&
    !url.pathname.startsWith('/api/') &&
    ['font', 'image', 'style', 'script'].includes(request.destination),
  new CacheFirst({
    cacheName: 'md-static',
    plugins: [only200, new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 60 * 24 * 3600 })],
  }),
);

self.addEventListener('message', (event) => {
  const data = event.data as { type?: string } | undefined;
  if (data?.type === SW_MESSAGES.skipWaiting) void self.skipWaiting();
  if (data?.type === SW_MESSAGES.clearApiCaches) {
    event.waitUntil(Promise.all([caches.delete(API_CACHE), caches.delete(MUSCLES_CACHE)]));
  }
});

registerSyncHandlers(self);
registerPushHandlers(self);
