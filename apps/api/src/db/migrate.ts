import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { seed } from './seed.js';
import { sslOption } from './client.js';

/** Arbitrary constant key for pg_advisory_lock; identifies "muscle-dad migrations". */
const MIGRATION_LOCK_KEY = 727_001;

export function migrationsFolder(): string {
  // dist/server.js -> ../drizzle ; src/db/migrate.ts -> ../../drizzle
  const candidates = ['../drizzle', '../../drizzle'].map((p) =>
    fileURLToPath(new URL(p, import.meta.url)),
  );
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error(`Migrations folder not found (looked in ${candidates.join(', ')})`);
  return found;
}

export interface MigrateOptions {
  /** Must be a DIRECT (unpooled) connection: session advisory locks don't work through PgBouncer. */
  url: string;
  ssl: 'require' | 'disable';
  log?: (msg: string) => void;
}

/**
 * Applies pending migrations and the idempotent seed while holding a session advisory lock, so
 * concurrent boots (e.g. a deploy overlapping a restart) run them one at a time; the second
 * runner finds nothing to do.
 */
export async function runMigrations(opts: MigrateOptions): Promise<void> {
  const log = opts.log ?? (() => undefined);
  const client = new pg.Client({
    connectionString: opts.url,
    ssl: sslOption(opts.ssl),
    connectionTimeoutMillis: 30_000,
    application_name: 'muscle-dad-migrate',
  });
  await client.connect();
  try {
    await client.query(`set lock_timeout = '120s'`);
    log('waiting for migration lock');
    await client.query('select pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    try {
      const db = drizzle(client);
      await migrate(db, { migrationsFolder: migrationsFolder() });
      await seed(db);
      log('migrations and seed complete');
    } finally {
      await client.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
    }
  } finally {
    await client.end();
  }
}
