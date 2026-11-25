import { useEffect } from 'react';
import { useLogs, useToday } from '../data/queries';

type BadgeNavigator = Navigator & {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/** Badging API: number of planned muscles still pending today (feature-detected). */
export function useAppBadge(): void {
  const { today, from, to } = useToday();
  const logs = useLogs(from, to);
  const day = logs.data?.days.find((d) => d.date === (logs.data?.today ?? today));
  const pending =
    day && !day.excused ? day.planned.filter((m) => !day.muscles.includes(m)).length : 0;

  useEffect(() => {
    const nav = navigator as BadgeNavigator;
    if (!nav.setAppBadge || !nav.clearAppBadge) return;
    const op = pending > 0 ? nav.setAppBadge(pending) : nav.clearAppBadge();
    op.catch(() => undefined);
  }, [pending]);
}
