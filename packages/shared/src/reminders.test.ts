import { describe, expect, it } from 'vitest';
import {
  DAILY_NOTIFICATION_CAP,
  REMINDER_GRACE_MINUTES,
  isInQuietHours,
  isReminderDue,
  pickNeglectedMuscle,
} from './reminders.js';

describe('isInQuietHours', () => {
  it('handles a same-day window', () => {
    expect(isInQuietHours(13 * 60, '12:00', '14:00')).toBe(true);
    expect(isInQuietHours(14 * 60, '12:00', '14:00')).toBe(false); // end exclusive
    expect(isInQuietHours(11 * 60 + 59, '12:00', '14:00')).toBe(false);
  });

  it('handles a window that wraps past midnight', () => {
    expect(isInQuietHours(23 * 60, '22:00', '07:00')).toBe(true);
    expect(isInQuietHours(3 * 60, '22:00', '07:00')).toBe(true);
    expect(isInQuietHours(7 * 60, '22:00', '07:00')).toBe(false);
    expect(isInQuietHours(12 * 60, '22:00', '07:00')).toBe(false);
  });

  it('treats equal start and end as no quiet hours', () => {
    expect(isInQuietHours(5, '00:00', '00:00')).toBe(false);
  });
});

describe('isReminderDue', () => {
  it('fires at or after the reminder time, within the grace window', () => {
    expect(REMINDER_GRACE_MINUTES).toBe(180);
    expect(isReminderDue(7 * 60 - 1, '07:00')).toBe(false);
    expect(isReminderDue(7 * 60, '07:00')).toBe(true);
    expect(isReminderDue(9 * 60 + 59, '07:00')).toBe(true);
    expect(isReminderDue(10 * 60, '07:00')).toBe(false);
  });

  it('never wraps into the next day (no midnight surprises)', () => {
    expect(isReminderDue(23 * 60 + 30, '22:00')).toBe(true);
    expect(isReminderDue(0, '22:00')).toBe(false);
    expect(isReminderDue(30, '22:00')).toBe(false);
  });
});

describe('pickNeglectedMuscle', () => {
  it('chooses the missed muscle with the lowest rate, then the longest gap', () => {
    const pick = pickNeglectedMuscle([
      { slug: 'chest', name: 'Chest', verdict: 'on_track', rate: 1, daysSinceDone: 1 },
      { slug: 'back', name: 'Back', verdict: 'missed', rate: 0.25, daysSinceDone: 9 },
      { slug: 'core', name: 'Core', verdict: 'missed', rate: 0.25, daysSinceDone: 12 },
      { slug: 'quads', name: 'Quads', verdict: 'missed', rate: 0.4, daysSinceDone: 30 },
    ]);
    expect(pick?.slug).toBe('core');
  });

  it('returns null when nothing is missed too often', () => {
    expect(
      pickNeglectedMuscle([
        { slug: 'chest', name: 'Chest', verdict: 'slipping', rate: 0.6, daysSinceDone: 3 },
      ]),
    ).toBeNull();
  });

  it('caps at two notifications per day', () => {
    expect(DAILY_NOTIFICATION_CAP).toBe(2);
  });
});
