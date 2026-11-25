import { and, eq, gte, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { dayLogMuscles, dayLogs, muscleGroups } from '../db/schema.js';

export interface DayLogRow {
  date: string;
  excused: boolean;
  note: string | null;
  updatedAt: Date;
  muscles: string[];
}

export interface UpsertLogInput {
  muscleIds: number[];
  excused: boolean;
  /** undefined = keep the existing note, null = clear it. */
  note: string | null | undefined;
  /** Effective write time used for last-write-wins (already clamped to the server clock). */
  writtenAt: Date;
}

export function createLogsRepo(db: Db) {
  async function listRange(userId: string, from: string, to: string): Promise<DayLogRow[]> {
    const rows = await db
      .select({
        date: dayLogs.logDate,
        excused: dayLogs.excused,
        note: dayLogs.note,
        updatedAt: dayLogs.updatedAt,
        muscles: sql<
          string[]
        >`coalesce(array_agg(${muscleGroups.slug} order by ${muscleGroups.sortOrder}) filter (where ${muscleGroups.slug} is not null), '{}')`,
      })
      .from(dayLogs)
      .leftJoin(dayLogMuscles, eq(dayLogMuscles.dayLogId, dayLogs.id))
      .leftJoin(muscleGroups, eq(muscleGroups.id, dayLogMuscles.muscleId))
      .where(and(eq(dayLogs.userId, userId), gte(dayLogs.logDate, from), lte(dayLogs.logDate, to)))
      .groupBy(dayLogs.id)
      .orderBy(dayLogs.logDate);
    return rows;
  }

  return {
    listRange,

    async get(userId: string, date: string): Promise<DayLogRow | undefined> {
      const [row] = await listRange(userId, date, date);
      return row;
    },

    /**
     * Idempotent upsert with last-write-wins: the row is only overwritten when the incoming
     * write is at least as new as the stored one. Returns false if a newer write already won.
     */
    async upsert(userId: string, date: string, input: UpsertLogInput): Promise<boolean> {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .insert(dayLogs)
          .values({
            userId,
            logDate: date,
            excused: input.excused,
            note: input.note ?? null,
            updatedAt: input.writtenAt,
          })
          .onConflictDoUpdate({
            target: [dayLogs.userId, dayLogs.logDate],
            set: {
              excused: sql`excluded.excused`,
              note: input.note === undefined ? sql`${dayLogs.note}` : sql`excluded.note`,
              updatedAt: sql`excluded.updated_at`,
            },
            setWhere: sql`${dayLogs.updatedAt} <= excluded.updated_at`,
          })
          .returning({ id: dayLogs.id });
        if (!row) return false;
        await tx.delete(dayLogMuscles).where(eq(dayLogMuscles.dayLogId, row.id));
        if (input.muscleIds.length > 0) {
          await tx
            .insert(dayLogMuscles)
            .values(input.muscleIds.map((muscleId) => ({ dayLogId: row.id, muscleId })));
        }
        return true;
      });
    },

    /** Deletes the day's log unless a newer write exists. Returns false if nothing was deleted. */
    async delete(userId: string, date: string, writtenAt: Date): Promise<boolean> {
      const rows = await db
        .delete(dayLogs)
        .where(
          and(
            eq(dayLogs.userId, userId),
            eq(dayLogs.logDate, date),
            lte(dayLogs.updatedAt, writtenAt),
          ),
        )
        .returning({ id: dayLogs.id });
      return rows.length > 0;
    },
  };
}
export type LogsRepo = ReturnType<typeof createLogsRepo>;
