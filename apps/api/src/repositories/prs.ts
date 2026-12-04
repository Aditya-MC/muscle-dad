import { and, desc, eq } from 'drizzle-orm';
import type { Pr, WeightUnit } from '@muscle-dad/shared';
import type { Db } from '../db/client.js';
import { muscleGroups, personalRecords } from '../db/schema.js';

const columns = {
  id: personalRecords.id,
  muscle: muscleGroups.slug,
  exercise: personalRecords.exercise,
  weight: personalRecords.weight,
  unit: personalRecords.unit,
  reps: personalRecords.reps,
  achievedOn: personalRecords.achievedOn,
  note: personalRecords.note,
  createdAt: personalRecords.createdAt,
};

type Row = {
  id: string;
  muscle: string;
  exercise: string;
  /** numeric comes back as a string from pg. */
  weight: string;
  unit: string;
  reps: number;
  achievedOn: string;
  note: string | null;
  createdAt: Date;
};

const toDto = (r: Row): Pr => ({
  ...r,
  weight: Number(r.weight),
  unit: r.unit as WeightUnit,
  createdAt: r.createdAt.toISOString(),
});

/** Personal records. Every query is scoped by userId. */
export function createPrsRepo(db: Db) {
  return {
    async list(userId: string): Promise<Pr[]> {
      const rows = await db
        .select(columns)
        .from(personalRecords)
        .innerJoin(muscleGroups, eq(muscleGroups.id, personalRecords.muscleId))
        .where(eq(personalRecords.userId, userId))
        .orderBy(desc(personalRecords.achievedOn), desc(personalRecords.createdAt));
      return rows.map(toDto);
    },

    async create(input: {
      userId: string;
      muscleId: number;
      exercise: string;
      weight: number;
      unit: WeightUnit;
      reps: number;
      achievedOn: string;
      note: string | null;
    }): Promise<string> {
      const [row] = await db
        .insert(personalRecords)
        .values({ ...input, weight: String(input.weight) })
        .returning({ id: personalRecords.id });
      if (!row) throw new Error('PR insert returned nothing');
      return row.id;
    },

    async get(userId: string, id: string): Promise<Pr | undefined> {
      const [row] = await db
        .select(columns)
        .from(personalRecords)
        .innerJoin(muscleGroups, eq(muscleGroups.id, personalRecords.muscleId))
        .where(and(eq(personalRecords.userId, userId), eq(personalRecords.id, id)));
      return row ? toDto(row) : undefined;
    },

    async delete(userId: string, id: string): Promise<boolean> {
      const rows = await db
        .delete(personalRecords)
        .where(and(eq(personalRecords.userId, userId), eq(personalRecords.id, id)))
        .returning({ id: personalRecords.id });
      return rows.length > 0;
    },
  };
}
export type PrsRepo = ReturnType<typeof createPrsRepo>;
