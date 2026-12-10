import { expect, test, type Page } from '@playwright/test';
import {
  PASSWORD,
  backdatePlan,
  openApp,
  putPlan,
  registerApi,
  todayCard,
  todayIndexUtc,
  week,
} from './fixtures';

/** Waits until the service worker controls the page (so the shell is precached). */
async function waitForServiceWorker(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  // Let the controlled page's API reads land in the runtime cache.
  await page.waitForLoadState('networkidle');
}

test.describe('offline-first @chromium-only', () => {
  test('acceptance 9: airplane mode — open, log today, edit a past day, sync, visible elsewhere', async ({
    page,
    browser,
  }) => {
    const request = page.request;
    const user = await registerApi(request);
    await putPlan(request, user, week({ 0: ['quads'], [todayIndexUtc()]: ['chest', 'back'] }));
    await backdatePlan(user.email);
    await openApp(page, '/today');
    await page.getByRole('link', { name: 'Calendar' }).last().click();
    await expect(page.getByRole('grid')).toBeVisible();
    await page.getByRole('link', { name: 'Today' }).last().click();
    await waitForServiceWorker(page);

    await page.context().setOffline(true);
    await page.reload();
    await expect(todayCard(page, 'Chest')).toBeVisible();
    await expect(page.getByText('No signal. Dad will remember this for you.')).toBeVisible();
    await todayCard(page, 'Chest').click();
    await expect(page.getByText(/1 change waiting/).first()).toBeVisible();

    await page.getByRole('link', { name: 'Calendar' }).last().click();
    await page.getByRole('gridcell').first().getByRole('button').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excuse day' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByText(/2 changes waiting/).first()).toBeVisible();

    await page.reload();
    await expect(page.getByText(/2 changes waiting/).first()).toBeVisible();

    await page.context().setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByText(/changes? waiting/)).toHaveCount(0, { timeout: 20_000 });

    // Second device sees both changes.
    const other = await browser.newContext();
    const login = await other.request.post('/api/v1/auth/login', {
      data: { email: user.email, password: PASSWORD },
    });
    const { accessToken } = (await login.json()) as { accessToken: string };
    const today = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10);
    const logs = (await (
      await other.request.get(`/api/v1/logs?from=${from}&to=${today}`, {
        headers: { authorization: `Bearer ${accessToken}` },
      })
    ).json()) as {
      days: Array<{ date: string; logged: boolean; excused: boolean; muscles: string[] }>;
    };
    const logged = logs.days.filter((d) => d.logged);
    expect(logged.find((d) => d.date === today)?.muscles).toEqual(['chest']);
    expect(logged.some((d) => d.excused)).toBe(true);
    await other.close();
  });

  test('acceptance 10: after logout nothing of the previous user is available, even offline', async ({
    page,
  }) => {
    const request = page.request;
    const a = await registerApi(request);
    await putPlan(request, a, week({ [todayIndexUtc()]: ['glutes'] }));
    await openApp(page, '/today');
    await expect(todayCard(page, 'Glutes')).toBeVisible();
    await waitForServiceWorker(page);
    await page.context().setOffline(true);
    await todayCard(page, 'Glutes').click(); // queued change for A
    await page.context().setOffline(false);
    await page.getByRole('link', { name: 'Settings' }).last().click();
    await page.getByRole('button', { name: 'Log out' }).click();
    const anyway = page.getByRole('button', { name: 'Log out anyway' });
    if (await anyway.isVisible().catch(() => false)) await anyway.click();
    await expect(page).toHaveURL(/\/login/);

    const state = await page.evaluate(async () => {
      const names = await caches.keys();
      const apiEntries = [];
      for (const n of names.filter((x) => x.startsWith('md-api') || x.startsWith('md-muscles'))) {
        apiEntries.push(...(await (await caches.open(n)).keys()).map((r) => r.url));
      }
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const req = indexedDB.open('md-offline');
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      });
      const count = await new Promise<number>((res) => {
        if (!db.objectStoreNames.contains('outbox')) return res(0);
        const r = db.transaction('outbox').objectStore('outbox').count();
        r.onsuccess = () => res(r.result);
      });
      return { apiEntries, queued: count, user: localStorage.getItem('md.user') };
    });
    expect(state).toEqual({ apiEntries: [], queued: 0, user: null });

    // Offline after logout: the app shell opens to the login screen, no data.
    await page.context().setOffline(true);
    await page.goto('/today');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText('Glutes')).toHaveCount(0);
    await page.context().setOffline(false);
  });
});

test('acceptance 14: a slow (sleeping) API shows the waking-up state, and logging still works', async ({
  page,
}) => {
  const request = page.request;
  const user = await registerApi(request);
  await putPlan(request, user, week({ [todayIndexUtc()]: ['core'] }));
  await openApp(page, '/today');
  await expect(todayCard(page, 'Core')).toBeVisible();

  // Simulate a cold start: every API call now hangs (we only need > 3 s to trigger the waking state).
  await page.route('**/api/v1/**', async (route) => {
    await new Promise((r) => setTimeout(r, 15_000));
    await route.continue().catch(() => undefined);
  });
  await todayCard(page, 'Core').click();
  await expect(todayCard(page, 'Core')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Dad’s waking up. Give him a minute.')).toBeVisible({
    timeout: 8_000,
  });
  await expect(page.getByText(/couldn’t be saved|Something went wrong/)).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
