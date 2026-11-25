import { useAuth } from '../auth/AuthProvider';
import { useConnection } from '../lib/connection';
import { useCopy } from '../lib/copy';
import { CloudOffIcon } from './icons';

/** Connection indicator: offline and "server waking up" states. */
export function StatusBar() {
  const { online, slow } = useConnection();
  const { offlineSession } = useAuth();
  const copy = useCopy();

  let message: string | null = null;
  if (!online || offlineSession) message = copy.offline;
  else if (slow > 0) message = copy.wakingServer;

  return (
    <div role="status" aria-live="polite" className="sticky top-0 z-20 pt-safe">
      {message && (
        <p className="flex items-center justify-center gap-2 border-b border-line bg-warn-bg px-4 py-2 text-sm font-medium text-warn-ink">
          {!online && <CloudOffIcon className="h-4 w-4" />}
          {message}
        </p>
      )}
    </div>
  );
}
