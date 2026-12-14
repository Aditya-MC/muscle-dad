import { Fragment, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  WEEKDAY_SHORT,
  WEEKDAY_NAMES,
  computeDayStatus,
  formatSet,
  weekdayIndex,
  type DayEntry,
  type DayStatusKind,
} from '@muscle-dad/shared';
import { BottomSheet } from '../../components/BottomSheet';
import { MuscleTag } from '../../components/MuscleTag';
import {
  Button,
  ErrorState,
  LoadingRegion,
  PageHeader,
  Skeleton,
  TextField,
} from '../../components/ui';
import { clearDay, saveDay, toggle } from '../../data/days';
import { useLogs, useMuscles, useToday } from '../../data/queries';
import { useCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';
import {
  gridWeeks,
  rangePresets,
  rangeProblem,
  type DateRange,
  type RangePresetKey,
} from '../../lib/calendarRange';
import { dayNumber, formatDate, fourWeekRange, longDate, shortDate } from '../../lib/dates';
import { tick } from '../../lib/haptics';
import { CalendarIcon, ChevronLeft, ChevronRight, CloseIcon } from '../../shell/icons';

function describe(kind: DayStatusKind, planned: number, done: number): string {
  switch (kind) {
    case 'done':
      return `all ${planned} done`;
    case 'partial':
      return `${done} of ${planned} done`;
    case 'missed':
      return `missed, 0 of ${planned} done`;
    case 'excused':
      return 'excused';
    case 'rest':
      return 'rest day';
    case 'today':
      return `today, ${done} of ${planned} done`;
    case 'future':
      return planned ? 'training day, upcoming' : 'upcoming';
  }
}

const R = 15;
const CIRC = 2 * Math.PI * R;

/**
 * The day's mark: the date inside a small ring. Full red disc = done, red arc = part done
 * (its length is the fraction), empty ring = missed, dashed ring = excused, no ring = rest.
 * Shape carries the state, so it never depends on colour alone.
 */
function DayMark({
  kind,
  frac,
  label,
  isToday,
  small = false,
}: {
  kind: DayStatusKind;
  frac: number;
  label: string;
  isToday: boolean;
  small?: boolean;
}) {
  const ring = kind !== 'rest' && kind !== 'future';
  return (
    <span className={cx('relative grid place-items-center', small ? 'h-4 w-4' : 'h-9 w-9')}>
      {ring && (
        <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden="true">
          {kind === 'done' ? (
            <circle cx="18" cy="18" r={R + 1.25} className="fill-accent" />
          ) : (
            <>
              <circle
                cx="18"
                cy="18"
                r={R}
                fill="none"
                strokeWidth={small ? 4 : 2.5}
                className={kind === 'excused' ? 'stroke-muted' : 'stroke-muted/30'}
                strokeDasharray={kind === 'excused' ? '3 3.3' : undefined}
              />
              {frac > 0 && (
                <circle
                  cx="18"
                  cy="18"
                  r={R}
                  fill="none"
                  strokeWidth={small ? 4 : 2.5}
                  strokeLinecap="round"
                  className="stroke-accent"
                  strokeDasharray={`${frac * CIRC} ${CIRC}`}
                />
              )}
            </>
          )}
        </svg>
      )}
      <span
        className={cx(
          'relative text-sm leading-none tabular',
          kind === 'done' && 'font-bold text-accent-ink',
          (kind === 'partial' || kind === 'missed') && 'font-semibold text-ink',
          kind === 'today' && 'font-bold text-ink',
          (kind === 'excused' || kind === 'rest') && 'text-muted',
          kind === 'future' && 'text-muted opacity-60',
          isToday && kind === 'done' && 'font-extrabold',
        )}
      >
        {label}
      </span>
    </span>
  );
}

/** The small mark under the date: today, a missed session, or a training day still ahead. */
function SubMark({
  kind,
  planned,
  isToday,
}: {
  kind: DayStatusKind;
  planned: number;
  isToday: boolean;
}) {
  let mark = null;
  if (isToday) mark = <span className="h-1 w-3 rounded-full bg-accent" />;
  else if (kind === 'missed')
    mark = <span className="text-[10px] font-bold leading-none text-accent-fg">✕</span>;
  else if (kind === 'future' && planned > 0)
    mark = <span className="h-1 w-1 rounded-full bg-muted" />;
  // Fixed height either way, so every date in a row lines up.
  return (
    <span aria-hidden="true" className="grid h-2.5 place-items-center">
      {mark}
    </span>
  );
}

interface Summary {
  rate: number | null;
  done: number;
  partial: number;
  missed: number;
  excused: number;
}

/** Totals for the dates on screen, using the same rules as stats (today counts if logged). */
function summarise(days: DayEntry[], today: string): Summary {
  const s: Summary = { rate: null, done: 0, partial: 0, missed: 0, excused: 0 };
  let planned = 0;
  let done = 0;
  for (const day of days) {
    const st = computeDayStatus({ date: day.date, today, planned: day.planned, log: day });
    if (st.kind === 'done') s.done++;
    else if (st.kind === 'partial') s.partial++;
    else if (st.kind === 'missed') s.missed++;
    else if (st.kind === 'excused') s.excused++;
    if (st.kind === 'done' || st.kind === 'partial' || st.kind === 'missed') {
      planned += st.planned;
      done += st.done;
    } else if (st.kind === 'today') {
      planned += st.done;
      done += st.done;
    }
  }
  s.rate = planned > 0 ? Math.round((done / planned) * 100) : null;
  return s;
}

/** "3 Nov – 30 Nov", with years once the range leaves the current year. */
function rangeLabel({ from, to }: DateRange, today: string): string {
  const year = today.slice(0, 4);
  if (from.slice(0, 4) === year && to.slice(0, 4) === year) {
    return `${shortDate(from)} – ${shortDate(to)}`;
  }
  const withYear = (d: string) =>
    formatDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${withYear(from)} – ${withYear(to)}`;
}

function monthLabel(date: string, today: string): string {
  return formatDate(date, {
    month: 'long',
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });
}

export default function CalendarPage() {
  const copy = useCopy();
  const { today } = useToday();
  const [offset, setOffset] = useState(0);
  const [custom, setCustom] = useState<DateRange | null>(null);
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const range = custom ?? fourWeekRange(today, offset);
  const { from, to } = range;
  const logs = useLogs(from, to);
  const muscles = useMuscles();

  const effectiveToday = logs.data?.today ?? today;
  const selectedDay = logs.data?.days.find((d) => d.date === selected) ?? null;
  const summary = useMemo(
    () => (logs.data ? summarise(logs.data.days, effectiveToday) : null),
    [logs.data, effectiveToday],
  );
  const isCustom = custom !== null;
  const weeks = useMemo(() => gridWeeks({ from, to }, isCustom), [from, to, isCustom]);
  const byDate = useMemo(
    () => new Map((logs.data?.days ?? []).map((d) => [d.date, d])),
    [logs.data],
  );
  const label = rangeLabel(range, effectiveToday);

  return (
    <>
      <PageHeader title={copy.calendarTitle} />
      <div className="mb-5 flex items-center justify-between">
        {custom ? (
          <span className="h-11 w-11" aria-hidden="true" />
        ) : (
          <button
            type="button"
            className="grid h-11 w-11 place-items-center rounded-full text-muted active:bg-surface"
            onClick={() => setOffset((o) => o + 1)}
            aria-label={copy.earlierWeeks}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}
        <button
          type="button"
          className="flex min-h-11 items-center gap-2 rounded-full px-3 font-semibold tabular active:bg-surface"
          onClick={() => setPicking(true)}
          aria-haspopup="dialog"
        >
          <span aria-live="polite">{label}</span>
          <CalendarIcon className="h-4 w-4 text-muted" aria-hidden="true" />
          <span className="sr-only">, {copy.calendarPickDates}</span>
        </button>
        {custom ? (
          <button
            type="button"
            className="grid h-11 w-11 place-items-center rounded-full text-muted active:bg-surface"
            onClick={() => setCustom(null)}
            aria-label={copy.calendarResetRange}
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            className="grid h-11 w-11 place-items-center rounded-full text-muted active:bg-surface disabled:opacity-30"
            onClick={() => setOffset((o) => Math.max(0, o - 1))}
            disabled={offset === 0}
            aria-label={copy.laterWeeks}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      {logs.isPending ? (
        <LoadingRegion label="Loading calendar">
          <Skeleton className="mb-5 h-24" />
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: Math.min(weeks.length, 6) * 7 }, (_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        </LoadingRegion>
      ) : logs.isError ? (
        <ErrorState
          message={copy.loadFailed}
          retryLabel={copy.retry}
          onRetry={() => void logs.refetch()}
        />
      ) : (
        <>
          {summary && (
            <SummaryCard summary={summary} label={custom ? 'Selected dates' : 'These four weeks'} />
          )}
          <div
            role="grid"
            aria-label={`Training calendar ${label.replace('–', 'to')}`}
            className="rounded-lg bg-surface px-2 pb-2 pt-3"
          >
            <div role="row" className="mb-1 grid grid-cols-7">
              {WEEKDAY_SHORT.map((d, i) => (
                <span
                  role="columnheader"
                  key={d}
                  aria-label={WEEKDAY_NAMES[i]}
                  className="text-center text-xs font-semibold uppercase tracking-wide text-muted"
                >
                  {d.slice(0, 1)}
                </span>
              ))}
            </div>
            {weeks.map((week, w) => (
              <Fragment key={w}>
                {week.month && (
                  <div role="row" className={cx('px-2 pb-1', w > 0 && 'pt-3')}>
                    <span
                      role="rowheader"
                      className="text-xs font-semibold uppercase tracking-wide text-muted"
                    >
                      {monthLabel(week.month, effectiveToday)}
                    </span>
                  </div>
                )}
                <div role="row" className="grid grid-cols-7">
                  {week.days.map((date, i) => {
                    const day = date ? byDate.get(date) : undefined;
                    return day ? (
                      <DayCell
                        key={day.date}
                        day={day}
                        today={effectiveToday}
                        onOpen={() => setSelected(day.date)}
                      />
                    ) : (
                      <div role="gridcell" key={`pad-${i}`} className="h-14" />
                    );
                  })}
                </div>
              </Fragment>
            ))}
          </div>
        </>
      )}

      {picking && (
        <RangeSheet
          range={range}
          custom={custom !== null}
          today={effectiveToday}
          onApply={(next) => {
            setCustom(next);
            setPicking(false);
          }}
          onReset={() => {
            setCustom(null);
            setOffset(0);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}

      <DaySheet
        day={selectedDay}
        today={effectiveToday}
        muscles={muscles.data ?? []}
        onClose={() => setSelected(null)}
      />
    </>
  );
}

const PRESET_COPY = {
  thisMonth: 'rangeThisMonth',
  lastMonth: 'rangeLastMonth',
  threeMonths: 'rangeThreeMonths',
  thisYear: 'rangeThisYear',
} as const satisfies Record<RangePresetKey, string>;

/** Quick picks on top, then two date fields. A pick applies straight away. */
function RangeSheet({
  range,
  custom,
  today,
  onApply,
  onReset,
  onClose,
}: {
  range: DateRange;
  custom: boolean;
  today: string;
  onApply: (range: DateRange) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const copy = useCopy();
  const [from, setFrom] = useState<string>(range.from);
  const [to, setTo] = useState<string>(range.to);
  const [tried, setTried] = useState(false);
  const problem = rangeProblem(from, to);
  const error =
    !tried || !problem
      ? undefined
      : problem === 'missing'
        ? copy.calendarRangeMissing
        : problem === 'order'
          ? copy.calendarRangeOrder
          : copy.calendarRangeTooLong;

  return (
    <BottomSheet open onClose={onClose} title={copy.calendarPickDates}>
      <form
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!problem) onApply({ from, to });
        }}
      >
        <ul className="grid grid-cols-2 gap-2">
          {rangePresets(today).map((p) => {
            const active = p.from === range.from && p.to === range.to;
            return (
              <li key={p.key}>
                <button
                  type="button"
                  aria-pressed={active}
                  className={cx(
                    'min-h-11 w-full rounded-lg px-3 text-sm font-semibold',
                    active ? 'bg-accent text-accent-ink' : 'bg-surface-2 active:bg-line',
                  )}
                  onClick={() => onApply({ from: p.from, to: p.to })}
                >
                  {copy[PRESET_COPY[p.key]]}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="grid grid-cols-2 gap-3">
          <TextField
            label={copy.calendarFrom}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            aria-invalid={error ? true : undefined}
          />
          <TextField
            label={copy.calendarTo}
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
            aria-invalid={error ? true : undefined}
          />
        </div>
        {error && (
          <p role="alert" className="-mt-2 text-sm font-medium text-bad-ink">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-1">
          <Button type="submit" variant="primary" block className="min-h-12 rounded-lg!">
            {copy.calendarShowRange}
          </Button>
          {custom && (
            <Button type="button" variant="ghost" className="text-sm" onClick={onReset}>
              {copy.calendarResetRange}
            </Button>
          )}
        </div>
      </form>
    </BottomSheet>
  );
}

/** Hit rate for the window, then one count per state; each count doubles as the legend. */
function SummaryCard({ summary, label }: { summary: Summary; label: string }) {
  const items: Array<[kind: DayStatusKind, label: string, count: number, frac: number]> = [
    ['done', 'Done', summary.done, 1],
    ['partial', 'Partial', summary.partial, 0.4],
    ['missed', 'Missed', summary.missed, 0],
  ];
  items.push(['excused', 'Excused', summary.excused, 0]);
  return (
    <section aria-label={label} className="mb-4 rounded-lg bg-surface p-4">
      <p className="flex items-baseline gap-2">
        <span className="font-display text-3xl font-bold italic tabular">
          {summary.rate === null ? '–' : `${summary.rate}%`}
        </span>
        <span className="text-sm text-muted">of planned muscles hit</span>
      </p>
      <ul className="mt-4 grid grid-cols-4 gap-2">
        {items.map(([kind, label, count, frac]) => (
          <li key={kind} className="flex flex-col gap-1">
            <span className="flex items-center gap-1.5">
              <DayMark kind={kind} frac={frac} label="" isToday={false} small />
              <span className="font-semibold tabular">{count}</span>
            </span>
            <span className="text-xs text-muted">{label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DayCell({ day, today, onOpen }: { day: DayEntry; today: string; onOpen: () => void }) {
  const status = computeDayStatus({ date: day.date, today, planned: day.planned, log: day });
  const isToday = day.date === today;
  const isFuture = status.kind === 'future';
  const frac = status.planned ? status.done / status.planned : 0;
  return (
    <div role="gridcell">
      <button
        type="button"
        disabled={isFuture}
        onClick={onOpen}
        aria-label={`${longDate(day.date)}: ${describe(status.kind, status.planned, status.done)}`}
        aria-current={isToday ? 'date' : undefined}
        className="flex h-14 w-full flex-col items-center justify-center gap-1 rounded-md active:bg-surface-2 disabled:active:bg-transparent"
      >
        <DayMark kind={status.kind} frac={frac} label={dayNumber(day.date)} isToday={isToday} />
        <SubMark kind={status.kind} planned={status.planned} isToday={isToday} />
      </button>
    </div>
  );
}

function DaySheet({
  day,
  today,
  muscles,
  onClose,
}: {
  day: DayEntry | null;
  today: string;
  muscles: Array<{ slug: string; name: string }>;
  onClose: () => void;
}) {
  const copy = useCopy();
  const queryClient = useQueryClient();
  const [showExtras, setShowExtras] = useState(false);
  if (!day) return null;

  const status = computeDayStatus({ date: day.date, today, planned: day.planned, log: day });
  const planned = muscles.filter((m) => day.planned.includes(m.slug));
  const extras = muscles.filter((m) => !day.planned.includes(m.slug));
  const extrasLogged = extras.filter((m) => day.muscles.includes(m.slug)).length;
  const save = (next: { muscles?: string[]; excused?: boolean }) =>
    void saveDay(queryClient, day.date, {
      muscles: next.muscles ?? day.muscles,
      excused: next.excused ?? day.excused,
    });
  const onToggle = (slug: string) => {
    tick();
    save({ muscles: toggle(day.muscles, slug) });
  };
  const weekday = WEEKDAY_NAMES[weekdayIndex(day.date)];
  const allDone = planned.length > 0 && status.done === status.planned;

  return (
    <BottomSheet open onClose={onClose} title={longDate(day.date)}>
      <div className="flex flex-col gap-5">
        <p className="text-muted">
          {day.excused
            ? copy.dayExcused
            : planned.length === 0
              ? `${copy.dayRest} (${weekday})`
              : `${status.done} of ${status.planned} planned muscles done`}
        </p>

        {!day.excused && planned.length > 0 && (
          <ul className="grid grid-cols-2 gap-2">
            {planned.map((m) => (
              <li key={m.slug}>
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

        {!day.excused && day.exercises.length > 0 && (
          <section aria-labelledby="day-lifts">
            <h3
              id="day-lifts"
              className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted"
            >
              Lifts
            </h3>
            <ul>
              {day.exercises.map((e) => (
                <li
                  key={e.name}
                  className="flex min-h-10 items-center justify-between gap-3 border-b border-line last:border-b-0"
                >
                  <span>{e.name}</span>
                  <span className="text-sm text-muted tabular">
                    {e.weight !== undefined && e.reps !== undefined && e.unit
                      ? formatSet({ weight: e.weight, unit: e.unit, reps: e.reps })
                      : '✓'}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!day.excused && (
          <div>
            <button
              type="button"
              className="min-h-11 text-sm font-semibold text-muted underline-offset-4 hover:underline"
              aria-expanded={showExtras}
              onClick={() => setShowExtras((v) => !v)}
            >
              {showExtras ? 'Hide other muscles' : 'Other muscles'}
              {extrasLogged > 0 && ` (${extrasLogged} logged)`}
            </button>
            {showExtras && (
              <ul className="mt-2 grid grid-cols-2 gap-2">
                {extras.map((m) => (
                  <li key={m.slug}>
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

        <div className="flex flex-col gap-1">
          {!day.excused && planned.length > 0 && !allDone && (
            <Button
              variant="primary"
              block
              className="min-h-12 rounded-lg!"
              onClick={() => {
                tick();
                save({ muscles: [...new Set([...day.muscles, ...day.planned])] });
              }}
            >
              Mark all done
            </Button>
          )}
          <div className="grid grid-cols-2">
            <Button
              variant="ghost"
              className="text-sm"
              onClick={() => save({ excused: !day.excused })}
            >
              {day.excused ? copy.unexcuseDay : copy.excuseDay}
            </Button>
            <Button
              variant="ghost"
              className="text-sm text-muted"
              disabled={!day.logged}
              onClick={() => void clearDay(queryClient, day.date)}
            >
              {copy.clearDay}
            </Button>
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
