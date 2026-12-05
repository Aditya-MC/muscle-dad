import { WEEKDAY_SHORT } from '@muscle-dad/shared';
import { Card } from '../../components/ui';
import { useCatchUp, useMuscles } from '../../data/queries';
import { useCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';

/**
 * What the planner learned from the last 8 weeks: which days you show up, how much you finish,
 * weak spots and strengths. Shown so its catch-up choices are never a black box.
 */
export function ProfileCard({ catchUp }: { catchUp: { scheduled: number; done: number } }) {
  const copy = useCopy();
  const result = useCatchUp();
  const muscles = useMuscles();
  if (!result.data || !muscles.data) return null;
  const p = result.data.profile;
  const names = new Map(muscles.data.map((m) => [m.slug, m.name]));
  const list = (slugs: string[]) => slugs.map((s) => names.get(s) ?? s).join(', ');

  return (
    <Card className="mb-6">
      <h2 className="mb-3 text-xl">{copy.profileTitle}</h2>
      <dl className="grid gap-3 text-sm">
        <div>
          <dt className="mb-1 font-semibold">Days you show up</dt>
          <dd>
            <ul className="grid grid-cols-7 gap-1" aria-label="Attendance by weekday">
              {p.weekdayReliability.map((r, i) => {
                const pctValue = Math.round(r * 100);
                return (
                  <li
                    key={WEEKDAY_SHORT[i]}
                    aria-label={`${WEEKDAY_SHORT[i]}: ${pctValue}%`}
                    className={cx(
                      'flex flex-col items-center rounded-lg border py-1.5 tabular',
                      p.reliableDays.includes(i)
                        ? 'border-accent bg-accent-soft text-accent-fg'
                        : 'border-line text-muted',
                    )}
                  >
                    <span className="text-xs font-semibold">{WEEKDAY_SHORT[i]}</span>
                    <span className="font-display text-base font-bold">{pctValue}%</span>
                  </li>
                );
              })}
            </ul>
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Session size</dt>
          <dd className="text-muted">
            You usually finish up to {p.capacity} muscles a session. Catch-ups never push a day past
            that.
          </dd>
        </div>
        {p.weakSpots.length > 0 && (
          <div>
            <dt className="font-semibold">Weak spots (prioritised)</dt>
            <dd className="text-muted">{list(p.weakSpots)}</dd>
          </div>
        )}
        {p.strengths.length > 0 && (
          <div>
            <dt className="font-semibold">Strengths</dt>
            <dd className="text-muted">{list(p.strengths)}</dd>
          </div>
        )}
        {p.stalled.length > 0 && (
          <div>
            <dt className="font-semibold">No new PR in 6 weeks</dt>
            <dd className="text-muted">{list(p.stalled)}</dd>
          </div>
        )}
        <div>
          <dt className="font-semibold">Catch-ups made up</dt>
          <dd className="text-muted tabular">
            {catchUp.scheduled === 0
              ? 'None booked in this window yet.'
              : `${catchUp.done} of ${catchUp.scheduled} (${Math.round((catchUp.done / catchUp.scheduled) * 100)}%)`}
          </dd>
        </div>
      </dl>
    </Card>
  );
}
