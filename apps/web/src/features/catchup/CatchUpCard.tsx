import { useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CatchUpResponse } from '@muscle-dad/shared';
import { useToast } from '../../components/Toast';
import { Button, Card } from '../../components/ui';
import { keys, useCatchUp } from '../../data/queries';
import { api, ApiError, NetworkError } from '../../lib/api';
import { useCopy } from '../../lib/copy';
import { formatDate } from '../../lib/dates';

type Suggestion = CatchUpResponse['suggestions'][number];

function dayLabel(date: string, today: string): string {
  if (date === today) return 'Today';
  return formatDate(date, { weekday: 'long' });
}

function errorText(err: unknown, fallback: string): string {
  if (err instanceof NetworkError) return 'You’re offline. Catch-ups save when you’re connected.';
  if (err instanceof ApiError) return err.message;
  return fallback;
}

/** "Already planned for Saturday." -> "Planned Saturday", for the compact covered list. */
function shortStatus(reason: string): string {
  return reason
    .replace(/^Already on today’s plan\.?$/, 'On today’s plan')
    .replace(/^Already planned for (\w+)\.?$/, 'Planned $1');
}

/**
 * Catch-up plan for this week's missed muscles. Every suggestion comes from the shared planner
 * (packages/shared/src/catchup.ts) and keeps its reasons behind "Why?"; nothing is added until
 * accepted. When something won't fit safely, the person can choose to push it and see that plan.
 */
export function CatchUpCard({ bare = false }: { bare?: boolean } = {}) {
  const copy = useCopy();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [stretch, setStretch] = useState(false);
  const catchUp = useCatchUp(stretch);
  const [open, setOpen] = useState<string | null>(null);

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.catchUpAll }),
      queryClient.invalidateQueries({ queryKey: keys.logsAll }),
      queryClient.invalidateQueries({ queryKey: keys.statsAll }),
    ]);

  const accept = useMutation({
    mutationFn: (items: Array<{ date: string; muscle: string }>) =>
      api('/catchup/accept', { method: 'POST', body: { items } }),
    onSuccess: async () => {
      await invalidate();
      setStretch(false);
      toast.show(copy.catchUpAccepted, 'good');
    },
    onError: (err) => toast.show(errorText(err, copy.genericError), 'bad'),
  });
  const dismiss = useMutation({
    mutationFn: (muscle: string) => api('/catchup/dismiss', { method: 'POST', body: { muscle } }),
    onSuccess: invalidate,
    onError: (err) => toast.show(errorText(err, copy.genericError), 'bad'),
  });
  const undo = useMutation({
    mutationFn: (item: { date: string; muscle: string }) =>
      api('/catchup/accept', { method: 'DELETE', body: item }),
    onSuccess: invalidate,
    onError: (err) => toast.show(errorText(err, copy.genericError), 'bad'),
  });

  const byDate = useMemo(() => {
    const map = new Map<string, Suggestion[]>();
    for (const s of catchUp.data?.suggestions ?? [])
      map.set(s.date, [...(map.get(s.date) ?? []), s]);
    return [...map.entries()];
  }, [catchUp.data]);

  const data = catchUp.data;
  if (!data) return null; // loading or failed: Today stays usable; the card is extra help
  // Everything missed this week, including what's already booked or coming up anyway.
  const missedNames = [
    ...data.missed.map((m) => m.name),
    ...data.scheduled.map((m) => m.name),
    ...data.notNeeded.map((m) => m.name),
  ];
  if (missedNames.length === 0) return null;

  const busy = accept.isPending || dismiss.isPending || undo.isPending;
  const unplacedNames = data.unplaced.map((u) => u.name);
  const covered = data.scheduled.length + data.notNeeded.length > 0;

  return (
    <Shell bare={bare} title={copy.catchUpTitle}>
      <div className="flex flex-col gap-6">
        <p className="text-muted">{copy.catchUpIntro({ muscles: missedNames })}</p>

        {/* Can't fit safely: say so plainly and offer to push it. */}
        {data.canStretch && (
          <div className="rounded-lg bg-surface-2 p-4">
            <p className="font-semibold">{copy.catchUpNoSafeFit({ muscles: unplacedNames })}</p>
            {data.unplaced.length === 1 && (
              <p className="mt-1 text-sm text-muted">{data.unplaced[0]?.reason}</p>
            )}
            <p className="mt-4 font-medium">{copy.catchUpStretchAsk}</p>
            <Button
              variant={data.suggestions.length ? 'secondary' : 'primary'}
              block
              className="mt-2 min-h-12 rounded-lg!"
              onClick={() => setStretch(true)}
            >
              {copy.catchUpStretchShow}
            </Button>
          </div>
        )}

        {data.stretched && (
          <div className="flex flex-col gap-1">
            <p className="text-sm text-warn-ink">{copy.catchUpStretchNote}</p>
            <button
              type="button"
              className="min-h-11 self-start text-sm font-semibold text-muted underline underline-offset-4"
              onClick={() => setStretch(false)}
            >
              {copy.catchUpStretchBack}
            </button>
          </div>
        )}

        {byDate.length > 0 && (
          <section aria-labelledby="catchup-plan">
            <h3 id="catchup-plan" className="mb-3 text-lg">
              {copy.catchUpPlanHeading}
            </h3>
            <ol className="flex flex-col gap-3">
              {byDate.map(([date, items]) => (
                <li key={date} className="rounded-lg bg-surface-2 p-4">
                  <div className="mb-3">
                    <p className="font-display text-xl font-bold italic">
                      {dayLabel(date, data.today)}
                    </p>
                    <p className="text-sm text-muted">
                      {items[0]?.restDay
                        ? 'Rest day'
                        : `With ${items[0]?.joins.join(', ').toLowerCase()}`}
                    </p>
                  </div>
                  <ul className="flex flex-col gap-3">
                    {items.map((s) => {
                      const id = `${s.date}:${s.slug}`;
                      return (
                        <li key={id}>
                          <div className="flex items-center gap-1">
                            <span className="rounded-md bg-accent px-3 py-1.5 font-semibold text-accent-ink">
                              + {s.name}
                            </span>
                            <span className="flex-1" />
                            <Button
                              variant="ghost"
                              className="px-3 text-sm text-muted"
                              aria-expanded={open === id}
                              aria-controls={`why-${id}`}
                              onClick={() => setOpen(open === id ? null : id)}
                            >
                              Why?
                            </Button>
                            <Button
                              variant="ghost"
                              className="px-3 text-sm text-muted"
                              disabled={busy}
                              aria-label={`Skip ${s.name} this week`}
                              onClick={() => dismiss.mutate(s.slug)}
                            >
                              Skip
                            </Button>
                          </div>
                          {s.stretch.length > 0 && (
                            <ul className="mt-2 flex flex-col gap-1 text-sm text-warn-ink">
                              {s.stretch.map((note) => (
                                <li key={note} className="flex gap-2">
                                  <span aria-hidden="true">!</span>
                                  <span>{note}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                          {open === id && (
                            <ul
                              id={`why-${id}`}
                              className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm text-muted"
                            >
                              {[
                                ...(data.missed.find((m) => m.slug === s.slug)?.reasons ?? []),
                                ...s.reasons,
                              ].map((r) => (
                                <li key={r}>{r}</li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ol>
            <Button
              variant="primary"
              block
              className="mt-4 min-h-12 rounded-lg!"
              disabled={busy}
              onClick={() =>
                accept.mutate(data.suggestions.map((s) => ({ date: s.date, muscle: s.slug })))
              }
            >
              {accept.isPending ? 'Booking…' : copy.catchUpAccept}
            </Button>
          </section>
        )}

        {/* Unplaced with nothing more to try (or still unplaced after pushing it). */}
        {!data.canStretch && data.unplaced.length > 0 && (
          <div className="rounded-lg bg-surface-2 p-4 text-sm">
            <p className="font-semibold">
              {data.stretched
                ? copy.catchUpStillNoFit({ muscles: unplacedNames })
                : copy.catchUpNoSafeFit({ muscles: unplacedNames })}
            </p>
            {data.unplaced.length === 1 && (
              <p className="mt-1 text-muted">{data.unplaced[0]?.reason}</p>
            )}
          </div>
        )}

        {covered && (
          <section aria-labelledby="catchup-covered">
            <h3 id="catchup-covered" className="mb-2 text-lg">
              {copy.catchUpCoveredHeading}
            </h3>
            <ul className="flex flex-col">
              {data.scheduled.map((s) => (
                <Row key={s.slug} name={s.name}>
                  <span>Booked {dayLabel(s.date, data.today)}</span>
                  <Button
                    variant="ghost"
                    className="px-3 text-sm"
                    disabled={busy}
                    aria-label={`Undo ${s.name} catch-up`}
                    onClick={() => undo.mutate({ date: s.date, muscle: s.slug })}
                  >
                    Undo
                  </Button>
                </Row>
              ))}
              {data.notNeeded.map((n) => (
                <Row key={n.slug} name={n.name}>
                  <span>{shortStatus(n.reason)}</span>
                </Row>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Shell>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <li className="flex min-h-11 items-center justify-between gap-3 border-b border-line py-1 last:border-b-0">
      <span className="font-semibold">{name}</span>
      <span className="flex items-center gap-1 text-sm text-muted">{children}</span>
    </li>
  );
}

/** Card chrome with a title, or nothing (when shown inside a sheet that has its own title). */
function Shell({ bare, title, children }: { bare: boolean; title: string; children: ReactNode }) {
  if (bare) return <div>{children}</div>;
  return (
    <section aria-labelledby="catchup-title" className="mb-6">
      <Card>
        <h2 id="catchup-title" className="hero-title mb-3 text-2xl">
          {title}
        </h2>
        {children}
      </Card>
    </section>
  );
}
