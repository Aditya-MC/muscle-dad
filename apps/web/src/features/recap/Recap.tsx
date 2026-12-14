import { useState, type ReactNode } from 'react';
import {
  WEEKDAY_NAMES,
  formatSet,
  recapRange,
  recapsDue,
  type Recap,
  type RecapMuscle,
  type RecapPeriod,
  type RecapTrend,
} from '@muscle-dad/shared';
import { BottomSheet } from '../../components/BottomSheet';
import { useRecap, useToday } from '../../data/queries';
import { useCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';
import { formatDate, shortDate } from '../../lib/dates';
import { prefs, usePrefs } from '../../lib/prefs';
import { ArrowDownIcon, ArrowUpIcon, ChevronRight, CloseIcon } from '../../shell/icons';

const monthName = (date: string) => formatDate(date, { month: 'long' });
const closedKey = (period: RecapPeriod, from: string) => `${period}:${from}`;

function useTitle(): (recap: Pick<Recap, 'period' | 'current'>) => string {
  const copy = useCopy();
  return (r) =>
    r.period === 'week'
      ? copy.recapWeekTitle
      : copy.recapMonthTitle({ month: monthName(r.current.from) });
}

function useHeadline(): (recap: Recap) => string {
  const copy = useCopy();
  return (r) =>
    copy.recapHeadline({
      trend: r.trend,
      percent: r.current.percent ?? 0,
      prev: r.previous.percent,
    });
}

/** Arrow up, arrow down, or a level bar: the trend's shape, never colour alone. */
function TrendMark({ trend, className }: { trend: RecapTrend; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'grid h-9 w-9 shrink-0 place-items-center rounded-full',
        trend === 'up' ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-ink',
        className,
      )}
    >
      {trend === 'up' ? (
        <ArrowUpIcon className="h-4 w-4" />
      ) : trend === 'down' ? (
        <ArrowDownIcon className="h-4 w-4" />
      ) : (
        <span className="h-0.5 w-3.5 rounded-full bg-current" />
      )}
    </span>
  );
}

/**
 * Today's recap line: last month's on its first days, else last week's Monday to Wednesday.
 * One line with Dad's verdict; "View more" opens the full breakdown. Closing hides it for good.
 */
export function RecapRow() {
  const { today } = useToday();
  const { recapsClosed } = usePrefs();
  const due = recapsDue(today).filter(
    (p) => !recapsClosed.includes(closedKey(p, recapRange(p, today).current.from)),
  );
  const period = due[0];
  // Hooks run unconditionally; only the due period is fetched.
  const recap = useRecap(period ?? 'week', period !== undefined);
  const title = useTitle();
  const headline = useHeadline();
  const copy = useCopy();
  const [open, setOpen] = useState(false);
  const r = recap.data;
  if (!period || !r) return null;

  const close = () =>
    prefs.set({ recapsClosed: [...recapsClosed, closedKey(r.period, r.current.from)].slice(-6) });

  return (
    <>
      <section
        aria-label={title(r)}
        className="mb-4 flex items-center gap-3 rounded-3xl bg-surface py-3 pl-4 pr-2"
      >
        <TrendMark trend={r.trend} />
        <button type="button" className="min-h-11 flex-1 text-left" onClick={() => setOpen(true)}>
          <span className="block text-sm text-muted">{title(r)}</span>
          <span className="block font-semibold">{headline(r)}</span>
          <span className="mt-0.5 flex items-center gap-0.5 text-sm font-semibold text-accent-fg">
            {copy.recapViewMore}
            <ChevronRight className="h-4 w-4" />
          </span>
        </button>
        <button
          type="button"
          onClick={close}
          aria-label={`Close ${title(r)}`}
          className="grid h-11 w-11 shrink-0 place-items-center self-start rounded-full text-muted active:bg-surface-2"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </section>
      <RecapSheet recap={r} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Insights: both recaps, always available, one row each. */
export function RecapLinks() {
  const week = useRecap('week');
  const month = useRecap('month');
  const title = useTitle();
  const headline = useHeadline();
  const [open, setOpen] = useState<RecapPeriod | null>(null);
  const rows = [week.data, month.data].filter((r): r is Recap => !!r);
  if (rows.length === 0) return null;
  const shown = rows.find((r) => r.period === open) ?? null;

  return (
    <section aria-labelledby="recaps" className="mb-6">
      <h2 id="recaps" className="mb-2 text-xl">
        Recaps
      </h2>
      <ul className="overflow-hidden rounded-lg bg-surface">
        {rows.map((r) => (
          <li key={r.period} className="border-b border-line last:border-b-0">
            <button
              type="button"
              onClick={() => setOpen(r.period)}
              className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2"
            >
              <TrendMark trend={r.trend} className="h-8 w-8" />
              <span className="flex-1">
                <span className="block text-sm text-muted">{title(r)}</span>
                <span className="block font-semibold">{headline(r)}</span>
              </span>
              <ChevronRight className="h-5 w-5 text-muted" />
            </button>
          </li>
        ))}
      </ul>
      {shown && <RecapSheet recap={shown} open onClose={() => setOpen(null)} />}
    </section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  );
}

function Row({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <li className="flex min-h-11 items-center justify-between gap-3 border-b border-line last:border-b-0">
      <span className="font-semibold">{left}</span>
      <span className="text-sm text-muted tabular">{right}</span>
    </li>
  );
}

const change = (m: RecapMuscle) =>
  m.done === 0
    ? m.planned === 1
      ? 'Missed'
      : `Missed all ${m.planned}`
    : m.prevPercent === null
      ? `${m.done} of ${m.planned}`
      : `${m.prevPercent}% → ${m.percent}%`;

function Bar({
  label,
  percent,
  strong,
}: {
  label: string;
  percent: number | null;
  strong?: boolean;
}) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr_2.75rem] items-center gap-3 text-sm">
      <span className={strong ? 'font-semibold' : 'text-muted'}>{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-surface-2">
        <span
          className={cx('block h-full rounded-full', strong ? 'bg-accent' : 'bg-muted')}
          style={{ width: `${percent ?? 0}%` }}
        />
      </span>
      <span className={cx('text-right tabular', strong ? 'font-semibold' : 'text-muted')}>
        {percent === null ? '–' : `${percent}%`}
      </span>
    </div>
  );
}

/** The full breakdown: the number, the comparison, then what moved. */
export function RecapSheet({
  recap: r,
  open,
  onClose,
}: {
  recap: Recap;
  open: boolean;
  onClose: () => void;
}) {
  const copy = useCopy();
  const title = useTitle();
  const headline = useHeadline();
  const isWeek = r.period === 'week';
  const range = isWeek
    ? `${shortDate(r.current.from)} – ${shortDate(r.current.to)}`
    : `${monthName(r.current.from)} ${r.current.from.slice(0, 4)}`;
  const labels = isWeek
    ? { now: 'Last week', before: 'Week before' }
    : { now: monthName(r.current.from), before: monthName(r.previous.from) };
  const watch = r.weekdays
    .filter((d) => d.complete < d.sessions)
    .sort((a, b) => a.complete / a.sessions - b.complete / b.sessions)
    .slice(0, 3);
  const signoff = copy.recapSignoff({ trend: r.trend });

  return (
    <BottomSheet open={open} onClose={onClose} title={title(r)}>
      <div className="flex flex-col gap-6">
        <div>
          <p className="text-sm text-muted">{range}</p>
          <div className="mt-1 flex items-center gap-3">
            <span className="font-display text-5xl font-bold italic tabular">
              {r.current.percent ?? 0}%
            </span>
            {r.deltaPoints !== null && r.trend !== 'steady' && (
              <span
                className={cx(
                  'flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-bold tabular',
                  r.trend === 'up' ? 'bg-accent text-accent-ink' : 'bg-surface-2',
                )}
              >
                {r.trend === 'up' ? (
                  <ArrowUpIcon className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ArrowDownIcon className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {Math.abs(r.deltaPoints)} pts
              </span>
            )}
          </div>
          <p className="mt-1 font-medium">{headline(r)}</p>
        </div>

        <div className="flex flex-col gap-2">
          <Bar label={labels.now} percent={r.current.percent} strong />
          <Bar label={labels.before} percent={r.previous.percent} />
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <Tile
            value={`${r.current.sessionsComplete}/${r.current.sessions}`}
            label="Full sessions"
          />
          <Tile value={`${r.current.done}/${r.current.planned}`} label="Muscles hit" />
          <Tile value={String(r.prs.length)} label={r.prs.length === 1 ? 'New PR' : 'New PRs'} />
        </div>

        {r.gains.length > 0 && (
          <Section title={copy.recapImproved}>
            <ul>
              {r.gains.map((m) => (
                <Row key={m.slug} left={m.name} right={change(m)} />
              ))}
            </ul>
          </Section>
        )}

        <Section title={copy.recapSlipped}>
          {r.slips.length === 0 ? (
            <p className="text-sm text-muted">{copy.recapAllSolid}</p>
          ) : (
            <ul>
              {r.slips.map((m) => (
                <Row key={m.slug} left={m.name} right={change(m)} />
              ))}
            </ul>
          )}
        </Section>

        {watch.length > 0 && (
          <Section title={copy.recapWatch}>
            <ul>
              {watch.map((d) => (
                <Row
                  key={d.weekday}
                  left={WEEKDAY_NAMES[d.weekday]}
                  right={isWeek ? 'Not finished' : `${d.complete} of ${d.sessions} finished`}
                />
              ))}
            </ul>
          </Section>
        )}

        {r.prs.length > 0 && (
          <Section title={copy.recapPrs}>
            <ul>
              {r.prs.map((p) => (
                <Row key={`${p.exercise}:${p.achievedOn}`} left={p.exercise} right={formatSet(p)} />
              ))}
            </ul>
          </Section>
        )}

        {r.catchUp.scheduled > 0 && (
          <p className="text-sm text-muted">
            Catch-ups: {r.catchUp.done} of {r.catchUp.scheduled} made up.
          </p>
        )}
        <p className="text-sm italic text-muted">{signoff}</p>
      </div>
    </BottomSheet>
  );
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl bg-surface-2 px-2 py-3">
      <span className="text-lg font-semibold tabular">{value}</span>
      <span className="text-xs text-muted">{label}</span>
    </div>
  );
}
