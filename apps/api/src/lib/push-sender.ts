import webpush from 'web-push';
import type { PushPayload } from '@muscle-dad/shared';

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export type SendResult = { ok: true } | { ok: false; gone: boolean; error: string };

/** Abstraction over Web Push so tests can inject a fake. */
export interface PushSender {
  readonly publicKey: string | null;
  send(target: PushTarget, payload: PushPayload): Promise<SendResult>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** VAPID Web Push via the `web-push` library, retrying transient failures with backoff. */
export function createWebPushSender(opts: {
  publicKey: string;
  privateKey: string;
  subject: string;
  attempts?: number;
  baseDelayMs?: number;
}): PushSender {
  webpush.setVapidDetails(opts.subject, opts.publicKey, opts.privateKey);
  const attempts = opts.attempts ?? 3;
  const base = opts.baseDelayMs ?? 500;
  return {
    publicKey: opts.publicKey,
    async send(target, payload) {
      let lastError = 'unknown';
      for (let i = 0; i < attempts; i += 1) {
        try {
          await webpush.sendNotification(
            { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
            JSON.stringify(payload),
            { TTL: 60 * 60 * 6, urgency: 'normal', timeout: 10_000 },
          );
          return { ok: true };
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          lastError = status ? `HTTP ${status}` : err instanceof Error ? err.message : 'error';
          // 404/410: the subscription is gone for good; delete it.
          if (status === 404 || status === 410) return { ok: false, gone: true, error: lastError };
          // Other 4xx (bad payload, auth): retrying won't help.
          if (status && status >= 400 && status < 500 && status !== 429) break;
          if (i < attempts - 1) await sleep(base * 2 ** i);
        }
      }
      return { ok: false, gone: false, error: lastError };
    },
  };
}

/** Used when VAPID keys aren't configured (development without push). */
export const disabledPushSender: PushSender = {
  publicKey: null,
  async send() {
    return { ok: false, gone: false, error: 'Push is not configured' };
  },
};
