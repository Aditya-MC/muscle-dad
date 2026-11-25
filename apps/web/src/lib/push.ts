import type { NotificationSettings } from '@muscle-dad/shared';
import { api } from './api';
import { isIos, usePwa } from './pwa';

export type PushSupport =
  | 'supported'
  | 'unsupported'
  /** iOS only allows Web Push from the installed (standalone) app. */
  | 'needs-install';

export function pushSupport(standalone: boolean): PushSupport {
  if (typeof window === 'undefined') return 'unsupported';
  const hasApis =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (isIos() && !standalone) return 'needs-install';
  return hasApis ? 'supported' : 'unsupported';
}

export function usePushSupport(): PushSupport {
  const { standalone } = usePwa();
  return pushSupport(standalone);
}

export function permission(): NotificationPermission | 'unsupported' {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new Error('The app isn’t ready for notifications yet. Reload and try again.');
  return navigator.serviceWorker.ready;
}

async function sendSubscription(sub: PushSubscription): Promise<void> {
  const json = sub.toJSON();
  await api('/push/subscribe', {
    method: 'POST',
    body: {
      endpoint: sub.endpoint,
      keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
      userAgent: navigator.userAgent.slice(0, 500),
    },
  });
}

export type EnableResult =
  'enabled' | 'denied' | 'unsupported' | 'needs-install' | 'not-configured';

/**
 * The "Enable reminders" flow. Must be called from a user tap (iOS requires a gesture for the
 * permission prompt, and asking on page load is hostile).
 */
export async function enablePush(standalone: boolean): Promise<EnableResult> {
  const support = pushSupport(standalone);
  if (support !== 'supported') return support;
  const { publicKey } = await api<{ publicKey: string | null }>('/push/public-key', {
    auth: false,
  });
  if (!publicKey) return 'not-configured';
  const result = await Notification.requestPermission();
  if (result !== 'granted') return 'denied';
  const reg = await registration();
  const existing = await reg.pushManager.getSubscription();
  const sub =
    existing ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }));
  await sendSubscription(sub);
  return 'enabled';
}

export async function disablePush(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await api('/push/subscribe', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(
        () => undefined,
      );
      await sub.unsubscribe();
    }
  } catch {
    // ignore: the server prunes dead subscriptions anyway
  }
}

/**
 * On app start (and on `pushsubscriptionchange`): make sure the server knows this device's
 * current subscription. If permission was revoked, reminders are turned off server-side.
 */
export async function resyncPushSubscription(): Promise<void> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    let sub = await reg.pushManager.getSubscription();
    if (permission() !== 'granted') {
      if (sub) await disablePush();
      return;
    }
    const settings = await api<NotificationSettings>('/notification-settings');
    if (!settings.enabled) return;
    if (!sub) {
      const { publicKey } = await api<{ publicKey: string | null }>('/push/public-key', {
        auth: false,
      });
      if (!publicKey) return;
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    await sendSubscription(sub);
  } catch {
    // best effort
  }
}
