import { timeToMinutes } from './dates.js';
import type { Verdict } from './verdicts.js';

/** A planned reminder may fire up to this long after the reminder time (delayed pings still work). */
export const REMINDER_GRACE_MINUTES = 180;
/** Never send more than this many notifications per user per local day. */
export const DAILY_NOTIFICATION_CAP = 2;

export const NOTIFICATION_KINDS = ['planned_reminder', 'neglect_nudge'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** Quiet hours [start, end). A window with start > end wraps past midnight. Equal = none. */
export function isInQuietHours(
  localMinutes: number,
  quietStart: string,
  quietEnd: string,
): boolean {
  const s = timeToMinutes(quietStart);
  const e = timeToMinutes(quietEnd);
  if (s === e) return false;
  return s < e ? localMinutes >= s && localMinutes < e : localMinutes >= s || localMinutes < e;
}

/** True when local time is at/after the reminder time and within the grace window, same day. */
export function isReminderDue(localMinutes: number, reminderTime: string): boolean {
  const r = timeToMinutes(reminderTime);
  return localMinutes >= r && localMinutes < r + REMINDER_GRACE_MINUTES;
}

export interface NeglectCandidate {
  slug: string;
  name: string;
  verdict: Verdict;
  rate: number | null;
  daysSinceDone: number | null;
}

/** The single most-neglected muscle with verdict "missed", or null. */
export function pickNeglectedMuscle<T extends NeglectCandidate>(stats: T[]): T | null {
  const missed = stats.filter((s) => s.verdict === 'missed');
  missed.sort(
    (a, b) =>
      (a.rate ?? 0) - (b.rate ?? 0) ||
      (b.daysSinceDone ?? Number.MAX_SAFE_INTEGER) - (a.daysSinceDone ?? Number.MAX_SAFE_INTEGER),
  );
  return missed[0] ?? null;
}
