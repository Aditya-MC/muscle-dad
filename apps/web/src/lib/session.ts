import type { QueryClient } from '@tanstack/react-query';

type Cleaner = () => Promise<void> | void;
const cleaners = new Map<Cleaner, string | undefined>();

/** Register extra per-user state to wipe on logout or account switch (offline queue, SW caches). */
export function onClearUserData(fn: Cleaner, tag?: string): () => void {
  cleaners.set(fn, tag);
  return () => cleaners.delete(fn);
}

/**
 * Removes the current user's data from this device. `keep` skips tagged cleaners, e.g. an
 * expired session keeps the offline queue so unsynced changes replay after the same user logs
 * back in (a different user clears it).
 */
export async function clearUserData(
  queryClient: QueryClient,
  opts: { keep?: string[] } = {},
): Promise<void> {
  await queryClient.cancelQueries();
  queryClient.clear();
  await Promise.all(
    [...cleaners].filter(([, tag]) => !tag || !opts.keep?.includes(tag)).map(async ([fn]) => fn()),
  );
}
