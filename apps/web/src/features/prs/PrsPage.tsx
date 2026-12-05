import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  CreatePrBodySchema,
  EXERCISE_SUGGESTIONS,
  WEIGHT_UNITS,
  bestByExercise,
  formatSet,
  isNewPr,
  type ExerciseBest,
  type Muscle,
  type Pr,
  type WeightUnit,
} from '@muscle-dad/shared';
import { BottomSheet } from '../../components/BottomSheet';
import { useToast } from '../../components/Toast';
import {
  Button,
  Card,
  ErrorState,
  LoadingRegion,
  PageHeader,
  Skeleton,
  TextField,
} from '../../components/ui';
import { keys, useMuscles, usePlan, usePrs, useToday } from '../../data/queries';
import { api, ApiError, NetworkError } from '../../lib/api';
import { useCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';
import { formatDate } from '../../lib/dates';
import { prefs, usePrefs } from '../../lib/prefs';
import { TrophyIcon } from '../../shell/icons';
import { MUSCLE_INK, muscleColor } from '../../lib/muscleColors';

const shortDay = (d: string) => formatDate(d, { day: 'numeric', month: 'short', year: 'numeric' });

function errorText(err: unknown, fallback: string): string {
  if (err instanceof NetworkError) return 'You’re offline. PRs save when you’re connected.';
  if (err instanceof ApiError) return err.message;
  return fallback;
}

/* ---------------------------------------------------------------------------------------- */

function ExerciseRow({ item, onOpen }: { item: ExerciseBest; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-14 w-full items-end gap-2 px-4 py-3 text-left active:bg-surface-2"
        aria-label={`${item.exercise}: best ${formatSet(item.best)} on ${shortDay(item.best.achievedOn)}. ${item.history.length} entr${item.history.length === 1 ? 'y' : 'ies'}.`}
      >
        <span aria-hidden="true" className="mb-6 h-2.5 w-2.5 shrink-0 rounded-full bg-accent" />
        <span className="min-w-0">
          <span className="block font-semibold">{item.exercise}</span>
          <span className="block text-sm text-muted">
            {shortDay(item.best.achievedOn)}
            {item.history.length > 1 && ` · ${item.history.length} entries`}
          </span>
        </span>
        <span
          aria-hidden="true"
          className="mb-6 min-w-4 flex-1 border-b-2 border-dotted border-accent/50"
        />
        <span className="mb-4 shrink-0 whitespace-nowrap text-right font-display text-xl font-bold text-accent-fg tabular">
          {formatSet(item.best)}
        </span>
      </button>
    </li>
  );
}

function MuscleSection({
  muscle,
  items,
  onOpen,
  onAdd,
}: {
  muscle: Muscle;
  items: ExerciseBest[];
  onOpen: (item: ExerciseBest) => void;
  onAdd: () => void;
}) {
  const copy = useCopy();
  const headingId = `prs-${muscle.slug}`;
  return (
    <section aria-labelledby={headingId} className="mb-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id={headingId} className="hero-title text-2xl">
          {muscle.name}
        </h2>
        <Button
          variant="ghost"
          className="text-accent-fg"
          onClick={onAdd}
          aria-label={`Add ${muscle.name} PR`}
        >
          + Add
        </Button>
      </div>
      <Card padded={false} className="overflow-hidden">
        {items.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted">{copy.prsEmptyMuscle}</p>
        ) : (
          <ul className="divide-y divide-line">
            {items.map((it) => (
              <ExerciseRow key={it.key} item={it} onOpen={() => onOpen(it)} />
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}

/* ---------------------------------------------------------------------------------------- */

const FormSchema = CreatePrBodySchema.extend({
  weight: z.coerce.number().min(0, 'Weight can’t be negative').max(2000, 'That’s too heavy'),
  reps: z.coerce
    .number()
    .int('Whole reps only')
    .min(1, 'At least 1 rep')
    .max(100, 'At most 100 reps'),
});
type FormValues = z.input<typeof FormSchema>;

function AddPrSheet({
  open,
  onClose,
  muscles,
  plannedSlugs,
  initialMuscle,
  initialExercise,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  muscles: Muscle[];
  plannedSlugs: string[];
  initialMuscle: string;
  initialExercise: string;
  existing: Pr[];
}) {
  const copy = useCopy();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { prUnit } = usePrefs();
  const { today } = useToday();
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    values: {
      muscle: initialMuscle,
      exercise: initialExercise,
      weight: '' as unknown as number,
      unit: prUnit,
      reps: '' as unknown as number,
      achievedOn: today,
      note: '',
    },
  });
  const muscle = watch('muscle');
  const unit = watch('unit') as WeightUnit;

  const ordered = useMemo(
    () => [
      ...muscles.filter((m) => plannedSlugs.includes(m.slug)),
      ...muscles.filter((m) => !plannedSlugs.includes(m.slug)),
    ],
    [muscles, plannedSlugs],
  );
  const suggestions = useMemo(() => {
    const mine = existing.filter((p) => p.muscle === muscle).map((p) => p.exercise);
    return [...new Set([...mine, ...(EXERCISE_SUGGESTIONS[muscle] ?? [])])];
  }, [existing, muscle]);

  const create = useMutation({
    mutationFn: (body: z.output<typeof FormSchema>) => api<Pr>('/prs', { method: 'POST', body }),
    onSuccess: (pr, body) => {
      const isRecord = isNewPr(body, existing);
      queryClient.setQueryData<Pr[]>(keys.prs, (old) => [pr, ...(old ?? [])]);
      void queryClient.invalidateQueries({ queryKey: keys.prs });
      prefs.set({ prUnit: body.unit });
      toast.show(
        isRecord && existing.some((p) => p.muscle === body.muscle)
          ? copy.prNew({ exercise: body.exercise })
          : copy.prSaved,
        'good',
      );
      onClose();
    },
    onError: (err) => toast.show(errorText(err, copy.genericError), 'bad'),
  });

  const onSubmit = handleSubmit((values) => create.mutate(values as z.output<typeof FormSchema>));

  return (
    <BottomSheet open={open} onClose={onClose} title={copy.prAdd}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <fieldset>
          <legend className="mb-2 font-medium">Muscle</legend>
          <div className="flex flex-wrap gap-2">
            {ordered.map((m) => (
              <button
                key={m.slug}
                type="button"
                aria-pressed={muscle === m.slug}
                onClick={() => setValue('muscle', m.slug, { shouldValidate: true })}
                style={
                  muscle === m.slug
                    ? {
                        background: muscleColor(m.slug),
                        borderColor: muscleColor(m.slug),
                        color: MUSCLE_INK,
                      }
                    : undefined
                }
                className={cx(
                  'min-h-11 rounded-full border px-3.5 font-semibold active:scale-95',
                  muscle !== m.slug && 'border-line bg-surface-2',
                )}
              >
                {m.name}
              </button>
            ))}
          </div>
        </fieldset>

        <TextField
          label="Exercise"
          list="pr-exercises"
          autoComplete="off"
          error={errors.exercise?.message}
          {...register('exercise')}
        />
        <datalist id="pr-exercises">
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>

        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <TextField
            label="Weight (0 for bodyweight)"
            type="number"
            inputMode="decimal"
            step="0.5"
            min="0"
            error={errors.weight?.message}
            {...register('weight')}
          />
          <div
            role="radiogroup"
            aria-label="Unit"
            className="mb-0.5 grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface-2 p-1"
          >
            {WEIGHT_UNITS.map((u) => (
              <button
                key={u}
                type="button"
                role="radio"
                aria-checked={unit === u}
                onClick={() => setValue('unit', u)}
                className={cx(
                  'min-h-11 min-w-12 rounded-lg font-semibold',
                  unit === u ? 'bg-accent text-accent-ink' : 'text-muted',
                )}
              >
                {u}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Reps"
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            error={errors.reps?.message}
            {...register('reps')}
          />
          <TextField
            label="Date"
            type="date"
            max={today}
            error={errors.achievedOn?.message}
            {...register('achievedOn')}
          />
        </div>

        <TextField
          label="Note (optional)"
          autoComplete="off"
          error={errors.note?.message}
          {...register('note')}
        />

        <Button type="submit" variant="primary" block disabled={create.isPending}>
          {create.isPending ? 'Saving…' : 'Save PR'}
        </Button>
      </form>
    </BottomSheet>
  );
}

/* ---------------------------------------------------------------------------------------- */

function HistorySheet({ item, onClose }: { item: ExerciseBest | null; onClose: () => void }) {
  const toast = useToast();
  const copy = useCopy();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) => api(`/prs/${id}`, { method: 'DELETE' }),
    onSuccess: (_r, id) => {
      queryClient.setQueryData<Pr[]>(keys.prs, (old) => (old ?? []).filter((p) => p.id !== id));
      void queryClient.invalidateQueries({ queryKey: keys.prs });
    },
    onError: (err) => toast.show(errorText(err, copy.genericError), 'bad'),
  });
  if (!item) return null;
  return (
    <BottomSheet open onClose={onClose} title={item.exercise}>
      <p className="mb-3 text-muted">
        Best:{' '}
        <span className="font-display text-lg font-bold text-accent-fg">
          {formatSet(item.best)}
        </span>
      </p>
      <ul className="flex flex-col gap-2">
        {item.history.map((p) => (
          <li
            key={p.id}
            className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2"
          >
            <div>
              <p className="font-display text-lg font-bold tabular">
                {formatSet(p)}
                {p.id === item.best.id && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 align-middle font-sans text-xs font-bold text-accent-ink">
                    <TrophyIcon className="h-3 w-3" /> Best
                  </span>
                )}
              </p>
              <p className="text-sm text-muted">
                {shortDay(p.achievedOn)}
                {p.note && ` · ${p.note}`}
              </p>
            </div>
            <Button
              variant="ghost"
              aria-label={`Delete ${formatSet(p)} from ${shortDay(p.achievedOn)}`}
              disabled={remove.isPending}
              onClick={() => {
                remove.mutate(p.id);
                if (item.history.length === 1) onClose();
              }}
            >
              Delete
            </Button>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
}

/* ---------------------------------------------------------------------------------------- */

export default function PrsPage() {
  const copy = useCopy();
  const prs = usePrs();
  const muscles = useMuscles();
  const plan = usePlan();
  const [adding, setAdding] = useState<{ muscle: string; exercise: string } | null>(null);
  const [viewing, setViewing] = useState<ExerciseBest | null>(null);
  const [showOthers, setShowOthers] = useState(false);

  const plannedSlugs = useMemo(
    () => [...new Set((plan.data?.plan?.days ?? []).flat())],
    [plan.data],
  );
  const bests = useMemo(() => bestByExercise(prs.data ?? []), [prs.data]);

  if (prs.isPending || muscles.isPending || plan.isPending) {
    return (
      <>
        <PageHeader title={copy.prsTitle} />
        <LoadingRegion label="Loading PRs">
          <Skeleton className="mb-3 h-24" />
          <Skeleton className="mb-3 h-24" />
        </LoadingRegion>
      </>
    );
  }
  if (prs.isError || muscles.isError || plan.isError) {
    return (
      <>
        <PageHeader title={copy.prsTitle} />
        <ErrorState
          message={copy.loadFailed}
          retryLabel={copy.retry}
          onRetry={() => void prs.refetch()}
        />
      </>
    );
  }

  // Keep the viewed item fresh after deletes.
  const viewed = viewing ? (bests.find((b) => b.key === viewing.key) ?? null) : null;
  const inPlan = muscles.data.filter((m) => plannedSlugs.includes(m.slug));
  const others = muscles.data.filter(
    (m) => !plannedSlugs.includes(m.slug) && bests.some((b) => b.muscle === m.slug),
  );
  const defaultMuscle = inPlan[0]?.slug ?? muscles.data[0]?.slug ?? 'chest';

  return (
    <>
      <PageHeader title={copy.prsTitle}>
        <Button
          variant="primary"
          onClick={() => setAdding({ muscle: defaultMuscle, exercise: '' })}
        >
          <TrophyIcon className="h-5 w-5" /> {copy.prAdd}
        </Button>
      </PageHeader>
      <p className="mb-5 text-muted">{bests.length === 0 ? copy.prsEmpty : copy.prsIntro}</p>

      {inPlan.map((m) => (
        <MuscleSection
          key={m.slug}
          muscle={m}
          items={bests.filter((b) => b.muscle === m.slug)}
          onOpen={setViewing}
          onAdd={() => setAdding({ muscle: m.slug, exercise: '' })}
        />
      ))}

      {others.length > 0 && (
        <section className="mt-2">
          <Button
            block
            className="mb-3 justify-between"
            aria-expanded={showOthers}
            onClick={() => setShowOthers((v) => !v)}
          >
            {copy.prOtherMuscles} ({others.length})
          </Button>
          {showOthers &&
            others.map((m) => (
              <MuscleSection
                key={m.slug}
                muscle={m}
                items={bests.filter((b) => b.muscle === m.slug)}
                onOpen={setViewing}
                onAdd={() => setAdding({ muscle: m.slug, exercise: '' })}
              />
            ))}
        </section>
      )}

      {inPlan.length === 0 && others.length === 0 && (
        <Card className="card-glow flex flex-col items-center gap-3 py-8 text-center">
          <TrophyIcon className="h-12 w-12 text-accent-fg" />
          <p className="font-display text-2xl font-bold">{copy.prsEmpty}</p>
        </Card>
      )}

      <AddPrSheet
        open={adding !== null}
        onClose={() => setAdding(null)}
        muscles={muscles.data}
        plannedSlugs={plannedSlugs}
        initialMuscle={adding?.muscle ?? defaultMuscle}
        initialExercise={adding?.exercise ?? ''}
        existing={prs.data}
      />
      <HistorySheet item={viewed} onClose={() => setViewing(null)} />
    </>
  );
}
