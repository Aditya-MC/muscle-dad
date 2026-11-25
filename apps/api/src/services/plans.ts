import {
  planInEffect,
  todayIn,
  type Plan,
  type PlanHistoryResponse,
  type PlanResponse,
  type PlanVersionInput,
} from '@muscle-dad/shared';
import { AppError } from '../lib/errors.js';
import type { MusclesRepo } from '../repositories/muscles.js';
import type { PlanVersionRow, PlansRepo } from '../repositories/plans.js';
import type { AccountService } from './account.js';

function toPlanDto(v: PlanVersionRow): Plan {
  return {
    versionId: v.id,
    effectiveFrom: v.effectiveFrom,
    createdAt: v.createdAt.toISOString(),
    days: v.days,
  };
}

/** Maps slugs to ids, rejecting unknown ones with a 400 listing them. */
export async function resolveMuscleIds(
  muscles: MusclesRepo,
  slugs: string[][],
): Promise<number[][]> {
  const ids = await muscles.idsBySlug();
  const unknown = [...new Set(slugs.flat().filter((s) => !ids.has(s)))];
  if (unknown.length > 0) {
    throw new AppError(400, 'unknown_muscle', `Unknown muscle: ${unknown.join(', ')}`, { unknown });
  }
  return slugs.map((day) => day.map((s) => ids.get(s) as number));
}

export function createPlansService(deps: {
  plans: PlansRepo;
  muscles: MusclesRepo;
  account: AccountService;
  now?: () => Date;
}) {
  const { plans, muscles, account } = deps;
  const now = deps.now ?? (() => new Date());

  return {
    /** Plan versions as inputs for the shared stats logic. */
    async versionsFor(userId: string): Promise<PlanVersionInput[]> {
      return (await plans.listVersions(userId)).map((v) => ({
        effectiveFrom: v.effectiveFrom,
        days: v.days,
      }));
    },

    async current(userId: string): Promise<PlanResponse> {
      const today = todayIn(await account.timezoneOf(userId), now());
      const versions = await plans.listVersions(userId);
      const inEffect = planInEffect(versions, today) as PlanVersionRow | null;
      return { today, plan: inEffect ? toPlanDto(inEffect) : null };
    },

    async history(userId: string): Promise<PlanHistoryResponse> {
      return { versions: (await plans.listVersions(userId)).map(toPlanDto) };
    },

    /** Applies from today (user's timezone) onward; past stats keep their plan. */
    async save(userId: string, days: string[][]): Promise<PlanResponse> {
      const today = todayIn(await account.timezoneOf(userId), now());
      const ids = await resolveMuscleIds(muscles, days);
      await plans.saveVersion(userId, today, ids);
      return this.current(userId);
    },
  };
}
export type PlansService = ReturnType<typeof createPlansService>;
