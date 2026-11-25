import { expect, test } from '@playwright/test';
import { openApp, registerApi } from './fixtures';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

test.describe('PWA @chromium-only', () => {
  test('manifest is complete and Chromium reports no installability errors', async ({ page }) => {
    const manifest = await (await page.request.get('/manifest.webmanifest')).json();
    expect(manifest).toMatchObject({
      name: 'Muscle Dad',
      short_name: 'Muscle Dad',
      id: '/',
      start_url: '/?source=pwa',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      categories: ['health', 'fitness'],
    });
    const icons = manifest.icons as Array<{ sizes: string; purpose: string; type: string }>;
    expect(icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: '192x192' }),
        expect.objectContaining({ sizes: '512x512', purpose: 'any' }),
        expect.objectContaining({ sizes: '512x512', purpose: 'maskable' }),
        expect.objectContaining({ type: 'image/svg+xml' }),
      ]),
    );
    expect(manifest.shortcuts.map((s: { url: string }) => s.url)).toEqual(['/today', '/insights']);

    await page.goto('/login');
    await page.evaluate(() => navigator.serviceWorker.ready);
    const cdp = await page.context().newCDPSession(page);
    const { installabilityErrors } = (await cdp.send('Page.getInstallabilityErrors')) as {
      installabilityErrors: Array<{ errorId: string }>;
    };
    expect(installabilityErrors.map((e) => e.errorId)).toEqual([]);

    const head = await page.evaluate(() => ({
      appleIcon: document.querySelector('link[rel=apple-touch-icon]')?.getAttribute('href'),
      capable: document
        .querySelector('meta[name=apple-mobile-web-app-capable]')
        ?.getAttribute('content'),
      splash: document.querySelectorAll('link[rel=apple-touch-startup-image]').length,
      themeColors: [...document.querySelectorAll('meta[name=theme-color]')].map((m) =>
        m.getAttribute('media'),
      ),
    }));
    expect(head).toMatchObject({ appleIcon: '/icons/apple-touch-icon.png', capable: 'yes' });
    expect(head.splash).toBeGreaterThanOrEqual(20);
    expect(head.themeColors).toEqual([
      '(prefers-color-scheme: light)',
      '(prefers-color-scheme: dark)',
    ]);
  });

  test('never caches auth responses in the service worker', async ({ page }) => {
    const request = page.request;
    await registerApi(request);
    await openApp(page, '/today');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    const cached = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        urls.push(...(await (await caches.open(name)).keys()).map((r) => r.url));
      }
      return urls;
    });
    expect(cached.some((u) => u.includes('/api/v1/auth'))).toBe(false);
  });
});

test.describe('iOS Safari tab', () => {
  test.use({ userAgent: IPHONE_UA });

  test('acceptance 12: reminders show the install guide instead of a broken permission prompt', async ({
    page,
  }) => {
    const request = page.request;
    await registerApi(request);
    await openApp(page, '/settings');
    const reminders = page
      .getByRole('region', { name: 'Reminders' })
      .or(page.locator('section', { hasText: 'Reminders' }).first());
    await expect(reminders.getByText(/Tap Share, then Add to Home Screen/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enable reminders' })).toHaveCount(0);
  });
});
