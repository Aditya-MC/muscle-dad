/**
 * Lighthouse CI (mobile preset, the Lighthouse default) against the production build served by
 * the API. Lighthouse 12 removed the PWA category; installability is asserted in the Playwright
 * suite via Chromium's Page.getInstallabilityErrors instead (apps/web/e2e/pwa.spec.ts).
 * Needs Postgres at DATABASE_URL (CI service container).
 */
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'node apps/api/dist/server.js',
      startServerReadyPattern: 'listening',
      startServerReadyTimeout: 120000,
      url: ['http://localhost:3000/login', 'http://localhost:3000/register'],
      numberOfRuns: 3,
      settings: {
        formFactor: 'mobile',
        screenEmulation: {
          mobile: true,
          width: 375,
          height: 812,
          deviceScaleFactor: 3,
          disabled: false,
        },
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.9 }],
        'categories:accessibility': ['error', { minScore: 0.95 }],
        'categories:best-practices': ['error', { minScore: 0.95 }],
      },
    },
    // Reports stay in the CI artifacts (not published publicly).
    upload: { target: 'filesystem', outputDir: '.lighthouseci' },
  },
};
