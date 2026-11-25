/**
 * Seed data for the `muscle_groups` reference table. The API seeds from this list; the UI always
 * reads muscles from `GET /muscles` and never hardcodes them.
 */
export const DEFAULT_MUSCLE_GROUPS = [
  { slug: 'chest', name: 'Chest' },
  { slug: 'back', name: 'Back' },
  { slug: 'shoulders', name: 'Shoulders' },
  { slug: 'biceps', name: 'Biceps' },
  { slug: 'triceps', name: 'Triceps' },
  { slug: 'quads', name: 'Quads' },
  { slug: 'hamstrings', name: 'Hamstrings' },
  { slug: 'glutes', name: 'Glutes' },
  { slug: 'calves', name: 'Calves' },
  { slug: 'core', name: 'Core' },
] as const;
