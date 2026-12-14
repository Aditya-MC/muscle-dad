import { useQuery } from '@tanstack/react-query';
import type {
  CatchUpResponse,
  PrListResponse,
  LogsResponse,
  Muscle,
  PlanHistoryResponse,
  PlanResponse,
  RecapPeriod,
  RecapResponse,
  StatsResponse,
} from '@muscle-dad/shared';
import { useAuth } from '../auth/AuthProvider';
import { api } from '../lib/api';
import { usePrefs } from '../lib/prefs';
import { clientToday, fourWeekRange } from '../lib/dates';
import { overlayPending } from '../offline/outbox';

export const keys = {
  muscles: ['muscles'] as const,
  plan: ['plan'] as const,
  planHistory: ['plan', 'history'] as const,
  logsAll: ['logs'] as const,
  logs: (from: string, to: string) => ['logs', from, to] as const,
  statsAll: ['stats'] as const,
  stats: (window: number) => ['stats', window] as const,
  /** Under 'stats', so every log sync that refreshes stats refreshes recaps too. */
  recap: (period: RecapPeriod) => ['stats', 'recap', period] as const,
  notificationSettings: ['notification-settings'] as const,
  prs: ['prs'] as const,
  catchUpAll: ['catchup'] as const,
  catchUp: (allowRestDays: boolean, stretch = false) =>
    ['catchup', allowRestDays, stretch] as const,
};

export function useMuscles() {
  return useQuery({
    queryKey: keys.muscles,
    queryFn: () => api<{ muscles: Muscle[] }>('/muscles').then((r) => r.muscles),
    staleTime: 24 * 60 * 60 * 1000,
  });
}

export function usePlan() {
  return useQuery({ queryKey: keys.plan, queryFn: () => api<PlanResponse>('/plan') });
}

export function usePlanHistory() {
  return useQuery({
    queryKey: keys.planHistory,
    queryFn: () => api<PlanHistoryResponse>('/plan/history'),
  });
}

export function useLogs(from: string, to: string) {
  return useQuery({
    queryKey: keys.logs(from, to),
    // Queued offline changes are overlaid so the UI never "forgets" them after a refetch.
    queryFn: () => api<LogsResponse>(`/logs?from=${from}&to=${to}`).then(overlayPending),
  });
}

export function usePrs() {
  return useQuery({
    queryKey: keys.prs,
    queryFn: () => api<PrListResponse>('/prs').then((r) => r.prs),
  });
}

/** Catch-up suggestions; honours the "use rest days" setting. `stretch` = okay to push it. */
export function useCatchUp(stretch = false) {
  const { catchUpRestDays } = usePrefs();
  return useQuery({
    queryKey: keys.catchUp(catchUpRestDays, stretch),
    queryFn: () =>
      api<CatchUpResponse>(`/catchup?allowRestDays=${catchUpRestDays}&stretch=${stretch}`),
  });
}

export function useStats(window: number) {
  return useQuery({
    queryKey: keys.stats(window),
    queryFn: () => api<StatsResponse>(`/stats?window=${window}`),
  });
}

/** Today's date in the user's timezone, and the 4-week range Today and Calendar share. */
export function useToday() {
  const { user } = useAuth();
  const today = clientToday(user?.timezone);
  return { today, ...fourWeekRange(today) };
}

export function useRecap(period: RecapPeriod, enabled = true) {
  return useQuery({
    queryKey: keys.recap(period),
    queryFn: () => api<RecapResponse>(`/recap?period=${period}`).then((r) => r.recap),
    enabled,
  });
}
