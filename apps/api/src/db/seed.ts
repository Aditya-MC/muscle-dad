import { sql } from 'drizzle-orm';
import { DEFAULT_MUSCLE_GROUPS } from '@muscle-dad/shared';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { muscleGroups } from './schema.js';

/** Idempotent: inserts missing muscles and refreshes names and sort order of existing ones. */
export async function seed(db: NodePgDatabase<Record<string, unknown>>): Promise<void> {
  await db
    .insert(muscleGroups)
    .values(DEFAULT_MUSCLE_GROUPS.map((m, i) => ({ slug: m.slug, name: m.name, sortOrder: i + 1 })))
    .onConflictDoUpdate({
      target: muscleGroups.slug,
      set: { name: sql`excluded.name`, sortOrder: sql`excluded.sort_order` },
    });
}
