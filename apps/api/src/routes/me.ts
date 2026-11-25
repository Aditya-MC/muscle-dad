import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { PatchMeBodySchema, UserSchema } from '@muscle-dad/shared';
import type { Services } from '../container.js';

export const meRoutes: FastifyPluginAsyncZod<{ services: Services }> = async (
  app,
  { services },
) => {
  app.addHook('onRequest', app.authenticate);

  app.get('/me', { schema: { tags: ['me'], response: { 200: UserSchema } } }, async (req) =>
    services.account.get(req.userId),
  );

  app.patch(
    '/me',
    { schema: { tags: ['me'], body: PatchMeBodySchema, response: { 200: UserSchema } } },
    async (req) => services.account.updateTimezone(req.userId, req.body.timezone),
  );
};
