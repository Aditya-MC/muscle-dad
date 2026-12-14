import {
  MAX_LOG_RANGE_DAYS,
  addDays,
  diffDays,
  isIsoDate,
  startOfWeek,
  type IsoDate,
} from '@muscle-dad/shared';

export interface DateRange {
  from: IsoDate;
  to: IsoDate;
}

export type RangeProblem = 'missing' | 'order' | 'tooLong';

/** Why a chosen range can't be shown, or null when it's fine (at most a year, from <= to). */
export function rangeProblem(from: string, to: string): RangeProblem | null {
  if (!isIsoDate(from) || !isIsoDate(to)) return 'missing';
  if (from > to) return 'order';
  if (diffDays(to, from) >= MAX_LOG_RANGE_DAYS) return 'tooLong';
  return null;
}

const monthStart = (date: IsoDate): IsoDate => `${date.slice(0, 8)}01`;

/** First day of the month `n` months after the one containing `date` (n may be negative). */
function shiftMonth(date: IsoDate, n: number): IsoDate {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7)) - 1 + n;
  const year = y + Math.floor(m / 12);
  const month = ((m % 12) + 12) % 12;
  return `${year}-${String(month + 1).padStart(2, '0')}-01`;
}

const monthEnd = (date: IsoDate): IsoDate => addDays(shiftMonth(date, 1), -1);

export type RangePresetKey = 'thisMonth' | 'lastMonth' | 'threeMonths' | 'thisYear';

export interface RangePreset extends DateRange {
  key: RangePresetKey;
}

/** Quick picks for the date sheet. Every one fits in a single logs request. */
export function rangePresets(today: IsoDate): RangePreset[] {
  const lastMonth = shiftMonth(today, -1);
  return [
    { key: 'thisMonth', from: monthStart(today), to: monthEnd(today) },
    { key: 'lastMonth', from: lastMonth, to: monthEnd(lastMonth) },
    { key: 'threeMonths', from: shiftMonth(today, -2), to: today },
    { key: 'thisYear', from: `${today.slice(0, 4)}-01-01`, to: today },
  ];
}

export interface GridWeek {
  /** Set on the first week of each month block (only when split by month). */
  month: IsoDate | null;
  /** Monday to Sunday; null for padding outside the range (or outside the month). */
  days: Array<IsoDate | null>;
}

function weeksOf({ from, to }: DateRange): Array<Array<IsoDate | null>> {
  const weeks: Array<Array<IsoDate | null>> = [];
  for (let monday = startOfWeek(from); monday <= to; monday = addDays(monday, 7)) {
    weeks.push(
      Array.from({ length: 7 }, (_, i) => {
        const d = addDays(monday, i);
        return d >= from && d <= to ? d : null;
      }),
    );
  }
  return weeks;
}

/**
 * The range laid out in Monday-first weeks, padded with nulls. With `byMonth`, every month
 * starts on a fresh row under its own label, so a row never mixes two months.
 */
export function gridWeeks(range: DateRange, byMonth = false): GridWeek[] {
  if (!byMonth) return weeksOf(range).map((days) => ({ month: null, days }));
  const out: GridWeek[] = [];
  for (let start = range.from; start <= range.to; start = shiftMonth(start, 1)) {
    const end = monthEnd(start) < range.to ? monthEnd(start) : range.to;
    weeksOf({ from: start, to: end }).forEach((days, i) =>
      out.push({ month: i === 0 ? start : null, days }),
    );
  }
  return out;
}
