import { describe, expect, it } from 'vitest';
import {
  LogsQuerySchema,
  NotificationSettingsSchema,
  PushPayloadSchema,
  PushSubscribeBodySchema,
  PutLogBodySchema,
  PutPlanBodySchema,
  RegisterBodySchema,
  StatsQuerySchema,
  TimeZoneSchema,
} from './schemas.js';

describe('schemas', () => {
  it('normalises register input', () => {
    const r = RegisterBodySchema.parse({ email: '  Me@Example.COM ', password: 'correct horse' });
    expect(r.email).toBe('me@example.com');
    expect(RegisterBodySchema.safeParse({ email: 'x@y.z', password: 'short' }).success).toBe(false);
  });

  it('accepts a 7-day plan with unique slugs', () => {
    const days = [['chest', 'triceps'], [], ['back'], [], [], [], []];
    expect(PutPlanBodySchema.parse({ days }).days).toEqual(days);
    expect(PutPlanBodySchema.safeParse({ days: [[]] }).success).toBe(false);
    expect(
      PutPlanBodySchema.safeParse({ days: [['chest', 'chest'], [], [], [], [], [], []] }).success,
    ).toBe(false);
    expect(
      PutPlanBodySchema.safeParse({ days: [['Not A Slug'], [], [], [], [], [], []] }).success,
    ).toBe(false);
  });

  it('validates log upserts', () => {
    expect(PutLogBodySchema.parse({ muscles: ['chest'], excused: false })).toMatchObject({
      muscles: ['chest'],
    });
    expect(
      PutLogBodySchema.safeParse({ muscles: ['chest', 'chest'], excused: false }).success,
    ).toBe(false);
    expect(
      PutLogBodySchema.safeParse({ muscles: [], excused: false, note: 'x'.repeat(501) }).success,
    ).toBe(false);
    expect(
      PutLogBodySchema.safeParse({
        muscles: [],
        excused: true,
        clientUpdatedAt: '2026-11-25T10:00:00.000Z',
      }).success,
    ).toBe(true);
  });

  it('validates log ranges', () => {
    expect(LogsQuerySchema.safeParse({ from: '2026-11-01', to: '2026-11-25' }).success).toBe(true);
    expect(LogsQuerySchema.safeParse({ from: '2026-11-25', to: '2026-11-01' }).success).toBe(false);
    expect(LogsQuerySchema.safeParse({ from: '2025-01-01', to: '2026-11-25' }).success).toBe(false);
  });

  it('coerces and bounds the stats window', () => {
    expect(StatsQuerySchema.parse({}).window).toBe(28);
    expect(StatsQuerySchema.parse({ window: '90' }).window).toBe(90);
    expect(StatsQuerySchema.safeParse({ window: '1000' }).success).toBe(false);
  });

  it('validates timezones and notification settings', () => {
    expect(TimeZoneSchema.safeParse('Europe/London').success).toBe(true);
    expect(TimeZoneSchema.safeParse('Nowhere/Land').success).toBe(false);
    expect(
      NotificationSettingsSchema.safeParse({
        enabled: true,
        reminderTime: '07:30',
        quietStart: '22:00',
        quietEnd: '07:00',
        plannedReminder: true,
        neglectNudge: true,
        dadVoice: true,
      }).success,
    ).toBe(true);
    expect(NotificationSettingsSchema.shape.reminderTime.safeParse('25:00').success).toBe(false);
  });

  it('validates push subscriptions and payloads', () => {
    expect(
      PushSubscribeBodySchema.safeParse({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        keys: { p256dh: 'k', auth: 'a' },
      }).success,
    ).toBe(true);
    expect(
      PushSubscribeBodySchema.safeParse({
        endpoint: 'http://insecure',
        keys: { p256dh: 'k', auth: 'a' },
      }).success,
    ).toBe(false);
    expect(
      PushPayloadSchema.parse({
        kind: 'test',
        title: 'Muscle Dad',
        body: 'Hi',
        tag: 'test',
        url: '/today',
      }).url,
    ).toBe('/today');
  });
});
