import { cx } from '../lib/cx';
import { CheckIcon } from '../shell/icons';

/** A big, one-tap toggle for a muscle. `aria-pressed` carries the state; text, not just colour. */
export function MuscleToggle({
  name,
  done,
  onToggle,
  size = 'lg',
  disabled,
}: {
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
        'flex w-full select-none items-center justify-between gap-3 rounded-[10px] border text-left transition-[background-color,transform] duration-100 active:scale-[0.98] disabled:opacity-55',
        size === 'lg' ? 'min-h-16 px-4 py-3' : 'min-h-12 px-3 py-2',
        done ? 'border-good bg-good-bg' : 'border-line bg-surface active:bg-surface-2',
      )}
    >
      <span
        className={cx(
          'font-display font-bold',
          size === 'lg' ? 'text-2xl' : 'text-xl',
          done ? 'text-good-ink' : 'text-ink',
        )}
      >
        {name}
      </span>
      <span className="flex items-center gap-2">
        {size === 'lg' && (
          <span className={cx('text-sm font-semibold', done ? 'text-good-ink' : 'text-muted')}>
            {done ? 'Done' : 'Not yet'}
          </span>
        )}
        <span
          aria-hidden="true"
          className={cx(
            'grid place-items-center rounded-full border-2',
            size === 'lg' ? 'h-9 w-9' : 'h-7 w-7',
            done ? 'border-good bg-good text-white' : 'border-line',
          )}
        >
          {done && <CheckIcon className={size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'} />}
        </span>
      </span>
    </button>
  );
}
