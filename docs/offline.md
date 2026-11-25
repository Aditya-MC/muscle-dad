# Offline behaviour

The server is the source of truth. A change made with no signal must never be lost.

## Layers

| Layer           | What                                                                         | Where                                                |
| --------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------- |
| App shell       | HTML, JS, CSS, icons and Latin font subsets, precached at install            | `apps/web/src/sw/sw.ts` (Workbox `precacheAndRoute`) |
| Reference data  | `GET /api/v1/muscles`, stale-while-revalidate                                | cache `md-muscles`                                   |
| User data reads | `GET /plan`, `/logs`, `/stats`, network-first with a 4 s timeout, then cache | cache `md-api` (200s only, 30 days, 120 entries)     |
| Writes          | Day log PUT/DELETE go through the IndexedDB outbox                           | `apps/web/src/offline/outbox.ts`                     |
| Never cached    | `/api/v1/auth/*` and every non-GET request                                   | n/a                                                  |

The plan editor saves online only. If you're offline it says so; nothing is silently dropped.

## Outbox (offline mutation queue)

- **Storage:** IndexedDB database `md-offline`, store `outbox`. Each entry has a client id, a
  schema version `v`, an ordering `seq`, the `userId`, a readable `endpoint`, the operation
  payload, `createdAt`, `retries`, `status` (`pending` or `failed`) and `lastError`.
- **Write path:** `saveDay()` first updates the TanStack Query cache optimistically, then
  enqueues. A newer queued change for the same date replaces older pending ones.
- **Replay:** in `seq` order, triggered by enqueue, `online`, the app returning to the
  foreground, app start, Background Sync (`sync` event, tag `md-outbox`; the service worker
  asks open pages to replay), and a backoff timer from 2 s up to 60 s. iOS has no Background
  Sync, so the online and foreground triggers cover it.
- **Overlay:** pending changes are overlaid on every `GET /logs` result. A refetch, a reload,
  or a stale cached response never hides your unsynced work.
- **Failures:**
  - Network errors, 5xx, 429 and a 401 while the session is being restored are transient. The
    entry stays, and replay stops to preserve order.
  - Any other 4xx is permanent. The entry is marked `failed`, a toast and a status-bar alert
    appear, and the user can retry or discard it. It's never dropped silently.
- **Schema versioning:** entries stored by an unknown version are kept and marked failed, so
  the user can see them, instead of being replayed blindly.

## Conflict rule: last-write-wins per date

`PUT /logs/:date` and `DELETE /logs/:date` carry `clientUpdatedAt`, the time the change was
made on the device. The server clamps it to its own clock, so a fast device clock can't lock out
later writes. It then runs one atomic statement:

```sql
insert ... on conflict (user_id, log_date) do update ... where day_logs.updated_at <= excluded.updated_at
```

If a newer write already exists, the response has `applied: false` plus the server's version
of the day, and the client adopts it. Because every operation is a full-state PUT or a DELETE,
replays are idempotent.

## Sessions and privacy

- Logging out, or signing in as a different user, wipes the outbox, the TanStack Query cache
  and both API caches (`md-api`, `md-muscles`). Acceptance 10.
- Logout warns first if unsynced changes exist and offers "Sync now".
- If the refresh token expires on its own, the outbox is kept and replays when the same user
  signs back in. A different user clears it.
- Opening the app offline signs you in from the cached profile (`md.user`), so you can keep
  logging. The session is re-validated when the network returns. Refreshes are single-flight
  across the app, because the refresh token rotates on every use.

## Storage durability

After install, the app calls `navigator.storage.persist()`. iOS may still evict storage for
apps that aren't used for a while, so the outbox is drained as soon as a connection exists,
and the app never relies on local data as the only copy for long.

## Cold starts

The API client waits up to 70 s per attempt and retries idempotent requests with backoff. After
3 s without a response the status bar shows "Dad’s waking up. Give him a minute." Logging still
works meanwhile, because writes go through the outbox.

## Updates

The new service worker waits until you tap "Reload". The app never reloads on its own, so an
edit in progress is never interrupted. Before reloading it tries to flush the outbox; the queue
lives in IndexedDB, so unsynced changes survive the update either way. "Reset app cache" in
Settings unregisters the service worker and clears Cache Storage. It keeps the outbox unless you
explicitly tick "discard".
