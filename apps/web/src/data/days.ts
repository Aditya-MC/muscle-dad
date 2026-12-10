import type { QueryClient } from '@tanstack/react-query';
import type { DayEntry, LoggedExercise, LogsResponse, PutLogBody } from '@muscle-dad/shared';
import { keys } from './queries';
import { outbox } from '../offline/outbox';

/** The editable state of one day. */
export interface DayState {
  muscles: string[];
  excused: boolean;
  note?: string | null;
  /** Ticked exercises (whole list). Leave out to keep the stored ones. */
  exercises?: LoggedExercise[];
}

/** Applies a day's new state to every cached `logs` query that contains the date. */
export function applyDayToCache(
  queryClient: QueryClient,
  date: string,
  state: DayState | null,
  updatedAt: string,
): void {
  queryClient.setQueriesData<LogsResponse>({ queryKey: keys.logsAll }, (old) => {
    if (!old || !old.days.some((d) => d.date === date)) return old;
    return {
      ...old,
      days: old.days.map((d): DayEntry => {
        if (d.date !== date) return d;
        if (!state)
          return {
            ...d,
            logged: false,
            excused: false,
            note: null,
            muscles: [],
            exercises: [],
            updatedAt: null,
          };
        return {
          ...d,
          logged: true,
          excused: state.excused,
          muscles: state.muscles,
          note: state.note === undefined ? d.note : state.note,
          exercises: state.exercises ?? d.exercises,
          updatedAt,
        };
      }),
    };
  });
}

/**
 * Saves a day: optimistic cache update first, then the change goes to the outbox, which sends
 * it now or queues it in IndexedDB until we're back online. Never throws for network problems.
 */
export async function saveDay(
  queryClient: QueryClient,
  date: string,
  state: DayState,
): Promise<void> {
  const clientUpdatedAt = new Date().toISOString();
  applyDayToCache(queryClient, date, state, clientUpdatedAt);
  const body: PutLogBody = {
    muscles: state.muscles,
    excused: state.excused,
    clientUpdatedAt,
    ...(state.note !== undefined ? { note: state.note } : {}),
    ...(state.exercises !== undefined ? { exercises: state.exercises } : {}),
  };
  await outbox.enqueue({ kind: 'putLog', date, body });
}

export async function clearDay(queryClient: QueryClient, date: string): Promise<void> {
  const clientUpdatedAt = new Date().toISOString();
  applyDayToCache(queryClient, date, null, clientUpdatedAt);
  await outbox.enqueue({ kind: 'deleteLog', date, clientUpdatedAt });
}

export function toggle(list: string[], slug: string): string[] {
  return list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug];
}
