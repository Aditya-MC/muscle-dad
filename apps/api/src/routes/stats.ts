import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  RecapQuerySchema,
  RecapResponseSchema,
  StatsQuerySchema,
  StatsResponseSchema,
} from '@muscle-dad/shared';
import type { Services } from '../container.js';
import { REFRESH_COOKIE, REFRESH_COOKIE_PATH } from './auth.js';

export const statsRoutes: FastifyPluginAsyncZod<{ services: Services }> = async (
  app,
  { services },
) => {
  app.addHook('onRequest', app.authenticate);

  app.get(
    '/stats',
    {
      schema: {
        tags: ['stats'],
        querystring: StatsQuerySchema,
        response: { 200: StatsResponseSchema },
      },
    },
    async (req) => services.stats.forUser(req.userId, req.query.window),
  );

  app.get(
    '/recap',
    {
      schema: {
        tags: ['stats'],
        querystring: RecapQuerySchema,
        response: { 200: RecapResponseSchema },
      },
    },
    async (req) => services.stats.recap(req.userId, req.query.period),
  );

  app.get('/export', { schema: { tags: ['me'] } }, async (req, reply) => {
    const data = await services.exporter.build(req.userId);
    reply.header('cache-control', 'no-store');
    reply.header(
      'content-disposition',
      `attachment; filename="muscle-dad-export-${data.exportedAt.slice(0, 10)}.json"`,
    );
    return data;
  });

  app.delete(
    '/me',
    { schema: { tags: ['me'], response: { 204: z.null() } } },
    async (req, reply) => {
      await services.account.delete(req.userId);
      reply.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
      return reply.status(204).send(null);
    },
  );
};
