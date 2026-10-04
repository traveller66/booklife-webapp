import { expect, type Page, type Request } from '@playwright/test';

/**
 * Shared pieces for the browser journeys. Every page visit records the
 * requests the browser made and the console errors it printed, so each test
 * can assert the two promises the site makes: nothing leaves the origin,
 * and nothing errors.
 */

export interface Watch {
  requests: Request[];
  consoleErrors: string[];
  pageErrors: string[];
}

/** Start recording before navigating. */
export function watch(page: Page): Watch {
  const w: Watch = { requests: [], consoleErrors: [], pageErrors: [] };
  page.on('request', (request) => w.requests.push(request));
  page.on('console', (message) => {
    if (message.type() === 'error') w.consoleErrors.push(`${message.text()} @ ${message.location().url}`);
  });
  page.on('pageerror', (error) => w.pageErrors.push(error.message));
  return w;
}

/**
 * Every request went to the site's own origin, and nothing errored.
 * `allowConsole` names console errors that are expected, such as the static
 * host answering 404 for /api/... when there is no backend behind the site.
 */
export function expectClean(w: Watch, baseURL: string, allowConsole: RegExp[] = []) {
  const origin = new URL(baseURL).origin;
  const offOrigin = w.requests
    .map((r) => r.url())
    .filter((url) => !url.startsWith(origin) && !url.startsWith('data:'));
  expect(offOrigin, 'requests that left the site').toEqual([]);
  expect(w.pageErrors, 'uncaught errors').toEqual([]);
  const unexpected = w.consoleErrors.filter((text) => !allowConsole.some((allowed) => allowed.test(text)));
  expect(unexpected, 'console errors').toEqual([]);
}

/** Waits for the forest photograph to have really loaded. */
export async function expectForestPhoto(page: Page, expectedKey: 'phone' | 'desktop') {
  const img = page.locator('picture img');
  await expect(img).toHaveJSProperty('complete', true);
  const src = await img.evaluate((el: HTMLImageElement) => el.currentSrc);
  expect(src, 'the photo chosen for this screen').toContain(`/forest/${expectedKey}-`);
  const width = await img.evaluate((el: HTMLImageElement) => el.naturalWidth);
  expect(width).toBeGreaterThan(0);
}

/** The page never scrolls sideways (the first sign of a phone layout gone wrong). */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'pixels of horizontal overflow').toBeLessThanOrEqual(0);
}
