import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  WEEKDAY_SHORT,
  WEEKDAY_NAMES,
  computeDayStatus,
  weekdayIndex,
  type DayEntry,
  type DayStatusKind,
} from '@muscle-dad/shared';
import { BottomSheet } from '../../components/BottomSheet';
import { MuscleToggle } from '../../components/MuscleToggle';
import { Button, ErrorState, LoadingRegion, PageHeader, Skeleton } from '../../components/ui';
import { clearDay, saveDay, toggle } from '../../data/days';
import { useLogs, useMuscles, useToday } from '../../data/queries';
import { useCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';
import { dayNumber, fourWeekRange, longDate, shortDate } from '../../lib/dates';
import { tick } from '../../lib/haptics';
import { ChevronLeft, ChevronRight } from '../../shell/icons';

const STATE_STYLE: Record<DayStatusKind, string> = {
  done: 'bg-good-bg border-good text-good-ink',
  partial: 'bg-warn-bg border-warn text-warn-ink',
  missed: 'bg-bad-bg border-bad text-bad-ink',
  excused: 'bg-surface-2 border-line text-muted border-dashed',
  rest: 'bg-surface border-line text-muted',
  future: 'bg-transparent border-transparent text-muted',
  today: 'bg-accent-soft border-accent text-accent',
};

/** Short visible label per state, so colour is never the only signal. */
function stateLabel(kind: DayStatusKind, planned: number, done: number): string {
  switch (kind) {
    case 'done':
      return '✓';
    case 'partial':
      return `${done}/${planned}`;
    case 'missed':
      return '✕';
    case 'excused':
      return 'Ex';
    case 'rest':
      return 'Rest';
    case 'today':
      return planned ? `${done}/${planned}` : 'Today';
    case 'future':
      return '';
  }
}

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
      return 'upcoming';
  }
}

const LEGEND: Array<[kind: DayStatusKind, label: string, sample: string]> = [
  ['done', 'Done', '✓'],
  ['partial', 'Partial', '2/3'],
  ['missed', 'Missed', '✕'],
  ['excused', 'Excused', 'Ex'],
  ['rest', 'Rest day', 'Rest'],
  ['today', 'Today', '1/2'],
];

export default function CalendarPage() {
  const copy = useCopy();
  const { today } = useToday();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const { from, to } = fourWeekRange(today, offset);
  const logs = useLogs(from, to);
  const muscles = useMuscles();

  const effectiveToday = logs.data?.today ?? today;
  const selectedDay = logs.data?.days.find((d) => d.date === selected) ?? null;

  return (
    <>
      <PageHeader title={copy.calendarTitle} />
      <div className="mb-3 flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          onClick={() => setOffset((o) => o + 1)}
          aria-label={copy.earlierWeeks}
        >
          <ChevronLeft className="h-5 w-5" />
          <span className="max-sm:sr-only">{copy.earlierWeeks}</span>
        </Button>
        <p className="font-semibold tabular" aria-live="polite">
          {shortDate(from)} – {shortDate(to)}
        </p>
        <Button
          variant="ghost"
          onClick={() => setOffset((o) => Math.max(0, o - 1))}
          disabled={offset === 0}
          aria-label={copy.laterWeeks}
        >
          <span className="max-sm:sr-only">{copy.laterWeeks}</span>
          <ChevronRight className="h-5 w-5" />
        </Button>
      </div>

      {logs.isPending ? (
        <LoadingRegion label="Loading calendar">
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 28 }, (_, i) => (
              <Skeleton key={i} className="h-14" />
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
        <div role="grid" aria-label={`Training calendar ${shortDate(from)} to ${shortDate(to)}`}>
          <div role="row" className="mb-1 grid grid-cols-7 gap-1.5">
            {WEEKDAY_SHORT.map((d, i) => (
              <span
                role="columnheader"
                key={d}
                aria-label={WEEKDAY_NAMES[i]}
                className="text-center text-sm font-semibold text-muted"
              >
                {d}
              </span>
            ))}
          </div>
          {[0, 1, 2, 3].map((w) => (
            <div role="row" key={w} className="mb-1.5 grid grid-cols-7 gap-1.5">
              {logs.data.days.slice(w * 7, w * 7 + 7).map((day) => (
                <DayCell
                  key={day.date}
                  day={day}
                  today={effectiveToday}
                  onOpen={() => setSelected(day.date)}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm" aria-label="Legend">
        {LEGEND.map(([kind, label, sample]) => (
          <li key={kind} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cx(
                'grid h-6 min-w-6 place-items-center rounded border px-1 text-xs font-bold',
                STATE_STYLE[kind],
              )}
            >
              {sample}
            </span>
            {label}
          </li>
        ))}
      </ul>

      <DaySheet
        day={selectedDay}
        today={effectiveToday}
        muscles={muscles.data ?? []}
        onClose={() => setSelected(null)}
      />
    </>
  );
}

function DayCell({ day, today, onOpen }: { day: DayEntry; today: string; onOpen: () => void }) {
  const status = computeDayStatus({ date: day.date, today, planned: day.planned, log: day });
  const label = stateLabel(status.kind, status.planned, status.done);
  const isFuture = status.kind === 'future';
  return (
    <div role="gridcell">
      <button
        type="button"
        disabled={isFuture}
        onClick={onOpen}
        aria-label={`${longDate(day.date)}: ${describe(status.kind, status.planned, status.done)}`}
        aria-current={day.date === today ? 'date' : undefined}
        className={cx(
          'flex h-14 w-full flex-col items-center justify-center rounded-[8px] border text-center active:scale-95 disabled:active:scale-100',
          STATE_STYLE[status.kind],
          day.date === today && 'ring-2 ring-accent ring-offset-1 ring-offset-bg',
        )}
      >
        <span className="text-sm font-semibold leading-none">{dayNumber(day.date)}</span>
        <span className="mt-1 text-xs font-bold leading-none tabular">{label}</span>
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
  const save = (next: { muscles?: string[]; excused?: boolean }) =>
    void saveDay(queryClient, day.date, {
      muscles: next.muscles ?? day.muscles,
      excused: next.excused ?? day.excused,
    });
  const weekday = WEEKDAY_NAMES[weekdayIndex(day.date)];

  return (
    <BottomSheet open onClose={onClose} title={longDate(day.date)}>
      <p className="mb-3 text-muted">
        {day.excused
          ? copy.dayExcused
          : planned.length === 0
            ? `${copy.dayRest} (${weekday})`
            : `${status.done} of ${status.planned} planned muscles done`}
      </p>
      {!day.excused && planned.length > 0 && (
        <ul className="mb-3 flex flex-col gap-2">
          {planned.map((m) => (
            <li key={m.slug}>
              <MuscleToggle
                size="sm"
                name={m.name}
                done={day.muscles.includes(m.slug)}
                onToggle={() => {
                  tick();
                  save({ muscles: toggle(day.muscles, m.slug) });
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {!day.excused && (
        <>
          <Button
            block
            className="mb-2 justify-between"
            aria-expanded={showExtras}
            onClick={() => setShowExtras((v) => !v)}
          >
            Other muscles
            {extras.some((m) => day.muscles.includes(m.slug)) &&
              ` (${extras.filter((m) => day.muscles.includes(m.slug)).length} logged)`}
          </Button>
          {showExtras && (
            <ul className="mb-3 grid grid-cols-2 gap-2">
              {extras.map((m) => (
                <li key={m.slug}>
                  <MuscleToggle
                    size="sm"
                    name={m.name}
                    done={day.muscles.includes(m.slug)}
                    onToggle={() => {
                      tick();
                      save({ muscles: toggle(day.muscles, m.slug) });
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="grid grid-cols-2 gap-2">
        {!day.excused && planned.length > 0 && (
          <Button
            variant="primary"
            className="col-span-2"
            onClick={() => {
              tick();
              save({ muscles: [...new Set([...day.muscles, ...day.planned])] });
            }}
          >
            Mark all done
          </Button>
        )}
        <Button onClick={() => save({ excused: !day.excused })}>
          {day.excused ? copy.unexcuseDay : copy.excuseDay}
        </Button>
        <Button
          variant="ghost"
          disabled={!day.logged}
          onClick={() => void clearDay(queryClient, day.date)}
          className="border-line"
        >
          {copy.clearDay}
        </Button>
      </div>
    </BottomSheet>
  );
}
