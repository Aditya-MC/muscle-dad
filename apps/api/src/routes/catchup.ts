import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  AcceptCatchUpBodySchema,
  CatchUpQuerySchema,
  CatchUpResponseSchema,
  DismissCatchUpBodySchema,
  RemoveCatchUpBodySchema,
} from '@muscle-dad/shared';
import type { Services } from '../container.js';

export const catchUpRoutes: FastifyPluginAsyncZod<{ services: Services }> = async (
  app,
  { services },
) => {
  app.addHook('onRequest', app.authenticate);

  app.get(
    '/catchup',
    {
      schema: {
        tags: ['catchup'],
        querystring: CatchUpQuerySchema,
        response: { 200: CatchUpResponseSchema },
      },
    },
    async (req) =>
      services.catchUp.suggest(req.userId, {
        allowRestDays: req.query.allowRestDays,
        stretch: req.query.stretch,
      }),
  );

  app.post(
    '/catchup/accept',
    { schema: { tags: ['catchup'], body: AcceptCatchUpBodySchema, response: { 204: z.null() } } },
    async (req, reply) => {
      await services.catchUp.accept(req.userId, req.body);
      return reply.status(204).send(null);
    },
  );

  app.delete(
    '/catchup/accept',
    { schema: { tags: ['catchup'], body: RemoveCatchUpBodySchema, response: { 204: z.null() } } },
    async (req, reply) => {
      await services.catchUp.remove(req.userId, req.body.date, req.body.muscle);
      return reply.status(204).send(null);
    },
  );

  app.post(
    '/catchup/dismiss',
    { schema: { tags: ['catchup'], body: DismissCatchUpBodySchema, response: { 204: z.null() } } },
    async (req, reply) => {
      await services.catchUp.dismiss(req.userId, req.body.muscle);
      return reply.status(204).send(null);
    },
  );
};
