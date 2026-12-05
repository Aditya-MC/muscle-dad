import type { CSSProperties } from 'react';
import { cx } from '../lib/cx';
import { MUSCLE_INK, muscleColor } from '../lib/muscleColors';
import { CheckIcon } from '../shell/icons';

/**
 * Pastel muscle pill that toggles done. Filled = done (with a check), outlined = not yet.
 * `aria-pressed` and hidden text carry the state, so colour is never the only signal.
 */
export function MuscleTag({
  slug,
  name,
  done,
  onToggle,
  badge,
}: {
  slug: string;
  name: string;
  done: boolean;
  onToggle: () => void;
  badge?: string;
}) {
  const color = muscleColor(slug);
  return (
    <button
      type="button"
      aria-pressed={done}
      onClick={onToggle}
      style={{ '--tag': color, ...(done ? { color: MUSCLE_INK } : {}) } as CSSProperties}
      className={cx(
        'flex min-h-14 w-full select-none items-center justify-center gap-2 rounded-lg border-2 px-4 font-semibold transition-[background-color,transform] duration-150 active:scale-[0.98]',
        done
          ? 'border-[var(--tag)] bg-[var(--tag)]'
          : 'border-[var(--tag)] bg-transparent text-ink',
      )}
    >
      {done ? (
        <CheckIcon className="h-4 w-4" aria-hidden="true" />
      ) : (
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[var(--tag)]" />
      )}
      {name}
      <span className="sr-only">{done ? 'Done' : 'Not yet'}</span>
      {badge && (
        <span
          className={cx(
            'rounded-full px-2 py-0.5 text-xs font-bold',
            done ? 'bg-black/10' : 'bg-surface-2 text-muted',
          )}
        >
          {badge}
        </span>
      )}
    </button>
  );
}
