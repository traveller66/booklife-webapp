import { defineConfig, devices } from '@playwright/test';

/**
 * Browser journeys against the PRODUCTION build (what Vercel serves), on a
 * phone and on a desktop. `npm run e2e` builds first, then Playwright starts
 * `vite preview` and runs e2e/*.spec.ts in both projects.
 *
 * https://playwright.dev/docs/test-configuration
 */
const PORT = 4174;

/**
 * Point the journeys at a live address instead of the local build:
 *   E2E_BASE_URL=https://booklife-webapp.vercel.app npx playwright test
 * No server is started then; the site under test is whatever is deployed.
 */
const live = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: './e2e',
  // A live address is reached over the internet, photos and all; the local build is not.
  timeout: live ? 90_000 : 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI, // a stray test.only must not slip through CI
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: live ?? `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 800 } } },
  ],
  webServer: live
    ? undefined
    : {
        command: `npx vite preview --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
