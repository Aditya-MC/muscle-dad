import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Always stored lowercased (normalised by the shared EmailSchema). */
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  timezone: text('timezone').notNull().default('UTC'),
  createdAt: createdAt(),
});

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 of the opaque token. The raw token only ever lives in the httpOnly cookie. */
    tokenHash: text('token_hash').notNull().unique(),
    /** All tokens from one login share a family; reuse of a rotated token revokes the family. */
    familyId: uuid('family_id').notNull(),
    /** The token this one was rotated into (lets a client that lost that response recover). */
    replacedBy: uuid('replaced_by'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('refresh_tokens_user_idx').on(t.userId),
    index('refresh_tokens_family_idx').on(t.familyId),
  ],
);

export const muscleGroups = pgTable('muscle_groups', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull(),
});

export const planVersions = pgTable(
  'plan_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    effectiveFrom: date('effective_from', { mode: 'string' }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique('plan_versions_user_effective_uq').on(t.userId, t.effectiveFrom)],
);

export const planVersionMuscles = pgTable(
  'plan_version_muscles',
  {
    planVersionId: uuid('plan_version_id')
      .notNull()
      .references(() => planVersions.id, { onDelete: 'cascade' }),
    weekday: smallint('weekday').notNull(),
    muscleId: integer('muscle_id')
      .notNull()
      .references(() => muscleGroups.id, { onDelete: 'restrict' }),
  },
  (t) => [
    primaryKey({ columns: [t.planVersionId, t.weekday, t.muscleId] }),
    check('plan_version_muscles_weekday_ck', sql`${t.weekday} between 0 and 6`),
  ],
);

/** Routine name per weekday of a plan version (absent for rest and muscles-only days). */
export const planVersionRoutines = pgTable(
  'plan_version_routines',
  {
    planVersionId: uuid('plan_version_id')
      .notNull()
      .references(() => planVersions.id, { onDelete: 'cascade' }),
    weekday: smallint('weekday').notNull(),
    name: text('name').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.planVersionId, t.weekday] }),
    check('plan_version_routines_weekday_ck', sql`${t.weekday} between 0 and 6`),
    check('plan_version_routines_name_len_ck', sql`char_length(${t.name}) between 1 and 40`),
  ],
);

/** Exercises of a routine, in order. A snapshot per version, so history is never rewritten. */
export const planVersionExercises = pgTable(
  'plan_version_exercises',
  {
    planVersionId: uuid('plan_version_id')
      .notNull()
      .references(() => planVersions.id, { onDelete: 'cascade' }),
    weekday: smallint('weekday').notNull(),
    position: smallint('position').notNull(),
    exercise: text('exercise').notNull(),
    muscleId: integer('muscle_id')
      .notNull()
      .references(() => muscleGroups.id, { onDelete: 'restrict' }),
    sets: smallint('sets').notNull(),
    repMin: smallint('rep_min').notNull(),
    repMax: smallint('rep_max').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.planVersionId, t.weekday, t.position] }),
    check('plan_version_exercises_weekday_ck', sql`${t.weekday} between 0 and 6`),
    check('plan_version_exercises_sets_ck', sql`${t.sets} between 1 and 10`),
    check(
      'plan_version_exercises_reps_ck',
      sql`${t.repMin} between 1 and 100 and ${t.repMax} between ${t.repMin} and 100`,
    ),
    check('plan_version_exercises_name_len_ck', sql`char_length(${t.exercise}) between 1 and 60`),
  ],
);

export const dayLogs = pgTable(
  'day_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    logDate: date('log_date', { mode: 'string' }).notNull(),
    excused: boolean('excused').notNull().default(false),
    note: text('note'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('day_logs_user_date_uq').on(t.userId, t.logDate),
    check('day_logs_note_len_ck', sql`char_length(${t.note}) <= 500`),
  ],
);

export const dayLogMuscles = pgTable(
  'day_log_muscles',
  {
    dayLogId: uuid('day_log_id')
      .notNull()
      .references(() => dayLogs.id, { onDelete: 'cascade' }),
    muscleId: integer('muscle_id')
      .notNull()
      .references(() => muscleGroups.id, { onDelete: 'restrict' }),
  },
  (t) => [primaryKey({ columns: [t.dayLogId, t.muscleId] })],
);

/** Exercises ticked off on a day, in order, with the optional top set. */
export const dayLogExercises = pgTable(
  'day_log_exercises',
  {
    dayLogId: uuid('day_log_id')
      .notNull()
      .references(() => dayLogs.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    exercise: text('exercise').notNull(),
    muscleId: integer('muscle_id')
      .notNull()
      .references(() => muscleGroups.id, { onDelete: 'restrict' }),
    weight: numeric('weight', { precision: 7, scale: 2 }),
    unit: text('unit'),
    reps: smallint('reps'),
  },
  (t) => [
    primaryKey({ columns: [t.dayLogId, t.position] }),
    check(
      'day_log_exercises_set_ck',
      sql`(${t.weight} is null and ${t.reps} is null and ${t.unit} is null) or (${t.weight} >= 0 and ${t.reps} between 1 and 100 and ${t.unit} in ('kg', 'lb'))`,
    ),
    check('day_log_exercises_name_len_ck', sql`char_length(${t.exercise}) between 1 and 60`),
  ],
);

export const notificationSettings = pgTable(
  'notification_settings',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').notNull().default(false),
    reminderTime: time('reminder_time').notNull().default('07:00'),
    quietStart: time('quiet_start').notNull().default('22:00'),
    quietEnd: time('quiet_end').notNull().default('07:00'),
    plannedReminder: boolean('planned_reminder').notNull().default(true),
    neglectNudge: boolean('neglect_nudge').notNull().default(true),
    dadVoice: boolean('dad_voice').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('notification_settings_enabled_idx')
      .on(t.userId)
      .where(sql`${t.enabled}`),
  ],
);

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
    lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
  },
  (t) => [index('push_subscriptions_user_idx').on(t.userId)],
);

export const notificationLog = pgTable(
  'notification_log',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    localDate: date('local_date', { mode: 'string' }).notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('notification_log_user_kind_date_uq').on(t.userId, t.kind, t.localDate),
    index('notification_log_user_date_idx').on(t.userId, t.localDate),
    check('notification_log_kind_ck', sql`${t.kind} in ('planned_reminder', 'neglect_nudge')`),
  ],
);

export const personalRecords = pgTable(
  'personal_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    muscleId: integer('muscle_id')
      .notNull()
      .references(() => muscleGroups.id, { onDelete: 'restrict' }),
    exercise: text('exercise').notNull(),
    weight: numeric('weight', { precision: 7, scale: 2 }).notNull(),
    unit: text('unit').notNull(),
    reps: smallint('reps').notNull(),
    achievedOn: date('achieved_on', { mode: 'string' }).notNull(),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [
    index('personal_records_user_idx').on(t.userId, t.muscleId),
    check('personal_records_unit_ck', sql`${t.unit} in ('kg', 'lb')`),
    check('personal_records_reps_ck', sql`${t.reps} between 1 and 100`),
    check('personal_records_weight_ck', sql`${t.weight} >= 0`),
    check('personal_records_exercise_len_ck', sql`char_length(${t.exercise}) between 1 and 60`),
  ],
);

/** Accepted catch-ups: one-off extra planned muscles for a date. Never rewrites plan versions. */
export const planExtras = pgTable(
  'plan_extras',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: date('date', { mode: 'string' }).notNull(),
    muscleId: integer('muscle_id')
      .notNull()
      .references(() => muscleGroups.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date, t.muscleId] })],
);

/** Catch-up suggestions the user dismissed, per week (keyed by the week's Monday). */
export const catchupDismissals = pgTable(
  'catchup_dismissals',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    weekStart: date('week_start', { mode: 'string' }).notNull(),
    muscleId: integer('muscle_id')
      .notNull()
      .references(() => muscleGroups.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.weekStart, t.muscleId] })],
);
