import { and, eq, gte, lte } from 'drizzle-orm';
import type { PlanExtras } from '@muscle-dad/shared';
import type { Db } from '../db/client.js';
import { catchupDismissals, muscleGroups, planExtras } from '../db/schema.js';

/** Accepted catch-ups and dismissals. Every query is scoped by userId. */
export function createCatchUpRepo(db: Db) {
  return {
    async extras(userId: string, from: string, to: string): Promise<PlanExtras> {
      const rows = await db
        .select({ date: planExtras.date, slug: muscleGroups.slug, sort: muscleGroups.sortOrder })
        .from(planExtras)
        .innerJoin(muscleGroups, eq(muscleGroups.id, planExtras.muscleId))
        .where(
          and(eq(planExtras.userId, userId), gte(planExtras.date, from), lte(planExtras.date, to)),
        )
        .orderBy(planExtras.date, muscleGroups.sortOrder);
      const out: Record<string, string[]> = {};
      for (const r of rows) (out[r.date] ??= []).push(r.slug);
      return out;
    },

    async add(userId: string, items: Array<{ date: string; muscleId: number }>): Promise<void> {
      if (items.length === 0) return;
      await db
        .insert(planExtras)
        .values(items.map((i) => ({ userId, date: i.date, muscleId: i.muscleId })))
        .onConflictDoNothing();
    },

    async remove(userId: string, date: string, muscleId: number): Promise<boolean> {
      const rows = await db
        .delete(planExtras)
        .where(
          and(
            eq(planExtras.userId, userId),
            eq(planExtras.date, date),
            eq(planExtras.muscleId, muscleId),
          ),
        )
        .returning({ date: planExtras.date });
      return rows.length > 0;
    },

    async dismissed(userId: string, weekStart: string): Promise<string[]> {
      const rows = await db
        .select({ slug: muscleGroups.slug })
        .from(catchupDismissals)
        .innerJoin(muscleGroups, eq(muscleGroups.id, catchupDismissals.muscleId))
        .where(
          and(eq(catchupDismissals.userId, userId), eq(catchupDismissals.weekStart, weekStart)),
        );
      return rows.map((r) => r.slug);
    },

    async dismiss(userId: string, weekStart: string, muscleId: number): Promise<void> {
      await db
        .insert(catchupDismissals)
        .values({ userId, weekStart, muscleId })
        .onConflictDoNothing();
    },
  };
}
export type CatchUpRepo = ReturnType<typeof createCatchUpRepo>;
