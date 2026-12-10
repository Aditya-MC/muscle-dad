import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '../lib/cx';

/**
 * Hero ring: a red progress arc with a slight glow on a dark track, content in the middle.
 * When progress reaches 100% (a transition, not on load) the arc glows softly once.
 */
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
  // Leave room inside the box for the glow so it isn't clipped at the screen edge.
  const r = (size - stroke) / 2 - 14;
  const c = 2 * Math.PI * r;
  const frac = max > 0 ? Math.min(1, value / max) : 0;
  const complete = max > 0 && frac >= 1;

  // Flash once when it *becomes* complete. Opening an already-finished day doesn't flash.
  const wasComplete = useRef(complete);
  // The class is added for one run and removed when it ends, so the arc is never remounted
  // (remounting would cut its travel animation short).
  const [flashing, setFlashing] = useState(false);
  useEffect(() => {
    if (complete && !wasComplete.current) setFlashing(true);
    if (!complete) setFlashing(false);
    wasComplete.current = complete;
  }, [complete]);

  const circle = { cx: size / 2, cy: size / 2, r, fill: 'none', strokeWidth: stroke } as const;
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
      data-complete={complete || undefined}
    >
      <svg
        aria-hidden="true"
        className="absolute inset-0 h-full w-full"
        viewBox={`0 0 ${size} ${size}`}
      >
        <circle {...circle} stroke="var(--md-surface-2)" />
      </svg>
      {/* The arc sits in its own layer so only it glows (not the grey track). */}
      <svg
        aria-hidden="true"
        data-testid="ring-arc"
        className={cx(
          'md-ring-arc absolute inset-0 h-full w-full -rotate-90',
          flashing && 'md-ring-flash',
        )}
        onAnimationEnd={() => setFlashing(false)}
        viewBox={`0 0 ${size} ${size}`}
      >
        {/* Always mounted so the very first step animates from zero too (hidden at zero,
            where a round cap would otherwise leave a dot). */}
        <circle
          {...circle}
          stroke="var(--md-accent)"
          strokeLinecap="round"
          strokeDasharray={`${c * frac} ${c}`}
          opacity={frac > 0 ? 1 : 0}
          style={{
            transition: 'stroke-dasharray 900ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease',
          }}
        />
      </svg>
      <div className="relative flex flex-col items-center">{children}</div>
    </div>
  );
}
