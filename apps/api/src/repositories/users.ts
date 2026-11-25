import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { users } from '../db/schema.js';

export type UserRow = typeof users.$inferSelect;

export function createUsersRepo(db: Db) {
  return {
    async findByEmail(email: string): Promise<UserRow | undefined> {
      const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      return row;
    },
    async findById(id: string): Promise<UserRow | undefined> {
      const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      return row;
    },
    /** Returns undefined if the email is already taken. */
    async create(input: {
      email: string;
      passwordHash: string;
      timezone: string;
    }): Promise<UserRow | undefined> {
      const [row] = await db
        .insert(users)
        .values(input)
        .onConflictDoNothing({ target: users.email })
        .returning();
      return row;
    },
    async updateTimezone(id: string, timezone: string): Promise<UserRow | undefined> {
      const [row] = await db.update(users).set({ timezone }).where(eq(users.id, id)).returning();
      return row;
    },
    /** Deletes the user; every owned row goes with it via ON DELETE CASCADE. */
    async delete(id: string): Promise<boolean> {
      const rows = await db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
      return rows.length > 0;
    },
  };
}
export type UsersRepo = ReturnType<typeof createUsersRepo>;
