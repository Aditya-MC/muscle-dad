import type { FastifyReply } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AuthResponseSchema, LoginBodySchema, RegisterBodySchema } from '@muscle-dad/shared';
import type { AuthService, Session } from '../services/auth.js';

export const REFRESH_COOKIE = 'md_rt';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export interface AuthRoutesOptions {
  auth: AuthService;
  cookieSecure: boolean;
  authRateLimitMax: number;
}

export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (app, opts) => {
  const { auth, cookieSecure } = opts;
  const rateLimit = { max: opts.authRateLimitMax, timeWindow: '1 minute' };

  function sendSession(reply: FastifyReply, session: Session, status = 200) {
    reply.setCookie(REFRESH_COOKIE, session.refreshToken, {
      httpOnly: true,
      secure: cookieSecure,
      sameSite: 'strict',
      path: REFRESH_COOKIE_PATH,
      expires: session.refreshExpiresAt,
    });
    reply.header('cache-control', 'no-store');
    return reply.status(status).send({
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      user: session.user,
    });
  }

  app.post(
    '/register',
    {
      config: { rateLimit },
      schema: { tags: ['auth'], body: RegisterBodySchema, response: { 201: AuthResponseSchema } },
    },
    async (req, reply) => sendSession(reply, await auth.register(req.body), 201),
  );

  app.post(
    '/login',
    {
      config: { rateLimit },
      schema: { tags: ['auth'], body: LoginBodySchema, response: { 200: AuthResponseSchema } },
    },
    async (req, reply) => sendSession(reply, await auth.login(req.body)),
  );

  app.post(
    '/refresh',
    {
      config: { rateLimit: { max: opts.authRateLimitMax * 3, timeWindow: '1 minute' } },
      schema: { tags: ['auth'], response: { 200: AuthResponseSchema } },
    },
    async (req, reply) => {
      try {
        return sendSession(reply, await auth.refresh(req.cookies[REFRESH_COOKIE]));
      } catch (err) {
        reply.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
        throw err;
      }
    },
  );

  app.post(
    '/logout',
    { schema: { tags: ['auth'], response: { 204: z.null() } } },
    async (req, reply) => {
      await auth.logout(req.cookies[REFRESH_COOKIE]);
      reply.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
      return reply.status(204).send(null);
    },
  );
};
