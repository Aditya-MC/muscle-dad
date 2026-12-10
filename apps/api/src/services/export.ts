import type { ExportRepo } from '../repositories/export.js';
import type { LogsRepo } from '../repositories/logs.js';
import type { PrsRepo } from '../repositories/prs.js';
import type { CatchUpRepo } from '../repositories/catchup.js';
import type { AccountService } from './account.js';
import type { PlansService } from './plans.js';

export function createExportService(deps: {
  exportRepo: ExportRepo;
  prs: PrsRepo;
  catchUp: CatchUpRepo;
  logs: LogsRepo;
  plans: PlansService;
  account: AccountService;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  return {
    /** Everything stored about the user, as plain JSON. Secrets (hashes, keys) are excluded. */
    async build(userId: string) {
      const [user, history, logs, settings, subscriptions, prs, extras] = await Promise.all([
        deps.account.get(userId),
        deps.plans.history(userId),
        deps.logs.listRange(userId, '0001-01-01', '9999-12-31'),
        deps.exportRepo.notificationSettings(userId),
        deps.exportRepo.pushSubscriptions(userId),
        deps.prs.list(userId),
        deps.catchUp.extras(userId, '0001-01-01', '9999-12-31'),
      ]);
      return {
        exportedAt: now().toISOString(),
        format: 'muscle-dad-export/1',
        user,
        planVersions: history.versions,
        dayLogs: logs.map((l) => ({
          date: l.date,
          excused: l.excused,
          note: l.note,
          muscles: l.muscles,
          exercises: l.exercises,
          updatedAt: l.updatedAt.toISOString(),
        })),
        notificationSettings: settings
          ? {
              enabled: settings.enabled,
              reminderTime: settings.reminderTime.slice(0, 5),
              quietStart: settings.quietStart.slice(0, 5),
              quietEnd: settings.quietEnd.slice(0, 5),
              plannedReminder: settings.plannedReminder,
              neglectNudge: settings.neglectNudge,
              dadVoice: settings.dadVoice,
            }
          : null,
        catchUps: extras,
        personalRecords: prs.map(({ id: _id, ...rest }) => rest),
        pushSubscriptions: subscriptions.map((s) => ({
          endpoint: s.endpoint,
          userAgent: s.userAgent,
          createdAt: s.createdAt.toISOString(),
          lastSuccessAt: s.lastSuccessAt?.toISOString() ?? null,
        })),
      };
    },
  };
}
export type ExportService = ReturnType<typeof createExportService>;
