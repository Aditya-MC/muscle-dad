import type { QueryClient } from '@tanstack/react-query';

type Cleaner = () => Promise<void> | void;
const cleaners = new Set<Cleaner>();

/** Register extra per-user state to wipe on logout or account switch (offline queue, SW caches). */
export function onClearUserData(fn: Cleaner): () => void {
  cleaners.add(fn);
  return () => cleaners.delete(fn);
}

/** Removes every trace of the current user's data from this device. */
export async function clearUserData(queryClient: QueryClient): Promise<void> {
  await queryClient.cancelQueries();
  queryClient.clear();
  await Promise.all([...cleaners].map(async (fn) => fn()));
}
