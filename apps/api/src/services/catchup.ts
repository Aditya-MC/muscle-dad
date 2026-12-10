import {
  addDays,
  catchUpWindow,
  planCatchUp,
  todayIn,
  type AcceptCatchUpBody,
  type CatchUpResponse,
} from '@muscle-dad/shared';
import { AppError } from '../lib/errors.js';
import type { CatchUpRepo } from '../repositories/catchup.js';
import type { LogsRepo } from '../repositories/logs.js';
import type { MusclesRepo } from '../repositories/muscles.js';
import type { PrsRepo } from '../repositories/prs.js';
import type { AccountService } from './account.js';
import type { PlansService } from './plans.js';

const PROFILE_LOOKBACK_DAYS = 56;

/** Thin adapter: loads history and delegates every decision to packages/shared/catchup. */
export function createCatchUpService(deps: {
  repo: CatchUpRepo;
  logs: LogsRepo;
  muscles: MusclesRepo;
  plans: PlansService;
  prs: PrsRepo;
  account: AccountService;
  now: () => Date;
}) {
  const { repo, logs, muscles, plans, prs, account, now } = deps;

  async function ids(slugs: string[]): Promise<Map<string, number>> {
    const all = await muscles.idsBySlug();
    const unknown = slugs.filter((s) => !all.has(s));
    if (unknown.length) {
      throw new AppError(400, 'unknown_muscle', `Unknown muscle: ${unknown.join(', ')}`, {
        unknown,
      });
    }
    return all;
  }

  async function today(userId: string): Promise<string> {
    return todayIn(await account.timezoneOf(userId), now());
  }

  return {
    async suggest(
      userId: string,
      opts: { allowRestDays: boolean; stretch?: boolean },
    ): Promise<CatchUpResponse> {
      const t = await today(userId);
      const { missedFrom, until } = catchUpWindow(t);
      const from = addDays(t, -PROFILE_LOOKBACK_DAYS);
      const [versions, logRows, extras, prList, muscleList, dismissed] = await Promise.all([
        plans.versionsFor(userId),
        logs.listRange(userId, from, t),
        repo.extras(userId, from, addDays(until, 7)),
        prs.list(userId),
        muscles.list(),
        repo.dismissed(userId, missedFrom),
      ]);
      return planCatchUp({
        today: t,
        planVersions: versions,
        extras,
        logs: logRows.map((l) => ({ date: l.date, excused: l.excused, muscles: l.muscles })),
        prs: prList,
        muscles: muscleList.map((m) => ({ slug: m.slug, name: m.name })),
        allowRestDays: opts.allowRestDays,
        stretch: opts.stretch ?? false,
        dismissed,
        lookbackDays: PROFILE_LOOKBACK_DAYS,
      });
    },

    /** Accepts catch-ups: they become planned for that date (idempotent). */
    async accept(userId: string, body: AcceptCatchUpBody): Promise<void> {
      const t = await today(userId);
      const { until } = catchUpWindow(t);
      const bad = body.items.filter((i) => i.date < t || i.date > until);
      if (bad.length) {
        throw new AppError(400, 'outside_window', `Catch-ups must be between ${t} and ${until}`, {
          bad,
        });
      }
      const map = await ids(body.items.map((i) => i.muscle));
      await repo.add(
        userId,
        body.items.map((i) => ({ date: i.date, muscleId: map.get(i.muscle) as number })),
      );
    },

    /** Removes an accepted catch-up from today or later (past ones are history). */
    async remove(userId: string, date: string, muscle: string): Promise<void> {
      const t = await today(userId);
      if (date < t) throw new AppError(400, 'past_date', 'Past catch-ups are part of your history');
      const map = await ids([muscle]);
      if (!(await repo.remove(userId, date, map.get(muscle) as number))) {
        throw new AppError(404, 'not_found', 'Catch-up not found');
      }
    },

    async dismiss(userId: string, muscle: string): Promise<void> {
      const t = await today(userId);
      const map = await ids([muscle]);
      await repo.dismiss(userId, catchUpWindow(t).missedFrom, map.get(muscle) as number);
    },

    extras: (userId: string, from: string, to: string) => repo.extras(userId, from, to),
  };
}
export type CatchUpService = ReturnType<typeof createCatchUpService>;
