import { describe, expect, it } from 'vitest';
import {
  addDays,
  diffDays,
  eachDate,
  isIsoDate,
  isValidTimeZone,
  minutesToTime,
  startOfWeek,
  timeToMinutes,
  weekdayIndex,
  zonedNow,
} from './dates.js';

describe('date arithmetic on ISO dates', () => {
  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('is unaffected by DST transitions (pure calendar math)', () => {
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
    expect(diffDays('2026-03-09', '2026-03-08')).toBe(1);
  });

  it('computes signed day differences', () => {
    expect(diffDays('2026-11-25', '2026-11-01')).toBe(24);
    expect(diffDays('2026-11-01', '2026-11-25')).toBe(-24);
  });

  it('maps weekdays with Monday = 0 and Sunday = 6', () => {
    expect(weekdayIndex('2026-11-23')).toBe(0); // Monday
    expect(weekdayIndex('2026-11-25')).toBe(2); // Wednesday
    expect(weekdayIndex('2026-11-29')).toBe(6); // Sunday
  });

  it('finds the Monday that starts the week', () => {
    expect(startOfWeek('2026-11-29')).toBe('2026-11-23');
    expect(startOfWeek('2026-11-23')).toBe('2026-11-23');
  });

  it('lists dates inclusively', () => {
    expect(eachDate('2026-11-28', '2026-12-01')).toEqual([
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
    ]);
    expect(eachDate('2026-12-01', '2026-11-30')).toEqual([]);
  });

  it('validates ISO dates strictly', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-2-3')).toBe(false);
    expect(isIsoDate('nope')).toBe(false);
  });
});

describe('time of day helpers', () => {
  it('round-trips HH:MM', () => {
    expect(timeToMinutes('07:30')).toBe(450);
    expect(timeToMinutes('00:00')).toBe(0);
    expect(timeToMinutes('23:59:00')).toBe(1439);
    expect(minutesToTime(450)).toBe('07:30');
  });
});

describe('timezones', () => {
  it('validates IANA zones', () => {
    expect(isValidTimeZone('Europe/London')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });

  it('computes local date near midnight for a non-UTC user', () => {
    // 2026-11-25 23:30 UTC is already 26 Nov in Tokyo (+9) and still 25 Nov in New York (-5).
    const now = new Date('2026-11-25T23:30:00Z');
    expect(zonedNow('Asia/Tokyo', now)).toEqual({ date: '2026-11-26', minutes: 8 * 60 + 30 });
    expect(zonedNow('America/New_York', now)).toEqual({
      date: '2026-11-25',
      minutes: 18 * 60 + 30,
    });
    expect(zonedNow('UTC', now)).toEqual({ date: '2026-11-25', minutes: 23 * 60 + 30 });
  });

  it('handles half-hour offsets', () => {
    // India is +5:30: 18:45 UTC -> 00:15 next day.
    expect(zonedNow('Asia/Kolkata', new Date('2026-11-25T18:45:00Z'))).toEqual({
      date: '2026-11-26',
      minutes: 15,
    });
  });

  it('handles DST boundaries', () => {
    // US spring forward: 2026-03-08 07:00 UTC = 03:00 EDT (02:00 local does not exist).
    expect(zonedNow('America/New_York', new Date('2026-03-08T06:59:00Z'))).toEqual({
      date: '2026-03-08',
      minutes: 1 * 60 + 59,
    });
    expect(zonedNow('America/New_York', new Date('2026-03-08T07:00:00Z'))).toEqual({
      date: '2026-03-08',
      minutes: 3 * 60,
    });
    // EU fall back: 2026-10-25 01:00 UTC; 01:30 UTC is 02:30 CET (after fallback).
    expect(zonedNow('Europe/Berlin', new Date('2026-10-25T01:30:00Z'))).toEqual({
      date: '2026-10-25',
      minutes: 2 * 60 + 30,
    });
  });
});
