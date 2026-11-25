import { runMigrations } from './migrate.js';

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL_UNPOOLED or DATABASE_URL must be set');
  process.exit(1);
}
const ssl = process.env.DATABASE_SSL === 'require' ? 'require' : 'disable';

runMigrations({ url, ssl, log: (m) => console.log(m) }).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
