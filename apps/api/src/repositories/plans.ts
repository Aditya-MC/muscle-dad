import { and, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import type { Routine } from '@muscle-dad/shared';
import {
  muscleGroups,
  planVersionExercises,
  planVersionMuscles,
  planVersionRoutines,
  planVersions,
} from '../db/schema.js';

export interface PlanVersionRow {
  id: string;
  effectiveFrom: string;
  createdAt: Date;
  /** Seven arrays of slugs, Monday first, each in muscle sort order. */
  days: string[][];
  /** Seven entries, Monday first: the routine, or null for rest / muscles-only days. */
  routines: (Routine | null)[];
}

/** A routine to store, with exercise muscles already resolved to ids. */
export interface RoutineInput {
  name: string;
  exercises: { name: string; muscleId: number; sets: number; repMin: number; repMax: number }[];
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

      const [names, exercises] = await Promise.all([
        db
          .select({
            planVersionId: planVersionRoutines.planVersionId,
            weekday: planVersionRoutines.weekday,
            name: planVersionRoutines.name,
          })
          .from(planVersionRoutines)
          .innerJoin(planVersions, eq(planVersions.id, planVersionRoutines.planVersionId))
          .where(eq(planVersions.userId, userId)),
        db
          .select({
            planVersionId: planVersionExercises.planVersionId,
            weekday: planVersionExercises.weekday,
            name: planVersionExercises.exercise,
            muscle: muscleGroups.slug,
            sets: planVersionExercises.sets,
            repMin: planVersionExercises.repMin,
            repMax: planVersionExercises.repMax,
          })
          .from(planVersionExercises)
          .innerJoin(planVersions, eq(planVersions.id, planVersionExercises.planVersionId))
          .innerJoin(muscleGroups, eq(muscleGroups.id, planVersionExercises.muscleId))
          .where(eq(planVersions.userId, userId))
          .orderBy(planVersionExercises.position),
      ]);
      const routines = new Map<string, (Routine | null)[]>(
        versions.map((v) => [v.id, Array.from({ length: 7 }, () => null)]),
      );
      for (const n of names) {
        const week = routines.get(n.planVersionId);
        // The routine's muscle groups are the day's planned muscles.
        if (week) {
          week[n.weekday] = {
            name: n.name,
            muscles: [...(byVersion.get(n.planVersionId)?.[n.weekday] ?? [])],
            exercises: [],
          };
        }
      }
      for (const { planVersionId, weekday, ...e } of exercises) {
        routines.get(planVersionId)?.[weekday]?.exercises.push(e);
      }

      return versions.map((v) => ({
        id: v.id,
        effectiveFrom: v.effectiveFrom,
        createdAt: v.createdAt,
        days: byVersion.get(v.id) ?? [],
        routines: routines.get(v.id) ?? [],
      }));
    },

    /**
     * Saves the plan effective from `effectiveFrom`: updates the version for that date if it
     * exists, otherwise creates one. Earlier versions are never touched (history stays intact).
     * Versions dated after `effectiveFrom` (possible after a timezone change) would shadow this
     * edit, so they are removed.
     */
    async saveVersion(
      userId: string,
      effectiveFrom: string,
      days: number[][],
      routines: (RoutineInput | null)[] = [],
    ): Promise<string> {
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

        // Version rows cascade, but an updated version (same day) keeps its id: replace these.
        await tx
          .delete(planVersionRoutines)
          .where(eq(planVersionRoutines.planVersionId, version.id));
        await tx
          .delete(planVersionExercises)
          .where(eq(planVersionExercises.planVersionId, version.id));
        const named = routines.flatMap((r, weekday) =>
          r ? [{ planVersionId: version.id, weekday, name: r.name }] : [],
        );
        if (named.length > 0) await tx.insert(planVersionRoutines).values(named);
        const exerciseRows = routines.flatMap((r, weekday) =>
          (r?.exercises ?? []).map((e, position) => ({
            planVersionId: version.id,
            weekday,
            position,
            exercise: e.name,
            muscleId: e.muscleId,
            sets: e.sets,
            repMin: e.repMin,
            repMax: e.repMax,
          })),
        );
        if (exerciseRows.length > 0) await tx.insert(planVersionExercises).values(exerciseRows);
        return version.id;
      });
    },
  };
}
export type PlansRepo = ReturnType<typeof createPlansRepo>;
