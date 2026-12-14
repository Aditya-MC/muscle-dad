import { useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  EXERCISE_SUGGESTIONS,
  bestByExercise,
  formatSet,
  musclesFromExercises,
  weekdayIndex,
  type DayEntry,
  type LoggedExercise,
  type Muscle,
} from '@muscle-dad/shared';
import { BodyMap, type MuscleState } from '../../components/BodyMap';
import { BottomSheet } from '../../components/BottomSheet';
import { Mascot } from '../../components/Mascot';
import { MuscleTag } from '../../components/MuscleTag';
import { ProgressRing } from '../../components/ProgressRing';
import { WeekLine } from '../../components/WeekLine';
import { Button, ErrorState, LoadingRegion, Skeleton } from '../../components/ui';
import { saveDay, toggle } from '../../data/days';
import {
  useCatchUp,
  useLogs,
  useMuscles,
  usePlan,
  usePrs,
  useStats,
  useToday,
} from '../../data/queries';
import { useCopy } from '../../lib/copy';
import { formatDate, longDate } from '../../lib/dates';
import { cx } from '../../lib/cx';
import { tick } from '../../lib/haptics';
import { weekLine } from '../../lib/weekLine';
import { MUSCLE_INK, muscleColor } from '../../lib/muscleColors';
import { CheckIcon, ChevronRight } from '../../shell/icons';
import { CatchUpCard } from '../catchup/CatchUpCard';
import { InstallBanner } from '../pwa/InstallBanner';
import { RecapRow } from '../recap/Recap';
import { RoutineLifts } from './RoutineLifts';

function TodaySkeleton() {
  return (
    <LoadingRegion label="Loading today">
      <Skeleton className="mx-auto mb-6 mt-4 h-60 w-60 rounded-full" />
      <Skeleton className="mx-auto mb-3 h-8 w-56" />
      <Skeleton className="mx-auto mb-8 h-12 w-72 rounded-full" />
      <Skeleton className="h-20 rounded-3xl" />
    </LoadingRegion>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex min-h-12 flex-col items-center justify-center rounded-2xl bg-surface px-2 py-2">
      <span className="text-lg font-semibold tabular">{value}</span>
      <span className="text-xs text-muted">{label}</span>
    </div>
  );
}

/** One quiet line; the full catch-up plan opens in a sheet. */
function CatchUpRow() {
  const copy = useCopy();
  const catchUp = useCatchUp();
  const [open, setOpen] = useState(false);
  const d = catchUp.data;
  if (!d) return null;
  const pending = d.missed.length + d.scheduled.length + d.notNeeded.length;
  if (pending === 0) return null;
  const first = d.suggestions[0];
  const summary = first
    ? `${first.name} fits ${first.date === d.today ? 'today' : formatDate(first.date, { weekday: 'long' })}${
        d.suggestions.length > 1 ? ` +${d.suggestions.length - 1} more` : ''
      }`
    : d.scheduled[0]
      ? `${d.scheduled[0].name} is booked`
      : `${pending} missed this week`;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-6 flex min-h-14 w-full items-center gap-3 rounded-3xl bg-surface px-5 py-3 text-left active:brightness-125"
      >
        <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" />
        <span className="flex-1">
          <span className="block text-sm text-muted">{copy.catchUpTitle}</span>
          <span className="block font-semibold">{summary}</span>
        </span>
        <ChevronRight className="h-5 w-5 text-muted" />
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={copy.catchUpTitle}>
        <CatchUpCard bare />
      </BottomSheet>
    </>
  );
}

/** Top three lifts for today's muscles, like a playlist. */
function TodaysLifts({ muscles }: { muscles: Muscle[] }) {
  const copy = useCopy();
  const prs = usePrs();
  const slugs = useMemo(() => new Set(muscles.map((m) => m.slug)), [muscles]);
  const rows = useMemo(() => {
    const bests = bestByExercise((prs.data ?? []).filter((p) => slugs.has(p.muscle)));
    const out = bests.map((b) => ({
      key: b.key,
      muscle: b.muscle,
      exercise: b.exercise,
      value: formatSet(b.best),
    }));
    const have = new Set(out.map((r) => r.exercise.toLowerCase()));
    for (const m of muscles) {
      for (const ex of EXERCISE_SUGGESTIONS[m.slug]?.slice(0, 2) ?? []) {
        if (!have.has(ex.toLowerCase())) {
          out.push({ key: `${m.slug}:${ex}`, muscle: m.slug, exercise: ex, value: '' });
          have.add(ex.toLowerCase());
        }
      }
    }
    return out.slice(0, 3);
  }, [prs.data, slugs, muscles]);

  return (
    <section aria-labelledby="todays-lifts" className="mb-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="todays-lifts" className="text-xl">
          {copy.todaysLifts}
        </h2>
        <Link
          to="/prs"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-muted"
        >
          My PRs <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.key}>
            <Link
              to="/prs"
              className="flex min-h-16 items-center gap-4 rounded-3xl bg-surface p-2.5 pr-4 active:brightness-125"
            >
              <span
                aria-hidden="true"
                className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-lg font-bold italic"
                style={{ background: muscleColor(r.muscle), color: MUSCLE_INK } as CSSProperties}
              >
                {r.exercise.charAt(0)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{r.exercise}</span>
                <span className="block text-sm text-muted tabular">{r.value || 'No PR yet'}</span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function TodayPage() {
  const copy = useCopy();
  const queryClient = useQueryClient();
  const { today: clientToday, from, to } = useToday();
  const logs = useLogs(from, to);
  const muscles = useMuscles();
  const plan = usePlan();
  const stats = useStats(28);
  const [showExtras, setShowExtras] = useState(false);

  if (logs.isPending || muscles.isPending || plan.isPending) return <TodaySkeleton />;
  if (logs.isError || muscles.isError || plan.isError) {
    return (
      <ErrorState
        message={copy.loadFailed}
        retryLabel={copy.retry}
        onRetry={() => {
          void logs.refetch();
          void muscles.refetch();
          void plan.refetch();
        }}
      />
    );
  }

  const today = logs.data.today ?? clientToday;
  const day: DayEntry = logs.data.days.find((d) => d.date === today) ?? {
    date: today,
    planned: [],
    muscles: [],
    exercises: [],
    excused: false,
    note: null,
    logged: false,
    updatedAt: null,
    extras: [],
  };
  const bySlug = new Map(muscles.data.map((m) => [m.slug, m]));
  const planned = day.planned.map((s) => bySlug.get(s)).filter((m): m is Muscle => Boolean(m));
  const extras = muscles.data.filter((m) => !day.planned.includes(m.slug));
  const doneCount = day.planned.filter((s) => day.muscles.includes(s)).length;
  const allDone = planned.length > 0 && doneCount === planned.length;
  const loggedExtras = extras.filter((m) => day.muscles.includes(m.slug));
  const training = planned.length > 0 && !day.excused;

  const week = weekLine(logs.data.days, today);
  // Today's routine (exercises), when the plan in effect has one for this weekday.
  const routine =
    plan.data.plan && plan.data.today === today
      ? (plan.data.plan.routines[weekdayIndex(today)] ?? null)
      : null;

  const save = (next: { muscles?: string[]; excused?: boolean; exercises?: LoggedExercise[] }) =>
    void saveDay(queryClient, today, {
      muscles: next.muscles ?? day.muscles,
      excused: next.excused ?? day.excused,
      ...(next.exercises ? { exercises: next.exercises } : {}),
    });
  // Ticking exercises completes a muscle once all its exercises in today's routine are done.
  const onExercises = (exercises: LoggedExercise[]) =>
    save({
      exercises,
      muscles: routine ? musclesFromExercises(routine, exercises, day.muscles) : day.muscles,
    });
  const onToggle = (slug: string) => {
    tick();
    save({ muscles: toggle(day.muscles, slug) });
  };

  const states: Record<string, MuscleState> = {};
  for (const m of muscles.data) {
    if (day.muscles.includes(m.slug)) states[m.slug] = 'done';
    else if (day.planned.includes(m.slug) && !day.excused) states[m.slug] = 'planned';
  }
  const pendingNames = planned.filter((m) => !day.muscles.includes(m.slug)).map((m) => m.name);
  const summary = `Still to do: ${day.excused ? 'nothing, today is excused' : pendingNames.join(', ') || 'nothing'}.`;

  const weekRate = stats.data?.weekly.at(-1)?.rate;
  const header = (
    <p className="mb-2 text-center text-sm font-medium text-muted">{longDate(today)}</p>
  );

  if (!plan.data.plan) {
    return (
      <>
        {header}
        <div className="flex flex-col items-center gap-5 pt-6 text-center">
          <Mascot className="h-32 w-32" />
          <h1 className="hero-title text-3xl">{copy.emptyPlan}</h1>
          <Link
            to="/plan"
            className="inline-flex min-h-12 items-center rounded-full bg-accent px-6 font-semibold text-accent-ink active:brightness-90"
          >
            {copy.emptyPlanAction}
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      <RecapRow />

      {/* Edge to edge: the ring bleeds past the page padding; this week's line runs behind it. */}
      <div className="relative -mx-4 overflow-x-clip">
        <WeekLine points={week.points} onTrack={week.onTrack} />
        <ProgressRing
          size={400}
          value={training ? doneCount : 0}
          max={training ? planned.length : 1}
          label="Muscles done today"
          valueText={
            training
              ? `${doneCount} of ${planned.length} done`
              : day.excused
                ? 'Excused'
                : 'Rest day'
          }
        >
          <BodyMap
            compact
            states={states}
            onToggle={day.excused ? undefined : onToggle}
            summary={summary}
          />
        </ProgressRing>
        {week.trainingDays > 0 && !week.onTrack && (
          <p className="sr-only">
            {copy.weekLineSummary({ count: week.completeDays, total: week.trainingDays })}
          </p>
        )}
      </div>
      {week.onTrack && (
        <p className="md-week-cheer -mt-1 flex items-center justify-center gap-1.5 text-sm font-semibold text-accent-fg">
          <CheckIcon className="h-4 w-4" />
          {copy.weekLineCheer({ count: week.completeDays })}
        </p>
      )}

      <div className="mb-6 mt-2 text-center">
        <h1 className="hero-title text-[2rem]">
          {training
            ? (routine?.name ?? planned.map((m) => m.name).join(' + '))
            : day.excused
              ? 'Excused'
              : 'Rest day'}
        </h1>
        {/* Not shown (the ring and stats say it); still announced to screen readers. */}
        <p className="sr-only" aria-live="polite">
          {day.excused
            ? copy.excusedToday
            : !training
              ? copy.restDay
              : allDone
                ? `${copy.allDoneToday} (${doneCount} of ${planned.length} done)`
                : copy.progressToday({ count: doneCount, total: planned.length })}
        </p>
      </div>

      <div className="mb-6 grid grid-cols-3 gap-2">
        <Stat value={training ? `${doneCount}/${planned.length}` : '–'} label="today" />
        <Stat value={stats.data ? String(stats.data.streak) : '–'} label="day streak" />
        <Stat
          value={
            weekRate === null || weekRate === undefined ? '–' : `${Math.floor(weekRate * 100)}%`
          }
          label="this week"
        />
      </div>

      <InstallBanner />

      {training && (
        <ul className="mb-3 grid grid-cols-2 gap-3" aria-label="Today’s muscles">
          {planned.map((m, i) => (
            <li
              key={m.slug}
              className={
                planned.length % 2 === 1 && i === planned.length - 1 ? 'col-span-2' : undefined
              }
            >
              <MuscleTag
                slug={m.slug}
                name={m.name}
                done={day.muscles.includes(m.slug)}
                onToggle={() => onToggle(m.slug)}
                {...(day.extras.includes(m.slug) ? { badge: copy.catchUpBadge } : {})}
              />
            </li>
          ))}
        </ul>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3">
        {day.excused ? (
          <Button
            className="col-span-2 min-h-14 rounded-lg!"
            onClick={() => save({ excused: false })}
          >
            {copy.unexcuseToday}
          </Button>
        ) : (
          <>
            {training && (
              <Button
                variant="primary"
                className="min-h-14 whitespace-nowrap rounded-lg!"
                disabled={allDone}
                onClick={() => {
                  tick();
                  const logged = new Set(
                    day.exercises.map((e) => `${e.muscle}:${e.name.toLowerCase()}`),
                  );
                  save({
                    muscles: [...new Set([...day.muscles, ...day.planned])],
                    ...(routine
                      ? {
                          exercises: [
                            ...day.exercises,
                            ...routine.exercises
                              .filter((e) => !logged.has(`${e.muscle}:${e.name.toLowerCase()}`))
                              .map((e) => ({ name: e.name, muscle: e.muscle })),
                          ],
                        }
                      : {}),
                  });
                }}
              >
                {copy.markAllDone}
              </Button>
            )}
            <Button
              className={cx('min-h-14 whitespace-nowrap rounded-lg!', !training && 'col-span-2')}
              onClick={() => save({ excused: true })}
            >
              {copy.excuseToday}
            </Button>
          </>
        )}
      </div>

      <CatchUpRow />

      {training && routine && routine.exercises.length > 0 ? (
        <RoutineLifts routine={routine} logged={day.exercises} onChange={onExercises} />
      ) : (
        training && <TodaysLifts muscles={planned} />
      )}

      {!day.excused && (
        <div className="text-center">
          <Button
            variant="ghost"
            className="text-muted"
            aria-expanded={showExtras || loggedExtras.length > 0}
            onClick={() => setShowExtras((v) => !v)}
          >
            {training ? '+ Log another muscle' : 'Trained anyway?'}
            {loggedExtras.length > 0 && ` (${loggedExtras.length} logged)`}
          </Button>
          {(showExtras || loggedExtras.length > 0) && (
            <ul className="mt-2 grid grid-cols-2 gap-3" aria-label="Other muscles">
              {extras.map((m, i) => (
                <li
                  key={m.slug}
                  className={
                    extras.length % 2 === 1 && i === extras.length - 1 ? 'col-span-2' : undefined
                  }
                >
                  <MuscleTag
                    slug={m.slug}
                    name={m.name}
                    done={day.muscles.includes(m.slug)}
                    onToggle={() => onToggle(m.slug)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
