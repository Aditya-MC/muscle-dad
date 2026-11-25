import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inject } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';

const url = inject('databaseUrl');
let client: pg.Client;

beforeAll(async () => {
  client = new pg.Client({ connectionString: url });
  await client.connect();
});
afterAll(async () => {
  await client.end();
});

describe('migrations and seed', () => {
  it('can run concurrently (advisory lock) and is idempotent', async () => {
    await Promise.all([
      runMigrations({ url, ssl: 'disable' }),
      runMigrations({ url, ssl: 'disable' }),
      runMigrations({ url, ssl: 'disable' }),
    ]);
    const { rows } = await client.query<{ slug: string }>(
      'select slug from muscle_groups order by sort_order',
    );
    expect(rows.map((r) => r.slug)).toEqual([
      'chest',
      'back',
      'shoulders',
      'biceps',
      'triceps',
      'quads',
      'hamstrings',
      'glutes',
      'calves',
      'core',
    ]);
  });

  it('enforces the weekday check constraint', async () => {
    const u = await client.query<{ id: string }>(
      `insert into users (email, password_hash) values ('ck@example.com', 'x') returning id`,
    );
    const v = await client.query<{ id: string }>(
      `insert into plan_versions (user_id, effective_from) values ($1, '2026-01-01') returning id`,
      [u.rows[0]?.id],
    );
    await expect(
      client.query(`insert into plan_version_muscles values ($1, 7, 1)`, [v.rows[0]?.id]),
    ).rejects.toThrow(/plan_version_muscles_weekday_ck/);
    await client.query('delete from users where id = $1', [u.rows[0]?.id]);
    const left = await client.query('select count(*)::int as n from plan_versions where id = $1', [
      v.rows[0]?.id,
    ]);
    expect(left.rows[0]).toEqual({ n: 0 }); // cascade
  });

  it('enforces one notification per kind per local day', async () => {
    const u = await client.query<{ id: string }>(
      `insert into users (email, password_hash) values ('nl@example.com', 'x') returning id`,
    );
    const id = u.rows[0]?.id;
    const claim = () =>
      client.query(
        `insert into notification_log (user_id, kind, local_date) values ($1, 'planned_reminder', '2026-11-25')
         on conflict do nothing returning id`,
        [id],
      );
    expect((await claim()).rowCount).toBe(1);
    expect((await claim()).rowCount).toBe(0);
    await client.query('delete from users where id = $1', [id]);
  });
});
