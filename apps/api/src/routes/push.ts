import type { FastifyPluginAsyncZod, ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  NotificationSettingsSchema,
  PushPublicKeyResponseSchema,
  PushSubscribeBodySchema,
  PushUnsubscribeBodySchema,
  ReminderJobResponseSchema,
} from '@muscle-dad/shared';
import type { Services } from '../container.js';
import { unauthorized } from '../lib/errors.js';
import { safeEqual } from '../lib/tokens.js';
import type { ReminderJobOptions } from '../services/reminders.js';

const DeliverySchema = z.object({
  delivered: z.number().int(),
  failed: z.number().int(),
  removed: z.number().int(),
});

export const pushRoutes: FastifyPluginAsyncZod<{ services: Services }> = async (
  app,
  { services },
) => {
  // The VAPID public key is public by design (needed to subscribe).
  app.get(
    '/push/public-key',
    { schema: { tags: ['push'], response: { 200: PushPublicKeyResponseSchema } } },
    async () => ({ publicKey: services.push.publicKey() }),
  );

  await app.register(async (scope) => {
    const authed = scope.withTypeProvider<ZodTypeProvider>();
    authed.addHook('onRequest', authed.authenticate);

    authed.post(
      '/push/subscribe',
      { schema: { tags: ['push'], body: PushSubscribeBodySchema, response: { 204: z.null() } } },
      async (req, reply) => {
        await services.push.subscribe(req.userId, req.body);
        return reply.status(204).send(null);
      },
    );

    authed.delete(
      '/push/subscribe',
      { schema: { tags: ['push'], body: PushUnsubscribeBodySchema, response: { 204: z.null() } } },
      async (req, reply) => {
        await services.push.unsubscribe(req.userId, req.body.endpoint);
        return reply.status(204).send(null);
      },
    );

    authed.post(
      '/push/test',
      {
        config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
        schema: { tags: ['push'], response: { 200: DeliverySchema } },
      },
      async (req) => services.push.sendTest(req.userId),
    );

    authed.get(
      '/notification-settings',
      { schema: { tags: ['push'], response: { 200: NotificationSettingsSchema } } },
      async (req) => services.push.getSettings(req.userId),
    );

    authed.put(
      '/notification-settings',
      {
        schema: {
          tags: ['push'],
          body: NotificationSettingsSchema,
          response: { 200: NotificationSettingsSchema },
        },
      },
      async (req) => services.push.putSettings(req.userId, req.body),
    );
  });
};

/** Called by the external scheduler. Protected by CRON_SECRET, not user auth. */
export const jobRoutes: FastifyPluginAsyncZod<{
  services: Services;
  cronSecret: string;
  jobOptions: ReminderJobOptions;
}> = async (app, { services, cronSecret, jobOptions }) => {
  app.post(
    '/jobs/reminders',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: { tags: ['jobs'], response: { 200: ReminderJobResponseSchema } },
    },
    async (req) => {
      const provided = req.headers['x-cron-secret'];
      if (typeof provided !== 'string' || !safeEqual(provided, cronSecret)) {
        throw unauthorized('Invalid cron secret');
      }
      return services.reminders.run(jobOptions);
    },
  );
};
