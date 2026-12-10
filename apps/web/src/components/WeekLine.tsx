import { useLayoutEffect, useRef, useState } from 'react';
import { cx } from '../lib/cx';
import type { WeekLinePoint } from '../lib/weekLine';
import { smoothPath } from '../lib/weekLine';

// Coordinates are percentages of the layer. The line runs Monday (entering from the left edge)
// to today (the dot, inside the ring), in the lower part of the ring, behind the figure's legs.
const X_START = -4;
const X_TODAY = 84;
const Y_FULL = 58;
const Y_EMPTY = 88;

const yOf = (value: number) => Y_EMPTY - value * (Y_EMPTY - Y_FULL);

/**
 * This week's momentum as a quiet line behind the progress ring: no axes, labels or numbers.
 * It rises from the left edge and stops at today (a red dot). On a consistent week it turns red
 * and glows: Dad noticed. Decorative: the summary for screen
 * readers lives next to the ring.
 */
export function WeekLine({ points, onTrack }: { points: WeekLinePoint[]; onTrack: boolean }) {
  // Drawn in real pixels: a stretched SVG (non-scaling stroke) breaks the draw-in dash in Chrome.
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const visible = points.length > 0;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [visible]);

  const last = points.at(-1);
  if (!last) return null;
  const w = size?.w ?? 0;
  const h = size?.h ?? 0;
  // Days are spread evenly from the left edge to today, so the climb uses the full width.
  const xOf = (i: number) => X_START + (i * (X_TODAY - X_START)) / Math.max(1, points.length - 1);
  const xy = points.map((p, i) => ({
    x: (xOf(i) / 100) * w,
    y: (yOf(p.value) / 100) * h,
  }));
  const d = smoothPath(xy);

  return (
    <div ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0">
      {size && w > 0 && (
        <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${w} ${h}`}>
          <path
            d={d}
            pathLength={1}
            className={cx('md-week-line md-week-line-draw', onTrack && 'md-week-line-high')}
            fill="none"
          />
        </svg>
      )}
      <span
        className={cx(
          'md-week-dot absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent',
          onTrack ? 'h-3 w-3' : 'h-2.5 w-2.5',
        )}
        style={{ left: `${X_TODAY}%`, top: `${yOf(last.value)}%` }}
      />
    </div>
  );
}
