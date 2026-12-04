import { Suspense, useEffect, type ComponentType, type SVGProps } from 'react';
import { NavLink, Outlet, ScrollRestoration } from 'react-router-dom';
import { Mascot } from '../components/Mascot';
import { Skeleton, LoadingRegion } from '../components/ui';
import { cx } from '../lib/cx';
import { StatusBar } from './StatusBar';
import { useAppBadge } from './useAppBadge';
import { resyncPushSubscription } from '../lib/push';
import { SW_MESSAGES } from '../lib/sw-constants';
import { CalendarIcon, InsightsIcon, PlanIcon, SettingsIcon, TodayIcon, TrophyIcon } from './icons';

interface Tab {
  to: string;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

const TABS: Tab[] = [
  { to: '/today', label: 'Today', Icon: TodayIcon },
  { to: '/calendar', label: 'Calendar', Icon: CalendarIcon },
  { to: '/insights', label: 'Insights', Icon: InsightsIcon },
  { to: '/prs', label: 'PRs', Icon: TrophyIcon },
  { to: '/plan', label: 'Plan', Icon: PlanIcon },
  { to: '/settings', label: 'Settings', Icon: SettingsIcon },
];

export function PageSkeleton() {
  return (
    <LoadingRegion label="Loading">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    </LoadingRegion>
  );
}

/** Keeps the server's copy of this device's push subscription current. */
function usePushResync(): void {
  useEffect(() => {
    void resyncPushSubscription();
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent<{ type?: string }>) => {
      if (e.data?.type === SW_MESSAGES.resubscribe) void resyncPushSubscription();
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);
}

export function AppShell() {
  useAppBadge();
  usePushResync();
  return (
    <div className="min-h-dvh md:flex">
      {/* Sidebar from md up */}
      <nav
        aria-label="Main"
        className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col gap-1 border-r border-line bg-surface p-3 pt-safe md:flex"
      >
        <div className="mb-6 flex items-center gap-2 px-2 pt-4">
          <Mascot className="h-10 w-10" />
          <span className="hero-title text-2xl">
            Muscle <span className="text-accent-fg">Dad</span>
          </span>
        </div>
        {TABS.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            viewTransition
            className={({ isActive }) =>
              cx(
                'flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold active:bg-surface-2',
                isActive ? 'bg-accent-soft text-accent-fg' : 'text-ink',
              )
            }
          >
            <Icon className="h-5 w-5" />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <StatusBar />
        <main
          id="main"
          className="mx-auto w-full max-w-2xl flex-1 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[calc(1rem+env(safe-area-inset-top))] md:pb-8"
        >
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {/* Bottom tab bar on mobile, in the thumb zone */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/85 pb-safe pl-safe pr-safe backdrop-blur-lg md:hidden"
      >
        <ul className="grid grid-cols-6">
          {TABS.map(({ to, label, Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                viewTransition
                className={({ isActive }) =>
                  cx(
                    'relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-semibold active:bg-surface-2',
                    "before:absolute before:inset-x-4 before:top-0 before:h-0.5 before:rounded-full before:content-['']",
                    isActive ? 'text-accent-fg before:bg-accent' : 'text-muted',
                  )
                }
              >
                <Icon className="h-6 w-6" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {/* Restore scroll per tab (keyed by pathname, not history entry). */}
      <ScrollRestoration getKey={(location) => location.pathname} />
    </div>
  );
}
