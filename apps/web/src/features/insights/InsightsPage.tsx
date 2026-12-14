import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  VERDICT_SEVERITY,
  WINDOW_OPTIONS,
  verdictLabel,
  type StatsResponse,
  type Verdict,
} from '@muscle-dad/shared';
import { Mascot } from '../../components/Mascot';
import { ProfileCard } from '../catchup/ProfileCard';
import { RecapLinks } from '../recap/Recap';
import { Card, ErrorState, LoadingRegion, PageHeader, Skeleton } from '../../components/ui';
import { usePlan, useStats } from '../../data/queries';
import { useCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';
import { usePrefs } from '../../lib/prefs';
import { shortDate } from '../../lib/dates';

type MuscleStat = StatsResponse['muscles'][number];

const VERDICT_STYLE: Record<Verdict, { tag: string; bar: string; icon: string }> = {
  on_track: { tag: 'bg-good-bg text-good-ink border-good', bar: 'bg-good', icon: '✓' },
  slipping: { tag: 'bg-warn-bg text-warn-ink border-warn', bar: 'bg-warn', icon: '!' },
  missed: { tag: 'bg-bad-bg text-bad-ink border-bad', bar: 'bg-bad', icon: '✕' },
  not_in_plan: { tag: 'bg-surface-2 text-muted border-line', bar: 'bg-line', icon: '–' },
  no_data: { tag: 'bg-surface-2 text-muted border-line', bar: 'bg-line', icon: '?' },
};

function VerdictTag({ verdict }: { verdict: Verdict }) {
  const { dadVoice } = usePrefs();
  const style = VERDICT_STYLE[verdict];
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm font-semibold',
        style.tag,
      )}
    >
      <span aria-hidden="true">{style.icon}</span>
      {verdictLabel(verdict, dadVoice ? 'dad' : 'plain')}
    </span>
  );
}

/** Hit-rate bar with a text alternative; the number is always visible next to it. */
function RateBar({ stat }: { stat: MuscleStat }) {
  const pct = stat.percent ?? 0;
  return (
    <div
      role="meter"
      aria-label={`${stat.name} hit rate`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={
        stat.planned
          ? `${stat.percent}%, ${stat.done} of ${stat.planned} planned sessions`
          : 'No planned sessions yet'
      }
      className="h-2.5 overflow-hidden rounded-full bg-surface-2"
    >
      <div
        className={cx('h-full rounded-full', VERDICT_STYLE[stat.verdict].bar)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function MuscleRow({ stat }: { stat: MuscleStat }) {
  return (
    <li className="py-3">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <span className="font-display text-xl font-bold">{stat.name}</span>
        <VerdictTag verdict={stat.verdict} />
      </div>
      <RateBar stat={stat} />
      <p className="mt-1 text-sm text-muted tabular">
        {stat.planned > 0
          ? `${stat.percent}% · ${stat.done} of ${stat.planned} sessions`
          : 'No planned sessions in this window'}
        {stat.plannedPerWeek > 0 && ` · planned ${stat.plannedPerWeek}× a week`}
        {stat.daysSinceDone !== null &&
          ` · last done ${stat.daysSinceDone === 0 ? 'today' : `${stat.daysSinceDone} d ago`}`}
      </p>
    </li>
  );
}

export default function InsightsPage() {
  const copy = useCopy();
  const [windowDays, setWindowDays] = useState<number>(28);
  const stats = useStats(windowDays);
  const plan = usePlan();

  const selector = (
    <fieldset className="mb-4">
      <legend className="sr-only">Time window</legend>
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface p-1">
        {WINDOW_OPTIONS.map((w) => (
          <label
            key={w}
            className={cx(
              'flex min-h-11 cursor-pointer items-center justify-center rounded-[8px] font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent',
              windowDays === w ? 'bg-accent text-accent-ink' : 'text-ink active:bg-surface-2',
            )}
          >
            <input
              type="radio"
              name="window"
              value={w}
              checked={windowDays === w}
              onChange={() => setWindowDays(w)}
              className="sr-only"
            />
            {w} days
          </label>
        ))}
      </div>
    </fieldset>
  );

  if (stats.isPending || plan.isPending) {
    return (
      <>
        <PageHeader title={copy.insightsTitle} />
        {selector}
        <LoadingRegion label="Loading insights">
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
          <Skeleton className="h-64" />
        </LoadingRegion>
      </>
    );
  }
  if (stats.isError || plan.isError) {
    return (
      <>
        <PageHeader title={copy.insightsTitle} />
        <ErrorState
          message={copy.loadFailed}
          retryLabel={copy.retry}
          onRetry={() => void stats.refetch()}
        />
      </>
    );
  }

  if (!plan.data.plan) {
    return (
      <>
        <PageHeader title={copy.insightsTitle} />
        <Card className="flex flex-col items-center gap-4 py-8 text-center">
          <Mascot className="h-28 w-28" />
          <p className="font-display text-2xl font-bold">{copy.emptyPlan}</p>
          <Link
            to="/plan"
            className="inline-flex min-h-12 items-center rounded-xl bg-accent px-5 font-semibold text-accent-ink"
          >
            {copy.emptyPlanAction}
          </Link>
        </Card>
      </>
    );
  }

  const s = stats.data;
  const names = new Map(s.muscles.map((m) => [m.slug, m.name]));
  const attention = s.muscles.filter((m) => m.verdict === 'missed' || m.verdict === 'slipping');
  const going = s.muscles.filter((m) => m.verdict === 'on_track');
  const hasData = s.muscles.some((m) => m.planned > 0);
  const sorted = [...s.muscles].sort(
    (a, b) =>
      VERDICT_SEVERITY[a.verdict] - VERDICT_SEVERITY[b.verdict] || (a.rate ?? 1) - (b.rate ?? 1),
  );

  return (
    <>
      <PageHeader title={copy.insightsTitle} />
      {selector}
      <p className="mb-4 text-sm text-muted">
        {shortDate(s.windowStart)} – {shortDate(s.today)}. Excused days and today’s unticked muscles
        don’t count.
      </p>

      <RecapLinks />

      {!hasData && (
        <Card className="mb-4 flex items-center gap-4">
          <Mascot className="h-16 w-16 shrink-0" />
          <p className="font-medium">{copy.insightsNoData}</p>
        </Card>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Card>
          <h2 className="mb-2 text-xl">{copy.needsAttention}</h2>
          {attention.length === 0 ? (
            <p className="text-muted">{copy.needsAttentionEmpty}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {attention.map((m) => (
                <li key={m.slug} className="flex justify-between gap-2 tabular">
                  <span className="font-semibold">{m.name}</span>
                  <span className="text-bad-ink">{m.percent}%</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 text-xl">{copy.goingWell}</h2>
          {going.length === 0 ? (
            <p className="text-muted">{copy.goingWellEmpty}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {going.map((m) => (
                <li key={m.slug} className="flex justify-between gap-2 tabular">
                  <span className="font-semibold">{m.name}</span>
                  <span className="text-good-ink">{m.percent}%</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 text-xl">{copy.planGaps}</h2>
          {s.planGaps.notPlanned.length === 0 && s.planGaps.oncePerWeek.length === 0 ? (
            <p className="text-muted">{copy.planGapsNone}</p>
          ) : (
            <div className="flex flex-col gap-2 text-sm">
              {s.planGaps.notPlanned.length > 0 && (
                <p>
                  {copy.planGapNotPlanned({
                    muscles: s.planGaps.notPlanned.map((x) => names.get(x) ?? x),
                  })}
                </p>
              )}
              {s.planGaps.oncePerWeek.length > 0 && (
                <p>
                  {copy.planGapOnce({
                    muscles: s.planGaps.oncePerWeek.map((x) => names.get(x) ?? x),
                  })}
                </p>
              )}
            </div>
          )}
        </Card>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        <Card>
          <h2 className="mb-1 text-xl">Streak</h2>
          <p className="font-display text-3xl font-bold tabular">
            {copy.streak({ streak: s.streak })}
          </p>
          <p className="text-sm text-muted">Consecutive planned days with everything done.</p>
        </Card>
        <Card>
          <h2 className="mb-2 text-xl">{copy.weeklyCompletion}</h2>
          <ol className="flex flex-col gap-2">
            {s.weekly.map((w) => {
              const pct = w.rate === null ? null : Math.floor(w.rate * 100);
              return (
                <li
                  key={w.weekStart}
                  className="grid grid-cols-[4.5rem_1fr_5.5rem] items-center gap-2 text-sm tabular"
                >
                  <span className="text-muted">{shortDate(w.weekStart)}</span>
                  <div
                    role="meter"
                    aria-label={`Week of ${shortDate(w.weekStart)}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct ?? 0}
                    aria-valuetext={
                      pct === null ? 'Nothing planned' : `${pct}%, ${w.done} of ${w.planned}`
                    }
                    className="h-2.5 overflow-hidden rounded-full bg-surface-2"
                  >
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${pct ?? 0}%` }}
                    />
                  </div>
                  <span className="text-right">
                    {pct === null ? '–' : `${w.done}/${w.planned} (${pct}%)`}
                  </span>
                </li>
              );
            })}
          </ol>
        </Card>
      </div>

      <ProfileCard catchUp={s.catchUp} />

      <section aria-labelledby="per-muscle">
        <h2 id="per-muscle" className="mb-1 text-2xl">
          By muscle
        </h2>
        <ul className="divide-y divide-line">
          {sorted.map((m) => (
            <MuscleRow key={m.slug} stat={m} />
          ))}
        </ul>
      </section>
    </>
  );
}
