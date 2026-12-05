import {
  DAILY_NOTIFICATION_CAP,
  getCopy,
  isInQuietHours,
  isReminderDue,
  pickNeglectedMuscle,
  plannedOn,
  zonedNow,
  type NotificationKind,
  type PushPayload,
  type ReminderJobResponse,
} from '@muscle-dad/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { CatchUpRepo } from '../repositories/catchup.js';
import type { LogsRepo } from '../repositories/logs.js';
import type { MusclesRepo } from '../repositories/muscles.js';
import type { NotificationsRepo, ReminderCandidate } from '../repositories/notifications.js';
import type { PlansService } from './plans.js';
import type { PushService } from './push.js';
import type { StatsService } from './stats.js';

export interface ReminderJobOptions {
  batchSize?: number;
  /** Stop starting new batches after this long so a ping never runs long. */
  timeBudgetMs?: number;
}

type Outcome = 'sent' | 'skipped' | 'failed';

/**
 * Reminder job, run by an external scheduler (cron-job.org) via POST /jobs/reminders.
 * Free Render instances sleep, so there is no in-process scheduler. Every send is claimed in
 * notification_log (INSERT ... ON CONFLICT DO NOTHING) BEFORE it is sent, so repeated or
 * overlapping pings can never double-send. If nothing could be delivered, the claim is
 * released so a later ping can retry.
 */
export function createRemindersService(deps: {
  repo: NotificationsRepo;
  push: PushService;
  plans: PlansService;
  logs: LogsRepo;
  catchUp: CatchUpRepo;
  muscles: MusclesRepo;
  stats: StatsService;
  now: () => Date;
  log?: FastifyBaseLogger;
}) {
  const { repo, push, plans, logs, muscles, stats } = deps;

  async function claimAndSend(
    userId: string,
    kind: NotificationKind,
    localDate: string,
    payload: PushPayload,
  ): Promise<Outcome> {
    if (!(await repo.claim(userId, kind, localDate, DAILY_NOTIFICATION_CAP))) return 'skipped';
    const r = await push.deliver(userId, payload);
    if (r.delivered > 0) return 'sent';
    await repo.releaseClaim(userId, kind, localDate);
    return r.failed > 0 ? 'failed' : 'skipped';
  }

  async function processUser(c: ReminderCandidate, at: Date): Promise<Outcome[]> {
    const { date, minutes } = zonedNow(c.timezone, at);
    const s = c.settings;
    // Reminders only go out in the window after the reminder time and outside quiet hours.
    if (!isReminderDue(minutes, s.reminderTime)) return ['skipped'];
    if (isInQuietHours(minutes, s.quietStart, s.quietEnd)) return ['skipped'];
    if ((await repo.sentCount(c.userId, date)) >= DAILY_NOTIFICATION_CAP) return ['skipped'];

    const copy = getCopy(s.dadVoice ? 'dad' : 'plain');
    const outcomes: Outcome[] = [];

    if (s.plannedReminder) {
      const [versions, todayLog, muscleList, extras] = await Promise.all([
        plans.versionsFor(c.userId),
        logs.get(c.userId, date),
        muscles.list(),
        deps.catchUp.extras(c.userId, date, date),
      ]);
      // Includes accepted catch-ups for today.
      const planned = plannedOn(versions, extras, date);
      const remaining = planned.filter((m) => !todayLog?.muscles.includes(m));
      if (planned.length > 0 && remaining.length > 0 && !todayLog?.excused) {
        const names = new Map(muscleList.map((m) => [m.slug, m.name]));
        outcomes.push(
          await claimAndSend(c.userId, 'planned_reminder', date, {
            kind: 'planned_reminder',
            title: copy.reminderTitle,
            body: copy.reminderBody({ muscles: remaining.map((m) => names.get(m) ?? m) }),
            tag: `planned-${date}`,
            url: '/today',
          }),
        );
      }
    }

    if (s.neglectNudge) {
      const st = await stats.forUserInTz(c.userId, c.timezone, 28, at);
      const muscle = pickNeglectedMuscle(st.muscles);
      if (muscle) {
        outcomes.push(
          await claimAndSend(c.userId, 'neglect_nudge', date, {
            kind: 'neglect_nudge',
            title: copy.neglectTitle,
            body: copy.neglectBody({
              muscle: muscle.name,
              days: muscle.daysSinceDone ?? st.windowDays,
            }),
            tag: `neglect-${date}`,
            url: '/insights',
          }),
        );
      }
    }
    return outcomes.length ? outcomes : ['skipped'];
  }

  return {
    async run(opts: ReminderJobOptions = {}): Promise<ReminderJobResponse> {
      const batchSize = opts.batchSize ?? 50;
      const budget = opts.timeBudgetMs ?? 8_000;
      const started = Date.now();
      const at = deps.now();
      const res: ReminderJobResponse = {
        usersChecked: 0,
        sent: 0,
        skipped: 0,
        failed: 0,
        hasMore: false,
      };
      let cursor: string | null = null;

      for (;;) {
        const batch = await repo.reminderCandidates(cursor, batchSize);
        if (batch.length === 0) break;
        const results = await Promise.all(
          batch.map((c) =>
            processUser(c, at).catch((err: unknown) => {
              deps.log?.error({ err, userId: c.userId }, 'reminder failed');
              return ['failed'] as Outcome[];
            }),
          ),
        );
        res.usersChecked += batch.length;
        for (const o of results.flat()) res[o] += 1;
        cursor = batch.at(-1)?.userId ?? null;
        if (batch.length < batchSize) break;
        if (Date.now() - started > budget) {
          res.hasMore = true;
          break;
        }
      }
      return res;
    },
  };
}
export type RemindersService = ReturnType<typeof createRemindersService>;
