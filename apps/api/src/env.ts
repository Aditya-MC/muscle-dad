import { z } from 'zod';

const optionalNonEmpty = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined));

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    HOST: z.string().default('0.0.0.0'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z.string().url(),
    DATABASE_URL_UNPOOLED: optionalNonEmpty,
    DATABASE_SSL: z.enum(['require', 'disable']).default('disable'),
    DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(5),
    /** Login/register requests per minute per IP (refresh gets 3x). Raise only for automated tests. */
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    CRON_SECRET: z.string().min(24, 'CRON_SECRET must be at least 24 characters'),
    VAPID_PUBLIC_KEY: optionalNonEmpty,
    VAPID_PRIVATE_KEY: optionalNonEmpty,
    VAPID_SUBJECT: z.string().default('mailto:admin@example.com'),
    /** Secure refresh cookie. Browsers accept Secure cookies on http://localhost; set false only for LAN testing over plain http. */
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    /** Directory with the built web app. When present, the API serves it (single origin). */
    WEB_DIST_DIR: optionalNonEmpty,
    RUN_MIGRATIONS_ON_BOOT: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['VAPID_PUBLIC_KEY'],
          message:
            'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are required in production (pnpm vapid:generate)',
        });
      }
      if (env.DATABASE_SSL !== 'require') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_SSL'],
          message: 'DATABASE_SSL must be "require" in production',
        });
      }
    }
    if (Boolean(env.VAPID_PUBLIC_KEY) !== Boolean(env.VAPID_PRIVATE_KEY)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['VAPID_PRIVATE_KEY'],
        message: 'Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither',
      });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

/** Parses env vars and throws a readable error listing every problem (fail fast at boot). */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return parsed.data;
}
