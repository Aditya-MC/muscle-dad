import { useLayoutEffect, useRef, useState } from 'react';
import { cx } from '../lib/cx';
import type { WeekLinePoint } from '../lib/weekLine';
import { smoothPath } from '../lib/weekLine';

// Coordinates are percentages of the layer. Six days ago sits at the left, today (the arrow) at
// the right, both inside the ring; the line swings around its middle, behind the figure.
const X_FIRST = 13;
const X_TODAY = 87;
const Y_MID = 50;
const Y_SWING = 17;

/** -1..1 (down for a miss, up for a day done) to a y percentage. */
const yOf = (value: number) => Y_MID - value * Y_SWING;

/** Draw-in length; the line and the arrow share one clock, so the arrow always sits on the tip. */
const DRAW_MS = 1600;

/** Slow start, slow landing. */
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Arrowhead pointing along +x, its tip just past the line's end. */
const ARROW = 'M-5,-5.5 L5,0 L-5,5.5 L-2.5,0 Z';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * Draws `path` up to `progress` (0..1) and puts the arrow on the tip, turned along the curve.
 * Returns false where SVG geometry isn't available (jsdom).
 */
function drawTo(path: SVGPathElement, arrow: SVGPathElement, progress: number, scale: number) {
  if (typeof path.getTotalLength !== 'function') return false;
  const total = path.getTotalLength();
  const at = total * progress;
  path.style.strokeDasharray = `${total} ${total}`;
  path.style.strokeDashoffset = `${total - at}`;
  const a = path.getPointAtLength(Math.max(0, Math.min(at, total) - 1));
  const b = path.getPointAtLength(Math.max(1, Math.min(at, total)));
  const tip = path.getPointAtLength(at);
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  arrow.setAttribute('transform', `translate(${tip.x} ${tip.y}) rotate(${angle}) scale(${scale})`);
  return true;
}

/**
 * The last 7 days as a neon red line behind the progress ring and figure: no axes, labels or
 * numbers. A faint midline marks "rest"; done days rise above it, misses drop below, and a
 * glowing arrowhead rides the tip in as the line draws, landing on today. A fully consistent
 * stretch glows brighter: Dad noticed. Decorative: the summary for screen readers lives next
 * to the ring.
 */
export function WeekLine({ points, onTrack }: { points: WeekLinePoint[]; onTrack: boolean }) {
  // Drawn in real pixels: a stretched SVG (non-scaling stroke) breaks the draw-in dash in Chrome.
  const ref = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const arrowRef = useRef<SVGPathElement>(null);
  /** The draw-in plays once per mount; later changes (a muscle logged, a resize) just redraw. */
  const played = useRef(false);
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

  const w = size?.w ?? 0;
  const h = size?.h ?? 0;
  const xOf = (i: number) => X_FIRST + (i * (X_TODAY - X_FIRST)) / Math.max(1, points.length - 1);
  const d = smoothPath(
    points.map((p, i) => ({ x: (xOf(i) / 100) * w, y: (yOf(p.value) / 100) * h })),
  );
  const scale = onTrack ? 1.2 : 1;

  useLayoutEffect(() => {
    const path = pathRef.current;
    const arrow = arrowRef.current;
    if (!path || !arrow || !d) return;
    if (played.current || prefersReducedMotion()) {
      drawTo(path, arrow, 1, scale);
      played.current = true;
      return;
    }
    played.current = true;
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      const t = Math.min(1, (now - start) / DRAW_MS);
      if (!drawTo(path, arrow, easeInOutCubic(t), scale)) return;
      if (t < 1) frame = requestAnimationFrame(step);
    };
    drawTo(path, arrow, 0, scale);
    frame = requestAnimationFrame(step);
    // Interrupted (unmount, resize, new data): land on the finished line straight away.
    return () => {
      cancelAnimationFrame(frame);
      drawTo(path, arrow, 1, scale);
    };
  }, [d, scale]);

  if (points.length === 0) return null;

  return (
    <div ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0">
      {size && w > 0 && (
        <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${w} ${h}`}>
          <line
            x1={(X_FIRST / 100) * w}
            x2={(X_TODAY / 100) * w}
            y1={(Y_MID / 100) * h}
            y2={(Y_MID / 100) * h}
            className="md-week-mid"
          />
          <path
            ref={pathRef}
            d={d}
            className={cx('md-week-line md-week-line-in', onTrack && 'md-week-line-high')}
            fill="none"
          />
          <path ref={arrowRef} d={ARROW} className="md-week-arrow md-week-line-in" />
        </svg>
      )}
    </div>
  );
}
