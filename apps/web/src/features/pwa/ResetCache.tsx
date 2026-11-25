import { useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Button } from '../../components/ui';
import { outbox, useOutbox } from '../../offline/outbox';
import { resetAppCache } from '../../lib/pwa';

/**
 * Settings: "Reset app cache" unregisters the service worker and clears Cache Storage. Unsynced
 * changes in the offline queue are kept unless the user explicitly chooses to discard them.
 */
export function ResetCacheButton() {
  const { pending } = useOutbox();
  const [open, setOpen] = useState(false);
  const [discardQueue, setDiscardQueue] = useState(false);
  const [busy, setBusy] = useState(false);

  const reset = async () => {
    setBusy(true);
    if (discardQueue) await outbox.clear();
    await resetAppCache();
    window.location.reload();
  };

  return (
    <>
      <Button onClick={() => setOpen(true)}>Reset app cache</Button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Reset app cache">
        <p className="mb-3">
          Clears the offline copy of the app and cached data, then reloads. Your account and synced
          logs are not affected.
        </p>
        {pending > 0 && (
          <label className="mb-3 flex min-h-11 items-center gap-3 rounded-[10px] border border-warn bg-warn-bg p-3 text-warn-ink">
            <input
              type="checkbox"
              className="h-6 w-6"
              checked={discardQueue}
              onChange={(e) => setDiscardQueue(e.target.checked)}
            />
            Also discard {pending} unsynced change{pending === 1 ? '' : 's'} (can’t be undone)
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="danger" disabled={busy} onClick={() => void reset()}>
            {busy ? 'Resetting…' : 'Reset'}
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}
