import type { CSSProperties, ReactNode } from 'react';
import { muscleColor } from '../lib/muscleColors';
import { cx } from '../lib/cx';

export type MuscleState = 'idle' | 'planned' | 'done';

/**
 * Original, stylised front/back body figure. Each muscle group is drawn on the left half only
 * and mirrored, so both sides always match. Coordinates use a 160 x 340 box per view.
 */
const W = 160;

type Shape = ReactNode;

/** Left-side shapes per muscle group, per view. */
const FRONT: Record<string, Shape> = {
  shoulders: <ellipse cx="42" cy="74" rx="11" ry="15" transform="rotate(22 42 74)" />,
  chest: <path d="M80.6 62 L58 62 Q49 66 50 79 Q52 94 64 99 Q74 101 80.6 96 Z" />,
  biceps: <ellipse cx="35" cy="106" rx="8" ry="17" transform="rotate(12 35 106)" />,
  core: (
    <>
      <path d="M68 104 L80.6 104 L80.6 150 L70 150 Q67 128 68 104 Z" />
      <path d="M65 106 Q57 124 60 147 L67 149 Q64 126 65 106 Z" />
    </>
  ),
  quads: <path d="M57 186 Q50 212 54 246 Q60 262 70 262 Q78 250 79 222 Q79 198 76 190 Z" />,
};

const BACK: Record<string, Shape> = {
  shoulders: <ellipse cx="42" cy="74" rx="11" ry="15" transform="rotate(22 42 74)" />,
  back: (
    <>
      <path d="M66 50 Q74 47 80.6 47 L80.6 76 Q70 64 54 59 Z" />
      <path d="M51 64 Q46 92 56 122 Q66 132 80.6 136 L80.6 82 Q67 71 51 64 Z" />
      <path d="M64 138 Q72 142 80.6 143 L80.6 164 Q70 164 62 161 Z" />
    </>
  ),
  triceps: <ellipse cx="35" cy="106" rx="8" ry="17" transform="rotate(12 35 106)" />,
  glutes: <path d="M57 168 Q53 188 64 195 Q76 198 80.6 184 L80.6 170 Q67 172 57 168 Z" />,
  hamstrings: (
    <path d="M56 198 Q51 226 56 252 Q62 264 70 262 Q77 240 78 216 L78 200 Q66 202 56 198 Z" />
  ),
  calves: <path d="M57 274 Q50 292 56 310 Q62 319 68 312 Q72 296 70 276 Z" />,
};

/** Non-muscle silhouette (left half; mirrored). */
function Silhouette() {
  return (
    <g className="mb-base">
      <ellipse cx="80" cy="26" rx="14" ry="17" />
      <path d="M73 40 L80 40 L80 54 L70 54 Z" />
      <path d="M80 50 L58 54 L46 60 Q40 66 43 80 L47 112 Q50 130 56 140 L56 168 Q66 176 80 178 Z" />
      <ellipse cx="30" cy="142" rx="7" ry="18" transform="rotate(10 30 142)" />
      <circle cx="26" cy="166" r="6" />
      <path d="M55 170 Q66 178 80 180 L80 190 L56 196 Z" />
      <path d="M56 194 Q50 220 54 248 Q60 264 70 264 L72 270 L80 266 L80 190 Z" />
      <ellipse cx="63" cy="268" rx="8" ry="6" />
      <path d="M56 274 Q53 300 59 326 L69 326 Q72 300 70 274 Z" />
      <ellipse cx="63" cy="332" rx="9" ry="5" />
    </g>
  );
}

function Mirrored({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <g transform={`translate(${W} 0) scale(-1 1)`}>{children}</g>
    </>
  );
}

function View({
  shapes,
  states,
  label,
  onToggle,
  compact,
}: {
  shapes: Record<string, Shape>;
  states: Record<string, MuscleState>;
  label: string;
  onToggle: ((slug: string) => void) | undefined;
  compact: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <svg
        viewBox={`0 0 ${W} 340`}
        className={cx('h-auto w-full', compact ? 'max-w-[132px]' : 'max-w-[150px]')}
        aria-hidden="true"
        focusable="false"
      >
        <Mirrored>
          <Silhouette />
        </Mirrored>
        {Object.entries(shapes).map(([slug, shape]) => {
          const state = states[slug] ?? 'idle';
          const tappable = Boolean(onToggle) && state !== 'idle';
          return (
            <g
              key={slug}
              data-muscle={slug}
              data-state={state}
              style={{ '--mc': muscleColor(slug) } as CSSProperties}
              className={cx(
                'mb-muscle',
                state === 'planned' && 'mb-planned',
                state === 'done' && 'mb-done',
                tappable && 'mb-tappable',
              )}
              onClick={tappable ? () => onToggle?.(slug) : undefined}
            >
              <Mirrored>{shape}</Mirrored>
            </g>
          );
        })}
      </svg>
      {!compact && <span className="text-xs font-semibold tracking-wide text-muted">{label}</span>}
    </div>
  );
}

/**
 * Front and back views. Planned muscles glow, done ones are solid gold. Decorative for screen
 * readers (the muscle list next to it is the accessible control); tapping a planned muscle on
 * the figure is a pointer shortcut.
 */
export function BodyMap({
  states,
  onToggle,
  className,
  summary,
  compact = false,
}: {
  /** Small figures without labels (inside the hero ring). */
  compact?: boolean;
  states: Record<string, MuscleState>;
  onToggle?: (slug: string) => void;
  className?: string;
  /** Text alternative describing what is highlighted. */
  summary: string;
}) {
  return (
    <figure className={cx('m-0', className)}>
      <div className={cx('grid grid-cols-2', compact ? 'gap-1' : 'gap-2')}>
        <View shapes={FRONT} states={states} label="Front" onToggle={onToggle} compact={compact} />
        <View shapes={BACK} states={states} label="Back" onToggle={onToggle} compact={compact} />
      </div>
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}
