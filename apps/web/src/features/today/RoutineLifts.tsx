import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  bestByExercise,
  exerciseKey,
  formatSet,
  formatTarget,
  isNewPr,
  type LoggedExercise,
  type Routine,
  type RoutineExercise,
  type WeightUnit,
} from '@muscle-dad/shared';
import { BottomSheet } from '../../components/BottomSheet';
import { useToast } from '../../components/Toast';
import { Button, TextField } from '../../components/ui';
import { usePrs } from '../../data/queries';
import { useCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';
import { tick } from '../../lib/haptics';
import { CheckIcon, ChevronRight } from '../../shell/icons';

const keyOf = (e: { name: string; muscle: string }) => `${e.muscle}:${exerciseKey(e.name)}`;

/**
 * Today's routine as a checklist: tap an exercise to tick it, or log its top set (which also
 * ticks it). `onChange` receives the full list of logged exercises.
 */
export function RoutineLifts({
  routine,
  logged,
  disabled,
  onChange,
}: {
  routine: Routine;
  logged: LoggedExercise[];
  disabled?: boolean;
  onChange: (next: LoggedExercise[]) => void;
}) {
  const copy = useCopy();
  const toast = useToast();
  const prs = usePrs();
  const [setFor, setSetFor] = useState<RoutineExercise | null>(null);
  const bests = useMemo(
    () => new Map(bestByExercise(prs.data ?? []).map((b) => [b.key, b.best])),
    [prs.data],
  );
  const done = new Map(logged.map((l) => [keyOf(l), l]));
  const doneCount = routine.exercises.filter((e) => done.has(keyOf(e))).length;

  // Keeps routine order; exercises logged but no longer in the routine stay at the end.
  const withChange = (e: RoutineExercise, entry: LoggedExercise | null): LoggedExercise[] => {
    const next = new Map(done);
    if (entry) next.set(keyOf(e), entry);
    else next.delete(keyOf(e));
    const ordered = routine.exercises.flatMap((r) => next.get(keyOf(r)) ?? []);
    const extra = [...next.values()].filter(
      (l) => !routine.exercises.some((r) => keyOf(r) === keyOf(l)),
    );
    return [...ordered, ...extra];
  };

  return (
    <section aria-labelledby="todays-lifts" className="mb-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="todays-lifts" className="text-xl">
          {copy.todaysLifts}
          <span className="ml-2 text-base font-normal not-italic text-muted tabular">
            {doneCount}/{routine.exercises.length}
          </span>
        </h2>
        <Link
          to="/prs"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-muted"
        >
          My PRs <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      <ol className="flex flex-col gap-2">
        {routine.exercises.map((e) => {
          const entry = done.get(keyOf(e));
          const best = bests.get(keyOf(e));
          const set =
            entry?.weight !== undefined && entry.reps !== undefined
              ? { weight: entry.weight, reps: entry.reps, unit: entry.unit ?? 'kg' }
              : null;
          return (
            <li key={keyOf(e)} className="flex items-stretch gap-2">
              <button
                type="button"
                aria-pressed={Boolean(entry)}
                disabled={disabled}
                onClick={() => {
                  tick();
                  onChange(withChange(e, entry ? null : { name: e.name, muscle: e.muscle }));
                }}
                className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-lg bg-surface px-4 py-2.5 text-left active:brightness-125 disabled:opacity-55"
              >
                <span
                  aria-hidden="true"
                  className={cx(
                    'grid h-7 w-7 shrink-0 place-items-center rounded-full border-2',
                    entry ? 'border-accent bg-accent text-accent-ink' : 'border-muted',
                  )}
                >
                  {entry && <CheckIcon className="h-4 w-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cx(
                      'block truncate font-semibold',
                      entry && 'text-muted line-through',
                    )}
                  >
                    {e.name}
                  </span>
                  <span className="block truncate text-sm text-muted tabular">
                    {formatTarget(e)}
                    {best && ` · best ${formatSet(best)}`}
                  </span>
                </span>
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => setSetFor(e)}
                aria-label={
                  set
                    ? `${e.name} top set ${formatSet(set)}, edit`
                    : `${copy.liftLogSet} for ${e.name}`
                }
                className={cx(
                  'flex w-20 shrink-0 flex-col items-center justify-center rounded-lg px-2 text-center text-xs font-semibold active:brightness-125 disabled:opacity-55',
                  set ? 'bg-accent-soft text-accent-fg' : 'bg-surface text-muted',
                )}
              >
                {set ? (
                  <span className="tabular">
                    {set.weight === 0 ? 'Body' : `${set.weight} ${set.unit}`}
                    <br />× {set.reps}
                  </span>
                ) : (
                  <>
                    <span className="text-lg leading-none">+</span>
                    <span>Set</span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ol>

      <TopSetSheet
        exercise={setFor}
        current={setFor ? (done.get(keyOf(setFor)) ?? null) : null}
        lastUnit={setFor ? bests.get(keyOf(setFor))?.unit : undefined}
        onClose={() => setSetFor(null)}
        onSave={(e, set) => {
          tick();
          const entry: LoggedExercise = set
            ? { name: e.name, muscle: e.muscle, ...set }
            : { name: e.name, muscle: e.muscle };
          if (set && isNewPr({ ...set, exercise: e.name, muscle: e.muscle }, prs.data ?? [])) {
            toast.show(copy.prNew({ exercise: e.name }), 'good');
          }
          onChange(withChange(e, entry));
          setSetFor(null);
        }}
      />
    </section>
  );
}

function TopSetSheet({
  exercise,
  current,
  lastUnit,
  onClose,
  onSave,
}: {
  exercise: RoutineExercise | null;
  current: LoggedExercise | null;
  lastUnit: WeightUnit | undefined;
  onClose: () => void;
  onSave: (
    e: RoutineExercise,
    set: { weight: number; unit: WeightUnit; reps: number } | null,
  ) => void;
}) {
  const copy = useCopy();
  return (
    <BottomSheet open={Boolean(exercise)} onClose={onClose} title={exercise?.name ?? ''}>
      {exercise && (
        // Keyed so the form resets for each exercise.
        <TopSetForm
          key={exercise.name}
          exercise={exercise}
          current={current}
          unit={current?.unit ?? lastUnit ?? 'kg'}
          hint={copy.liftSetHint}
          onSave={onSave}
        />
      )}
    </BottomSheet>
  );
}

function TopSetForm({
  exercise,
  current,
  unit: initialUnit,
  hint,
  onSave,
}: {
  exercise: RoutineExercise;
  current: LoggedExercise | null;
  unit: WeightUnit;
  hint: string;
  onSave: (
    e: RoutineExercise,
    set: { weight: number; unit: WeightUnit; reps: number } | null,
  ) => void;
}) {
  const [weight, setWeight] = useState(current?.weight?.toString() ?? '');
  const [reps, setReps] = useState(current?.reps?.toString() ?? '');
  const [unit, setUnit] = useState<WeightUnit>(initialUnit);
  const [error, setError] = useState<{ weight?: string; reps?: string }>({});

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const w = Number(weight.replace(',', '.'));
    const r = Number(reps);
    const errs: typeof error = {};
    if (weight.trim() === '' || !Number.isFinite(w) || w < 0 || w > 2000)
      errs.weight = 'Enter a weight from 0 to 2000 (0 for bodyweight)';
    if (!Number.isInteger(r) || r < 1 || r > 100) errs.reps = 'Enter 1 to 100 reps';
    setError(errs);
    if (errs.weight || errs.reps) return;
    onSave(exercise, { weight: Math.round(w * 100) / 100, unit, reps: r });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="text-muted">
        Target {formatTarget(exercise)}. {hint}
      </p>
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <TextField
          label="Weight"
          inputMode="decimal"
          autoComplete="off"
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          error={error.weight}
        />
        <div
          role="radiogroup"
          aria-label="Unit"
          className="mb-0.5 flex rounded-2xl bg-surface-2 p-1"
        >
          {(['kg', 'lb'] as const).map((u) => (
            <button
              key={u}
              type="button"
              role="radio"
              aria-checked={unit === u}
              onClick={() => setUnit(u)}
              className={cx(
                'min-h-10 min-w-12 rounded-xl px-3 font-semibold',
                unit === u ? 'bg-ink text-bg' : 'text-muted',
              )}
            >
              {u}
            </button>
          ))}
        </div>
      </div>
      <TextField
        label="Reps"
        inputMode="numeric"
        autoComplete="off"
        value={reps}
        onChange={(e) => setReps(e.target.value)}
        error={error.reps}
      />
      <Button type="submit" variant="primary" className="min-h-12 rounded-lg!">
        Save set
      </Button>
      {current?.weight !== undefined && (
        <Button className="rounded-lg!" onClick={() => onSave(exercise, null)}>
          Remove set (keep it ticked)
        </Button>
      )}
    </form>
  );
}
