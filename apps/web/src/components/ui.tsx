import {
  forwardRef,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { cx } from '../lib/cx';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-accent-ink border-accent font-bold shadow-[0_6px_20px_-8px_var(--md-accent)] active:brightness-90',
  secondary: 'bg-surface text-ink border-line hover:border-muted active:bg-surface-2',
  ghost: 'bg-transparent text-ink border-transparent active:bg-surface-2',
  danger: 'bg-bad-bg text-bad-ink border-bad font-bold active:brightness-90',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  block?: boolean;
}

/** Real button with a 44px minimum touch target and a visible pressed state. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', block, className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        'inline-flex min-h-11 min-w-11 select-none items-center justify-center gap-2 rounded-xl border px-4 py-2 font-semibold transition-[filter,background-color,transform] duration-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55',
        VARIANTS[variant],
        block && 'w-full',
        className,
      )}
      {...rest}
    />
  );
});

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, error, hint, id, className, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={inputId} className="font-medium">
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={cx(error ? errorId : null, hint ? hintId : null) || undefined}
        className={cx(
          'min-h-12 rounded-xl border bg-surface px-3 text-ink placeholder:text-muted',
          error ? 'border-bad' : 'border-line',
        )}
        {...rest}
      />
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm font-medium text-bad-ink">
          {error}
        </p>
      )}
    </div>
  );
});

export function Card({
  className,
  children,
  padded = true,
}: {
  className?: string;
  children: ReactNode;
  /** false for edge-to-edge lists inside the card. */
  padded?: boolean;
}) {
  return (
    <div className={cx('rounded-2xl border border-line bg-surface', padded && 'p-4', className)}>
      {children}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('skeleton', className)} />;
}

/** Announces loading to screen readers while skeletons are visible. */
export function LoadingRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  retryLabel,
}: {
  message: string;
  onRetry?: () => void;
  retryLabel: string;
}) {
  return (
    <Card className="flex flex-col items-start gap-3">
      <p role="alert" className="font-medium">
        {message}
      </p>
      {onRetry && <Button onClick={onRetry}>{retryLabel}</Button>}
    </Card>
  );
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-4 flex items-end justify-between gap-3">
      <h1 className="hero-title text-[2.4rem]">{title}</h1>
      {children}
    </header>
  );
}
