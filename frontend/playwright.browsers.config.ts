import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/**
 * The same journeys in Firefox and in WebKit, Safari's engine: a desktop
 * each, and an iPhone. Run by `npm run e2e:browsers` from the repository
 * root, inside Microsoft's Playwright image on Linux (tools/browsers/), as
 * neither engine runs reliably on the Windows machine BookLife is built on.
 *
 * All three ask for reduced motion. Headless, with no graphics card, Firefox
 * and WebKit paint the moving forest (48 animations under a blurred, masked
 * mist) at one or two frames a second; with it still, at sixty (measured
 * 2026-10-07). Every click and check waits on frames, so with motion the
 * journeys time out. Reduced motion is one of the site's own modes, so
 * nothing is faked; the journeys that are about motion (the forest's
 * pixies, the corkboard's autoscroll) ask for motion back, and Tesni's hunt
 * says why it cannot run here.
 */
const still = { contextOptions: { reducedMotion: 'reduce' as const } };

export default defineConfig({
  ...base,
  // Twice the budget: with no graphics card every change to the page is a full repaint, a second or two
  // each in WebKit, so a long journey of clicks runs past Chromium's 30 s (2026-10-07).
  timeout: 2 * (base.timeout ?? 30_000),
  projects: [
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1360, height: 800 }, ...still },
    },
    {
      name: 'safari',
      use: { ...devices['Desktop Safari'], viewport: { width: 1360, height: 800 }, ...still },
    },
    { name: 'iphone', use: { ...devices['iPhone 14'], ...still } },
  ],
});
