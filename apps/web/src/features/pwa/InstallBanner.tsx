import { useLogs, useToday } from '../../data/queries';
import { Button } from '../../components/ui';
import { Mascot } from '../../components/Mascot';
import { useCopy } from '../../lib/copy';
import { prefs, usePrefs } from '../../lib/prefs';
import { isIosSafari, promptInstall, usePwa } from '../../lib/pwa';
import { CloseIcon } from '../../shell/icons';
import { IosInstallGuide } from './InstallCard';

const DISMISS_MS = 30 * 24 * 60 * 60 * 1000;
const MIN_LOGGED_DAYS = 3;

/** Gentle install banner on Today after 3 logged days; dismissal remembered for 30 days. */
export function InstallBanner() {
  const copy = useCopy();
  const { standalone, canPrompt } = usePwa();
  const { installDismissedAt } = usePrefs();
  const { from, to } = useToday();
  const logs = useLogs(from, to);

  const loggedDays = logs.data?.days.filter((d) => d.logged && d.muscles.length > 0).length ?? 0;
  const dismissed = installDismissedAt !== null && Date.now() - installDismissedAt < DISMISS_MS;
  const ios = isIosSafari();
  if (standalone || dismissed || loggedDays < MIN_LOGGED_DAYS || (!canPrompt && !ios)) return null;

  return (
    <aside
      aria-label="Install app"
      className="mb-4 rounded-[10px] border border-accent bg-accent-soft p-3"
    >
      <div className="flex items-start gap-3">
        <Mascot className="h-12 w-12 shrink-0" />
        <div className="flex-1">
          <p className="font-semibold">{copy.installBannerTitle}</p>
          <p className="text-sm">{copy.installBannerBody}</p>
        </div>
        <button
          type="button"
          aria-label="Dismiss install banner"
          onClick={() => prefs.set({ installDismissedAt: Date.now() })}
          className="-m-1 grid h-11 w-11 shrink-0 place-items-center rounded-full active:bg-surface-2"
        >
          <CloseIcon className="h-5 w-5" />
        </button>
      </div>
      <div className="mt-2">
        {canPrompt ? (
          <Button variant="primary" block onClick={() => void promptInstall()}>
            Install app
          </Button>
        ) : (
          <IosInstallGuide text={copy.iosInstallGuide} />
        )}
      </div>
    </aside>
  );
}
