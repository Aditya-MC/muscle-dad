import { and, asc, eq, gt, sql } from 'drizzle-orm';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  type NotificationKind,
  type NotificationSettings,
} from '@muscle-dad/shared';
import type { Db } from '../db/client.js';
import { notificationLog, notificationSettings, pushSubscriptions, users } from '../db/schema.js';

export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;

const hhmm = (t: string) => t.slice(0, 5);

function toDto(row: typeof notificationSettings.$inferSelect): NotificationSettings {
  return {
    enabled: row.enabled,
    reminderTime: hhmm(row.reminderTime),
    quietStart: hhmm(row.quietStart),
    quietEnd: hhmm(row.quietEnd),
    plannedReminder: row.plannedReminder,
    neglectNudge: row.neglectNudge,
    dadVoice: row.dadVoice,
  };
}

export interface ReminderCandidate {
  userId: string;
  timezone: string;
  settings: NotificationSettings;
}

export function createNotificationsRepo(db: Db) {
  return {
    async getSettings(userId: string): Promise<NotificationSettings> {
      const [row] = await db
        .select()
        .from(notificationSettings)
        .where(eq(notificationSettings.userId, userId));
      return row ? toDto(row) : DEFAULT_NOTIFICATION_SETTINGS;
    },

    async putSettings(userId: string, s: NotificationSettings): Promise<NotificationSettings> {
      const values = { ...s, updatedAt: new Date() };
      const [row] = await db
        .insert(notificationSettings)
        .values({ userId, ...values })
        .onConflictDoUpdate({ target: notificationSettings.userId, set: values })
        .returning();
      if (!row) throw new Error('settings upsert returned nothing');
      return toDto(row);
    },

    /** Upsert by endpoint: re-subscribing the same browser under another account moves it. */
    async upsertSubscription(input: {
      userId: string;
      endpoint: string;
      p256dh: string;
      auth: string;
      userAgent: string | null;
    }): Promise<void> {
      await db
        .insert(pushSubscriptions)
        .values(input)
        .onConflictDoUpdate({
          target: pushSubscriptions.endpoint,
          set: {
            userId: input.userId,
            p256dh: input.p256dh,
            auth: input.auth,
            userAgent: input.userAgent,
          },
        });
    },

    /** Deletes only if the endpoint belongs to this user. */
    async deleteSubscription(userId: string, endpoint: string): Promise<boolean> {
      const rows = await db
        .delete(pushSubscriptions)
        .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)))
        .returning({ id: pushSubscriptions.id });
      return rows.length > 0;
    },

    async deleteSubscriptionById(id: string): Promise<void> {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
    },

    async subscriptionsFor(userId: string): Promise<PushSubscriptionRow[]> {
      return db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
    },

    async markSuccess(id: string): Promise<void> {
      await db
        .update(pushSubscriptions)
        .set({ lastSuccessAt: sql`now()` })
        .where(eq(pushSubscriptions.id, id));
    },

    /** Users with reminders on and at least one subscription, keyset-paginated by id. */
    async reminderCandidates(
      afterUserId: string | null,
      limit: number,
    ): Promise<ReminderCandidate[]> {
      const rows = await db
        .select({ userId: users.id, timezone: users.timezone, s: notificationSettings })
        .from(notificationSettings)
        .innerJoin(users, eq(users.id, notificationSettings.userId))
        .where(
          and(
            eq(notificationSettings.enabled, true),
            sql`exists (select 1 from ${pushSubscriptions} where ${pushSubscriptions.userId} = ${users.id})`,
            afterUserId ? gt(users.id, afterUserId) : undefined,
          ),
        )
        .orderBy(asc(users.id))
        .limit(limit);
      return rows.map((r) => ({ userId: r.userId, timezone: r.timezone, settings: toDto(r.s) }));
    },

    async sentCount(userId: string, localDate: string): Promise<number> {
      const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(notificationLog)
        .where(and(eq(notificationLog.userId, userId), eq(notificationLog.localDate, localDate)));
      return row?.n ?? 0;
    },

    /**
     * Atomically claims the right to send `kind` to `userId` for `localDate`. Concurrent or
     * repeated job runs race on the unique key; exactly one wins. Also enforces the daily cap
     * inside the same statement.
     */
    async claim(
      userId: string,
      kind: NotificationKind,
      localDate: string,
      cap: number,
    ): Promise<boolean> {
      const result = await db.execute(sql`
        insert into ${notificationLog} (user_id, kind, local_date)
        select ${userId}, ${kind}, ${localDate}
        where (select count(*) from ${notificationLog}
               where user_id = ${userId} and local_date = ${localDate}) < ${cap}
        on conflict (user_id, kind, local_date) do nothing
        returning id`);
      return (result.rowCount ?? 0) > 0;
    },

    /** Releases a claim when nothing could be delivered, so a later ping can retry. */
    async releaseClaim(userId: string, kind: NotificationKind, localDate: string): Promise<void> {
      await db
        .delete(notificationLog)
        .where(
          and(
            eq(notificationLog.userId, userId),
            eq(notificationLog.kind, kind),
            eq(notificationLog.localDate, localDate),
          ),
        );
    },
  };
}
export type NotificationsRepo = ReturnType<typeof createNotificationsRepo>;
