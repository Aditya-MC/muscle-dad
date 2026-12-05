import { cx } from '../lib/cx';
import { CheckIcon } from '../shell/icons';

/** A big, one-tap toggle for a muscle. `aria-pressed` carries the state; text, not just colour. */
export function MuscleToggle({
  name,
  done,
  onToggle,
  size = 'lg',
  disabled,
  badge,
}: {
  /** Small label under the name, e.g. "Catch-up". */
  badge?: string;
  name: string;
  done: boolean;
  onToggle: () => void;
  size?: 'lg' | 'sm';
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={done}
      disabled={disabled}
      onClick={onToggle}
      className={cx(
        'group flex w-full select-none items-center justify-between gap-3 rounded-2xl border text-left transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] disabled:opacity-55',
        size === 'lg' ? 'min-h-16 px-4 py-3' : 'min-h-12 px-3 py-2',
        done
          ? 'border-accent bg-accent-soft'
          : 'border-line bg-surface hover:border-muted active:bg-surface-2',
      )}
    >
      <span
        className={cx(
          'font-display font-bold uppercase tracking-wide',
          size === 'lg' ? 'text-2xl' : 'text-lg',
          done ? 'text-accent-fg' : 'text-ink',
        )}
      >
        {name}
        {badge && (
          <span className="mt-0.5 block w-fit rounded-full border border-accent px-2 py-0.5 font-sans text-xs font-bold normal-case tracking-normal text-accent-fg">
            {badge}
          </span>
        )}
      </span>
      <span className="flex items-center gap-2">
        {size === 'lg' && (
          <span className={cx('text-sm font-semibold', done ? 'text-accent-fg' : 'text-muted')}>
            {done ? 'Done' : 'Not yet'}
          </span>
        )}
        <span
          aria-hidden="true"
          className={cx(
            'grid place-items-center rounded-full border-2 transition-colors',
            size === 'lg' ? 'h-9 w-9' : 'h-7 w-7',
            done ? 'border-accent bg-accent text-accent-ink' : 'border-line',
          )}
        >
          {done && <CheckIcon className={size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'} />}
        </span>
      </span>
    </button>
  );
}
