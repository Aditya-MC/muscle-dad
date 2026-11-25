import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  DateParamSchema,
  LogsQuerySchema,
  LogsResponseSchema,
  MuscleSchema,
  PlanHistoryResponseSchema,
  PlanResponseSchema,
  PutLogBodySchema,
  PutLogResponseSchema,
  PutPlanBodySchema,
} from '@muscle-dad/shared';
import type { Services } from '../container.js';

/** Muscles, plan and day logs. HTTP concerns only; logic lives in services. */
export const dataRoutes: FastifyPluginAsyncZod<{ services: Services }> = async (
  app,
  { services },
) => {
  app.addHook('onRequest', app.authenticate);

  app.get(
    '/muscles',
    {
      schema: {
        tags: ['muscles'],
        response: { 200: z.object({ muscles: z.array(MuscleSchema) }) },
      },
    },
    async () => ({ muscles: await services.muscles.list() }),
  );

  app.get(
    '/plan',
    { schema: { tags: ['plan'], response: { 200: PlanResponseSchema } } },
    async (req) => services.plans.current(req.userId),
  );

  app.put(
    '/plan',
    { schema: { tags: ['plan'], body: PutPlanBodySchema, response: { 200: PlanResponseSchema } } },
    async (req) => services.plans.save(req.userId, req.body.days),
  );

  app.get(
    '/plan/history',
    { schema: { tags: ['plan'], response: { 200: PlanHistoryResponseSchema } } },
    async (req) => services.plans.history(req.userId),
  );

  app.get(
    '/logs',
    {
      schema: {
        tags: ['logs'],
        querystring: LogsQuerySchema,
        response: { 200: LogsResponseSchema },
      },
    },
    async (req) => services.logs.range(req.userId, req.query.from, req.query.to),
  );

  app.put(
    '/logs/:date',
    {
      schema: {
        tags: ['logs'],
        params: DateParamSchema,
        body: PutLogBodySchema,
        response: { 200: PutLogResponseSchema },
      },
    },
    async (req) => services.logs.put(req.userId, req.params.date, req.body),
  );

  app.delete(
    '/logs/:date',
    {
      schema: {
        tags: ['logs'],
        params: DateParamSchema,
        querystring: z.object({ clientUpdatedAt: z.string().datetime().optional() }),
        response: { 200: PutLogResponseSchema },
      },
    },
    async (req) => services.logs.remove(req.userId, req.params.date, req.query.clientUpdatedAt),
  );
};
