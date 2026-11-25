import {
  getCopy,
  type NotificationSettings,
  type PushPayload,
  type PushSubscribeBody,
} from '@muscle-dad/shared';
import { notFound, serviceUnavailable } from '../lib/errors.js';
import type { PushSender } from '../lib/push-sender.js';
import type { NotificationsRepo } from '../repositories/notifications.js';

export interface DeliveryResult {
  delivered: number;
  failed: number;
  removed: number;
}

export function createPushService(deps: { repo: NotificationsRepo; sender: PushSender }) {
  const { repo, sender } = deps;

  /** Sends to every subscription of a user; prunes gone ones (404/410). */
  async function deliver(userId: string, payload: PushPayload): Promise<DeliveryResult> {
    const subs = await repo.subscriptionsFor(userId);
    const result: DeliveryResult = { delivered: 0, failed: 0, removed: 0 };
    await Promise.all(
      subs.map(async (s) => {
        const r = await sender.send(s, payload);
        if (r.ok) {
          result.delivered += 1;
          await repo.markSuccess(s.id);
        } else if (r.gone) {
          result.removed += 1;
          await repo.deleteSubscriptionById(s.id);
        } else {
          result.failed += 1;
        }
      }),
    );
    return result;
  }

  return {
    deliver,
    publicKey: (): string | null => sender.publicKey,

    async subscribe(userId: string, body: PushSubscribeBody): Promise<void> {
      if (!sender.publicKey) throw serviceUnavailable('Push notifications are not configured');
      await repo.upsertSubscription({
        userId,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
        userAgent: body.userAgent ?? null,
      });
    },

    async unsubscribe(userId: string, endpoint: string): Promise<void> {
      if (!(await repo.deleteSubscription(userId, endpoint)))
        throw notFound('Subscription not found');
    },

    async sendTest(userId: string): Promise<DeliveryResult> {
      if (!sender.publicKey) throw serviceUnavailable('Push notifications are not configured');
      const settings = await repo.getSettings(userId);
      const copy = getCopy(settings.dadVoice ? 'dad' : 'plain');
      const result = await deliver(userId, {
        kind: 'test',
        title: copy.testNotificationTitle,
        body: copy.testNotificationBody,
        tag: 'test',
        url: '/today',
      });
      if (result.delivered + result.failed + result.removed === 0) {
        throw notFound('No push subscription for this account. Enable reminders first.');
      }
      return result;
    },

    getSettings: (userId: string) => repo.getSettings(userId),
    putSettings: (userId: string, s: NotificationSettings) => repo.putSettings(userId, s),
  };
}
export type PushService = ReturnType<typeof createPushService>;
