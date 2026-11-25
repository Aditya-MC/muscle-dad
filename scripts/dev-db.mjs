#!/usr/bin/env node
/**
 * Local Postgres without Docker: runs a persistent embedded Postgres (real binaries from the
 * `embedded-postgres` package) on port 5433 (5432 is often taken) with the same credentials as docker-compose.yml.
 * Data lives in ./.pg-dev. Stop with Ctrl+C.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(resolve('apps/api/package.json'));
const { default: EmbeddedPostgres } = await import(
  pathToFileURL(require.resolve('embedded-postgres')).href
);
const pg = require('pg');

const port = Number(process.env.PGPORT ?? 5433);
const dir = resolve('.pg-dev');
const fresh = !existsSync(dir);
const server = new EmbeddedPostgres({
  databaseDir: dir,
  user: 'muscle',
  password: 'muscle',
  port,
  persistent: true,
  onLog: process.env.PG_DEBUG ? console.log : () => undefined,
});

if (fresh) await server.initialise();
await server.start();
if (fresh) {
  const client = new pg.Client({
    connectionString: `postgres://muscle:muscle@localhost:${port}/postgres`,
  });
  await client.connect();
  await client.query('create database muscle_dad');
  await client.end();
}
console.log(
  `Postgres ready: postgres://muscle:muscle@localhost:${port}/muscle_dad (Ctrl+C to stop)`,
);

const stop = async () => {
  await server.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => undefined, 1 << 30);
