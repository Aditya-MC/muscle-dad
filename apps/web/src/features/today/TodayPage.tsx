import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { DayEntry, Muscle } from '@muscle-dad/shared';
import { Mascot } from '../../components/Mascot';
import { MuscleToggle } from '../../components/MuscleToggle';
import { Button, Card, ErrorState, LoadingRegion, Skeleton } from '../../components/ui';
import { saveDay, toggle } from '../../data/days';
import { useLogs, useMuscles, usePlan, useToday } from '../../data/queries';
import { useCopy } from '../../lib/copy';
import { longDate } from '../../lib/dates';
import { tick } from '../../lib/haptics';
import { InstallBanner } from '../pwa/InstallBanner';

function TodaySkeleton() {
  return (
    <LoadingRegion label="Loading today">
      <Skeleton className="mb-2 h-5 w-40" />
      <Skeleton className="mb-6 h-10 w-56" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    </LoadingRegion>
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
  const day: DayEntry =
    logs.data.days.find((d) => d.date === today) ??
    ({
      date: today,
      planned: [],
      muscles: [],
      excused: false,
      note: null,
      logged: false,
      updatedAt: null,
    } as DayEntry);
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

  const header = (
    <header className="mb-5">
      <p className="font-medium text-muted">{longDate(today)}</p>
      <h1 className="text-4xl">Today</h1>
    </header>
  );

  if (!plan.data.plan) {
    return (
      <>
        {header}
        <Card className="flex flex-col items-center gap-4 py-8 text-center">
          <Mascot className="h-28 w-28" />
          <p className="font-display text-2xl font-bold">{copy.emptyPlan}</p>
          <Link
            to="/plan"
            className="inline-flex min-h-12 items-center rounded-[10px] bg-accent px-5 font-semibold text-accent-ink active:brightness-90"
          >
            {copy.emptyPlanAction}
          </Link>
        </Card>
      </>
    );
  }

  return (
    <>
      {header}
      <InstallBanner />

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
        <>
          <section aria-labelledby="progress" className="mb-4">
            <p id="progress" className="font-display text-2xl font-bold tabular" aria-live="polite">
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
              className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-label="Muscles done today"
              aria-valuemin={0}
              aria-valuemax={planned.length}
              aria-valuenow={doneCount}
              aria-valuetext={`${doneCount} of ${planned.length} done`}
            >
              <div
                className="h-full rounded-full bg-good transition-[width]"
                style={{ width: `${(doneCount / planned.length) * 100}%` }}
              />
            </div>
          </section>
          <ul className="mb-4 flex flex-col gap-3">
            {planned.map((m) => (
              <li key={m.slug}>
                <MuscleToggle
                  name={m.name}
                  done={day.muscles.includes(m.slug)}
                  onToggle={() => onToggle(m.slug)}
                />
              </li>
            ))}
          </ul>
        </>
      )}

      {!day.excused && (
        <div className="mb-6 grid grid-cols-2 gap-3">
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
              {loggedExtras.length > 0 && <p className="mb-2 text-muted">{copy.unplannedExtras}</p>}
              <ul className="grid grid-cols-2 gap-2">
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
