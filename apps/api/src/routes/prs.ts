import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  CreatePrBodySchema,
  PrIdParamSchema,
  PrListResponseSchema,
  PrSchema,
} from '@muscle-dad/shared';
import type { Services } from '../container.js';

export const prRoutes: FastifyPluginAsyncZod<{ services: Services }> = async (
  app,
  { services },
) => {
  app.addHook('onRequest', app.authenticate);

  app.get(
    '/prs',
    { schema: { tags: ['prs'], response: { 200: PrListResponseSchema } } },
    async (req) => ({
      prs: await services.prs.list(req.userId),
    }),
  );

  app.post(
    '/prs',
    { schema: { tags: ['prs'], body: CreatePrBodySchema, response: { 201: PrSchema } } },
    async (req, reply) => reply.status(201).send(await services.prs.create(req.userId, req.body)),
  );

  app.delete(
    '/prs/:id',
    { schema: { tags: ['prs'], params: PrIdParamSchema, response: { 204: z.null() } } },
    async (req, reply) => {
      await services.prs.remove(req.userId, req.params.id);
      return reply.status(204).send(null);
    },
  );
};
