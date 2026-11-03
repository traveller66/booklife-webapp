import { readFileSync } from 'node:fs';
import { expect, type Page, type Request, type TestInfo } from '@playwright/test';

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

/** A phone, whichever engine drives it: the Pixel in Chromium, the iPhone in WebKit. */
export function isPhone(info: TestInfo): boolean {
  return info.project.use.isMobile === true;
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
  // Every page asks who is signed in (the shelf's name, the guard); a static host with no backend
  // answers 404, which Chromium logs as a console error. That is the expected answer there, not a fault.
  const allowed = [...allowConsole, /status of 404 .*\/api\/(account|auth\/session)/];
  const offOrigin = w.requests
    .map((r) => r.url())
    // A blob: address the page made itself (a chosen picture's preview) never leaves the browser;
    // WebKit reports it as a request, Chromium does not.
    .filter(
      (url) => !url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith(`blob:${origin}/`),
    );
  expect(offOrigin, 'requests that left the site').toEqual([]);
  expect(w.pageErrors, 'uncaught errors').toEqual([]);
  const unexpected = w.consoleErrors.filter((text) => !allowed.some((pattern) => pattern.test(text)));
  expect(unexpected, 'console errors').toEqual([]);
}

/**
 * Answers /api/account and /api/auth/session from inside the browser: the
 * writer signed in (the owner), with the name and email given, renamed by a
 * PATCH as the real route does.
 */
export async function answerAccount(page: Page, displayName = 'Local writer', email = 'writer@example.com') {
  let account = {
    id: '00000000-0000-4000-8000-000000000001',
    displayName,
    timeZone: 'UTC',
    email,
    isOwner: true,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
  };
  await page.route(/\/api\/auth\/session$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ account, ownerExists: true }),
    }),
  );
  await page.route(/\/api\/account$/, async (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      const body = request.postDataJSON() as { displayName?: unknown; timeZone?: unknown };
      // The site sends the browser's zone when the account has another one.
      if (typeof body?.timeZone === 'string') {
        account = { ...account, timeZone: body.timeZone, updatedAt: new Date().toISOString() };
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ account }),
        });
      }
      const name = typeof body?.displayName === 'string' ? body.displayName.trim() : '';
      if (!name)
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            error: 'That name cannot be saved as it is.',
            issues: [{ path: 'displayName', message: 'A name needs at least one letter.' }],
          }),
        });
      account = { ...account, displayName: name, updatedAt: new Date().toISOString() };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ account }) });
  });
  return { name: () => account.displayName, timeZone: () => account.timeZone };
}

/**
 * Answers GET /api/worlds from inside the browser: a story's overview asks
 * for the writer's worlds (step 15). None, unless a journey gives some.
 */
export async function answerWorlds(page: Page, worlds: unknown[] = []) {
  await page.route(/\/api\/worlds$/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ worlds }) }),
  );
}

/**
 * Answers GET /api/art (with or without filters) from inside the browser: a
 * story's overview, a character's profile and a world entry show their
 * pictures (step 18). None, for the journeys that are not about Art Grab.
 */
export async function answerArt(page: Page) {
  await page.route(/\/api\/art(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ pictures: [], more: false }),
    }),
  );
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

/** The Content-Security-Policy the live site sends, read from vercel.json. */
export function livePolicy(): string {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };
  const policy = config.headers
    .flatMap((rule) => rule.headers)
    .find((header) => header.key === 'Content-Security-Policy')!.value;
  // The local preview is plain http; upgrading its requests to https would break them all.
  return policy
    .split(';')
    .map((directive) => directive.trim())
    .filter((directive) => directive !== 'upgrade-insecure-requests')
    .join('; ');
}

/**
 * Serves the pages under the live site's policy (`vite preview` sends none),
 * so a journey proves that nothing the page does is refused by it. A refusal
 * is logged as a console error, which expectClean() fails on. Call before
 * navigating.
 */
export async function underLivePolicy(page: Page) {
  const policy = livePolicy();
  await page.addInitScript(() =>
    document.addEventListener('securitypolicyviolation', (event) =>
      console.error(`Refused by the policy: ${event.violatedDirective} ${event.blockedURI || 'inline'}`),
    ),
  );
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } });
  });
}
