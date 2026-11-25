import { API_PREFIX, type AuthResponse } from '@muscle-dad/shared';
import { connection } from './connection';

/** Error thrown for non-2xx responses, carrying the API's `{ error: { code, message } }`. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  /** 4xx other than auth, timeout and rate limiting: retrying won't help. */
  get isPermanent(): boolean {
    return this.status >= 400 && this.status < 500 && ![401, 408, 429].includes(this.status);
  }
}

/** The request never got an HTTP response (offline, DNS, timeout, server asleep too long). */
export class NetworkError extends Error {
  constructor(message = 'Network unavailable') {
    super(message);
    this.name = 'NetworkError';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Attach the access token and transparently refresh it on 401. Default true. */
  auth?: boolean;
  /** Per-attempt timeout. Render free instances can take ~1 minute to wake up. */
  timeoutMs?: number;
  /** Retries for network errors and 502/503/504. Default: 3 for idempotent methods, 0 for POST. */
  retries?: number;
  signal?: AbortSignal;
}

const SLOW_AFTER_MS = 3_000;
const DEFAULT_TIMEOUT_MS = 70_000;

let accessToken: string | null = null;
let onAuthLost: (() => void) | null = null;

/** Access tokens live only in memory. The refresh token is an httpOnly cookie. */
export const tokenStore = {
  get: () => accessToken,
  set: (token: string | null) => {
    accessToken = token;
  },
  onAuthLost: (fn: (() => void) | null) => {
    onAuthLost = fn;
  },
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function rawFetch(
  path: string,
  opts: RequestOptions,
  token: string | null,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  // After a few seconds without a response, show the friendly "waking up" state.
  let markedSlow = false;
  const slowTimer = setTimeout(() => {
    markedSlow = true;
    connection.slowStart();
  }, SLOW_AFTER_MS);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onAbort);
  try {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(`${API_PREFIX}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      credentials: 'same-origin',
      signal: controller.signal,
    });
    connection.reachable();
    return res;
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    throw new NetworkError(err instanceof Error ? err.message : 'Network error');
  } finally {
    clearTimeout(timeout);
    clearTimeout(slowTimer);
    if (markedSlow) connection.slowEnd();
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as {
      error?: { code?: string; message?: string; details?: unknown };
    };
    return new ApiError(
      res.status,
      body.error?.code ?? 'http_error',
      body.error?.message ?? res.statusText,
      body.error?.details,
    );
  } catch {
    return new ApiError(res.status, 'http_error', res.statusText || `HTTP ${res.status}`);
  }
}

let sessionInFlight: Promise<AuthResponse | null> | null = null;

/**
 * Exchanges the refresh cookie for a new session. Single-flight across ALL callers: the token
 * rotates on every use, so two concurrent refreshes would make one of them look like reuse.
 * Resolves null when the session is gone (4xx); throws on network/5xx so callers can tell
 * "offline" from "signed out".
 */
export function refreshSession(): Promise<AuthResponse | null> {
  sessionInFlight ??= (async () => {
    try {
      const res = await rawFetch('/auth/refresh', { method: 'POST' }, null);
      if (!res.ok) {
        if (res.status >= 500) throw await toApiError(res);
        accessToken = null;
        return null;
      }
      const body = (await res.json()) as AuthResponse;
      accessToken = body.accessToken;
      return body;
    } finally {
      sessionInFlight = null;
    }
  })();
  return sessionInFlight;
}

/** Refreshes the access token; false if the session is gone or unreachable. */
export async function refreshAccessToken(): Promise<boolean> {
  try {
    return (await refreshSession()) !== null;
  } catch {
    return false;
  }
}

/** Restores the session on app start (same single-flight refresh). */
export const restoreSession = refreshSession;

const RETRYABLE_STATUS = new Set([502, 503, 504]);

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  const useAuth = opts.auth ?? true;
  const maxRetries = opts.retries ?? (method === 'POST' || method === 'PATCH' ? 0 : 3);

  for (let attempt = 0; ; attempt += 1) {
    try {
      let res = await rawFetch(path, opts, useAuth ? accessToken : null);
      if (res.status === 401 && useAuth) {
        let session: AuthResponse | null;
        try {
          session = await refreshSession();
        } catch {
          throw new NetworkError('Session refresh failed');
        }
        if (session) res = await rawFetch(path, opts, accessToken);
        if (!session || res.status === 401) onAuthLost?.();
      }
      if (RETRYABLE_STATUS.has(res.status) && attempt < maxRetries) {
        await sleep(Math.min(1000 * 2 ** attempt, 8000));
        continue;
      }
      if (!res.ok) throw await toApiError(res);
      if (res.status === 204) return undefined as T;
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof NetworkError && attempt < maxRetries && navigator.onLine) {
        await sleep(Math.min(1000 * 2 ** attempt, 8000));
        continue;
      }
      throw err;
    }
  }
}
