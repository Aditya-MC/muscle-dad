import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  EXERCISE_SUGGESTIONS,
  bestByExercise,
  formatSet,
  type DayEntry,
  type Muscle,
} from '@muscle-dad/shared';
import { BodyMap, type MuscleState } from '../../components/BodyMap';
import { Mascot } from '../../components/Mascot';
import { MuscleToggle } from '../../components/MuscleToggle';
import { Button, Card, ErrorState, LoadingRegion, Skeleton } from '../../components/ui';
import { saveDay, toggle } from '../../data/days';
import { useLogs, useMuscles, usePlan, usePrs, useToday } from '../../data/queries';
import { useCopy } from '../../lib/copy';
import { longDate } from '../../lib/dates';
import { tick } from '../../lib/haptics';
import { CatchUpCard } from '../catchup/CatchUpCard';
import { InstallBanner } from '../pwa/InstallBanner';

function TodaySkeleton() {
  return (
    <LoadingRegion label="Loading today">
      <Skeleton className="mb-2 h-4 w-40" />
      <Skeleton className="mb-4 h-12 w-64" />
      <Skeleton className="mb-4 h-80 w-full" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    </LoadingRegion>
  );
}

/** "CHEST + TRICEPS" style title with gold plus signs. */
function HeroTitle({ names }: { names: string[] }) {
  return (
    <h1 className="hero-title text-[2.6rem] sm:text-5xl">
      {names.map((n, i) => (
        <span key={n}>
          {i > 0 && <span className="text-accent-fg"> + </span>}
          {n}
        </span>
      ))}
    </h1>
  );
}

/** Exercises for today's muscles with your best set, in the style of a gym board. */
function TodaysLifts({ muscles }: { muscles: Muscle[] }) {
  const copy = useCopy();
  const prs = usePrs();
  const slugs = useMemo(() => new Set(muscles.map((m) => m.slug)), [muscles]);
  const bests = useMemo(
    () => bestByExercise((prs.data ?? []).filter((p) => slugs.has(p.muscle))),
    [prs.data, slugs],
  );

  // Exercises with a PR first; then suggestions so the board is never empty.
  const rows = useMemo(() => {
    const out: Array<{ key: string; exercise: string; value: string | null }> = bests.map((b) => ({
      key: b.key,
      exercise: b.exercise,
      value: formatSet(b.best),
    }));
    const have = new Set(bests.map((b) => b.exercise.toLowerCase()));
    for (const m of muscles) {
      for (const ex of EXERCISE_SUGGESTIONS[m.slug]?.slice(0, 2) ?? []) {
        if (!have.has(ex.toLowerCase())) {
          out.push({ key: `${m.slug}:${ex}`, exercise: ex, value: null });
          have.add(ex.toLowerCase());
        }
      }
    }
    return out.slice(0, 8);
  }, [bests, muscles]);

  return (
    <section aria-labelledby="todays-lifts" className="mb-6">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 id="todays-lifts" className="text-2xl">
          {copy.todaysLifts}
        </h2>
        <Link
          to="/prs"
          className="inline-flex min-h-11 items-center font-semibold text-accent-fg underline-offset-4 hover:underline"
        >
          My PRs
        </Link>
      </div>
      <Card padded={false} className="overflow-hidden">
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.key} className="flex items-end gap-2 px-4 py-3">
              <span
                aria-hidden="true"
                className="mb-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-accent"
              />
              <span className="min-w-0 font-semibold">{r.exercise}</span>
              <span
                aria-hidden="true"
                className="mb-1.5 min-w-4 flex-1 border-b-2 border-dotted border-accent/50"
              />
              <span className="shrink-0 whitespace-nowrap text-right font-display text-lg font-bold tabular">
                {r.value ?? <span className="text-sm font-medium text-muted">No PR yet</span>}
              </span>
            </li>
          ))}
        </ul>
      </Card>
      {bests.length === 0 && <p className="mt-2 text-sm text-muted">{copy.todaysLiftsEmpty}</p>}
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

  const save = (next: { muscles?: string[]; excused?: boolean }) =>
    void saveDay(queryClient, today, {
      muscles: next.muscles ?? day.muscles,
      excused: next.excused ?? day.excused,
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
  const doneNames = muscles.data.filter((m) => day.muscles.includes(m.slug)).map((m) => m.name);
  const pendingNames = planned.filter((m) => !day.muscles.includes(m.slug)).map((m) => m.name);
  const summary = `Body map. Done: ${doneNames.join(', ') || 'none'}. Still to do: ${
    day.excused ? 'none, today is excused' : pendingNames.join(', ') || 'none'
  }.`;

  if (!plan.data.plan) {
    return (
      <>
        <p className="font-medium text-muted">{longDate(today)}</p>
        <h1 className="hero-title mb-5 text-[2.6rem]">Today</h1>
        <Card className="card-glow flex flex-col items-center gap-4 py-8 text-center">
          <Mascot className="h-28 w-28" />
          <p className="font-display text-2xl font-bold">{copy.emptyPlan}</p>
          <Link
            to="/plan"
            className="inline-flex min-h-12 items-center rounded-xl bg-accent px-5 font-semibold text-accent-ink active:brightness-90"
          >
            {copy.emptyPlanAction}
          </Link>
        </Card>
      </>
    );
  }

  return (
    <>
      <header className="mb-4">
        <p className="font-medium text-muted">{longDate(today)}</p>
        {planned.length > 0 && !day.excused ? (
          <HeroTitle names={planned.map((m) => m.name)} />
        ) : (
          <h1 className="hero-title text-[2.6rem]">{day.excused ? 'Excused' : 'Rest day'}</h1>
        )}
      </header>

      <InstallBanner />

      <Card className="card-glow mb-4 px-3 pb-4 pt-5">
        <BodyMap states={states} onToggle={day.excused ? undefined : onToggle} summary={summary} />
        {planned.length > 0 && !day.excused && (
          <div className="mt-4 px-1">
            <p id="progress" className="font-display text-xl font-bold tabular" aria-live="polite">
              {allDone ? (
                <>
                  {copy.allDoneToday}{' '}
                  <span className="text-muted">
                    ({doneCount} of {planned.length} done)
                  </span>
                </>
              ) : (
                copy.progressToday({ count: doneCount, total: planned.length })
              )}
            </p>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-label="Muscles done today"
              aria-valuemin={0}
              aria-valuemax={planned.length}
              aria-valuenow={doneCount}
              aria-valuetext={`${doneCount} of ${planned.length} done`}
            >
              <div
                className="h-full rounded-full bg-accent transition-[width]"
                style={{ width: `${(doneCount / planned.length) * 100}%` }}
              />
            </div>
          </div>
        )}
      </Card>

      {day.excused ? (
        <Card className="mb-4 flex flex-col gap-3">
          <p className="font-display text-2xl font-bold">{copy.excusedToday}</p>
          <Button onClick={() => save({ excused: false })}>{copy.unexcuseToday}</Button>
        </Card>
      ) : planned.length === 0 ? (
        <Card className="mb-4 flex items-center gap-4">
          <Mascot className="h-20 w-20 shrink-0" />
          <p className="font-display text-2xl font-bold">{copy.restDay}</p>
        </Card>
      ) : (
        <ul className="mb-4 flex flex-col gap-3" aria-label="Today’s muscles">
          {planned.map((m) => (
            <li key={m.slug}>
              <MuscleToggle
                name={m.name}
                done={day.muscles.includes(m.slug)}
                onToggle={() => onToggle(m.slug)}
                {...(day.extras.includes(m.slug) ? { badge: copy.catchUpBadge } : {})}
              />
            </li>
          ))}
        </ul>
      )}

      {!day.excused && (
        <div className="mb-6 grid grid-cols-[3fr_2fr] gap-3">
          {planned.length > 0 && (
            <Button
              variant="primary"
              disabled={allDone}
              onClick={() => {
                tick();
                save({ muscles: [...new Set([...day.muscles, ...day.planned])] });
              }}
            >
              {copy.markAllDone}
            </Button>
          )}
          <Button
            className={planned.length === 0 ? 'col-span-2' : undefined}
            onClick={() => save({ excused: true })}
          >
            {copy.excuseToday}
          </Button>
        </div>
      )}

      <CatchUpCard />

      {planned.length > 0 && !day.excused && <TodaysLifts muscles={planned} />}

      {!day.excused && (
        <section className="mb-4">
          <Button
            block
            aria-expanded={showExtras || loggedExtras.length > 0}
            onClick={() => setShowExtras((v) => !v)}
            className="justify-between"
          >
            {planned.length === 0 ? 'Trained anyway?' : 'Other muscles'}
            {loggedExtras.length > 0 && ` (${loggedExtras.length} logged)`}
          </Button>
          {(showExtras || loggedExtras.length > 0) && (
            <>
              {loggedExtras.length > 0 && <p className="my-2 text-muted">{copy.unplannedExtras}</p>}
              <ul className="mt-2 grid grid-cols-2 gap-2">
                {extras.map((m) => (
                  <li key={m.slug}>
                    <MuscleToggle
                      size="sm"
                      name={m.name}
                      done={day.muscles.includes(m.slug)}
                      onToggle={() => onToggle(m.slug)}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </>
  );
}
