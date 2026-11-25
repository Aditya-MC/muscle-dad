import { prefs } from './prefs';

/** A short haptic tick, if supported, enabled in Settings, and motion isn't reduced. */
export function tick(): void {
  if (!prefs.get().haptics) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  try {
    navigator.vibrate(10);
  } catch {
    // Some browsers throw without a user gesture; ignore.
  }
}
