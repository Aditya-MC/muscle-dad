/**
 * Every user-facing string, in two voices: `dad` (Muscle Dad persona) and `plain`.
 * Functional screens (timezone, export, delete account, precise errors) use `getCopy('plain')`.
 *
 * Rules: supportive first; no body/ability shaming, guilt trips or profanity; real numbers always
 * sit beside the joke; typographic apostrophes (’) only; sentence case.
 * The brand name lives in APP_NAME, not here, so plain copy never says "Dad".
 */
import type { Verdict } from './verdicts.js';

export type Voice = 'dad' | 'plain';

type Variant = string | ((args: never) => string);

function e<T extends Variant>(dad: T, plain: T): { dad: T; plain: T } {
  return { dad, plain };
}

/** "Chest", "Chest and Back", "Chest, Back and Core". */
export function listJoin(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

type Muscles = { muscles: readonly string[] };
type Progress = { count: number; total: number };
type RecapLine = {
  trend: 'up' | 'down' | 'steady' | 'first';
  percent: number;
  prev: number | null;
};

export const catalog = {
  // Verdicts
  verdictOnTrack: e('Dad is proud', 'On track'),
  verdictSlipping: e('Dad noticed', 'Slipping'),
  verdictMissed: e('Dad is disappointed', 'Missed too often'),
  verdictNotInPlan: e('Dad wasn’t told about this one', 'Not in your plan'),
  verdictNoData: e('Dad’s still watching', 'No data yet'),

  // Today
  restDay: e('Rest day. Dad says hydrate.', 'Rest day.'),
  allDoneToday: e('That’s my champ.', 'Everything done today.'),
  progressToday: e(
    ({ count, total }: Progress) =>
      count === 0
        ? `0 of ${total} done. Dad’s got snacks.`
        : `${count} of ${total} done. Keep going, champ.`,
    ({ count, total }: Progress) => `${count} of ${total} done`,
  ),
  markAllDone: e('All Done', 'All Done'),
  excuseToday: e('Excuse today', 'Excuse today'),
  unexcuseToday: e('I’m back, undo excuse', 'Undo excuse'),
  excusedToday: e(
    'Excused. Dad hopes you feel better soon.',
    'Today is excused. It won’t count in stats.',
  ),
  emptyPlan: e('Dad needs to know your plan first.', 'Set up your weekly plan to get started.'),
  emptyPlanAction: e('Tell Dad the plan', 'Set up plan'),
  unplannedExtras: e(
    'Bonus round. Dad didn’t ask, but he’s impressed.',
    'Extra muscles logged today.',
  ),
  installBannerTitle: e('Put Dad on your home screen', 'Install the app'),
  installBannerBody: e(
    'Opens faster, works offline, and Dad can send reminders.',
    'Opens faster, works offline and can send reminders.',
  ),

  // Sync and connectivity
  wakingServer: e(
    'Dad’s waking up. Give him a minute.',
    'Connecting to the server. This can take a minute.',
  ),
  offline: e(
    'No signal. Dad will remember this for you.',
    'Offline. Changes will sync when you’re back online.',
  ),
  synced: e('Dad’s got it.', 'Synced.'),
  syncPending: e(
    ({ count }: { count: number }) =>
      `${plural(count, 'change')} waiting. Dad’s holding onto them.`,
    ({ count }: { count: number }) => `${plural(count, 'change')} waiting to sync`,
  ),
  syncFailed: e(
    ({ count }: { count: number }) =>
      `${plural(count, 'change')} couldn’t be saved. Dad needs you to look.`,
    ({ count }: { count: number }) => `${plural(count, 'change')} couldn’t be saved`,
  ),
  loadFailed: e('Dad couldn’t load this. Try again?', 'Couldn’t load this. Try again.'),
  retry: e('Try again', 'Try again'),

  // Calendar
  calendarTitle: e('Calendar', 'Calendar'),
  dayExcused: e('Excused. Doesn’t count, Dad promises.', 'Excused. Not counted in stats.'),
  dayRest: e('Rest day. Feet up.', 'Rest day'),
  clearDay: e('Clear', 'Clear'),
  excuseDay: e('Excuse day', 'Excuse day'),
  unexcuseDay: e('Undo excuse', 'Undo excuse'),
  earlierWeeks: e('Earlier weeks', 'Earlier weeks'),
  laterWeeks: e('Later weeks', 'Later weeks'),
  calendarPickDates: e('Choose dates', 'Choose dates'),
  calendarFrom: e('From', 'From'),
  calendarTo: e('To', 'To'),
  rangeThisMonth: e('This month', 'This month'),
  rangeLastMonth: e('Last month', 'Last month'),
  rangeThreeMonths: e('Last 3 months', 'Last 3 months'),
  rangeThisYear: e('This year', 'This year'),
  calendarShowRange: e('Show these dates', 'Show these dates'),
  calendarResetRange: e('Back to the last 4 weeks', 'Back to the last 4 weeks'),
  calendarRangeMissing: e('Pick both dates.', 'Pick both dates.'),
  calendarRangeOrder: e('The start date has to come first.', 'The start date has to come first.'),
  calendarRangeTooLong: e('Pick a year or less.', 'Pick a year or less.'),

  // Insights
  insightsTitle: e('Insights', 'Insights'),
  needsAttention: e('Needs attention', 'Needs attention'),
  goingWell: e('Going well', 'Going well'),
  planGaps: e('Plan gaps', 'Plan gaps'),
  needsAttentionEmpty: e('Nothing needs attention. Dad is beaming.', 'Nothing needs attention.'),
  goingWellEmpty: e('Nothing on track yet. Dad believes in you.', 'Nothing on track yet.'),
  planGapsNone: e('No gaps. Dad approves of this plan.', 'No plan gaps.'),
  planGapNotPlanned: e(
    ({ muscles }: Muscles) => `Dad hasn’t seen these in your plan: ${listJoin(muscles)}.`,
    ({ muscles }: Muscles) => `Not planned: ${listJoin(muscles)}.`,
  ),
  planGapOnce: e(
    ({ muscles }: Muscles) =>
      `Only once a week: ${listJoin(muscles)}. Miss one session and it’s a week off.`,
    ({ muscles }: Muscles) =>
      `Planned once a week: ${listJoin(muscles)}. One missed session means a week without it.`,
  ),
  streak: e(
    ({ streak }: { streak: number }) =>
      streak === 0 ? '0-day streak. Dad’s patient.' : `${streak}-day streak. Dad’s counting.`,
    ({ streak }: { streak: number }) => `${streak}-day streak`,
  ),
  insightsNoData: e(
    'Dad needs a few logged days before he can judge.',
    'Not enough data yet. Log a few days first.',
  ),
  weeklyCompletion: e('Last 4 weeks', 'Last 4 weeks'),

  // Plan
  planTitle: e('Plan', 'Plan'),
  planNote: e(
    'Changes apply from today onward. Dad never rewrites history: past stats keep the plan you had then.',
    'Changes apply from today onward. Past stats keep the plan you had then.',
  ),
  planSaved: e('Plan saved. Dad’s on it.', 'Plan saved.'),
  planHistory: e('Plan history', 'Plan history'),
  planPickSplit: e('Pick a split. Dad will fill in the rest.', 'Pick a split'),
  planPickSplitHint: e(
    'Every routine comes with exercises. Swap anything you like after.',
    'Each routine comes with exercises you can change after.',
  ),
  planDaysPerWeek: e('Days a week', 'Days a week'),
  planUseSplit: e('Use this split', 'Use this split'),
  planStartBlank: e('Start from scratch', 'Start from scratch'),
  planChangeSplit: e('Change split', 'Change split'),
  planTapDay: e('Tap a day to edit its routine.', 'Tap a day to edit its routine.'),
  routineName: e('Routine name', 'Routine name'),
  routineRestDay: e('Rest day', 'Rest day'),
  routineMuscles: e('Muscle groups', 'Muscle groups'),
  routineMusclesHint: e(
    'These show up on Today. Dad checks them off with you.',
    'These show up on Today for this day.',
  ),
  routineTrainingDay: e('Training day', 'Training day'),
  routineEmpty: e(
    'No exercises yet. Fine by Dad: you’ll tick the muscles instead.',
    'No exercises yet. You can tick the muscles on Today instead.',
  ),
  exerciseAdd: e('Add exercise', 'Add exercise'),
  exerciseSearch: e('Search exercises', 'Search exercises'),
  exerciseCustom: e('Add your own', 'Add your own'),
  liftLogSet: e('Log top set', 'Log top set'),
  liftSetHint: e(
    'Your heaviest set today. Beat your best and Dad files it under My PRs.',
    'Your heaviest set today. A new best is added to My PRs.',
  ),

  // Catch-up planner
  catchUpTitle: e('Catch-up plan', 'Catch-up plan'),
  catchUpIntro: e(
    ({ muscles }: Muscles) => `Missed this week: ${listJoin(muscles)}.`,
    ({ muscles }: Muscles) => `Missed this week: ${listJoin(muscles)}.`,
  ),
  catchUpPlanHeading: e('Dad’s plan', 'Suggested plan'),
  catchUpCoveredHeading: e('Already covered', 'Already covered'),
  catchUpAccept: e('Accept plan', 'Accept plan'),
  catchUpAccepted: e('Booked. Dad’s holding you to it.', 'Catch-ups added to your plan.'),
  catchUpNoSafeFit: e(
    ({ muscles }: Muscles) => `${listJoin(muscles)} won’t fit safely this week.`,
    ({ muscles }: Muscles) => `${listJoin(muscles)} won’t fit safely this week.`,
  ),
  catchUpStretchAsk: e('Okay to push it a little?', 'Okay to push past your usual limits?'),
  catchUpStretchShow: e('Show me that plan', 'Show me that plan'),
  catchUpStretchNote: e(
    'This plan pushes past your usual limits. Dad says listen to your body.',
    'This plan goes past your usual limits.',
  ),
  catchUpStretchBack: e('Back to the safe plan', 'Back to the safe plan'),
  catchUpStillNoFit: e(
    ({ muscles }: Muscles) => `Even pushing it, ${listJoin(muscles)} won’t fit this week.`,
    ({ muscles }: Muscles) => `Even pushing it, ${listJoin(muscles)} won’t fit this week.`,
  ),
  catchUpAllClear: e('Nothing to catch up on. Dad approves.', 'Nothing to catch up on this week.'),
  catchUpBadge: e('Catch-up', 'Catch-up'),
  profileTitle: e('What Dad has learned about you', 'Your training profile'),

  // Personal records
  prsTitle: e('My PRs', 'My PRs'),
  prsIntro: e(
    'Your best lifts for the muscles in your plan. Dad keeps the receipts.',
    'Your best lifts for the muscles in your current plan.',
  ),
  prsEmpty: e(
    'No PRs yet. Lift something heavy and tell Dad about it.',
    'No PRs yet. Add your first one.',
  ),
  prsEmptyMuscle: e('Nothing logged yet.', 'Nothing logged yet.'),
  prAdd: e('Add PR', 'Add PR'),
  prSaved: e('Saved. Dad wrote it down.', 'PR saved.'),
  prNew: e(
    ({ exercise }: { exercise: string }) => `New ${exercise} PR. Dad’s telling the neighbours.`,
    ({ exercise }: { exercise: string }) => `New ${exercise} PR.`,
  ),
  prOtherMuscles: e('Not in your plan right now', 'Not in your current plan'),
  todaysLifts: e('Today’s lifts', 'Today’s lifts'),
  todaysLiftsEmpty: e(
    'No PRs for these muscles yet. Dad’s waiting for numbers.',
    'No PRs for these muscles yet.',
  ),
  restDayChip: e('Rest day', 'Rest day'),
  // Recaps (Mondays and the 1st of the month)
  recapWeekTitle: e('Dad’s week in review', 'Last week'),
  recapMonthTitle: e(
    ({ month }: { month: string }) => `Dad’s ${month} review`,
    ({ month }: { month: string }) => `${month} recap`,
  ),
  recapHeadline: e(
    ({ trend, percent, prev }: RecapLine) =>
      trend === 'up'
        ? `Up from ${prev}% to ${percent}%. Dad noticed.`
        : trend === 'down'
          ? `Down from ${prev}% to ${percent}%. Dad’s still in your corner.`
          : trend === 'steady'
            ? `Steady at ${percent}%. Dad likes steady.`
            : `${percent}% of the plan done. Dad’s first report card.`,
    ({ trend, percent, prev }: RecapLine) =>
      trend === 'up'
        ? `Up from ${prev}% to ${percent}%.`
        : trend === 'down'
          ? `Down from ${prev}% to ${percent}%.`
          : trend === 'steady'
            ? `Steady at ${percent}%.`
            : `${percent}% of planned muscles done.`,
  ),
  recapSignoff: e(
    ({ trend }: { trend: RecapLine['trend'] }): string =>
      trend === 'up'
        ? 'Keep this up and Dad’s buying the protein.'
        : trend === 'down'
          ? 'Every comeback starts with one session. Dad’ll be there.'
          : trend === 'steady'
            ? 'Consistency is the whole game. Dad approves.'
            : 'Dad’s got a baseline now. Let’s beat it.',
    ({ trend }: { trend: RecapLine['trend'] }): string =>
      trend === 'up'
        ? 'Keep it going.'
        : trend === 'down'
          ? 'One full session gets it back on track.'
          : trend === 'steady'
            ? 'Consistent. That’s the goal.'
            : 'This is your baseline.',
  ),
  recapViewMore: e('View more', 'View more'),
  recapImproved: e('Got better', 'Improved'),
  recapSlipped: e('Slipped', 'Slipped'),
  recapWatch: e('Days to watch', 'Days to watch'),
  recapPrs: e('New PRs', 'New PRs'),
  recapAllSolid: e('Nothing slipped. Dad checked twice.', 'Nothing slipped.'),
  weekLineCheer: e(
    ({ count }: { count: number }) => `${count} for ${count} in 7 days. Dad saw every one.`,
    ({ count }: { count: number }) => `${count} of ${count} training days done in the last 7 days.`,
  ),
  weekLineSummary: e(
    ({ count, total }: Progress) => `Last 7 days: ${count} of ${total} training days complete.`,
    ({ count, total }: Progress) => `Last 7 days: ${count} of ${total} training days complete.`,
  ),

  // Auth and onboarding
  loginTitle: e('Welcome back, champ.', 'Log in'),
  registerTitle: e('Dad’s been waiting for you.', 'Create account'),
  onboardingIntro: e(
    'Tell Dad which muscles you train each day. He’ll keep an eye on the rest.',
    'Set which muscles you train each weekday, log what you did, and see what you’re missing.',
  ),

  // Notifications
  reminderTitle: e('Dad here', 'Today’s workout'),
  reminderBody: e(
    ({ muscles }: Muscles) =>
      `${listJoin(muscles)} ${muscles.length === 1 ? 'is' : 'are'} on the schedule today, champ.`,
    ({ muscles }: Muscles) => `Planned today: ${listJoin(muscles)}.`,
  ),
  neglectTitle: e('Dad noticed', 'Neglected muscle'),
  neglectBody: e(
    ({ muscle, days }: { muscle: string; days: number }) =>
      `Your ${muscle.toLowerCase()} has been missing for ${plural(days, 'day')}. Dad noticed.`,
    ({ muscle, days }: { muscle: string; days: number }) =>
      `${muscle} hasn’t been trained for ${plural(days, 'day')}.`,
  ),
  testNotificationTitle: e('Dad here', 'Test notification'),
  testNotificationBody: e('Testing, testing. Dad can reach you.', 'Notifications are working.'),
  remindersOn: e('Reminders on. Dad will check in.', 'Reminders on.'),
  remindersDenied: e(
    'Notifications are blocked. Allow them in your browser settings and Dad can check in.',
    'Notifications are blocked. Allow them in your browser settings to get reminders.',
  ),
  remindersUnsupported: e(
    'This browser can’t do push notifications.',
    'This browser doesn’t support push notifications.',
  ),
  iosInstallGuide: e(
    'Tap Share, then Add to Home Screen. Dad will be right there.',
    'Tap Share, then Add to Home Screen.',
  ),
  iosInstallForPush: e(
    'On iPhone, Dad can only send reminders from the installed app. Tap Share, then Add to Home Screen.',
    'On iPhone, reminders need the installed app. Tap Share, then Add to Home Screen.',
  ),

  // App shell
  updateAvailable: e('New version available. Dad brought snacks.', 'New version available.'),
  reload: e('Reload', 'Reload'),
  notFound: e('Dad looked everywhere. This page isn’t here.', 'Page not found.'),
  genericError: e('Something went wrong. Dad’s looking into it.', 'Something went wrong.'),
} as const;

type Catalog = typeof catalog;
export type CopyKey = keyof Catalog;
export type Copy = { [K in CopyKey]: Catalog[K]['dad'] };

const cache: Partial<Record<Voice, Copy>> = {};

export function getCopy(voice: Voice): Copy {
  const cached = cache[voice];
  if (cached) return cached;
  const out = {} as Record<string, unknown>;
  for (const [key, entry] of Object.entries(catalog)) out[key] = entry[voice];
  cache[voice] = out as Copy;
  return out as Copy;
}

const VERDICT_KEYS: Record<Verdict, CopyKey> = {
  on_track: 'verdictOnTrack',
  slipping: 'verdictSlipping',
  missed: 'verdictMissed',
  not_in_plan: 'verdictNotInPlan',
  no_data: 'verdictNoData',
};

export function verdictLabel(verdict: Verdict, voice: Voice): string {
  return getCopy(voice)[VERDICT_KEYS[verdict]] as string;
}
