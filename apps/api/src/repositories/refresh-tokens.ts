import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { refreshTokens } from '../db/schema.js';

export type RefreshTokenRow = typeof refreshTokens.$inferSelect;

export function createRefreshTokensRepo(db: Db) {
  return {
    async insert(input: {
      userId: string;
      tokenHash: string;
      familyId: string;
      expiresAt: Date;
    }): Promise<string> {
      const [row] = await db
        .insert(refreshTokens)
        .values(input)
        .returning({ id: refreshTokens.id });
      if (!row) throw new Error('refresh token insert returned nothing');
      return row.id;
    },
    async findById(id: string): Promise<RefreshTokenRow | undefined> {
      const [row] = await db.select().from(refreshTokens).where(eq(refreshTokens.id, id)).limit(1);
      return row;
    },
    async setReplacedBy(id: string, successorId: string): Promise<void> {
      await db
        .update(refreshTokens)
        .set({ replacedBy: successorId })
        .where(eq(refreshTokens.id, id));
    },
    async findByHash(tokenHash: string): Promise<RefreshTokenRow | undefined> {
      const [row] = await db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, tokenHash))
        .limit(1);
      return row;
    },
    /** Atomically revokes an active token. False if it was already revoked (race or reuse). */
    async revokeIfActive(id: string): Promise<boolean> {
      const rows = await db
        .update(refreshTokens)
        .set({ revokedAt: sql`now()` })
        .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.revokedAt)))
        .returning({ id: refreshTokens.id });
      return rows.length > 0;
    },
    async revokeFamily(familyId: string): Promise<void> {
      await db
        .update(refreshTokens)
        .set({ revokedAt: sql`now()` })
        .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
    },
    /** Housekeeping: drop tokens that expired or were revoked more than 7 days ago. */
    async purgeStale(userId: string): Promise<void> {
      await db
        .delete(refreshTokens)
        .where(
          and(
            eq(refreshTokens.userId, userId),
            or(
              lt(refreshTokens.expiresAt, sql`now()`),
              lt(refreshTokens.revokedAt, sql`now() - interval '7 days'`),
            ),
          ),
        );
    },
  };
}
export type RefreshTokensRepo = ReturnType<typeof createRefreshTokensRepo>;
