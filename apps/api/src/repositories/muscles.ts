import { asc } from 'drizzle-orm';
import type { Muscle } from '@muscle-dad/shared';
import type { Db } from '../db/client.js';
import { muscleGroups } from '../db/schema.js';

/** Reference data. Cached in memory after the first read (it changes only with a deploy). */
export function createMusclesRepo(db: Db) {
  let cache: Promise<Muscle[]> | null = null;
  const load = (): Promise<Muscle[]> => {
    cache ??= db
      .select()
      .from(muscleGroups)
      .orderBy(asc(muscleGroups.sortOrder))
      .then((rows) =>
        rows.map((r) => ({ id: r.id, slug: r.slug, name: r.name, sortOrder: r.sortOrder })),
      )
      .catch((err: unknown) => {
        cache = null;
        throw err;
      });
    return cache;
  };
  return {
    list: load,
    async idsBySlug(): Promise<Map<string, number>> {
      return new Map((await load()).map((m) => [m.slug, m.id]));
    },
  };
}
export type MusclesRepo = ReturnType<typeof createMusclesRepo>;
