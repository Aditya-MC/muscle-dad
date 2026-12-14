import { describe, expect, it } from 'vitest';
import { gridWeeks, rangePresets, rangeProblem } from './calendarRange';

describe('rangeProblem', () => {
  it('accepts a normal range and a single day', () => {
    expect(rangeProblem('2026-11-01', '2026-11-30')).toBeNull();
    expect(rangeProblem('2026-11-05', '2026-11-05')).toBeNull();
  });

  it('flags missing, reversed and over-long ranges', () => {
    expect(rangeProblem('', '2026-11-30')).toBe('missing');
    expect(rangeProblem('2026-12-01', '2026-11-30')).toBe('order');
    // At most 366 days, both ends included.
    expect(rangeProblem('2025-01-01', '2026-01-01')).toBeNull();
    expect(rangeProblem('2024-12-31', '2026-01-01')).toBe('tooLong');
  });
});

describe('rangePresets', () => {
  it('builds month and year ranges around today', () => {
    const p = Object.fromEntries(rangePresets('2026-01-14').map((r) => [r.key, [r.from, r.to]]));
    expect(p.thisMonth).toEqual(['2026-01-01', '2026-01-31']);
    expect(p.lastMonth).toEqual(['2025-12-01', '2025-12-31']);
    expect(p.threeMonths).toEqual(['2025-11-01', '2026-01-14']);
    expect(p.thisYear).toEqual(['2026-01-01', '2026-01-14']);
  });

  it('handles February in a leap year', () => {
    const last = rangePresets('2028-03-10').find((r) => r.key === 'lastMonth');
    expect(last?.to).toBe('2028-02-29');
  });
});

describe('gridWeeks', () => {
  // Wed 2026-11-25 .. Tue 2026-12-08
  const range = { from: '2026-11-25', to: '2026-12-08' };

  it('pads to whole Monday-first weeks', () => {
    const weeks = gridWeeks(range);
    expect(weeks).toHaveLength(3);
    expect(weeks[0]?.days).toEqual([
      null,
      null,
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
    ]);
    expect(weeks[1]?.days).toContain('2026-11-30');
    expect(weeks[1]?.days).toContain('2026-12-01');
    expect(weeks.every((w) => w.month === null)).toBe(true);
  });

  it('starts every month on its own labelled row when split by month', () => {
    const weeks = gridWeeks(range, true);
    expect(weeks.map((w) => w.month)).toEqual(['2026-11-25', null, '2026-12-01', null]);
    // Mon 30 Nov ends November's block; December starts on Tuesday.
    expect(weeks[1]?.days).toEqual(['2026-11-30', null, null, null, null, null, null]);
    expect(weeks[2]?.days.slice(0, 2)).toEqual([null, '2026-12-01']);
    expect(weeks[3]?.days.slice(0, 3)).toEqual(['2026-12-07', '2026-12-08', null]);
  });
});
