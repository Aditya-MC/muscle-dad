import {
  planInEffect,
  routineMuscles,
  todayIn,
  type Plan,
  type PlanHistoryResponse,
  type PlanResponse,
  type PlanVersionInput,
  type PutPlanBody,
} from '@muscle-dad/shared';
import { AppError } from '../lib/errors.js';
import type { MusclesRepo } from '../repositories/muscles.js';
import type { PlanVersionRow, PlansRepo, RoutineInput } from '../repositories/plans.js';
import type { AccountService } from './account.js';

function toPlanDto(v: PlanVersionRow): Plan {
  return {
    versionId: v.id,
    effectiveFrom: v.effectiveFrom,
    createdAt: v.createdAt.toISOString(),
    days: v.days,
    routines: v.routines,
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

    /**
     * Applies from today (user's timezone) onward; past stats keep their plan. With routines,
     * each day's muscles are the muscles of its exercises, so stats keep working on muscles.
     */
    async save(userId: string, body: PutPlanBody): Promise<PlanResponse> {
      const today = todayIn(await account.timezoneOf(userId), now());
      const routines = body.routines ?? [];
      const days = body.days ?? routines.map((r) => routineMuscles(r));
      const ids = await resolveMuscleIds(muscles, days);
      const exerciseIds = await resolveMuscleIds(
        muscles,
        routines.map((r) => r?.exercises.map((e) => e.muscle) ?? []),
      );
      const toStore: (RoutineInput | null)[] = routines.map((r, weekday) =>
        r
          ? {
              name: r.name,
              exercises: r.exercises.map((e, i) => ({
                name: e.name,
                muscleId: exerciseIds[weekday]?.[i] as number,
                sets: e.sets,
                repMin: e.repMin,
                repMax: e.repMax,
              })),
            }
          : null,
      );
      await plans.saveVersion(userId, today, ids, toStore);
      return this.current(userId);
    },
  };
}
export type PlansService = ReturnType<typeof createPlansService>;
