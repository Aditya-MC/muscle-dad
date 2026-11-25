import { useState } from 'react';
import { Button } from '../../components/ui';
import { useCopy } from '../../lib/copy';
import { isIosSafari, promptInstall, usePwa } from '../../lib/pwa';

/** Short "Share, then Add to Home Screen" guide for iOS Safari. */
export function IosInstallGuide({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-3 rounded-[10px] border border-line bg-surface-2 p-3">
      <svg
        viewBox="0 0 24 24"
        className="mt-0.5 h-6 w-6 shrink-0 text-accent"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
      </svg>
      <p>{text}</p>
    </div>
  );
}

/** Settings: install the app (Chromium prompt or iOS guide). Hidden once installed. */
export function InstallCard() {
  const { standalone, canPrompt } = usePwa();
  const copy = useCopy();
  const [result, setResult] = useState<string | null>(null);
  if (standalone) return <p className="text-muted">Installed. You’re using the app.</p>;

  return (
    <div className="flex flex-col gap-2">
      <p className="font-semibold">{copy.installBannerTitle}</p>
      <p className="text-sm text-muted">{copy.installBannerBody}</p>
      {canPrompt ? (
        <Button
          variant="primary"
          onClick={() =>
            void promptInstall().then((o) => setResult(o === 'accepted' ? 'Installing…' : null))
          }
        >
          Install app
        </Button>
      ) : isIosSafari() ? (
        <IosInstallGuide text={copy.iosInstallGuide} />
      ) : (
        <p className="text-sm text-muted">
          Use your browser’s menu and choose “Install app” or “Add to Home Screen”.
        </p>
      )}
      {result && <p role="status">{result}</p>}
    </div>
  );
}
