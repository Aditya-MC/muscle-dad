import {
  addDays,
  eachDate,
  isNewPr,
  plannedOn,
  todayIn,
  type DayEntry,
  type LogsResponse,
  type PutLogBody,
  type PutLogResponse,
} from '@muscle-dad/shared';
import { AppError } from '../lib/errors.js';
import type { CatchUpRepo } from '../repositories/catchup.js';
import type { DayLogRow, LogsRepo } from '../repositories/logs.js';
import type { MusclesRepo } from '../repositories/muscles.js';
import type { PrsRepo } from '../repositories/prs.js';
import type { AccountService } from './account.js';
import type { PlansService } from './plans.js';
import { resolveMuscleIds } from './plans.js';

/** Dates up to this many days after "today" are accepted (device/profile timezone slop). */
const FUTURE_SLACK_DAYS = 1;

function entry(
  date: string,
  planned: string[],
  log: DayLogRow | undefined,
  extras: readonly string[] = [],
): DayEntry {
  return {
    date,
    planned,
    extras: [...extras],
    logged: Boolean(log),
    excused: log?.excused ?? false,
    note: log?.note ?? null,
    muscles: log?.muscles ?? [],
    exercises: log?.exercises ?? [],
    updatedAt: log?.updatedAt.toISOString() ?? null,
  };
}

export function createLogsService(deps: {
  logs: LogsRepo;
  prs: PrsRepo;
  catchUp: CatchUpRepo;
  muscles: MusclesRepo;
  plans: PlansService;
  account: AccountService;
  now?: () => Date;
}) {
  const { logs, muscles, plans, account } = deps;
  const now = deps.now ?? (() => new Date());

  /** Client write time, clamped so a fast device clock can't lock out later writes. */
  function writtenAt(clientUpdatedAt: string | undefined): Date {
    const server = now();
    if (!clientUpdatedAt) return server;
    const client = new Date(clientUpdatedAt);
    return client.getTime() > server.getTime() ? server : client;
  }

  async function dayEntry(userId: string, date: string): Promise<DayEntry> {
    const [versions, log, extras] = await Promise.all([
      plans.versionsFor(userId),
      logs.get(userId, date),
      deps.catchUp.extras(userId, date, date),
    ]);
    return entry(date, plannedOn(versions, extras, date), log, extras[date]);
  }

  /**
   * A logged top set that beats every earlier entry for that exercise becomes a PR, so My PRs
   * fills itself from the gym log. Repeating the same set never creates a duplicate.
   */
  async function recordPrs(
    userId: string,
    date: string,
    exercises: NonNullable<PutLogBody['exercises']>,
    muscleIds: number[],
  ): Promise<void> {
    const withSet = exercises.flatMap((e, i) =>
      e.weight !== undefined && e.reps !== undefined
        ? [
            {
              muscle: e.muscle,
              exercise: e.name,
              weight: e.weight,
              reps: e.reps,
              unit: e.unit ?? 'kg',
              muscleId: muscleIds[i],
            },
          ]
        : [],
    );
    if (withSet.length === 0) return;
    const existing = await deps.prs.list(userId);
    for (const e of withSet) {
      if (e.muscleId === undefined || !isNewPr(e, existing)) continue;
      const id = await deps.prs.create({
        userId,
        muscleId: e.muscleId,
        exercise: e.exercise,
        weight: e.weight,
        unit: e.unit,
        reps: e.reps,
        achievedOn: date,
        note: null,
      });
      const created = await deps.prs.get(userId, id);
      if (created) existing.push(created);
    }
  }

  async function assertNotFuture(userId: string, date: string): Promise<void> {
    const today = todayIn(await account.timezoneOf(userId), now());
    if (date > addDays(today, FUTURE_SLACK_DAYS)) {
      throw new AppError(400, 'future_date', 'You can’t log a day that hasn’t happened yet');
    }
  }

  return {
    /** Every date in range, with the planned muscles resolved from the plan in effect then. */
    async range(userId: string, from: string, to: string): Promise<LogsResponse> {
      const [tz, versions, rows, extras] = await Promise.all([
        account.timezoneOf(userId),
        plans.versionsFor(userId),
        logs.listRange(userId, from, to),
        deps.catchUp.extras(userId, from, to),
      ]);
      const byDate = new Map(rows.map((r) => [r.date, r]));
      return {
        today: todayIn(tz, now()),
        days: eachDate(from, to).map((d) =>
          entry(d, plannedOn(versions, extras, d), byDate.get(d), extras[d]),
        ),
      };
    },

    async put(userId: string, date: string, body: PutLogBody): Promise<PutLogResponse> {
      await assertNotFuture(userId, date);
      const exercises = body.exercises;
      const [ids, exerciseIds] = await resolveMuscleIds(muscles, [
        body.muscles,
        exercises?.map((e) => e.muscle) ?? [],
      ]);
      const applied = await logs.upsert(userId, date, {
        muscleIds: ids ?? [],
        excused: body.excused,
        note: body.note,
        exercises: exercises?.map((e, i) => ({
          name: e.name,
          muscleId: exerciseIds?.[i] as number,
          set:
            e.weight !== undefined && e.reps !== undefined
              ? { weight: e.weight, unit: e.unit ?? 'kg', reps: e.reps }
              : undefined,
        })),
        writtenAt: writtenAt(body.clientUpdatedAt),
      });
      if (applied && exercises) await recordPrs(userId, date, exercises, exerciseIds ?? []);
      return { applied, day: await dayEntry(userId, date) };
    },

    async remove(userId: string, date: string, clientUpdatedAt?: string): Promise<PutLogResponse> {
      const applied = await logs.delete(userId, date, writtenAt(clientUpdatedAt));
      return { applied, day: await dayEntry(userId, date) };
    },
  };
}
export type LogsService = ReturnType<typeof createLogsService>;
