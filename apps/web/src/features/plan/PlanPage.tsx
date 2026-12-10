import { useEffect, useMemo, useState } from 'react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import {
  WEEKDAY_NAMES,
  routineFromMuscles,
  routineMuscles,
  type Muscle,
  type Plan,
  type PlanResponse,
  type Routine,
} from '@muscle-dad/shared';
import { useToast } from '../../components/Toast';
import { Button, Card, ErrorState, LoadingRegion, PageHeader, Skeleton } from '../../components/ui';
import { keys, useMuscles, usePlan, usePlanHistory } from '../../data/queries';
import { api, ApiError, NetworkError } from '../../lib/api';
import { useCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';
import { formatDate } from '../../lib/dates';
import { ChevronRight } from '../../shell/icons';
import { RoutineSheet } from './RoutineSheet';
import { SplitPicker } from './SplitPicker';

type Week = (Routine | null)[];

/** A plan as a week of routines. Muscles-only days from older plans get starter exercises. */
function weekOf(plan: Plan | null, muscles: Muscle[]): Week {
  const names = new Map(muscles.map((m) => [m.slug, m.name]));
  return Array.from({ length: 7 }, (_, i) => {
    const routine = plan?.routines[i];
    if (routine) return routine;
    const slugs = plan?.days[i] ?? [];
    return slugs.length
      ? routineFromMuscles(
          slugs,
          slugs.map((s) => names.get(s) ?? s),
        )
      : null;
  });
}

/** Ready to send: blank names get one from their muscles. */
function forSave(week: Week, muscles: Muscle[]): Week {
  const names = new Map(muscles.map((m) => [m.slug, m.name]));
  return week.map((r) =>
    r
      ? {
          ...r,
          name:
            r.name.trim() ||
            routineMuscles(r)
              .map((m) => names.get(m) ?? m)
              .join(' + ')
              .slice(0, 40),
        }
      : null,
  );
}

export default function PlanPage() {
  const copy = useCopy();
  const toast = useToast();
  const queryClient = useQueryClient();
  const plan = usePlan();
  const muscles = useMuscles();
  const [draft, setDraft] = useState<Week | null>(null);
  const [picking, setPicking] = useState(false);
  // A first-time user sees the split picker until they pick something (even "from scratch").
  const [started, setStarted] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);

  const saved = useMemo(
    () => (plan.data && muscles.data ? weekOf(plan.data.plan, muscles.data) : null),
    [plan.data, muscles.data],
  );
  useEffect(() => {
    if (saved && draft === null) setDraft(saved);
  }, [saved, draft]);

  const save = useMutation({
    mutationFn: (routines: Week) =>
      api<PlanResponse>('/plan', { method: 'PUT', body: { routines } }),
    onSuccess: (res) => {
      queryClient.setQueryData(keys.plan, res);
      setDraft(weekOf(res.plan, muscles.data ?? []));
      void queryClient.invalidateQueries({ queryKey: keys.planHistory });
      void queryClient.invalidateQueries({ queryKey: keys.logsAll });
      void queryClient.invalidateQueries({ queryKey: keys.statsAll });
      void queryClient.invalidateQueries({ queryKey: keys.catchUpAll });
      toast.show(copy.planSaved, 'good');
    },
    onError: (err) => {
      toast.show(
        err instanceof NetworkError
          ? 'Can’t save the plan offline. Try again when you’re connected.'
          : err instanceof ApiError
            ? err.message
            : copy.genericError,
        'bad',
      );
    },
  });

  if (!plan.data || !muscles.data || !draft || !saved) {
    if (plan.isError || muscles.isError) {
      return (
        <ErrorState
          message={copy.loadFailed}
          retryLabel={copy.retry}
          onRetry={() => {
            void plan.refetch();
            void muscles.refetch();
          }}
        />
      );
    }
    return (
      <LoadingRegion label="Loading plan">
        <Skeleton className="mb-4 h-9 w-32" />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="mb-3 h-20" />
        ))}
      </LoadingRegion>
    );
  }

  const hasPlan = Boolean(plan.data.plan);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const emptyDay = draft.findIndex((r) => r && routineMuscles(r).length === 0);
  const names = new Map(muscles.data.map((m) => [m.slug, m.name]));

  if (picking || (!hasPlan && !started)) {
    return (
      <>
        <PageHeader title={copy.planTitle} />
        <SplitPicker
          onPick={(week) => {
            setDraft(week);
            setPicking(false);
            setStarted(true);
          }}
          {...(hasPlan || started ? { onCancel: () => setPicking(false) } : {})}
        />
      </>
    );
  }

  const editingRoutine = editing === null ? null : (draft[editing] ?? null);

  return (
    <>
      <PageHeader title={copy.planTitle}>
        <Button variant="ghost" className="text-muted" onClick={() => setPicking(true)}>
          {copy.planChangeSplit}
        </Button>
      </PageHeader>
      <p className="mb-4 text-muted">
        {copy.planTapDay} {copy.planNote}
      </p>

      <ol className="flex flex-col gap-2">
        {WEEKDAY_NAMES.map((day, i) => {
          const r = draft[i] ?? null;
          const musclesText = routineMuscles(r)
            .map((m) => names.get(m) ?? m)
            .join(', ');
          return (
            <li key={day}>
              <button
                type="button"
                onClick={() => setEditing(i)}
                className={cx(
                  'flex min-h-18 w-full items-center gap-3 rounded-lg px-4 py-3 text-left active:brightness-125',
                  r ? 'bg-surface' : 'bg-surface/50',
                )}
              >
                <span className="w-11 shrink-0 font-display text-lg font-bold italic text-muted">
                  {day.slice(0, 3)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cx('block truncate font-semibold', !r && 'text-muted')}>
                    {r ? r.name || musclesText || 'Untitled' : copy.routineRestDay}
                  </span>
                  {r && (
                    <span className="block truncate text-sm text-muted">
                      {musclesText || 'No muscle groups yet'}
                      {r.exercises.length > 0 &&
                        ` · ${r.exercises.length} exercise${r.exercises.length === 1 ? '' : 's'}`}
                    </span>
                  )}
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted" />
              </button>
            </li>
          );
        })}
      </ol>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 mt-4 md:bottom-4">
        <div className="flex flex-col gap-2 rounded-xl bg-surface-2 p-2">
          {dirty && emptyDay >= 0 && (
            <p role="status" className="px-2 pt-1 text-sm text-muted">
              Pick a muscle group for {WEEKDAY_NAMES[emptyDay]}, or make it a rest day.
            </p>
          )}
          <div className="flex gap-2">
            <Button
              variant="primary"
              className="flex-1 rounded-lg!"
              disabled={!dirty || save.isPending || emptyDay >= 0}
              onClick={() => save.mutate(forSave(draft, muscles.data))}
            >
              {save.isPending ? 'Saving…' : dirty ? 'Save plan' : 'Plan saved'}
            </Button>
            {dirty && (
              <Button
                className="rounded-lg!"
                onClick={() => setDraft(saved)}
                disabled={save.isPending}
              >
                Undo
              </Button>
            )}
          </div>
        </div>
      </div>

      <RoutineSheet
        open={editing !== null}
        dayName={editing === null ? '' : (WEEKDAY_NAMES[editing] ?? '')}
        routine={editingRoutine}
        muscles={muscles.data}
        onChange={(r) => setDraft((d) => (d ?? []).map((x, i) => (i === editing ? r : x)) as Week)}
        onClose={() => setEditing(null)}
      />

      <PlanHistory muscles={muscles.data} />
    </>
  );
}

function PlanHistory({ muscles }: { muscles: Muscle[] }) {
  const copy = useCopy();
  const history = usePlanHistory();
  const names = new Map(muscles.map((m) => [m.slug, m.name]));
  if (history.isPending) return <Skeleton className="mt-6 h-24" />;
  if (history.isError || history.data.versions.length === 0) return null;
  return (
    <section className="mt-8" aria-labelledby="plan-history">
      <h2 id="plan-history" className="mb-3 text-2xl">
        {copy.planHistory}
      </h2>
      <ol className="flex flex-col gap-3">
        {history.data.versions.map((v, i) => (
          <li key={v.versionId}>
            <Card>
              <p className="mb-1 font-semibold">
                {i === 0 ? 'Current plan, from ' : 'From '}
                {formatDate(v.effectiveFrom, { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
              <dl className="grid grid-cols-[3rem_1fr] gap-x-2 text-sm">
                {v.days.map((day, wd) => (
                  <div key={wd} className="contents">
                    <dt className="font-semibold text-muted">{WEEKDAY_NAMES[wd]?.slice(0, 3)}</dt>
                    <dd>
                      {v.routines[wd]?.name ??
                        (day.length ? day.map((s) => names.get(s) ?? s).join(', ') : 'Rest')}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          </li>
        ))}
      </ol>
    </section>
  );
}
