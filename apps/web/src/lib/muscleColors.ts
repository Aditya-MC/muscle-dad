/**
 * Pastel colour per muscle group (minimal-premium theme). Always paired with dark ink
 * (`MUSCLE_INK`), which clears WCAG AA on every swatch.
 */
export const MUSCLE_COLORS: Record<string, string> = {
  chest: '#f2ec6b',
  back: '#c9b8ff',
  shoulders: '#a9f0d4',
  biceps: '#ffc4e1',
  triceps: '#ffe28a',
  quads: '#9fd8ff',
  hamstrings: '#a9b8ff',
  glutes: '#ffc9a3',
  calves: '#d6f59a',
  core: '#e4e4ea',
};
export const MUSCLE_INK = '#0b0b0d';

export function muscleColor(slug: string): string {
  return MUSCLE_COLORS[slug] ?? '#e4e4ea';
}
