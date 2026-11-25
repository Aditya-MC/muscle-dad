import type { Db } from './db/client.js';
import type { Env } from './env.js';
import { TokenSigner } from './lib/tokens.js';
import { createRefreshTokensRepo } from './repositories/refresh-tokens.js';
import { createUsersRepo } from './repositories/users.js';
import { createAccountService } from './services/account.js';
import { createAuthService } from './services/auth.js';

/** Wires repositories (DB access) into services (business logic). Routes only see services. */
export function createServices(db: Db, env: Env) {
  const signer = new TokenSigner(env.JWT_SECRET);
  const repos = {
    users: createUsersRepo(db),
    refreshTokens: createRefreshTokensRepo(db),
  };
  return {
    signer,
    auth: createAuthService({ users: repos.users, refreshTokens: repos.refreshTokens, signer }),
    account: createAccountService({ users: repos.users }),
  };
}
export type Services = ReturnType<typeof createServices>;
