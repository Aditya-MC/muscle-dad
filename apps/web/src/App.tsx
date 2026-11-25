import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  Navigate,
  RouterProvider,
  createBrowserRouter,
  useLocation,
  Outlet,
} from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { postAuthRedirect } from './auth/redirect';
import { ToastProvider, useToast } from './components/Toast';
import { useCopy } from './lib/copy';
import { outbox } from './offline/outbox';
import { queryClient } from './lib/queryClient';
import { AppShell, PageSkeleton } from './shell/AppShell';

const LoginPage = lazy(() =>
  import('./features/auth/AuthPages').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('./features/auth/AuthPages').then((m) => ({ default: m.RegisterPage })),
);
const TodayPage = lazy(() => import('./features/today/TodayPage'));
const CalendarPage = lazy(() => import('./features/calendar/CalendarPage'));
const InsightsPage = lazy(() => import('./features/insights/InsightsPage'));
const PlanPage = lazy(() => import('./features/plan/PlanPage'));
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'));
const NotFoundPage = lazy(() => import('./features/NotFoundPage'));

function Splash() {
  return (
    <div className="mx-auto max-w-md p-4 pt-safe">
      <PageSkeleton />
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Splash />;
  if (status === 'anonymous')
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  // Pinned on first sight: re-renders during the route transition must not change the target.
  const target = useRef<string | null>(null);
  if (status === 'loading') return <Splash />;
  if (status === 'authenticated') {
    target.current ??= postAuthRedirect.peek() ?? '/today';
    return <Navigate to={target.current} replace />;
  }
  return <Suspense fallback={<Splash />}>{children}</Suspense>;
}

outbox.configure(queryClient);

/** Surfaces outbox failures as toasts. */
function SyncToasts() {
  const toast = useToast();
  const copy = useCopy();
  useEffect(
    () =>
      outbox.subscribe((e) => {
        if (e.type === 'failed')
          toast.show(`${copy.syncFailed({ count: 1 })}: ${e.message}`, 'bad');
      }),
    [toast, copy],
  );
  return null;
}

function Root() {
  return (
    <ToastProvider>
      <AuthProvider>
        <SyncToasts />
        <Outlet />
      </AuthProvider>
    </ToastProvider>
  );
}

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      {
        path: '/login',
        element: (
          <GuestOnly>
            <LoginPage />
          </GuestOnly>
        ),
      },
      {
        path: '/register',
        element: (
          <GuestOnly>
            <RegisterPage />
          </GuestOnly>
        ),
      },
      {
        element: (
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <Navigate to="/today" replace /> },
          { path: '/today', element: <TodayPage /> },
          { path: '/calendar', element: <CalendarPage /> },
          { path: '/insights', element: <InsightsPage /> },
          { path: '/plan', element: <PlanPage /> },
          { path: '/settings', element: <SettingsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
    </QueryClientProvider>
  );
}
