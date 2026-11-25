import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { notificationSettings, pushSubscriptions } from '../db/schema.js';

/** Read-only queries used by the data export. Every query is scoped by userId. */
export function createExportRepo(db: Db) {
  return {
    async notificationSettings(userId: string) {
      const [row] = await db
        .select()
        .from(notificationSettings)
        .where(eq(notificationSettings.userId, userId));
      return row ?? null;
    },
    async pushSubscriptions(userId: string) {
      return db
        .select({
          endpoint: pushSubscriptions.endpoint,
          userAgent: pushSubscriptions.userAgent,
          createdAt: pushSubscriptions.createdAt,
          lastSuccessAt: pushSubscriptions.lastSuccessAt,
        })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, userId))
        .orderBy(asc(pushSubscriptions.createdAt));
    },
  };
}
export type ExportRepo = ReturnType<typeof createExportRepo>;
