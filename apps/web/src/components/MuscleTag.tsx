import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { cx } from '../lib/cx';
import { MUSCLE_INK, muscleColor } from '../lib/muscleColors';
import { CheckIcon } from '../shell/icons';

const CORNER = 10;
/** Radius of the bite taken out of the top and bottom edge where the stub tears off. */
const BITE = 5;
/** Width of the stub (left of the perforation), which holds the state mark. */
const STUB = 46;

/**
 * Ticket silhouette: rounded corners and a half-moon bite in the top and bottom edge, both on
 * the stub line. Filled only (no outline), so the bites show the page through.
 */
function ticketPath(w: number, h: number): string {
  const r = Math.min(CORNER, h / 4);
  const n = BITE;
  return [
    `M${r},0`,
    `H${STUB - n}`,
    `A${n},${n} 0 0 0 ${STUB + n},0`,
    `H${w - r}`,
    `A${r},${r} 0 0 1 ${w},${r}`,
    `V${h - r}`,
    `A${r},${r} 0 0 1 ${w - r},${h}`,
    `H${STUB + n}`,
    `A${n},${n} 0 0 0 ${STUB - n},${h}`,
    `H${r}`,
    `A${r},${r} 0 0 1 0,${h - r}`,
    `V${r}`,
    `A${r},${r} 0 0 1 ${r},0`,
    'Z',
  ].join(' ');
}

/** The button's size, measured before paint so the ticket never flashes in late. */
function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () =>
      setSize((prev) =>
        prev && prev.w === el.offsetWidth && prev.h === el.offsetHeight
          ? prev
          : { w: el.offsetWidth, h: el.offsetHeight },
      );
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/**
 * Muscle toggle shaped like an event ticket: a stub with the state mark, a fine dotted
 * perforation, then the name. Graphite = not yet, solid red = done; the check stamps in only
 * when the person ticks it. `aria-pressed` and hidden text carry the state, so colour is never
 * the only signal.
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
  const [ref, size] = useSize<HTMLButtonElement>();
  // Stamp only on a real tick, not for muscles that were already done when the screen opened.
  const wasDone = useRef(done);
  const stamp = done && !wasDone.current;
  if (!done) wasDone.current = false;

  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={done}
      onClick={onToggle}
      style={{ '--tag': color, ...(done ? { color: MUSCLE_INK } : {}) } as CSSProperties}
      className={cx(
        'relative flex min-h-14 w-full select-none items-stretch font-semibold tracking-tight transition-transform duration-150 active:scale-[0.97]',
        !done && 'text-ink',
      )}
    >
      {size && size.w > 0 && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox={`0 0 ${size.w} ${size.h}`}
        >
          <path
            d={ticketPath(size.w, size.h)}
            className={cx(
              'transition-[fill] duration-200 ease-out',
              done ? 'fill-[var(--tag)]' : 'fill-surface-2',
            )}
          />
          <line
            x1={STUB}
            x2={STUB}
            y1={BITE + 6}
            y2={size.h - BITE - 6}
            strokeWidth={1.5}
            strokeDasharray="0 4.5"
            strokeLinecap="round"
            className={cx(
              'transition-[stroke] duration-200',
              done ? 'stroke-white/45' : 'stroke-muted/45',
            )}
          />
        </svg>
      )}
      <span
        aria-hidden="true"
        className="relative grid shrink-0 place-items-center"
        style={{ width: STUB }}
      >
        {done ? (
          <CheckIcon className={cx('h-[18px] w-[18px]', stamp && 'md-stamp')} />
        ) : (
          <span className="h-3.5 w-3.5 rounded-full border-[1.5px] border-muted/60" />
        )}
      </span>
      <span className="relative flex flex-1 items-center justify-center gap-2 py-2 pl-1 pr-4">
        {name}
        <span className="sr-only">{done ? 'Done' : 'Not yet'}</span>
        {badge && (
          <span
            className={cx(
              'rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide',
              done ? 'bg-black/15' : 'bg-surface text-muted',
            )}
          >
            {badge}
          </span>
        )}
      </span>
    </button>
  );
}
