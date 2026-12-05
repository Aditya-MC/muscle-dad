import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import compress from '@fastify/compress';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import {
  serializerCompiler,
  validatorCompiler,
  jsonSchemaTransform,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { API_PREFIX } from '@muscle-dad/shared';
import { createServices } from './container.js';
import { createDb, type DbHandle } from './db/client.js';
import type { Env } from './env.js';
import { authPlugin } from './plugins/auth.js';
import { registerErrorHandling } from './plugins/errors.js';
import { registerWebApp, resolveWebDist } from './plugins/web.js';
import { authRoutes } from './routes/auth.js';
import { dataRoutes } from './routes/data.js';
import { meRoutes } from './routes/me.js';
import { statsRoutes } from './routes/stats.js';
import { prRoutes } from './routes/prs.js';
import { catchUpRoutes } from './routes/catchup.js';
import { jobRoutes, pushRoutes } from './routes/push.js';
import type { PushSender } from './lib/push-sender.js';
import type { ReminderJobOptions } from './services/reminders.js';

export interface AppOptions {
  env: Env;
  /** Inject a database handle (tests); otherwise one is created from env. */
  dbHandle?: DbHandle;
  /** Requests per minute per IP for login/register. */
  authRateLimitMax?: number;
  /** Requests per minute per IP for everything else. */
  globalRateLimitMax?: number;
  /** Clock override for tests ("today" and window boundaries). */
  now?: () => Date;
  /** Push transport override for tests. */
  pushSender?: PushSender;
  /** Reminder job batching (tests). */
  reminderJob?: ReminderJobOptions;
}

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const { env } = opts;
  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
            // Never log credentials, tokens or cookies. Bodies are not logged at all.
            redact: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.headers["x-cron-secret"]',
              'res.headers["set-cookie"]',
            ],
            ...(env.NODE_ENV === 'development'
              ? { transport: { target: 'pino-pretty', options: { singleLine: true } } }
              : {}),
          },
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      return typeof incoming === 'string' && /^[\w-]{1,64}$/.test(incoming)
        ? incoming
        : randomUUID();
    },
    requestIdHeader: 'x-request-id',
    trustProxy: true,
    bodyLimit: 64 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', req.id);
  });
  registerErrorHandling(app);

  const dbHandle =
    opts.dbHandle ??
    createDb({
      url: env.DATABASE_URL,
      ssl: env.DATABASE_SSL,
      max: env.DB_POOL_MAX,
      logger: app.log,
    });
  if (!opts.dbHandle) app.addHook('onClose', async () => dbHandle.close());
  const services = createServices(dbHandle.db, env, {
    log: app.log,
    ...(opts.now ? { now: opts.now } : {}),
    ...(opts.pushSender ? { pushSender: opts.pushSender } : {}),
  });

  await app.register(compress, { encodings: ['br', 'gzip'], threshold: 1024 });
  // CSP is set by the web plugin (it hashes the inline theme script); API responses are JSON.
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cookie);
  await app.register(rateLimit, {
    global: true,
    max: opts.globalRateLimitMax ?? 300,
    timeWindow: '1 minute',
    // Only API calls are limited: static assets (≈40 per page load) and health checks are not.
    allowList: (req) => !req.url.startsWith('/api/') || req.url === `${API_PREFIX}/healthz`,
  });
  await app.register(authPlugin, { signer: services.signer });

  if (env.NODE_ENV === 'development') {
    const { default: swagger } = await import('@fastify/swagger');
    const { default: swaggerUi } = await import('@fastify/swagger-ui');
    await app.register(swagger, {
      openapi: { info: { title: 'Muscle Dad API', version: '1.0.0' } },
      transform: jsonSchemaTransform,
    });
    await app.register(swaggerUi, { routePrefix: `${API_PREFIX}/docs` });
  }

  // Lightweight keep-alive target: no database access.
  const healthz = async () => ({ ok: true });
  app.get('/healthz', healthz);
  app.get(`${API_PREFIX}/healthz`, healthz);

  await app.register(
    async (api) => {
      await api.register(authRoutes, {
        prefix: '/auth',
        auth: services.auth,
        cookieSecure: env.COOKIE_SECURE,
        authRateLimitMax: opts.authRateLimitMax ?? env.AUTH_RATE_LIMIT_MAX,
      });
      await api.register(meRoutes, { services });
      await api.register(dataRoutes, { services });
      await api.register(statsRoutes, { services });
      await api.register(prRoutes, { services });
      await api.register(catchUpRoutes, { services });
      await api.register(pushRoutes, { services });
      await api.register(jobRoutes, {
        services,
        cronSecret: env.CRON_SECRET,
        jobOptions: opts.reminderJob ?? {},
      });
    },
    { prefix: API_PREFIX },
  );

  const webRoot = resolveWebDist(env.WEB_DIST_DIR);
  if (webRoot) {
    await registerWebApp(app, webRoot);
  } else {
    app.setNotFoundHandler((req, reply) =>
      reply.status(404).send({
        error: {
          code: 'not_found',
          message: `No route for ${req.method} ${req.url.split('?')[0]}`,
        },
      }),
    );
  }

  return app;
}
