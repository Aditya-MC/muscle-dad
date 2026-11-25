import { defineConfig, devices } from '@playwright/test';

/**
 * E2E against the production build: the API process serves the built web app on one origin,
 * exactly as on Render. Needs Postgres at E2E_DATABASE_URL (CI: service container; locally:
 * `pnpm db:embedded` -> postgres://muscle:muscle@localhost:5433/muscle_dad).
 * Run `pnpm build` first.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? 'postgres://muscle:muscle@localhost:5433/muscle_dad';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 7'], viewport: { width: 375, height: 812 } },
    },
    // WebKit mobile emulation (CI installs WebKit). Push/install are Chromium-specific and are
    // covered by the Chromium project + docs/pwa-testing.md on real devices.
    {
      name: 'mobile-safari',
      use: { ...devices['iPhone 13'] },
      grepInvert: /@chromium-only/,
    },
  ],
  webServer: {
    command: 'node ../api/dist/server.js',
    url: `http://localhost:${PORT}/healthz`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NODE_ENV: 'test',
      PORT: String(PORT),
      DATABASE_URL: E2E_DATABASE_URL,
      DATABASE_URL_UNPOOLED: E2E_DATABASE_URL,
      DATABASE_SSL: 'disable',
      JWT_SECRET: 'e2e-jwt-secret-0123456789abcdef0123456789',
      CRON_SECRET: 'e2e-cron-secret-0123456789abcdef',
      // http://localhost: WebKit doesn't accept Secure cookies over plain http.
      COOKIE_SECURE: 'false',
      WEB_DIST_DIR: 'dist',
      // Many sign-ups and reloads from one IP within a minute.
      AUTH_RATE_LIMIT_MAX: '10000',
    },
  },
});
