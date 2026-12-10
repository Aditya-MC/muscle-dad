import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import type { LoggedExercise } from '@muscle-dad/shared';
import type { Db } from '../db/client.js';
import { dayLogExercises, dayLogMuscles, dayLogs, muscleGroups } from '../db/schema.js';

export interface DayLogRow {
  date: string;
  excused: boolean;
  note: string | null;
  updatedAt: Date;
  muscles: string[];
  exercises: LoggedExercise[];
}

/** A ticked exercise to store, its muscle already resolved to an id. */
export interface ExerciseInput {
  name: string;
  muscleId: number;
  set?: { weight: number; unit: 'kg' | 'lb'; reps: number } | undefined;
}

export interface UpsertLogInput {
  muscleIds: number[];
  excused: boolean;
  /** undefined = keep the existing note, null = clear it. */
  note: string | null | undefined;
  /** undefined = keep the stored exercises (muscle-only edits from older clients). */
  exercises: ExerciseInput[] | undefined;
  /** Effective write time used for last-write-wins (already clamped to the server clock). */
  writtenAt: Date;
}

export function createLogsRepo(db: Db) {
  async function listRange(userId: string, from: string, to: string): Promise<DayLogRow[]> {
    const rows = await db
      .select({
        id: dayLogs.id,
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
    if (rows.length === 0) return [];

    const exercises = await db
      .select({
        dayLogId: dayLogExercises.dayLogId,
        name: dayLogExercises.exercise,
        muscle: muscleGroups.slug,
        weight: dayLogExercises.weight,
        unit: dayLogExercises.unit,
        reps: dayLogExercises.reps,
      })
      .from(dayLogExercises)
      .innerJoin(muscleGroups, eq(muscleGroups.id, dayLogExercises.muscleId))
      .where(
        inArray(
          dayLogExercises.dayLogId,
          rows.map((r) => r.id),
        ),
      )
      .orderBy(dayLogExercises.position);
    const byLog = new Map<string, LoggedExercise[]>();
    for (const { dayLogId, weight, unit, reps, ...e } of exercises) {
      const list = byLog.get(dayLogId) ?? [];
      list.push(
        weight !== null && reps !== null && (unit === 'kg' || unit === 'lb')
          ? { ...e, weight: Number(weight), unit, reps }
          : e,
      );
      byLog.set(dayLogId, list);
    }
    return rows.map(({ id, ...r }) => ({ ...r, exercises: byLog.get(id) ?? [] }));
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
        if (input.exercises !== undefined) {
          await tx.delete(dayLogExercises).where(eq(dayLogExercises.dayLogId, row.id));
          if (input.exercises.length > 0) {
            await tx.insert(dayLogExercises).values(
              input.exercises.map((e, position) => ({
                dayLogId: row.id,
                position,
                exercise: e.name,
                muscleId: e.muscleId,
                weight: e.set ? String(e.set.weight) : null,
                unit: e.set?.unit ?? null,
                reps: e.set?.reps ?? null,
              })),
            );
          }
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
