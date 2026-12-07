import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { BottomSheet } from '../components/BottomSheet';
import { Button } from '../components/ui';
import { useConnection } from '../lib/connection';
import { useCopy } from '../lib/copy';
import { outbox, useOutbox } from '../offline/outbox';
import { CloudOffIcon } from './icons';

/**
 * Connection indicator: offline, "server waking up", pending-changes count, and permanently
 * failed changes (which are surfaced with retry/discard, never dropped silently).
 */
export function StatusBar() {
  const { online, slow } = useConnection();
  const { offlineSession } = useAuth();
  const { pending, failed } = useOutbox();
  const copy = useCopy();
  const [reviewOpen, setReviewOpen] = useState(false);
  // Online, a change normally syncs within a few hundred ms. Showing the "waiting" line right
  // away made it flash on every tap (and push the page down), so only show it if it lingers.
  const stuck = useLingering(pending > 0, 2000);

  let message: string | null = null;
  if (!online || offlineSession) message = copy.offline;
  else if (slow > 0) message = copy.wakingServer;

  return (
    <div className="sticky top-0 z-20 pt-safe">
      <div role="status" aria-live="polite">
        {message && (
          <p className="flex items-center justify-center gap-2 border-b border-line bg-warn-bg px-4 py-2 text-sm font-medium text-warn-ink">
            {!online && <CloudOffIcon className="h-4 w-4" />}
            {message}
            {pending > 0 && (
              <span className="tabular">· {copy.syncPending({ count: pending })}</span>
            )}
          </p>
        )}
        {!message && stuck && (
          <p className="border-b border-line bg-surface px-4 py-1.5 text-center text-sm text-muted tabular">
            {copy.syncPending({ count: pending })}
          </p>
        )}
      </div>
      {failed.length > 0 && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b border-bad bg-bad-bg px-4 py-1.5 text-sm font-medium text-bad-ink"
        >
          <span>{copy.syncFailed({ count: failed.length })}</span>
          <Button className="min-h-11" onClick={() => setReviewOpen(true)}>
            Review
          </Button>
        </div>
      )}
      <BottomSheet open={reviewOpen} onClose={() => setReviewOpen(false)} title="Changes not saved">
        <p className="mb-3">
          The server rejected these changes. Retry them, or discard them to keep the server’s
          version.
        </p>
        <ul className="mb-4 flex flex-col gap-2">
          {failed.map((f) => (
            <li
              key={f.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-line p-3"
            >
              <div>
                <p className="font-semibold">{f.endpoint}</p>
                <p className="text-sm text-muted">{f.lastError}</p>
              </div>
              <Button onClick={() => void outbox.discard(f.id)}>Discard</Button>
            </li>
          ))}
        </ul>
        <Button
          variant="primary"
          block
          onClick={() => {
            setReviewOpen(false);
            void outbox.retryFailed();
          }}
        >
          Retry all
        </Button>
      </BottomSheet>
    </div>
  );
}

/** True once `active` has stayed true for `delayMs`; false again as soon as it turns false. */
function useLingering(active: boolean, delayMs: number): boolean {
  const [lingering, setLingering] = useState(false);
  useEffect(() => {
    if (!active) {
      setLingering(false);
      return;
    }
    const id = setTimeout(() => setLingering(true), delayMs);
    return () => clearTimeout(id);
  }, [active, delayMs]);
  return lingering;
}
