import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { inject } from 'vitest';
import { buildApp, type AppOptions } from '../src/app.js';
import { createDb, type DbHandle } from '../src/db/client.js';
import { loadEnv, type Env } from '../src/env.js';

export const TEST_CRON_SECRET = 'test-cron-secret-0123456789abcdef';

export function testEnv(overrides: Record<string, string> = {}): Env {
  return loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: inject('databaseUrl'),
    JWT_SECRET: 'test-jwt-secret-0123456789abcdef0123456789',
    CRON_SECRET: TEST_CRON_SECRET,
    ...overrides,
  });
}

export interface TestContext {
  app: FastifyInstance;
  handle: DbHandle;
  close: () => Promise<void>;
}

export async function createTestApp(
  opts: Partial<Omit<AppOptions, 'env' | 'dbHandle'>> & { env?: Record<string, string> } = {},
): Promise<TestContext> {
  const env = testEnv(opts.env);
  const handle = createDb({ url: env.DATABASE_URL, ssl: 'disable', max: 5 });
  const app = await buildApp({
    authRateLimitMax: 1000,
    globalRateLimitMax: 100_000,
    ...opts,
    env,
    dbHandle: handle,
  });
  await app.ready();
  return {
    app,
    handle,
    close: async () => {
      await app.close();
      await handle.close();
    },
  };
}

/** Wipes all user data (muscle reference data stays). */
export async function resetDb(handle: DbHandle): Promise<void> {
  await handle.pool.query('truncate users, notification_log restart identity cascade');
}

export function refreshCookie(res: LightMyRequestResponse): string | undefined {
  return res.cookies.find((c) => c.name === 'md_rt')?.value;
}

export interface TestUser {
  id: string;
  email: string;
  token: string;
  refresh: string;
  auth: { authorization: string };
}

let counter = 0;
export async function registerUser(
  app: FastifyInstance,
  opts: { email?: string; password?: string; timezone?: string } = {},
): Promise<TestUser> {
  counter += 1;
  const email = opts.email ?? `user${counter}-${Date.now()}@example.com`;
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      email,
      password: opts.password ?? 'correct horse battery',
      ...(opts.timezone ? { timezone: opts.timezone } : {}),
    },
  });
  if (res.statusCode !== 201) throw new Error(`register failed: ${res.statusCode} ${res.body}`);
  const body = res.json<{ accessToken: string; user: { id: string } }>();
  const refresh = refreshCookie(res);
  if (!refresh) throw new Error('no refresh cookie');
  return {
    id: body.user.id,
    email,
    token: body.accessToken,
    refresh,
    auth: { authorization: `Bearer ${body.accessToken}` },
  };
}
