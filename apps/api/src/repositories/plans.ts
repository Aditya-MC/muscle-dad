import { and, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { muscleGroups, planVersionMuscles, planVersions } from '../db/schema.js';

export interface PlanVersionRow {
  id: string;
  effectiveFrom: string;
  createdAt: Date;
  /** Seven arrays of slugs, Monday first, each in muscle sort order. */
  days: string[][];
}

export function createPlansRepo(db: Db) {
  return {
    /** All versions for a user, newest first, with their muscles resolved to slugs. */
    async listVersions(userId: string): Promise<PlanVersionRow[]> {
      const versions = await db
        .select()
        .from(planVersions)
        .where(eq(planVersions.userId, userId))
        .orderBy(sql`${planVersions.effectiveFrom} desc`);
      if (versions.length === 0) return [];
      const muscles = await db
        .select({
          planVersionId: planVersionMuscles.planVersionId,
          weekday: planVersionMuscles.weekday,
          slug: muscleGroups.slug,
        })
        .from(planVersionMuscles)
        .innerJoin(planVersions, eq(planVersions.id, planVersionMuscles.planVersionId))
        .innerJoin(muscleGroups, eq(muscleGroups.id, planVersionMuscles.muscleId))
        .where(eq(planVersions.userId, userId))
        .orderBy(muscleGroups.sortOrder);
      const byVersion = new Map<string, string[][]>(
        versions.map((v) => [v.id, Array.from({ length: 7 }, () => [] as string[])]),
      );
      for (const m of muscles) byVersion.get(m.planVersionId)?.[m.weekday]?.push(m.slug);
      return versions.map((v) => ({
        id: v.id,
        effectiveFrom: v.effectiveFrom,
        createdAt: v.createdAt,
        days: byVersion.get(v.id) ?? [],
      }));
    },

    /**
     * Saves the plan effective from `effectiveFrom`: updates the version for that date if it
     * exists, otherwise creates one. Earlier versions are never touched (history stays intact).
     * Versions dated after `effectiveFrom` (possible after a timezone change) would shadow this
     * edit, so they are removed.
     */
    async saveVersion(userId: string, effectiveFrom: string, days: number[][]): Promise<string> {
      return db.transaction(async (tx) => {
        await tx
          .delete(planVersions)
          .where(
            and(eq(planVersions.userId, userId), gt(planVersions.effectiveFrom, effectiveFrom)),
          );
        const [version] = await tx
          .insert(planVersions)
          .values({ userId, effectiveFrom })
          .onConflictDoUpdate({
            target: [planVersions.userId, planVersions.effectiveFrom],
            set: { createdAt: sql`now()` },
          })
          .returning({ id: planVersions.id });
        if (!version) throw new Error('plan version upsert returned nothing');
        await tx.delete(planVersionMuscles).where(eq(planVersionMuscles.planVersionId, version.id));
        const rows = days.flatMap((ids, weekday) =>
          ids.map((muscleId) => ({ planVersionId: version.id, weekday, muscleId })),
        );
        if (rows.length > 0) await tx.insert(planVersionMuscles).values(rows);
        return version.id;
      });
    },
  };
}
export type PlansRepo = ReturnType<typeof createPlansRepo>;
