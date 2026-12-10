import { useMemo, useState } from 'react';
import {
  DEFAULT_TARGET,
  EXERCISE_LIBRARY,
  exerciseKey,
  formatTarget,
  routineMuscles,
  type Muscle,
  type Routine,
  type RoutineExercise,
} from '@muscle-dad/shared';
import { BottomSheet } from '../../components/BottomSheet';
import { Button, TextField } from '../../components/ui';
import { useCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';
import { tick } from '../../lib/haptics';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  CloseIcon,
  MinusIcon,
  PlusIcon,
} from '../../shell/icons';

/** Edits one weekday: training or rest, routine name, exercises and their targets. */
export function RoutineSheet({
  open,
  dayName,
  routine,
  muscles,
  onChange,
  onClose,
}: {
  open: boolean;
  dayName: string;
  routine: Routine | null;
  muscles: Muscle[];
  onChange: (routine: Routine | null) => void;
  onClose: () => void;
}) {
  const copy = useCopy();
  const [picking, setPicking] = useState(false);
  const names = useMemo(() => new Map(muscles.map((m) => [m.slug, m.name])), [muscles]);
  const close = () => {
    setPicking(false);
    onClose();
  };

  const update = (patch: Partial<Routine>) =>
    onChange({
      name: routine?.name ?? '',
      muscles: routine?.muscles ?? [],
      exercises: routine?.exercises ?? [],
      ...patch,
    });
  const setExercise = (i: number, patch: Partial<RoutineExercise>) =>
    update({
      exercises: (routine?.exercises ?? []).map((e, j) => (j === i ? { ...e, ...patch } : e)),
    });
  const move = (i: number, by: number) => {
    const list = [...(routine?.exercises ?? [])];
    const [item] = list.splice(i, 1);
    if (!item) return;
    list.splice(i + by, 0, item);
    update({ exercises: list });
  };
  // Unpicking a muscle also drops its exercises (they would bring the muscle straight back).
  const toggleMuscle = (slug: string) => {
    tick();
    const picked = routineMuscles(routine);
    if (picked.includes(slug)) {
      update({
        muscles: picked.filter((m) => m !== slug),
        exercises: (routine?.exercises ?? []).filter((e) => e.muscle !== slug),
      });
    } else {
      update({ muscles: [...picked, slug] });
    }
  };

  const picked = routineMuscles(routine);
  const exerciseCount = (slug: string) =>
    routine?.exercises.filter((e) => e.muscle === slug).length ?? 0;

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title={picking ? copy.exerciseAdd : `${dayName}${routine ? `: ${routine.name || '…'}` : ''}`}
    >
      {picking ? (
        <ExercisePicker
          muscles={muscles}
          picked={picked}
          chosen={routine?.exercises ?? []}
          onPick={(e) => {
            tick();
            update({
              muscles: picked.includes(e.muscle) ? picked : [...picked, e.muscle],
              exercises: [...(routine?.exercises ?? []), { ...e, ...DEFAULT_TARGET }],
            });
            setPicking(false);
          }}
          onBack={() => setPicking(false)}
        />
      ) : (
        <div className="flex flex-col gap-5">
          <div role="radiogroup" aria-label="Day type" className="grid grid-cols-2 gap-2">
            {[
              { label: copy.routineTrainingDay, on: Boolean(routine) },
              { label: copy.routineRestDay, on: !routine },
            ].map((o, i) => (
              <button
                key={o.label}
                type="button"
                role="radio"
                aria-checked={o.on}
                onClick={() => {
                  if (o.on) return;
                  tick();
                  onChange(i === 0 ? { name: '', muscles: [], exercises: [] } : null);
                }}
                className={cx(
                  'min-h-12 rounded-lg font-semibold active:brightness-125',
                  o.on ? 'bg-accent text-accent-ink' : 'bg-surface-2',
                )}
              >
                {o.label}
              </button>
            ))}
          </div>

          {routine && (
            <>
              {/* 1. Name */}
              <TextField
                label={copy.routineName}
                value={routine.name}
                maxLength={40}
                placeholder={picked.map((m) => names.get(m) ?? m).join(' + ') || 'Push'}
                onChange={(e) => update({ name: e.target.value })}
              />

              {/* 2. Muscle groups: exactly what Today shows for this day. */}
              <fieldset>
                <legend className="mb-1 font-medium">{copy.routineMuscles}</legend>
                <p className="mb-2 text-sm text-muted">{copy.routineMusclesHint}</p>
                <div className="grid grid-cols-2 gap-2">
                  {muscles.map((m) => {
                    const on = picked.includes(m.slug);
                    const n = exerciseCount(m.slug);
                    return (
                      <button
                        key={m.slug}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleMuscle(m.slug)}
                        className={cx(
                          'flex min-h-12 items-center gap-2 rounded-lg border-2 px-3 text-left font-semibold active:scale-[0.98]',
                          on
                            ? 'border-accent bg-accent text-accent-ink'
                            : 'border-transparent bg-surface-2',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cx(
                            'grid h-5 w-5 shrink-0 place-items-center rounded-sm border-2',
                            on ? 'border-accent-ink' : 'border-muted',
                          )}
                        >
                          {on && <CheckIcon className="h-3.5 w-3.5" />}
                        </span>
                        <span className="flex-1 truncate">{m.name}</span>
                        {n > 0 && (
                          <span className="text-xs font-medium opacity-80 tabular">
                            {n}
                            <span className="sr-only"> exercises</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {/* 3. Add exercise, 4. the list */}
              <section aria-label="Exercises">
                <Button
                  block
                  variant="primary"
                  className="mb-3 min-h-12 rounded-lg!"
                  onClick={() => setPicking(true)}
                >
                  <PlusIcon className="h-5 w-5" />
                  {copy.exerciseAdd}
                </Button>
                {routine.exercises.length === 0 ? (
                  <p className="text-muted">{copy.routineEmpty}</p>
                ) : (
                  <ol className="flex flex-col gap-2">
                    {routine.exercises.map((e, i) => (
                      <li key={`${e.name}-${i}`}>
                        <ExerciseRow
                          exercise={e}
                          muscleName={names.get(e.muscle) ?? e.muscle}
                          first={i === 0}
                          last={i === routine.exercises.length - 1}
                          onChange={(patch) => setExercise(i, patch)}
                          onMove={(by) => move(i, by)}
                          onRemove={() =>
                            update({ exercises: routine.exercises.filter((_, j) => j !== i) })
                          }
                        />
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          )}

          <Button className="min-h-12 rounded-lg!" onClick={close}>
            Done
          </Button>
        </div>
      )}
    </BottomSheet>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Fewer ${label.toLowerCase()}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
        className="grid h-11 w-11 place-items-center rounded-md bg-bg disabled:opacity-40"
      >
        <MinusIcon className="h-4 w-4" />
      </button>
      <span className="w-7 text-center font-semibold tabular" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        aria-label={`More ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        className="grid h-11 w-11 place-items-center rounded-md bg-bg disabled:opacity-40"
      >
        <PlusIcon className="h-4 w-4" />
      </button>
    </div>
  );
}

function ExerciseRow({
  exercise: e,
  muscleName,
  first,
  last,
  onChange,
  onMove,
  onRemove,
}: {
  exercise: RoutineExercise;
  muscleName: string;
  first: boolean;
  last: boolean;
  onChange: (patch: Partial<RoutineExercise>) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
}) {
  const iconBtn =
    'grid h-11 w-11 shrink-0 place-items-center rounded-md text-muted active:bg-bg disabled:opacity-30';
  return (
    <div className="rounded-lg bg-surface-2 p-3">
      <div className="mb-2 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{e.name}</p>
          <p className="text-sm text-muted">
            {muscleName} · {formatTarget(e)}
          </p>
        </div>
        <button
          type="button"
          className={iconBtn}
          aria-label={`Move ${e.name} up`}
          disabled={first}
          onClick={() => onMove(-1)}
        >
          <ArrowUpIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          className={iconBtn}
          aria-label={`Move ${e.name} down`}
          disabled={last}
          onClick={() => onMove(1)}
        >
          <ArrowDownIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          className={iconBtn}
          aria-label={`Remove ${e.name}`}
          onClick={onRemove}
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="flex items-center gap-2">
          <span className="text-muted">Sets</span>
          <Stepper
            label="Sets"
            value={e.sets}
            min={1}
            max={10}
            onChange={(sets) => onChange({ sets })}
          />
        </span>
        <span className="flex items-center gap-2">
          <span className="text-muted">Reps</span>
          <Stepper
            label="Minimum reps"
            value={e.repMin}
            min={1}
            max={100}
            onChange={(repMin) => onChange({ repMin, repMax: Math.max(repMin, e.repMax) })}
          />
          <span aria-hidden="true">–</span>
          <Stepper
            label="Maximum reps"
            value={e.repMax}
            min={1}
            max={100}
            onChange={(repMax) => onChange({ repMax, repMin: Math.min(repMax, e.repMin) })}
          />
        </span>
      </div>
    </div>
  );
}

/** Library search with a muscle filter, plus "add your own". */
function ExercisePicker({
  muscles,
  picked,
  chosen,
  onPick,
  onBack,
}: {
  muscles: Muscle[];
  /** The routine's muscle groups: the list starts filtered to these. */
  picked: string[];
  chosen: RoutineExercise[];
  onPick: (e: { name: string; muscle: string }) => void;
  onBack: () => void;
}) {
  const copy = useCopy();
  const [query, setQuery] = useState('');
  // 'picked' = the routine's muscle groups, null = everything, or one muscle.
  const [muscle, setMuscle] = useState<string | null>(picked.length ? 'picked' : null);
  const [customMuscle, setCustomMuscle] = useState<string | null>(null);
  const names = new Map(muscles.map((m) => [m.slug, m.name]));
  const have = new Set(chosen.map((e) => `${e.muscle}:${exerciseKey(e.name)}`));
  const q = exerciseKey(query);
  const list = EXERCISE_LIBRARY.filter(
    (e) =>
      (!muscle || (muscle === 'picked' ? picked.includes(e.muscle) : e.muscle === muscle)) &&
      (!q || exerciseKey(e.name).includes(q)),
  );
  const exact = EXERCISE_LIBRARY.some((e) => exerciseKey(e.name) === q);
  const custom = query.trim().replace(/\s+/g, ' ').slice(0, 60);

  return (
    <div className="flex flex-col gap-4">
      <TextField
        label={copy.exerciseSearch}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Bench press"
        autoComplete="off"
        enterKeyHint="search"
      />
      <div
        role="group"
        aria-label="Filter by muscle"
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
      >
        {[
          ...(picked.length ? [{ slug: 'picked', name: 'This routine' }] : []),
          { slug: null, name: 'All' },
          ...muscles,
        ].map((m) => (
          <button
            key={m.slug ?? 'all'}
            type="button"
            aria-pressed={muscle === m.slug}
            onClick={() => setMuscle(m.slug)}
            className={cx(
              'min-h-10 shrink-0 rounded-full px-3.5 text-sm font-semibold',
              muscle === m.slug ? 'bg-ink text-bg' : 'bg-surface-2',
            )}
          >
            {m.name}
          </button>
        ))}
      </div>

      {custom && !exact && (
        <div className="rounded-lg bg-surface-2 p-3">
          <p className="mb-2 font-semibold">
            {copy.exerciseCustom}: “{custom}”
          </p>
          <p className="mb-2 text-sm text-muted">Which muscle does it train?</p>
          <div className="mb-3 flex flex-wrap gap-2">
            {muscles.map((m) => (
              <button
                key={m.slug}
                type="button"
                aria-pressed={customMuscle === m.slug}
                onClick={() => setCustomMuscle(m.slug)}
                className={cx(
                  'min-h-10 rounded-full px-3.5 text-sm font-semibold',
                  customMuscle === m.slug ? 'bg-accent text-accent-ink' : 'bg-bg',
                )}
              >
                {m.name}
              </button>
            ))}
          </div>
          <Button
            variant="primary"
            className="rounded-lg!"
            disabled={!customMuscle}
            onClick={() => customMuscle && onPick({ name: custom, muscle: customMuscle })}
          >
            <PlusIcon className="h-4 w-4" /> Add
          </Button>
        </div>
      )}

      <ul className="flex flex-col gap-1.5" aria-label="Exercises">
        {list.map((e) => {
          const added = have.has(`${e.muscle}:${exerciseKey(e.name)}`);
          return (
            <li key={e.name}>
              <button
                type="button"
                disabled={added}
                onClick={() => onPick(e)}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg bg-surface-2 px-4 text-left active:brightness-125 disabled:opacity-55"
              >
                <span className="flex-1 font-semibold">{e.name}</span>
                <span className="text-sm text-muted">{names.get(e.muscle) ?? e.muscle}</span>
                {added ? (
                  <>
                    <CheckIcon className="h-4 w-4 text-muted" />
                    <span className="sr-only">(added)</span>
                  </>
                ) : (
                  <PlusIcon className="h-4 w-4 text-muted" />
                )}
              </button>
            </li>
          );
        })}
        {list.length === 0 && !custom && <li className="text-muted">No matches.</li>}
      </ul>

      <Button variant="ghost" onClick={onBack}>
        Back to routine
      </Button>
    </div>
  );
}
