import { expect, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { E2E_DATABASE_URL } from '../playwright.config';

export const PASSWORD = 'correct horse battery';
export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export interface E2EUser {
  email: string;
  token: string;
  timezone: string;
}

/** Registers through the API; the refresh cookie lands in the page's browser context. */
export async function registerApi(request: APIRequestContext, timezone = 'UTC'): Promise<E2EUser> {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const res = await request.post('/api/v1/auth/register', {
    data: { email, password: PASSWORD, timezone },
  });
  expect(res.status()).toBe(201);
  const body = (await res.json()) as { accessToken: string };
  return { email, token: body.accessToken, timezone };
}

export async function putPlan(
  request: APIRequestContext,
  user: E2EUser,
  days: string[][],
): Promise<void> {
  const res = await request.put('/api/v1/plan', {
    headers: { authorization: `Bearer ${user.token}` },
    data: { days },
  });
  expect(res.ok()).toBeTruthy();
}

/** Moves the user's plan versions into the past so earlier dates have a plan in effect. */
export async function backdatePlan(email: string, days = 70): Promise<void> {
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `update plan_versions set effective_from = effective_from - $2::int
       where user_id = (select id from users where email = $1)`,
      [email, days],
    );
  } finally {
    await client.end();
  }
}

export function week(map: Partial<Record<number, string[]>>): string[][] {
  return [0, 1, 2, 3, 4, 5, 6].map((d) => map[d] ?? []);
}

/** Today's weekday index (0 = Monday) in UTC, matching the users created above. */
export function todayIndexUtc(): number {
  return (new Date().getUTCDay() + 6) % 7;
}

export function todayCard(page: Page, name: string) {
  return page.getByRole('button', { name: new RegExp(`^${name} ?(Not yet|Done)$`) });
}

/** Signed-in app at `path` (restores the session from the cookie). */
export async function openApp(page: Page, path = '/today'): Promise<void> {
  await page.goto(path);
  // Without a cached profile the app shows sign-in until the cookie session is restored.
  await expect(page).toHaveURL((url) => url.pathname === path);
  await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeAttached();
}
