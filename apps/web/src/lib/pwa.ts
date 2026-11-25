import { useSyncExternalStore } from 'react';
import { API_CACHE, MUSCLES_CACHE } from './sw-constants';
import { onClearUserData } from './session';

/* ------------------------------------------------------------------------------------------ */
/* Service worker registration and update flow                                                 */
/* ------------------------------------------------------------------------------------------ */

interface PwaState {
  /** A new service worker is waiting; we only activate it with the user's consent. */
  updateAvailable: boolean;
  /** beforeinstallprompt was captured (Android/Chromium). */
  canPrompt: boolean;
  standalone: boolean;
}

let state: PwaState = { updateAvailable: false, canPrompt: false, standalone: detectStandalone() };
const listeners = new Set<() => void>();
const set = (patch: Partial<PwaState>) => {
  state = { ...state, ...patch };
  for (const l of listeners) l();
};

let applyUpdateFn: ((reload?: boolean) => Promise<void>) | null = null;

export async function registerServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const { registerSW } = await import('virtual:pwa-register');
  applyUpdateFn = registerSW({
    immediate: true,
    onNeedRefresh: () => set({ updateAvailable: true }),
    onRegisteredSW: (_url, registration) => {
      // Look for updates when the app comes back to the foreground, and hourly.
      if (!registration) return;
      const check = () => void registration.update().catch(() => undefined);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      setInterval(check, 60 * 60 * 1000);
    },
  });
}

/**
 * Activates the waiting service worker and reloads. Called only from the user's tap on
 * "Reload". `beforeReload` lets callers flush pending work first; the offline queue lives in
 * IndexedDB, so unsynced changes survive the reload either way.
 */
export async function applyUpdate(beforeReload?: () => Promise<void>): Promise<void> {
  try {
    await beforeReload?.();
  } catch {
    // never block the update on a failed flush; the queue persists
  }
  if (applyUpdateFn) await applyUpdateFn(true);
  else window.location.reload();
}

/* ------------------------------------------------------------------------------------------ */
/* Install                                                                                     */
/* ------------------------------------------------------------------------------------------ */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

export function isIos(): boolean {
  const ua = navigator.userAgent;
  // iPadOS 13+ reports as Mac; detect touch support to tell them apart.
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

export function isIosSafari(): boolean {
  return isIos() && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
}

/** Asks the browser not to evict our storage (offline queue, caches). Best effort. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    set({ canPrompt: true });
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    set({ canPrompt: false, standalone: true });
    void requestPersistentStorage();
  });
  window
    .matchMedia?.('(display-mode: standalone)')
    .addEventListener?.('change', () => set({ standalone: detectStandalone() }));
  if (state.standalone) void requestPersistentStorage();
}

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  const evt = deferredPrompt;
  deferredPrompt = null;
  set({ canPrompt: false });
  await evt.prompt();
  const { outcome } = await evt.userChoice;
  if (outcome === 'accepted') void requestPersistentStorage();
  return outcome;
}

export function usePwa(): PwaState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
    () => state,
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Caches                                                                                      */
/* ------------------------------------------------------------------------------------------ */

/** Removes cached API responses (per-user data). Called on logout and account switch. */
export async function clearApiCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  await Promise.all([caches.delete(API_CACHE), caches.delete(MUSCLES_CACHE)]);
}
onClearUserData(clearApiCaches);

/** "Reset app cache": unregister the SW and drop every Cache Storage entry. */
export async function resetAppCache(): Promise<void> {
  if ('serviceWorker' in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
  }
  if (typeof caches !== 'undefined') {
    const names = await caches.keys();
    await Promise.all(names.map((n) => caches.delete(n)));
  }
}
