import type { Db } from './db/client.js';
import type { Env } from './env.js';
import { TokenSigner } from './lib/tokens.js';
import { createExportRepo } from './repositories/export.js';
import { createLogsRepo } from './repositories/logs.js';
import { createMusclesRepo } from './repositories/muscles.js';
import { createPlansRepo } from './repositories/plans.js';
import { createRefreshTokensRepo } from './repositories/refresh-tokens.js';
import { createUsersRepo } from './repositories/users.js';
import { createAccountService } from './services/account.js';
import { createAuthService } from './services/auth.js';
import { createLogsService } from './services/logs.js';
import { createExportService } from './services/export.js';
import { createPlansService } from './services/plans.js';
import { createStatsService } from './services/stats.js';

export interface ServiceOptions {
  /** Clock override for tests. */
  now?: () => Date;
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
  };
  const account = createAccountService({ users: repos.users });
  const plans = createPlansService({ plans: repos.plans, muscles: repos.muscles, account, now });
  const logs = createLogsService({ logs: repos.logs, muscles: repos.muscles, plans, account, now });
  const stats = createStatsService({
    logs: repos.logs,
    muscles: repos.muscles,
    plans,
    account,
    now,
  });
  const exporter = createExportService({
    exportRepo: repos.exportRepo,
    logs: repos.logs,
    plans,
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
  };
}
export type Services = ReturnType<typeof createServices>;
