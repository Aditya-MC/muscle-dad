import {
  buildRecap,
  computeStats,
  recapRange,
  statsLogsFrom,
  todayIn,
  type RecapPeriod,
  type RecapResponse,
  type StatsResponse,
} from '@muscle-dad/shared';
import type { CatchUpRepo } from '../repositories/catchup.js';
import type { LogsRepo } from '../repositories/logs.js';
import type { MusclesRepo } from '../repositories/muscles.js';
import type { PrsRepo } from '../repositories/prs.js';
import type { AccountService } from './account.js';
import type { PlansService } from './plans.js';

/** Thin adapter: loads data for the window and delegates all rules to packages/shared. */
export function createStatsService(deps: {
  logs: LogsRepo;
  catchUp: CatchUpRepo;
  muscles: MusclesRepo;
  prs: PrsRepo;
  plans: PlansService;
  account: AccountService;
  now?: () => Date;
}) {
  const { logs, muscles, plans, account } = deps;
  const now = deps.now ?? (() => new Date());

  return {
    /** Dad's recap of the last complete week or month, against the one before it. */
    async recap(userId: string, period: RecapPeriod, at: Date = now()): Promise<RecapResponse> {
      const today = todayIn(await account.timezoneOf(userId), at);
      const { current, previous } = recapRange(period, today);
      const [muscleList, planVersions, logRows, extras, prList] = await Promise.all([
        muscles.list(),
        plans.versionsFor(userId),
        logs.listRange(userId, previous.from, current.to),
        deps.catchUp.extras(userId, previous.from, current.to),
        deps.prs.list(userId),
      ]);
      const recap = buildRecap({
        period,
        today,
        muscles: muscleList.map((m) => ({ slug: m.slug, name: m.name })),
        planVersions,
        logs: logRows.map((l) => ({ date: l.date, excused: l.excused, muscles: l.muscles })),
        extras,
        prs: prList,
      });
      return { recap };
    },

    async forUser(userId: string, windowDays: number, at: Date = now()): Promise<StatsResponse> {
      const tz = await account.timezoneOf(userId);
      return this.forUserInTz(userId, tz, windowDays, at);
    },

    async forUserInTz(
      userId: string,
      timezone: string,
      windowDays: number,
      at: Date = now(),
    ): Promise<StatsResponse> {
      const today = todayIn(timezone, at);
      const from = statsLogsFrom(today, windowDays);
      const [muscleList, planVersions, logRows, extras] = await Promise.all([
        muscles.list(),
        plans.versionsFor(userId),
        logs.listRange(userId, from, today),
        deps.catchUp.extras(userId, from, today),
      ]);
      return computeStats({
        today,
        windowDays,
        muscles: muscleList.map((m) => ({ slug: m.slug, name: m.name })),
        planVersions,
        logs: logRows.map((l) => ({ date: l.date, excused: l.excused, muscles: l.muscles })),
        extras,
      });
    },
  };
}
export type StatsService = ReturnType<typeof createStatsService>;
