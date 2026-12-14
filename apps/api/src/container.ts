import type { Db } from './db/client.js';
import type { Env } from './env.js';
import type { FastifyBaseLogger } from 'fastify';
import { createWebPushSender, disabledPushSender, type PushSender } from './lib/push-sender.js';
import { TokenSigner } from './lib/tokens.js';
import { createCatchUpRepo } from './repositories/catchup.js';
import { createExportRepo } from './repositories/export.js';
import { createLogsRepo } from './repositories/logs.js';
import { createNotificationsRepo } from './repositories/notifications.js';
import { createMusclesRepo } from './repositories/muscles.js';
import { createPlansRepo } from './repositories/plans.js';
import { createPrsRepo } from './repositories/prs.js';
import { createRefreshTokensRepo } from './repositories/refresh-tokens.js';
import { createUsersRepo } from './repositories/users.js';
import { createAccountService } from './services/account.js';
import { createAuthService } from './services/auth.js';
import { createCatchUpService } from './services/catchup.js';
import { createLogsService } from './services/logs.js';
import { createExportService } from './services/export.js';
import { createPlansService } from './services/plans.js';
import { createPrsService } from './services/prs.js';
import { createPushService } from './services/push.js';
import { createRemindersService } from './services/reminders.js';
import { createStatsService } from './services/stats.js';

export interface ServiceOptions {
  /** Clock override for tests. */
  now?: () => Date;
  /** Push transport override for tests. */
  pushSender?: PushSender;
  log?: FastifyBaseLogger;
}

/** Wires repositories (DB access) into services (business logic). Routes only see services. */
export function createServices(db: Db, env: Env, opts: ServiceOptions = {}) {
  const now = opts.now ?? (() => new Date());
  const signer = new TokenSigner(env.JWT_SECRET);
  const repos = {
    users: createUsersRepo(db),
    refreshTokens: createRefreshTokensRepo(db),
    muscles: createMusclesRepo(db),
    plans: createPlansRepo(db),
    logs: createLogsRepo(db),
    exportRepo: createExportRepo(db),
    notifications: createNotificationsRepo(db),
    prs: createPrsRepo(db),
    catchUp: createCatchUpRepo(db),
  };
  const account = createAccountService({ users: repos.users });
  const plans = createPlansService({ plans: repos.plans, muscles: repos.muscles, account, now });
  const logs = createLogsService({
    logs: repos.logs,
    prs: repos.prs,
    catchUp: repos.catchUp,
    muscles: repos.muscles,
    plans,
    account,
    now,
  });
  const stats = createStatsService({
    catchUp: repos.catchUp,
    logs: repos.logs,
    muscles: repos.muscles,
    prs: repos.prs,
    plans,
    account,
    now,
  });
  const prs = createPrsService({ prs: repos.prs, muscles: repos.muscles, account, now });
  const exporter = createExportService({
    catchUp: repos.catchUp,
    prs: repos.prs,
    exportRepo: repos.exportRepo,
    logs: repos.logs,
    plans,
    account,
    now,
  });
  const sender =
    opts.pushSender ??
    (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
      ? createWebPushSender({
          publicKey: env.VAPID_PUBLIC_KEY,
          privateKey: env.VAPID_PRIVATE_KEY,
          subject: env.VAPID_SUBJECT,
        })
      : disabledPushSender);
  const push = createPushService({ repo: repos.notifications, sender });
  const reminders = createRemindersService({
    catchUp: repos.catchUp,
    repo: repos.notifications,
    push,
    plans,
    logs: repos.logs,
    muscles: repos.muscles,
    stats,
    now,
    ...(opts.log ? { log: opts.log } : {}),
  });
  const catchUp = createCatchUpService({
    repo: repos.catchUp,
    logs: repos.logs,
    muscles: repos.muscles,
    plans,
    prs: repos.prs,
    account,
    now,
  });
  return {
    signer,
    now,
    muscles: repos.muscles,
    auth: createAuthService({ users: repos.users, refreshTokens: repos.refreshTokens, signer }),
    account,
    plans,
    logs,
    stats,
    exporter,
    push,
    reminders,
    prs,
    catchUp,
  };
}
export type Services = ReturnType<typeof createServices>;
