/**
 * Colour for muscle tags, chips, tiles and the body map. Red and black theme: every muscle uses
 * the theme's red with white ink (5:1 contrast). Kept as one helper so a per-muscle palette can
 * come back without touching the components.
 */
export const MUSCLE_INK = 'var(--md-accent-ink)';

export function muscleColor(_slug: string): string {
  return 'var(--md-accent)';
}
