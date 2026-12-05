import { z } from 'zod';
import { diffDays, isIsoDate, isValidTimeZone } from './dates.js';
import { NOTIFICATION_KINDS } from './reminders.js';
import { VERDICTS } from './verdicts.js';

// ---------- primitives ----------

export const IsoDateSchema = z.string().refine(isIsoDate, 'Must be a date in YYYY-MM-DD format');
export const SlugSchema = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/, 'Invalid muscle slug');
export const TimeZoneSchema = z.string().max(64).refine(isValidTimeZone, 'Unknown timezone');
export const TimeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Must be a time in HH:MM format');

const uniqueSlugs = z
  .array(SlugSchema)
  .max(32)
  .refine((a) => new Set(a).size === a.length, 'Muscles must be unique');

// ---------- errors ----------

export const ErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ErrorBody = z.infer<typeof ErrorBodySchema>;

// ---------- auth ----------

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254);
export const PasswordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use at most 128 characters');

export const RegisterBodySchema = z.object({
  email: EmailSchema,
  password: PasswordSchema,
  timezone: TimeZoneSchema.optional(),
});
export type RegisterBody = z.infer<typeof RegisterBodySchema>;

export const LoginBodySchema = z.object({
  email: EmailSchema,
  password: z.string().min(1, 'Enter your password').max(128),
});
export type LoginBody = z.infer<typeof LoginBodySchema>;

export const UserSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  timezone: z.string(),
  createdAt: z.string(),
});
export type User = z.infer<typeof UserSchema>;

export const AuthResponseSchema = z.object({
  accessToken: z.string(),
  expiresIn: z.number().int(),
  user: UserSchema,
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

export const PatchMeBodySchema = z.object({ timezone: TimeZoneSchema });
export type PatchMeBody = z.infer<typeof PatchMeBodySchema>;

// ---------- muscles ----------

export const MuscleSchema = z.object({
  id: z.number().int(),
  slug: z.string(),
  name: z.string(),
  sortOrder: z.number().int(),
});
export type Muscle = z.infer<typeof MuscleSchema>;

// ---------- plan ----------

export const WeekPlanSchema = z.array(uniqueSlugs).length(7, 'A plan has exactly 7 weekdays');

export const PutPlanBodySchema = z.object({ days: WeekPlanSchema });
export type PutPlanBody = z.infer<typeof PutPlanBodySchema>;

export const PlanSchema = z.object({
  versionId: z.string().uuid(),
  effectiveFrom: IsoDateSchema,
  createdAt: z.string(),
  days: z.array(z.array(z.string())),
});
export type Plan = z.infer<typeof PlanSchema>;

export const PlanResponseSchema = z.object({ plan: PlanSchema.nullable(), today: IsoDateSchema });
export type PlanResponse = z.infer<typeof PlanResponseSchema>;

export const PlanHistoryResponseSchema = z.object({ versions: z.array(PlanSchema) });
export type PlanHistoryResponse = z.infer<typeof PlanHistoryResponseSchema>;

// ---------- logs ----------

export const MAX_LOG_RANGE_DAYS = 366;

export const LogsQuerySchema = z
  .object({ from: IsoDateSchema, to: IsoDateSchema })
  .refine((q) => q.from <= q.to, { message: '`from` must be on or before `to`', path: ['from'] })
  .refine((q) => q.from > q.to || diffDays(q.to, q.from) < MAX_LOG_RANGE_DAYS, {
    message: `Range must be at most ${MAX_LOG_RANGE_DAYS} days`,
    path: ['to'],
  });
export type LogsQuery = z.infer<typeof LogsQuerySchema>;

export const DateParamSchema = z.object({ date: IsoDateSchema });

export const PutLogBodySchema = z.object({
  muscles: uniqueSlugs,
  excused: z.boolean(),
  note: z.string().max(500).nullable().optional(),
  /** When the change was made on the client. Used for last-write-wins with offline replays. */
  clientUpdatedAt: z.string().datetime().optional(),
});
export type PutLogBody = z.infer<typeof PutLogBodySchema>;

export const DayLogSchema = z.object({
  date: IsoDateSchema,
  excused: z.boolean(),
  note: z.string().nullable(),
  muscles: z.array(z.string()),
  updatedAt: z.string().nullable(),
});
export type DayLog = z.infer<typeof DayLogSchema>;

export const DayEntrySchema = DayLogSchema.extend({
  /** Planned muscles resolved from the plan version in effect on this date. */
  planned: z.array(z.string()),
  /** False when no log row exists (the other fields are then defaults). */
  logged: z.boolean(),
  /** Accepted catch-up muscles for this date (also included in `planned`). */
  extras: z.array(z.string()).default([]),
});
export type DayEntry = z.infer<typeof DayEntrySchema>;

export const LogsResponseSchema = z.object({ today: IsoDateSchema, days: z.array(DayEntrySchema) });
export type LogsResponse = z.infer<typeof LogsResponseSchema>;

export const PutLogResponseSchema = z.object({
  day: DayEntrySchema,
  /** False when a newer write already existed and this one was ignored (last-write-wins). */
  applied: z.boolean(),
});
export type PutLogResponse = z.infer<typeof PutLogResponseSchema>;

// ---------- stats ----------

export const StatsQuerySchema = z.object({
  window: z.coerce.number().int().min(7).max(365).default(28),
});

export const MuscleStatSchema = z.object({
  slug: z.string(),
  name: z.string(),
  planned: z.number().int(),
  done: z.number().int(),
  rate: z.number().nullable(),
  percent: z.number().int().nullable(),
  verdict: z.enum(VERDICTS),
  plannedPerWeek: z.number().int(),
  daysSinceDone: z.number().int().nullable(),
});

export const StatsResponseSchema = z.object({
  today: IsoDateSchema,
  windowDays: z.number().int(),
  windowStart: IsoDateSchema,
  muscles: z.array(MuscleStatSchema),
  planGaps: z.object({ notPlanned: z.array(z.string()), oncePerWeek: z.array(z.string()) }),
  streak: z.number().int(),
  catchUp: z.object({ scheduled: z.number().int(), done: z.number().int() }),
  weekly: z.array(
    z.object({
      weekStart: IsoDateSchema,
      weekEnd: IsoDateSchema,
      planned: z.number().int(),
      done: z.number().int(),
      rate: z.number().nullable(),
    }),
  ),
});
export type StatsResponse = z.infer<typeof StatsResponseSchema>;

// ---------- notifications and push ----------

export const NotificationSettingsSchema = z.object({
  enabled: z.boolean(),
  reminderTime: TimeOfDaySchema,
  quietStart: TimeOfDaySchema,
  quietEnd: TimeOfDaySchema,
  plannedReminder: z.boolean(),
  neglectNudge: z.boolean(),
  dadVoice: z.boolean(),
});
export type NotificationSettings = z.infer<typeof NotificationSettingsSchema>;

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: false,
  reminderTime: '07:00',
  quietStart: '22:00',
  quietEnd: '07:00',
  plannedReminder: true,
  neglectNudge: true,
  dadVoice: true,
};

export const PushSubscribeBodySchema = z.object({
  endpoint: z
    .string()
    .url()
    .max(2048)
    .refine((u) => u.startsWith('https://'), 'Push endpoints must use https'),
  keys: z.object({ p256dh: z.string().min(1).max(256), auth: z.string().min(1).max(128) }),
  userAgent: z.string().max(512).optional(),
});
export type PushSubscribeBody = z.infer<typeof PushSubscribeBodySchema>;

export const PushUnsubscribeBodySchema = z.object({ endpoint: z.string().url().max(2048) });

export const PushPayloadSchema = z.object({
  kind: z.enum([...NOTIFICATION_KINDS, 'test']),
  title: z.string().max(120),
  body: z.string().max(400),
  tag: z.string().max(64),
  url: z.string().startsWith('/'),
});
export type PushPayload = z.infer<typeof PushPayloadSchema>;

export const PushPublicKeyResponseSchema = z.object({ publicKey: z.string().nullable() });

export const ReminderJobResponseSchema = z.object({
  usersChecked: z.number().int(),
  sent: z.number().int(),
  skipped: z.number().int(),
  failed: z.number().int(),
  hasMore: z.boolean(),
});
export type ReminderJobResponse = z.infer<typeof ReminderJobResponseSchema>;

// ---------- catch-up ----------

export const CatchUpQuerySchema = z.object({
  allowRestDays: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

const NamedSlug = z.object({ slug: z.string(), name: z.string() });

export const CatchUpResponseSchema = z.object({
  today: IsoDateSchema,
  missedFrom: IsoDateSchema,
  until: IsoDateSchema,
  missed: z.array(
    NamedSlug.extend({
      missedOn: z.array(IsoDateSchema),
      priority: z.number(),
      reasons: z.array(z.string()),
    }),
  ),
  suggestions: z.array(
    NamedSlug.extend({
      date: IsoDateSchema,
      joins: z.array(z.string()),
      restDay: z.boolean(),
      score: z.number(),
      reasons: z.array(z.string()),
    }),
  ),
  notNeeded: z.array(NamedSlug.extend({ reason: z.string() })),
  scheduled: z.array(NamedSlug.extend({ date: IsoDateSchema })),
  unplaced: z.array(NamedSlug.extend({ reason: z.string() })),
  profile: z.object({
    lookbackDays: z.number().int(),
    capacity: z.number().int(),
    weekdayReliability: z.array(z.number()),
    hitRate: z.record(z.string(), z.number().nullable()),
    imbalance: z.record(z.string(), z.number()),
    stalled: z.array(z.string()),
    weakSpots: z.array(z.string()),
    strengths: z.array(z.string()),
    reliableDays: z.array(z.number().int()),
  }),
});
export type CatchUpResponse = z.infer<typeof CatchUpResponseSchema>;

export const AcceptCatchUpBodySchema = z.object({
  items: z
    .array(z.object({ date: IsoDateSchema, muscle: SlugSchema }))
    .min(1)
    .max(10),
});
export type AcceptCatchUpBody = z.infer<typeof AcceptCatchUpBodySchema>;

export const RemoveCatchUpBodySchema = z.object({ date: IsoDateSchema, muscle: SlugSchema });

export const DismissCatchUpBodySchema = z.object({ muscle: SlugSchema });
