import { useId, type ReactNode } from 'react';
import { cx } from '../lib/cx';

/** Labelled on/off switch (role="switch"), whole row is a 44px+ target. */
export function Switch({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  description?: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-1">
      <div className="flex flex-col">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        {description && (
          <span id={`${id}-d`} className="text-sm text-muted">
            {description}
          </span>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-d` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative inline-flex h-11 w-16 shrink-0 items-center rounded-full border-2 transition-colors disabled:opacity-55',
          checked ? 'border-accent bg-accent' : 'border-line bg-surface-2',
        )}
      >
        <span className="sr-only">{checked ? 'On' : 'Off'}</span>
        <span
          aria-hidden="true"
          className={cx(
            'absolute h-7 w-7 rounded-full bg-surface shadow-sm transition-transform',
            checked ? 'translate-x-7' : 'translate-x-1.5',
          )}
        />
      </button>
    </div>
  );
}
