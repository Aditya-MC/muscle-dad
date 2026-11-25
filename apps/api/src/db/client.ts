import pg from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyBaseLogger } from 'fastify';
import * as schema from './schema.js';

export type Db = NodePgDatabase<typeof schema>;

export interface DbHandle {
  db: Db;
  pool: pg.Pool;
  close: () => Promise<void>;
}

export interface DbOptions {
  url: string;
  ssl: 'require' | 'disable';
  max: number;
  logger?: Pick<FastifyBaseLogger, 'error' | 'warn'>;
}

export function sslOption(ssl: 'require' | 'disable'): pg.ClientConfig['ssl'] {
  // Neon presents a publicly trusted certificate, so full verification works.
  return ssl === 'require' ? { rejectUnauthorized: true } : false;
}

/**
 * Runtime pool (Neon pooled endpoint / PgBouncer transaction mode). Small and short-lived:
 * Neon scales to zero and drops idle connections, so we never hold idle sockets for long, and
 * an error on an idle client is logged instead of crashing the process.
 */
export function createDb(opts: DbOptions): DbHandle {
  const pool = new pg.Pool({
    connectionString: opts.url,
    ssl: sslOption(opts.ssl),
    max: opts.max,
    idleTimeoutMillis: 10_000,
    // Neon cold start can take a few seconds; give it room before failing the request.
    connectionTimeoutMillis: 15_000,
    keepAlive: true,
    allowExitOnIdle: true,
    application_name: 'muscle-dad-api',
  });
  pool.on('error', (err) => {
    // Emitted for idle clients (e.g. Neon suspended the compute). The pool discards the client.
    opts.logger?.warn({ err: err.message }, 'idle database client error');
  });
  const db = drizzle(pool, { schema });
  return { db, pool, close: () => pool.end() };
}
