import { addDays, startOfWeek, todayIn, type IsoDate } from '@muscle-dad/shared';

function utc(date: IsoDate): Date {
  return new Date(`${date}T00:00:00Z`);
}

/** Formats an ISO calendar date without timezone shifts. */
export function formatDate(date: IsoDate, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' }).format(utc(date));
}

export const longDate = (d: IsoDate) =>
  formatDate(d, { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = (d: IsoDate) => formatDate(d, { day: 'numeric', month: 'short' });
export const dayNumber = (d: IsoDate) => formatDate(d, { day: 'numeric' });

/** Client-side "today" in the user's profile timezone (the server stays authoritative). */
export function clientToday(timeZone: string | undefined): IsoDate {
  try {
    return todayIn(timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return todayIn('UTC');
  }
}

/** The 4-week calendar window (Mon..Sun) containing `today`, shifted back by `offset` pages. */
export function fourWeekRange(today: IsoDate, offset = 0): { from: IsoDate; to: IsoDate } {
  const thisMonday = startOfWeek(today);
  const from = addDays(thisMonday, -21 - offset * 28);
  return { from, to: addDays(from, 27) };
}
