import { useEffect, useMemo, useState } from 'react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { WEEKDAY_NAMES, type Muscle, type PlanResponse } from '@muscle-dad/shared';
import { useToast } from '../../components/Toast';
import { Button, Card, ErrorState, LoadingRegion, PageHeader, Skeleton } from '../../components/ui';
import { keys, useMuscles, usePlan, usePlanHistory } from '../../data/queries';
import { api, ApiError, NetworkError } from '../../lib/api';
import { useCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';
import { formatDate } from '../../lib/dates';
import { tick } from '../../lib/haptics';
import { CheckIcon } from '../../shell/icons';
import { MUSCLE_INK, muscleColor } from '../../lib/muscleColors';

const EMPTY_WEEK = (): string[][] => Array.from({ length: 7 }, () => []);

function sameWeek(a: string[][], b: string[][]): boolean {
  return a.every((day, i) => {
    const other = b[i] ?? [];
    return day.length === other.length && day.every((s) => other.includes(s));
  });
}

export default function PlanPage() {
  const copy = useCopy();
  const toast = useToast();
  const queryClient = useQueryClient();
  const plan = usePlan();
  const muscles = useMuscles();
  const [draft, setDraft] = useState<string[][] | null>(null);

  const saved = useMemo(() => plan.data?.plan?.days ?? EMPTY_WEEK(), [plan.data]);
  useEffect(() => {
    if (plan.data && draft === null) setDraft(saved.map((d) => [...d]));
  }, [plan.data, saved, draft]);

  const save = useMutation({
    mutationFn: (days: string[][]) => api<PlanResponse>('/plan', { method: 'PUT', body: { days } }),
    onSuccess: (res) => {
      queryClient.setQueryData(keys.plan, res);
      setDraft(res.plan?.days.map((d) => [...d]) ?? EMPTY_WEEK());
      void queryClient.invalidateQueries({ queryKey: keys.planHistory });
      void queryClient.invalidateQueries({ queryKey: keys.logsAll });
      void queryClient.invalidateQueries({ queryKey: keys.statsAll });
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

  if (!plan.data || !muscles.data || !draft) {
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
          <Skeleton key={i} className="mb-3 h-28" />
        ))}
      </LoadingRegion>
    );
  }

  const dirty = !sameWeek(draft, saved) || !sameWeek(saved, draft);
  const toggleMuscle = (weekday: number, slug: string) => {
    tick();
    setDraft((d) =>
      (d ?? EMPTY_WEEK()).map((day, i) =>
        i !== weekday ? day : day.includes(slug) ? day.filter((s) => s !== slug) : [...day, slug],
      ),
    );
  };

  return (
    <>
      <PageHeader title={copy.planTitle} />
      {!plan.data.plan && <p className="mb-3 font-display text-2xl font-bold">{copy.emptyPlan}</p>}
      <Card className="mb-4 border-accent bg-accent-soft">
        <p className="font-medium">{copy.planNote}</p>
      </Card>

      <ol className="flex flex-col gap-3">
        {WEEKDAY_NAMES.map((name, weekday) => (
          <li key={name}>
            <WeekdayCard
              name={name}
              muscles={muscles.data}
              selected={draft[weekday] ?? []}
              onToggle={(slug) => toggleMuscle(weekday, slug)}
            />
          </li>
        ))}
      </ol>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 mt-4 md:bottom-4">
        <div className="flex gap-2 rounded-xl border border-line bg-surface p-2">
          <Button
            variant="primary"
            className="flex-1"
            disabled={!dirty || save.isPending}
            onClick={() =>
              save.mutate(
                draft.map((d) => muscles.data.filter((m) => d.includes(m.slug)).map((m) => m.slug)),
              )
            }
          >
            {save.isPending ? 'Saving…' : dirty ? 'Save plan' : 'Plan saved'}
          </Button>
          {dirty && (
            <Button onClick={() => setDraft(saved.map((d) => [...d]))} disabled={save.isPending}>
              Undo changes
            </Button>
          )}
        </div>
      </div>

      <PlanHistory muscles={muscles.data} />
    </>
  );
}

function WeekdayCard({
  name,
  muscles,
  selected,
  onToggle,
}: {
  name: string;
  muscles: Muscle[];
  selected: string[];
  onToggle: (slug: string) => void;
}) {
  const copy = useCopy();
  const headingId = `plan-${name}`;
  return (
    <Card>
      <div className="mb-2 flex items-baseline justify-between">
        <h2 id={headingId} className="text-2xl">
          {name}
        </h2>
        <span className="text-sm font-medium text-muted">
          {selected.length === 0
            ? copy.restDayChip
            : `${selected.length} muscle${selected.length === 1 ? '' : 's'}`}
        </span>
      </div>
      <div role="group" aria-labelledby={headingId} className="flex flex-wrap gap-2">
        {muscles.map((m) => {
          const on = selected.includes(m.slug);
          return (
            <button
              key={m.slug}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(m.slug)}
              style={
                on
                  ? {
                      background: muscleColor(m.slug),
                      borderColor: muscleColor(m.slug),
                      color: MUSCLE_INK,
                    }
                  : undefined
              }
              className={cx(
                'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 font-semibold active:scale-95',
                !on && 'border-line bg-surface-2 text-ink',
              )}
            >
              {on && <CheckIcon className="h-4 w-4" />}
              {m.name}
            </button>
          );
        })}
      </div>
    </Card>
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
                    <dd>{day.length ? day.map((s) => names.get(s) ?? s).join(', ') : 'Rest'}</dd>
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
