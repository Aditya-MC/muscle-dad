import { useSyncExternalStore } from 'react';

/** Per-device UI preferences. Stored in localStorage, which can be unavailable or evicted. */
export interface Prefs {
  theme: 'system' | 'light' | 'dark';
  dadVoice: boolean;
  haptics: boolean;
  /** Epoch ms when the install banner was dismissed (hidden for 30 days). */
  installDismissedAt: number | null;
  /** Last weight unit used for PRs. */
  prUnit: 'kg' | 'lb';
  /** Let the catch-up planner use rest days. */
  catchUpRestDays: boolean;
  /** Recaps closed on Today, as `${period}:${from}` (only the latest few are kept). */
  recapsClosed: string[];
}

const KEY = 'md.prefs';
const DEFAULTS: Prefs = {
  theme: 'dark',
  dadVoice: true,
  haptics: true,
  installDismissedAt: null,
  prUnit: 'kg',
  catchUpRestDays: false,
  recapsClosed: [],
};

function read(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Prefs>) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

let current = read();
const listeners = new Set<() => void>();

export function applyTheme(theme: Prefs['theme']): void {
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
}

if (typeof window !== 'undefined' && window.matchMedia) {
  window
    .matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', () => applyTheme(current.theme));
}

export const prefs = {
  get: (): Prefs => current,
  set(patch: Partial<Prefs>): void {
    current = { ...current, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
      // Storage unavailable (private mode, quota): keep the in-memory value.
    }
    if (patch.theme) applyTheme(patch.theme);
    for (const l of listeners) l();
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export function usePrefs(): Prefs {
  return useSyncExternalStore(prefs.subscribe, prefs.get, prefs.get);
}
