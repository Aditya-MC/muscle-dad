import { useState } from 'react';
import { Button } from '../components/ui';
import { useCopy } from '../lib/copy';
import { applyUpdate, usePwa } from '../lib/pwa';
import { outbox } from '../offline/outbox';

/**
 * "New version available. Reload". Never reloads on its own (no mid-edit reloads); on tap it
 * tries to flush the offline queue first, which is persisted in IndexedDB regardless.
 */
export function UpdatePrompt() {
  const { updateAvailable } = usePwa();
  const copy = useCopy();
  const [busy, setBusy] = useState(false);
  if (!updateAvailable) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-[calc(0.5rem+env(safe-area-inset-top))]"
    >
      <div className="flex w-full max-w-md items-center gap-3 rounded-[10px] border border-accent bg-surface p-2 pl-4 shadow-sm">
        <p className="flex-1 font-medium">{copy.updateAvailable}</p>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void applyUpdate(() => outbox.flush());
          }}
        >
          {copy.reload}
        </Button>
      </div>
    </div>
  );
}
