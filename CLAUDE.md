# Muscle Dad: notes for future sessions

Mobile-first, installable PWA gym consistency tracker. You plan which muscles you train on each
weekday, log what you actually did per muscle, and see hit rates and verdicts. The persona is
"Muscle Dad". Humour lives only in copy, never in numbers.

## Commands

```sh
pnpm install                 # install everything (pnpm 9, Node >= 20.11)
docker compose up -d         # local Postgres on :5432 (optional, see "Database" below)
pnpm dev                     # API on :3000 (tsx watch) + web on :5173 (Vite, proxies /api)
pnpm lint | pnpm typecheck   # ESLint (flat config) | tsc -b over project references
pnpm test                    # unit tests: shared, api (src/**/*.test.ts), web (jsdom)
pnpm test:integration        # API tests against real Postgres (apps/api/test/**/*.int.test.ts)
pnpm test:e2e                # Playwright, mobile viewports (apps/web/e2e)
pnpm build                   # api -> apps/api/dist (tsup), web -> apps/web/dist (Vite + SW)
pnpm start                   # production server: migrations on boot, then serve API + web
pnpm start:local             # same, reading ./.env (pnpm start expects real env vars)
pnpm db:generate             # drizzle-kit: generate SQL migration from apps/api/src/db/schema.ts
pnpm db:migrate              # apply migrations (uses DATABASE_URL_UNPOOLED, advisory lock)
pnpm icons | pnpm splash     # regenerate PWA icons / iOS splash screens from assets/mascot.svg
pnpm vapid:generate          # print a new VAPID key pair for Web Push
pnpm db:embedded             # Postgres without Docker on :5433 (data in ./.pg-dev)
pnpm check:bundle            # initial JS budget (<= 150 KB gzip), run after pnpm build
pnpm lhci                    # Lighthouse CI (mobile) against the built app; needs DATABASE_URL
```

E2E (`pnpm test:e2e`) runs Playwright against the **production build** served by the API on
:3100. Run `pnpm build` first. It needs Postgres at `E2E_DATABASE_URL` (default: the embedded dev
DB on :5433). Projects: `mobile-chrome` and `mobile-safari`. WebKit doesn't run on some Windows
hosts (missing `javascriptcore.dll`), so use `--project=mobile-chrome` locally; CI runs both.
Tests tagged `@chromium-only` (service worker, CDP installability) skip WebKit.

Single package: `pnpm --filter @muscle-dad/api test`, or run `pnpm vitest run path/to/file` inside a package.

## Database

- Integration tests use `DATABASE_URL_TEST` if set (CI uses a Postgres service container).
  Otherwise they start a throwaway **embedded Postgres** (the `embedded-postgres` package, real
  binaries) in a temp dir. No Docker is needed on dev machines.
- Runtime uses `DATABASE_URL` (Neon **pooled**, PgBouncer transaction mode). Migrations and the
  migration advisory lock use `DATABASE_URL_UNPOOLED` (direct). Session advisory locks don't work
  through the pooler.

## Layout

```
packages/shared   Zod schemas + types, pure stats/verdict logic, date/timezone helpers,
                  copy catalog (copy.ts), push payload schemas. TS source is consumed directly.
apps/api          Fastify 5. src/routes (HTTP only) -> src/services (business logic)
                  -> src/repositories (Drizzle). src/db (schema, migrate, seed).
                  drizzle/ = generated SQL migrations (committed).
apps/web          React 18 + Vite + Tailwind 4 + TanStack Query + React Router.
                  src/sw.ts = service worker (vite-plugin-pwa injectManifest).
                  src/offline = IndexedDB mutation queue. src/features/* = screens
                  (today, calendar, insights, prs, plan, settings).
                  components/BodyMap.tsx = original front/back figure; muscles are drawn
                  on the left half and mirrored.
scripts/          icons, splash, vapid key generation
docs/             deployment.md, offline.md, pwa-testing.md
```

## Conventions

- TypeScript strict, `noUncheckedIndexedAccess`. No `any` without a justifying comment.
- Validate at every boundary with the shared Zod schemas. API error shape:
  `{ error: { code, message, details? } }`.
- Every user query is scoped by the authenticated `userId` from the JWT. Never trust the client
  for identity. Cross-user access returns 404.
- Never log passwords, tokens, cookies or request bodies (pino redaction is configured).
- All user-facing strings come from `packages/shared/src/copy.ts`, which has `dad` and `plain`
  variants. Functional screens (timezone, export, delete account, precise errors) always use plain.
  Jokes always sit beside the real number.
- Conventional Commits (commitlint + husky). lint-staged runs ESLint and Prettier on commit.
- Dates are `YYYY-MM-DD` strings (Postgres `date`). "Today" is computed on the server in the
  user's IANA timezone. Weekday index: 0 = Monday ... 6 = Sunday.

## Design

Red and black (branch `design/minimal-premium`), no gradients anywhere: pure black canvas,
graphite surfaces without borders, Google Sans Flex (self-hosted, weight axis only, no italics) for text, Eurydice for headings when `apps/web/public/fonts/local/eurydice.ttf` exists (personal-use licence, so git-ignored; falls back to Google Sans Flex), one red (`accent`
#e10600 with white ink; `accent-fg` #ff4d4f for red text on black). Muscles use the same red
everywhere (`lib/muscleColors.ts`): solid when done, outline when pending. Status tokens stay in
the palette (good = white, warn = grey, bad = red) and always come with a symbol or text.
Today: red progress ring edge to edge with the body figure inside, title (routine name), three
stats, a full-width 2-column grid of rectangular muscle buttons and All Done / Excuse, one
catch-up line (full plan in a sheet), then today's routine as a checklist with top-set logging. Bottom bar is icon-only (labels are `sr-only`).
New devices default to the dark theme.

## Personal records

`personal_records` (per user, per muscle, free-text exercise, weight + kg/lb, reps, date).
`GET/POST/DELETE /api/v1/prs`. `packages/shared/src/prs.ts` has exercise suggestions, the
best-set logic (compares in kg, then reps; names are matched case/space-insensitively) and
`isNewPr`. Adding a PR needs a connection (it doesn't go through the outbox).

## Routines (packages/shared/src/routines.ts)

A plan is a week of routines: `PUT /plan { routines: (Routine | null)[7] }` (older clients may
still send `{ days }`). A routine is a name, the muscle groups the person picked (what Today
shows), and ordered exercises (`name`, primary `muscle`, `sets`, `repMin`–`repMax`). A day's
muscles are `routineMuscles` (picked plus every exercise's muscle), written to
`plan_version_muscles`, so stats, catch-up and reminders work on muscles unchanged. A routine may
have muscles and no exercises. Editor order: name, muscle groups, Add exercise, exercise list. Routines
are snapshotted per plan version (`plan_version_routines`, `plan_version_exercises`).

- `EXERCISE_LIBRARY` (built-in exercises, primary muscle) and `SPLIT_PRESETS` (PPL,
  Upper/Lower, Full body, Body part) with weekday layouts per days/week.
- Day logs carry `exercises` (ticked, optional top set). Omitting `exercises` in a PUT keeps the
  stored ones. `musclesFromExercises`: a routine muscle is done once all its exercises are ticked;
  muscle buttons stay as a manual override. A logged top set that beats the best becomes a PR
  (server side, in `services/logs.ts`).

## Catch-up planner (packages/shared/src/catchup.ts)

Deterministic algorithm, no AI. `planCatchUp` finds this week's misses (Monday to yesterday,
excused days and anything made up later excluded) and places them between today and Sunday
(or the next 7 days when fewer than 2 days are left).

- Hard rules: per-muscle minimum rest from every logged and planned session (`MUSCLE_INFO`), at
  most 2 large muscles a day, never past the person's capacity, rest days only if allowed.
- Scoring: synergists (`SECONDARY_LOAD`, e.g. triceps with chest), same group, antagonists,
  no pre-fatigue the day before a session that works it, recovery margin, and days the person
  reliably trains. Exhaustive branch-and-bound over muscle -> day or skip.
- Adapts via `buildTrainingProfile` (last 8 weeks): weekday reliability, capacity (p75 of
  muscles finished per session), hit rate (weak spots get priority), imbalance between
  opposites, stalled PRs (no new best in 6 weeks).
- Every suggestion and every unplaced/not-needed muscle carries plain-English reasons.
- Accepted catch-ups live in `plan_extras` (never rewrite plan versions). `plannedOn(versions,
extras, date)` must be used wherever planned muscles are needed (logs, stats, reminders): a
  skipped catch-up counts as missed; the original miss stays. Stats report `catchUp` made-up
  totals. Dismissals are per week (`catchup_dismissals`).
- API: `GET /catchup?allowRestDays=`, `POST`/`DELETE /catchup/accept`, `POST /catchup/dismiss`.
- The randomized test in `catchup.test.ts` checks 300 plans never break a hard rule; keep it
  passing when changing weights.

## Recaps (packages/shared/src/recap.ts)

Dad's review of the last complete week (Mon–Sun) or calendar month, against the one before.
`buildRecap` uses the stats counting rules (excused skipped, catch-ups count as planned) and
returns null when nothing was planned. Trend: up/down at ±5 points, else steady; "first" when the
period before had no plan. Gains/slips are per-muscle moves of ≥20 points (slips also include
muscles missed entirely). `GET /recap?period=week|month`. Today shows one line (`RecapRow`) on
days 1–3 of a month (month wins) or Monday–Wednesday (`recapsDue`), until closed (closing is
per device, `prefs.recapsClosed`). Insights always lists both. The query key sits under
`['stats']`, so log syncs refresh it.

## Business rules (implemented once in packages/shared/src/stats.ts)

- Window: last N days (default 28) ending today in the user's timezone. Skip future dates and
  excused days.
- Planned muscles for a date come from the plan version in effect on that date (latest
  `effective_from <= date`) for that date's weekday, plus accepted catch-ups for that date.
- Past day: every planned muscle counts as planned, and as done only if logged that day.
- Today: only muscles already logged count (as planned and done). Unlogged ones are pending,
  not missed.
- Logged but unplanned muscles are recorded but don't count toward hit rate.
- Verdicts: rate >= 0.8 "on_track", >= 0.5 "slipping", < 0.5 "missed". "not_in_plan" if the
  muscle has no planned weekday in the current plan. "no_data" if planned but zero counted days.
- Plan gaps: muscles not planned at all, and muscles planned only once a week.
- Streak: consecutive past planned days (newest first) with every planned muscle done. Excused
  and rest days are neutral. Today counts only if it's already complete.
- Plan versioning: `PUT /plan` updates the version whose `effective_from` is today (user's tz),
  otherwise creates a new version effective today. History is never rewritten.
- Day log upsert is idempotent and last-write-wins per date (client `clientUpdatedAt`, compared
  against the stored `updated_at`).

## Gotchas (learned the hard way)

- **Refresh tokens rotate on every use.** All client refreshes must go through the single-flight
  `refreshSession()` in `apps/web/src/lib/api.ts`. The server recovers from a lost refresh
  response: a rotated token whose successor was never used can rotate again (`replaced_by`).
- **CSP hashes the inline theme script** in `index.html` at server start (`plugins/web.ts`). Line
  endings are normalised before hashing; keep that script tiny and static.
- **Rate limiting applies to `/api/*` only.** Static assets and `/healthz` are exempt. Tests and
  e2e raise `AUTH_RATE_LIMIT_MAX`.
- **StrictMode double-invokes effects.** `BottomSheet`'s history entry and the post-auth
  redirect (`auth/redirect.ts`, read with `peek()` during render) are written to survive it.
- **Windows:** a lowercase drive letter in the cwd loads React twice in Vitest; `vite.config.ts`
  normalises the cwd.
- Responses fetched before the service worker controls the page aren't runtime-cached; the app
  refetches active queries on `controllerchange`.

## Reminders

No in-process scheduler, because Render free instances sleep. cron-job.org calls
`POST /api/v1/jobs/reminders` with the `x-cron-secret` header. Each send is claimed with
`INSERT ... ON CONFLICT DO NOTHING` on `notification_log (user_id, kind, local_date)` before it
is sent. Daily cap: 2 per user.
