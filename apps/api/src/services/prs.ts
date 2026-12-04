import { addDays, todayIn, type CreatePrBody, type Pr } from '@muscle-dad/shared';
import { AppError, notFound } from '../lib/errors.js';
import type { MusclesRepo } from '../repositories/muscles.js';
import type { PrsRepo } from '../repositories/prs.js';
import type { AccountService } from './account.js';

export function createPrsService(deps: {
  prs: PrsRepo;
  muscles: MusclesRepo;
  account: AccountService;
  now?: () => Date;
}) {
  const { prs, muscles, account } = deps;
  const now = deps.now ?? (() => new Date());

  return {
    list: (userId: string) => prs.list(userId),

    async create(userId: string, body: CreatePrBody): Promise<Pr> {
      const ids = await muscles.idsBySlug();
      const muscleId = ids.get(body.muscle);
      if (!muscleId) {
        throw new AppError(400, 'unknown_muscle', `Unknown muscle: ${body.muscle}`, {
          unknown: [body.muscle],
        });
      }
      const today = todayIn(await account.timezoneOf(userId), now());
      if (body.achievedOn > addDays(today, 1)) {
        throw new AppError(400, 'future_date', 'A PR can’t be dated in the future');
      }
      const id = await prs.create({
        userId,
        muscleId,
        exercise: body.exercise.replace(/\s+/g, ' '),
        weight: body.weight,
        unit: body.unit,
        reps: body.reps,
        achievedOn: body.achievedOn,
        note: body.note || null,
      });
      const created = await prs.get(userId, id);
      if (!created) throw new Error('created PR not found');
      return created;
    },

    async remove(userId: string, id: string): Promise<void> {
      if (!(await prs.delete(userId, id))) throw notFound('PR not found');
    },
  };
}
export type PrsService = ReturnType<typeof createPrsService>;
