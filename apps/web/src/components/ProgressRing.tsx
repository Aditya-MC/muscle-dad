import type { ReactNode } from 'react';

/** Hero ring: a flat red progress arc on a dark track, with content in the middle. */
export function ProgressRing({
  value,
  max,
  size = 248,
  label,
  valueText,
  children,
}: {
  value: number;
  max: number;
  size?: number;
  label: string;
  valueText: string;
  children?: ReactNode;
}) {
  const stroke = 10;
  const r = (size - stroke) / 2 - 6;
  const c = 2 * Math.PI * r;
  const frac = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div
      className="relative mx-auto grid place-items-center"
      // Full size where it fits, shrinks with the screen on narrow phones.
      style={{ width: '100%', maxWidth: size, aspectRatio: '1 / 1' }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={valueText}
    >
      <svg
        aria-hidden="true"
        className="absolute inset-0 h-full w-full -rotate-90"
        viewBox={`0 0 ${size} ${size}`}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--md-surface-2)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--md-accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * frac} ${c}`}
          style={{ transition: 'stroke-dasharray 400ms ease' }}
        />
      </svg>
      <div className="relative flex flex-col items-center">{children}</div>
    </div>
  );
}
