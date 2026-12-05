import { useMemo, useState } from 'react';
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

/**
 * Catch-up plan for this week's missed muscles. Every suggestion comes from the shared planner
 * (packages/shared/src/catchup.ts) and shows its reasons; nothing is added until accepted.
 */
export function CatchUpCard({ bare = false }: { bare?: boolean } = {}) {
  const copy = useCopy();
  const toast = useToast();
  const queryClient = useQueryClient();
  const catchUp = useCatchUp();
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

  return (
    <Shell bare={bare} title={copy.catchUpTitle}>
      <p className="mb-4 text-muted">{copy.catchUpIntro({ muscles: missedNames })}</p>

      {byDate.length > 0 && (
        <ol className="mb-4 flex flex-col gap-3">
          {byDate.map(([date, items]) => (
            <li key={date} className="rounded-xl border border-line bg-surface p-3">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <span className="font-display text-xl font-bold">{dayLabel(date, data.today)}</span>
                <span className="text-sm text-muted">
                  {items[0]?.restDay ? 'Rest day' : `With ${items[0]?.joins.join(', ')}`}
                </span>
              </div>
              <ul className="flex flex-col gap-2">
                {items.map((s) => {
                  const id = `${s.date}:${s.slug}`;
                  return (
                    <li key={id}>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-accent px-3 py-1 font-semibold text-accent-ink">
                          + {s.name}
                        </span>
                        <span className="flex-1" />
                        <Button
                          variant="ghost"
                          aria-expanded={open === id}
                          aria-controls={`why-${id}`}
                          onClick={() => setOpen(open === id ? null : id)}
                        >
                          Why?
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={busy}
                          aria-label={`Skip ${s.name} this week`}
                          onClick={() => dismiss.mutate(s.slug)}
                        >
                          Skip
                        </Button>
                      </div>
                      {open === id && (
                        <ul id={`why-${id}`} className="mt-2 list-disc pl-5 text-sm text-muted">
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
      )}

      {data.suggestions.length > 0 && (
        <Button
          variant="primary"
          block
          disabled={busy}
          onClick={() =>
            accept.mutate(data.suggestions.map((s) => ({ date: s.date, muscle: s.slug })))
          }
        >
          {accept.isPending ? 'Booking…' : copy.catchUpAccept}
        </Button>
      )}

      {data.scheduled.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2" aria-label="Booked catch-ups">
          {data.scheduled.map((s) => (
            <li key={s.slug} className="flex items-center justify-between gap-2">
              <span>
                <span className="font-semibold">{s.name}</span>{' '}
                <span className="text-muted">booked for {dayLabel(s.date, data.today)}</span>
              </span>
              <Button
                variant="ghost"
                disabled={busy}
                aria-label={`Undo ${s.name} catch-up`}
                onClick={() => undo.mutate({ date: s.date, muscle: s.slug })}
              >
                Undo
              </Button>
            </li>
          ))}
        </ul>
      )}

      {data.unplaced.length > 0 && (
        <div className="mt-4 rounded-xl border border-line bg-surface-2 p-3">
          {data.suggestions.length === 0 && (
            <p className="mb-2 font-semibold">{copy.catchUpNothingFits}</p>
          )}
          <ul className="flex flex-col gap-1 text-sm">
            {data.unplaced.map((u) => (
              <li key={u.slug}>
                <span className="font-semibold">{u.name}:</span>{' '}
                <span className="text-muted">{u.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.notNeeded.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 text-sm text-muted">
          {data.notNeeded.map((n) => (
            <li key={n.slug}>
              <span className="font-semibold text-ink">{n.name}:</span> {n.reason}
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

/** Card chrome with a title, or nothing (when shown inside a sheet that has its own title). */
function Shell({
  bare,
  title,
  children,
}: {
  bare: boolean;
  title: string;
  children: React.ReactNode;
}) {
  if (bare) return <div>{children}</div>;
  return (
    <section aria-labelledby="catchup-title" className="mb-6">
      <Card className="card-glow">
        <h2 id="catchup-title" className="hero-title mb-1 text-2xl">
          {title}
        </h2>
        {children}
      </Card>
    </section>
  );
}
