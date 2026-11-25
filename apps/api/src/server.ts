import { buildApp } from './app.js';
import { runMigrations } from './db/migrate.js';
import { loadEnv } from './env.js';

async function main(): Promise<void> {
  const env = loadEnv();
  if (env.RUN_MIGRATIONS_ON_BOOT) {
    // Direct connection: the advisory lock is session-level and doesn't survive PgBouncer.
    await runMigrations({
      url: env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL,
      ssl: env.DATABASE_SSL,
      log: (msg) => console.warn(`[migrate] ${msg}`),
    });
  }
  const app = await buildApp({ env });
  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'shutting down');
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  await app.listen({ port: env.PORT, host: env.HOST });
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
