# Muscle Dad

A mobile-first, installable gym consistency tracker. Set which muscles you train on each
weekday, tick off what you actually did (per muscle), and see which muscles you keep missing.
Muscle Dad, a supportive dad who notices what you skip, provides the commentary. The numbers are
always real.

## Quick start

```sh
pnpm install
docker compose up -d          # or, without Docker: pnpm db:embedded (Postgres on :5433, see .env.example)
cp .env.example .env
pnpm dev                      # API http://localhost:3000, web http://localhost:5173
```

Migrations and the muscle seed run automatically when the API starts.

## Scripts

| Script                                         | What it does                                                                         |
| ---------------------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm dev`                                     | API (tsx watch) + web (Vite) with `/api` proxied                                     |
| `pnpm build`                                   | Production build: `apps/api/dist` (tsup) and `apps/web/dist` (Vite + service worker) |
| `pnpm start`                                   | Production server: migrate, then serve API + web on one origin                       |
| `pnpm lint` / `pnpm typecheck` / `pnpm format` | ESLint, `tsc -b`, Prettier                                                           |
| `pnpm test`                                    | Unit tests (shared logic, API units, web components)                                 |
| `pnpm test:integration`                        | API against real Postgres (`DATABASE_URL_TEST`, or embedded Postgres)                |
| `pnpm test:e2e`                                | Playwright on mobile viewports against the production build                          |
| `pnpm db:generate` / `pnpm db:migrate`         | Drizzle SQL migrations                                                               |
| `pnpm db:embedded`                             | Local Postgres without Docker                                                        |
| `pnpm icons` / `pnpm splash`                   | Regenerate PWA icons and iOS splash screens from `assets/mascot.svg`                 |
| `pnpm vapid:generate`                          | New Web Push VAPID key pair                                                          |

## Architecture

```
apps/web  ──►  apps/api (Fastify)  ──►  Postgres (Neon)
   │              │  routes → services → repositories (Drizzle)
   │              └─ serves apps/web/dist in production (one origin)
   └─ service worker: precache, runtime caching, push; IndexedDB outbox for offline writes
packages/shared: Zod schemas, stats/verdict rules, timezone helpers, copy catalog
```

- **Plans are versioned.** Editing applies from today in your timezone; past stats keep the
  plan that was in effect then.
- **Logging is per muscle.** Today's unticked muscles are pending, not missed. Excused days are
  excluded from every stat.
- **Offline-first.** Writes go to an IndexedDB outbox and replay on reconnect, with
  last-write-wins per date resolved on the server. See [docs/offline.md](docs/offline.md).
- **Auth:** argon2id hashes, a 15-minute access JWT held in memory, and a rotating refresh token
  in an httpOnly, Secure, SameSite=Strict cookie (stored hashed, with reuse detection).
- **Reminders:** Web Push (VAPID). An external cron calls `POST /api/v1/jobs/reminders`; sends
  are claimed atomically so they're never duplicated.

## Docs

- [docs/deployment.md](docs/deployment.md): Render + Neon + cron-job.org, env vars, free-tier caveats
- [docs/offline.md](docs/offline.md): caching, outbox, conflict rule
- [docs/pwa-testing.md](docs/pwa-testing.md): manual checklist for real iPhone and Android devices
- [CLAUDE.md](CLAUDE.md): conventions and business rules
