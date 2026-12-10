import { useState } from 'react';
import {
  SPLIT_PRESETS,
  WEEKDAY_NAMES,
  buildPresetWeek,
  presetDayOptions,
  type Routine,
} from '@muscle-dad/shared';
import { Button } from '../../components/ui';
import { useCopy } from '../../lib/copy';
import { cx } from '../../lib/cx';
import { tick } from '../../lib/haptics';
import { CheckIcon } from '../../shell/icons';

/** Step one of planning: pick a split and how many days a week; returns a full week. */
export function SplitPicker({
  onPick,
  onCancel,
}: {
  onPick: (week: (Routine | null)[]) => void;
  onCancel?: () => void;
}) {
  const copy = useCopy();
  const [presetId, setPresetId] = useState(SPLIT_PRESETS[0]?.id ?? '');
  const preset = SPLIT_PRESETS.find((p) => p.id === presetId) ?? SPLIT_PRESETS[0];
  const options = preset ? presetDayOptions(preset) : [];
  const [days, setDays] = useState<number>(options.at(-1) ?? 3);
  const chosenDays = options.includes(days) ? days : (options.at(-1) ?? 3);
  const preview = preset ? buildPresetWeek(preset, chosenDays) : [];

  return (
    <section aria-labelledby="pick-split">
      <h2 id="pick-split" className="hero-title mb-1 text-3xl">
        {copy.planPickSplit}
      </h2>
      <p className="mb-5 text-muted">{copy.planPickSplitHint}</p>

      <div role="radiogroup" aria-label="Split" className="mb-5 flex flex-col gap-2">
        {SPLIT_PRESETS.map((p) => {
          const on = p.id === presetId;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                tick();
                setPresetId(p.id);
              }}
              className={cx(
                'flex min-h-16 w-full items-center gap-3 rounded-lg px-4 py-3 text-left active:brightness-125',
                on ? 'bg-accent text-accent-ink' : 'bg-surface',
              )}
            >
              <span className="flex-1">
                <span className="block font-display text-lg font-bold italic">{p.name}</span>
                <span className={cx('block text-sm', on ? 'opacity-85' : 'text-muted')}>
                  {p.blurb}
                </span>
              </span>
              {on && <CheckIcon className="h-5 w-5 shrink-0" />}
            </button>
          );
        })}
      </div>

      {options.length > 1 && (
        <fieldset className="mb-5">
          <legend className="mb-2 font-semibold">{copy.planDaysPerWeek}</legend>
          <div className="flex gap-2">
            {options.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === chosenDays}
                onClick={() => setDays(n)}
                className={cx(
                  'min-h-12 flex-1 rounded-lg font-semibold tabular active:brightness-125',
                  n === chosenDays ? 'bg-ink text-bg' : 'bg-surface',
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <ol aria-label="Week preview" className="mb-6 grid grid-cols-7 gap-1 text-center">
        {preview.map((r, i) => (
          <li
            key={WEEKDAY_NAMES[i]}
            className={cx(
              'flex min-h-16 flex-col items-center justify-center rounded-md px-0.5 py-2',
              r ? 'bg-surface-2' : 'bg-surface',
            )}
          >
            <span className="text-xs font-semibold text-muted">
              {WEEKDAY_NAMES[i]?.slice(0, 1)}
            </span>
            <span className={cx('text-[0.7rem] leading-tight', !r && 'text-muted')}>
              {r ? r.name.replace('Full body ', 'FB ') : '–'}
            </span>
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-2">
        <Button
          variant="primary"
          className="min-h-14 rounded-lg!"
          onClick={() => preset && onPick(buildPresetWeek(preset, chosenDays))}
        >
          {copy.planUseSplit}
        </Button>
        <Button
          className="min-h-12 rounded-lg!"
          onClick={() => onPick(Array.from({ length: 7 }, () => null))}
        >
          {copy.planStartBlank}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </section>
  );
}
