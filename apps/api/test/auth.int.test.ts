import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  refreshCookie,
  registerUser,
  resetDb,
  type TestContext,
} from './helpers.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await resetDb(ctx.handle);
});

const refresh = (token?: string) =>
  ctx.app.inject({
    method: 'POST',
    url: '/api/v1/auth/refresh',
    ...(token ? { cookies: { md_rt: token } } : {}),
  });

describe('register', () => {
  it('creates an account, returns an access token and sets a hardened refresh cookie', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'Dad@Example.com',
        password: 'correct horse battery',
        timezone: 'Asia/Tokyo',
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.user).toMatchObject({ email: 'dad@example.com', timezone: 'Asia/Tokyo' });
    expect(body.user).not.toHaveProperty('passwordHash');
    expect(typeof body.accessToken).toBe('string');
    const cookie = res.cookies.find((c) => c.name === 'md_rt');
    expect(cookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/api/v1/auth',
    });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('rejects duplicate emails case-insensitively', async () => {
    await registerUser(ctx.app, { email: 'dup@example.com' });
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'DUP@example.com', password: 'another password' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('email_taken');
  });

  it('validates input with field details', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'nope', password: 'short' },
    });
    expect(res.statusCode).toBe(400);
    const { error } = res.json();
    expect(error.code).toBe('validation_error');
    expect(error.details.length).toBeGreaterThanOrEqual(2);
  });
});

describe('login', () => {
  it('logs in with the right password only', async () => {
    await registerUser(ctx.app, { email: 'login@example.com', password: 'right password' });
    const bad = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'login@example.com', password: 'wrong password' },
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().error.code).toBe('invalid_credentials');

    const unknown = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'ghost@example.com', password: 'whatever' },
    });
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json().error.message).toBe(bad.json().error.message);

    const ok = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'LOGIN@example.com', password: 'right password' },
    });
    expect(ok.statusCode).toBe(200);
    expect(refreshCookie(ok)).toBeTruthy();
  });

  it('is rate limited per IP', async () => {
    const limited = await createTestApp({ authRateLimitMax: 3 });
    try {
      const attempt = () =>
        limited.app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { email: 'x@example.com', password: 'nope' },
        });
      for (let i = 0; i < 3; i += 1) expect((await attempt()).statusCode).toBe(401);
      const res = await attempt();
      expect(res.statusCode).toBe(429);
      expect(res.json().error.code).toBe('rate_limited');
    } finally {
      await limited.close();
    }
  });
});

describe('access tokens', () => {
  it('guards /me', async () => {
    const user = await registerUser(ctx.app);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/me' })).statusCode).toBe(401);
    expect(
      (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/me',
          headers: { authorization: 'Bearer garbage' },
        })
      ).statusCode,
    ).toBe(401);
    const me = await ctx.app.inject({ method: 'GET', url: '/api/v1/me', headers: user.auth });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ id: user.id, email: user.email, timezone: 'UTC' });
  });

  it('updates the timezone with validation', async () => {
    const user = await registerUser(ctx.app);
    const bad = await ctx.app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: user.auth,
      payload: { timezone: 'Mars/Base' },
    });
    expect(bad.statusCode).toBe(400);
    const ok = await ctx.app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: user.auth,
      payload: { timezone: 'America/New_York' },
    });
    expect(ok.json().timezone).toBe('America/New_York');
  });
});

describe('refresh token rotation (acceptance 8)', () => {
  it('rotates on every refresh and rejects the old token once its successor was used', async () => {
    const user = await registerUser(ctx.app);
    const r1 = await refresh(user.refresh);
    expect(r1.statusCode).toBe(200);
    const next = refreshCookie(r1);
    expect(next).toBeTruthy();
    expect(next).not.toBe(user.refresh);
    // The client uses the new token...
    const r2 = await refresh(next);
    expect(r2.statusCode).toBe(200);
    // ...so the original one is now plain reuse. Within the grace window it's rejected without
    // killing the live session (two tabs racing).
    expect((await refresh(user.refresh)).statusCode).toBe(401);
    expect((await refresh(refreshCookie(r2))).statusCode).toBe(200);
  });

  it('recovers when a refresh response was lost (successor never used)', async () => {
    const user = await registerUser(ctx.app);
    const lost = refreshCookie(await refresh(user.refresh)); // response never reached the client
    const again = await refresh(user.refresh);
    expect(again.statusCode).toBe(200);
    const live = refreshCookie(again);
    // The lost token is dead now; the recovered session works.
    expect((await refresh(lost)).statusCode).toBe(401);
    expect((await refresh(live)).statusCode).toBe(200);
  });

  it('revokes the whole family when a rotated token is reused later (theft)', async () => {
    const user = await registerUser(ctx.app);
    const r1 = await refresh(user.refresh);
    const r2 = await refresh(refreshCookie(r1)); // legit client keeps rotating
    const live = refreshCookie(r2);
    await ctx.handle.pool.query(
      `update refresh_tokens set revoked_at = now() - interval '5 minutes' where revoked_at is not null`,
    );
    expect((await refresh(user.refresh)).statusCode).toBe(401); // stolen old token
    expect((await refresh(live)).statusCode).toBe(401); // family revoked
  });

  it('rejects missing, unknown and expired tokens', async () => {
    expect((await refresh()).statusCode).toBe(401);
    expect((await refresh('not-a-token')).statusCode).toBe(401);
    const user = await registerUser(ctx.app);
    await ctx.handle.pool.query(
      `update refresh_tokens set expires_at = now() - interval '1 second'`,
    );
    const res = await refresh(user.refresh);
    expect(res.statusCode).toBe(401);
    // The cookie is cleared on failure.
    expect(res.cookies.find((c) => c.name === 'md_rt')?.value).toBe('');
  });

  it('logout invalidates the session', async () => {
    const user = await registerUser(ctx.app);
    const r1 = await refresh(user.refresh);
    const live = refreshCookie(r1);
    const out = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      cookies: { md_rt: live ?? '' },
    });
    expect(out.statusCode).toBe(204);
    expect((await refresh(live)).statusCode).toBe(401);
  });
});

describe('misc', () => {
  it('serves /healthz without auth or database', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('returns the error shape for unknown API routes and echoes request ids', async () => {
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/v1/nope',
      headers: { 'x-request-id': 'abc-123' },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: 'not_found', message: expect.any(String) } });
    expect(res.headers['x-request-id']).toBe('abc-123');
  });
});
