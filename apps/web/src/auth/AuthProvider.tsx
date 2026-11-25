import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthResponse, LoginBody, RegisterBody, User } from '@muscle-dad/shared';
import { NetworkError, ApiError, api, restoreSession, tokenStore } from '../lib/api';
import { clearUserData } from '../lib/session';
import '../lib/pwa'; // registers the API-cache cleaner
import { outbox } from '../offline/outbox';

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: Status;
  user: User | null;
  /** True when we're signed in from the cached profile because the server can't be reached. */
  offlineSession: boolean;
  login: (body: LoginBody) => Promise<void>;
  register: (body: RegisterBody) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const USER_KEY = 'md.user';

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(user: User | null): void {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {
    // ignore
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // No cached profile = almost certainly signed out: render the login screen immediately and
  // check the refresh cookie in the background (it still signs you in if a session exists).
  const [status, setStatus] = useState<Status>(() => (readCachedUser() ? 'loading' : 'anonymous'));
  const [user, setUserState] = useState<User | null>(null);
  const [offlineSession, setOfflineSession] = useState(false);

  const setUser = useCallback((u: User) => {
    setUserState(u);
    writeCachedUser(u);
  }, []);

  /** Switching accounts must never expose the previous user's cached data or queue. */
  const adopt = useCallback(
    async (res: AuthResponse) => {
      const previous = readCachedUser();
      if (previous && previous.id !== res.user.id) {
        await clearUserData(queryClient);
      }
      tokenStore.set(res.accessToken);
      setUser(res.user);
      setOfflineSession(false);
      setStatus('authenticated');
      await outbox.setUser(res.user.id);
    },
    [queryClient, setUser],
  );

  const signOutLocally = useCallback(
    async (opts: { keepOutbox?: boolean } = {}) => {
      tokenStore.set(null);
      writeCachedUser(null);
      await clearUserData(queryClient, opts.keepOutbox ? { keep: ['outbox'] } : {});
      await outbox.setUser(null);
      setUserState(null);
      setOfflineSession(false);
      setStatus('anonymous');
    },
    [queryClient],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await restoreSession();
        if (cancelled) return;
        if (res) await adopt(res);
        else await signOutLocally({ keepOutbox: true });
      } catch (err) {
        if (cancelled) return;
        // Offline or server unreachable: open the app from the cached profile so logging
        // still works; the session is re-validated when we're back online.
        const cached = readCachedUser();
        if (
          cached &&
          (err instanceof NetworkError || (err instanceof ApiError && err.status >= 500))
        ) {
          setUserState(cached);
          setOfflineSession(true);
          setStatus('authenticated');
          await outbox.setUser(cached.id);
        } else {
          setStatus('anonymous');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adopt, signOutLocally]);

  // Re-validate an offline session once the network is back.
  useEffect(() => {
    if (!offlineSession) return;
    const retry = () => {
      restoreSession()
        .then((res) => (res ? adopt(res) : signOutLocally({ keepOutbox: true })))
        .catch(() => undefined);
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [offlineSession, adopt, signOutLocally]);

  // Refresh token rejected mid-session: sign out cleanly.
  useEffect(() => {
    tokenStore.onAuthLost(() => void signOutLocally({ keepOutbox: true }));
    return () => tokenStore.onAuthLost(null);
  }, [signOutLocally]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      offlineSession,
      setUser,
      login: async (body) => {
        await adopt(await api<AuthResponse>('/auth/login', { method: 'POST', body, auth: false }));
      },
      register: async (body) => {
        await adopt(
          await api<AuthResponse>('/auth/register', { method: 'POST', body, auth: false }),
        );
      },
      logout: async () => {
        try {
          await api('/auth/logout', { method: 'POST', auth: false, retries: 0, timeoutMs: 8000 });
        } catch {
          // Even if the server is unreachable, local data is wiped.
        }
        await signOutLocally();
      },
    }),
    [status, user, offlineSession, setUser, adopt, signOutLocally],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
