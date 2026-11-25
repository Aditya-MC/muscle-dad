import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../src/db/migrate.js';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, () => {
      const addr = srv.address();
      srv.close(() =>
        typeof addr === 'object' && addr ? resolve(addr.port) : reject(new Error('no port')),
      );
    });
  });
}

/**
 * Real Postgres for integration tests: DATABASE_URL_TEST (CI service container / docker compose)
 * or, when unset, a throwaway embedded Postgres (real binaries via the `embedded-postgres` package).
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  let url = process.env.DATABASE_URL_TEST;
  let stop: (() => Promise<void>) | undefined;

  if (!url) {
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    const port = await freePort();
    const pgServer = new EmbeddedPostgres({
      databaseDir: mkdtempSync(join(tmpdir(), 'muscle-dad-pg-')),
      user: 'postgres',
      password: 'postgres',
      port,
      persistent: false,
      onLog: () => undefined,
    });
    await pgServer.initialise();
    await pgServer.start();
    const admin = new pg.Client({
      connectionString: `postgres://postgres:postgres@localhost:${port}/postgres`,
    });
    await admin.connect();
    await admin.query('create database muscle_test');
    await admin.end();
    url = `postgres://postgres:postgres@localhost:${port}/muscle_test`;
    stop = () => pgServer.stop();
  }

  await runMigrations({ url, ssl: 'disable' });
  project.provide('databaseUrl', url);
  return async () => {
    await stop?.();
  };
}
