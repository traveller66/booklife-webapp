import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Request } from '@playwright/test';
import { expectClean, expectNoHorizontalScroll, isPhone, watch } from './helpers';

/**
 * Signing in, setting up, joining with an invite, the owner's Family page,
 * and signing out, in a real browser on a phone and a desktop. The site
 * under test is the static build with no backend, so sign-in's routes are
 * answered from a small store inside the browser (page.route) with the real
 * routes' shapes; without a session every other route answers 401, as the
 * real API does. The cookie itself is the backend's business, tested there.
 */

const CODE = 'Ab3_-'.repeat(8) + 'xyz';
const OWNER = {
  id: '00000000-0000-4000-8000-000000000001',
  displayName: 'Rick',
  timeZone: 'UTC',
  email: 'rick@example.com',
  isOwner: true,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
};

async function fakeWorkshop(page: Page, start: { signedIn?: boolean; ownerExists?: boolean } = {}) {
  const state = {
    signedIn: start.signedIn ?? false,
    ownerExists: start.ownerExists ?? true,
    account: { ...OWNER },
    invites: [] as Array<Record<string, unknown>>,
    posted: [] as Array<{ url: string; body: unknown }>,
  };
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  const signedOut = json({ error: 'Sign in to use the workshop.' }, 401);

  await page.route(/\/api\/auth\/[a-z]+$/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const body = (request.method() === 'POST' ? request.postDataJSON() : null) as Record<
      string,
      string
    > | null;
    if (body) state.posted.push({ url: path, body });
    if (path === '/api/auth/session')
      return route.fulfill(
        json({ account: state.signedIn ? state.account : null, ownerExists: state.ownerExists }),
      );
    if (path === '/api/auth/logout') {
      state.signedIn = false;
      return route.fulfill({ status: 204 });
    }
    if (path === '/api/auth/login') {
      if (body?.email?.trim().toLowerCase() !== OWNER.email || body.password !== 'a long family password')
        return route.fulfill(
          json(
            {
              error: 'That email and password do not match.',
              issues: [{ path: 'password', message: 'That email and password do not match.' }],
            },
            400,
          ),
        );
      state.signedIn = true;
      return route.fulfill(json({ account: state.account }));
    }
    if (path === '/api/auth/invite')
      return route.fulfill(
        body?.code === CODE
          ? json({
              invite: {
                purpose: 'join',
                fromName: 'Rick',
                forName: null,
                expiresAt: '2026-10-12T00:00:00.000Z',
              },
            })
          : json(
              { error: 'That link has been used, has run out, or was never sent. Ask for a new one.' },
              404,
            ),
      );
    if (path === '/api/auth/register') {
      const joining = body?.code === CODE;
      if (!joining && state.ownerExists)
        return route.fulfill(json({ error: 'This workshop already has an owner.' }, 400));
      state.account = {
        ...OWNER,
        id: joining ? '00000000-0000-4000-8000-0000000000aa' : OWNER.id,
        displayName: body!.displayName!,
        email: body!.email!,
        isOwner: !joining,
      };
      state.ownerExists = true;
      state.signedIn = true;
      return route.fulfill(json({ account: state.account }, 201));
    }
    return route.fulfill(json({ error: 'No such route.' }, 404));
  });

  await page.route(/\/api\/stories(\?.*)?$/, (route) =>
    route.fulfill(state.signedIn ? json({ stories: [] }) : signedOut),
  );
  await page.route(/\/api\/account$/, (route) =>
    route.fulfill(state.signedIn ? json({ account: state.account }) : signedOut),
  );
  await page.route(/\/api\/family(\/.*)?$/, async (route) => {
    if (!state.signedIn) return route.fulfill(signedOut);
    const request = route.request();
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as { note: string };
      state.posted.push({ url: '/api/family/invites', body });
      const invite = {
        id: '00000000-0000-4000-8000-0000000000b1',
        purpose: 'join',
        note: body.note.trim(),
        forAccountId: null,
        forName: null,
        expiresAt: '2026-10-12T20:00:00.000Z',
        createdAt: new Date().toISOString(),
      };
      state.invites.push(invite);
      return route.fulfill(json({ invite, code: CODE }, 201));
    }
    return route.fulfill(
      json({
        members: [
          {
            id: OWNER.id,
            displayName: 'Rick',
            email: OWNER.email,
            isOwner: true,
            joinedAt: OWNER.createdAt,
            lastSignedInAt: new Date().toISOString(),
          },
        ],
        invites: state.invites,
        storage: { usedBytes: 9_437_184, limitBytes: 536_870_912 },
      }),
    );
  });
  return state;
}

/** Chromium logs the 401s a signed-out visit is answered with; those are the expected answers here. */
const SIGNED_OUT_401 = /status of 401/;

test.describe('signing in', () => {
  test('a signed-out visitor is sent to sign in, and comes back to where they were going', async ({
    page,
    baseURL,
  }) => {
    const w = watch(page);
    await fakeWorkshop(page);
    await page.goto('/stories');
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fstories$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Sign In' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await page.getByLabel('Email').fill('rick@example.com');
    await page.getByLabel('Password', { exact: true }).fill('not my password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
    await expect(page.getByRole('button', { name: 'Show password' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toHaveText('That email and password do not match.');
    // Submitting hides it again, so the browser still sees a password to save.
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password');
    await page.getByLabel('Password', { exact: true }).fill('a long family password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/stories$/);
    await expect(page.getByRole('button', { name: 'Jot' })).toBeVisible();
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!, [SIGNED_OUT_401, /status of 400 .*\/api\/auth\/login/]);
  });

  test('on a phone, Sign in and Menu each stay on one line, down to 320 pixels wide', async ({
    page,
    baseURL,
  }, info) => {
    test.skip(!isPhone(info), 'only a phone squeezes the header');
    const w = watch(page);
    await fakeWorkshop(page);
    await page.goto('/');
    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: 'Sign in' })).toBeVisible();
    for (const width of [412, 375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      for (const control of [
        header.getByRole('link', { name: 'Sign in' }),
        header.getByRole('button', { name: 'Menu' }),
      ]) {
        const box = await control.boundingBox();
        // One line fills the 44 px pill; "Sign in" on two lines made it 70.
        expect(box!.height, `${await control.textContent()} at ${width} px`).toBeLessThan(50);
      }
      await expectNoHorizontalScroll(page);
    }
    expectClean(w, baseURL!);
  });

  test('the first visit makes the workshop its owner’s', async ({ page, baseURL }) => {
    test.slow(); // axe with real colour contrast, on a phone too
    const w = watch(page);
    const state = await fakeWorkshop(page, { ownerExists: false });
    await page.goto('/sign-in');
    await expect(page.getByRole('heading', { level: 1, name: 'Make This Workshop Yours' })).toBeVisible();
    await page.getByLabel('Your name').fill('Rick');
    await page.getByLabel('Email').fill('rick@example.com');
    await page.getByLabel('Choose a password').fill('a long family password');
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    await page.getByRole('button', { name: 'Set up the workshop' }).click();
    await expect(page).toHaveURL(/\/stories$/);
    expect(state.posted).toContainEqual({
      url: '/api/auth/register',
      body: { displayName: 'Rick', email: 'rick@example.com', password: 'a long family password' },
    });
    expectClean(w, baseURL!);
  });

  test('an invite link joins the family, the code never leaving the page but in a body', async ({
    page,
    baseURL,
  }) => {
    const w = watch(page);
    const state = await fakeWorkshop(page);
    await page.goto(`/join#${CODE}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Join the Workshop' })).toBeVisible();
    await expect(page.getByText('Rick', { exact: true })).toBeVisible();
    await page.getByLabel('Your name').fill('Mum');
    await page.getByLabel('Email').fill('mum@example.com');
    await page.getByLabel('Choose a password').fill('mums long password');
    await page.getByRole('button', { name: 'Join' }).click();
    await expect(page).toHaveURL(/\/stories$/);
    expect(state.posted).toContainEqual({
      url: '/api/auth/register',
      body: { displayName: 'Mum', email: 'mum@example.com', password: 'mums long password', code: CODE },
    });
    const addresses = w.requests.map((r: Request) => r.url());
    expect(addresses.filter((url) => url.includes(CODE))).toEqual([]);
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('a spent link says so, with the way to sign in', async ({ page, baseURL }) => {
    const w = watch(page);
    await fakeWorkshop(page);
    await page.goto(`/join#${'x'.repeat(43)}`);
    await expect(page.getByRole('heading', { level: 1, name: 'This Link Will Not Work' })).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Go to sign in' }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    expectClean(w, baseURL!, [/status of 404 .*\/api\/auth\/invite/]);
  });

  test('the owner makes an invite link on the Family page, copies it, and signs out', async ({
    page,
    baseURL,
    context,
    browserName,
  }, info) => {
    test.slow(); // the Family page, axe with real colour contrast, and signing out through the phone's menu
    const w = watch(page);
    // Only Chromium can be granted the clipboard and read it back; Firefox and WebKit know no such
    // permission, so every engine also notes the text the page hands the clipboard.
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      const write = navigator.clipboard.writeText.bind(navigator.clipboard);
      const copied: string[] = [];
      Object.assign(window, { copied });
      navigator.clipboard.writeText = (text: string) => {
        copied.push(text);
        return write(text);
      };
    });
    const state = await fakeWorkshop(page, { signedIn: true });
    await page.goto('/family');
    await expect(page.getByRole('heading', { level: 1, name: 'Your Family' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Who Can Sign In' }).getByText('rick@example.com'),
    ).toBeVisible();
    await page.getByLabel('Who is it for?').fill('Mum');
    await page.getByRole('button', { name: 'Make an invite link' }).click();
    const link = page.getByRole('region', { name: 'The Link to Send' });
    await expect(link.getByLabel('Link')).toHaveValue(new RegExp(`/join#${CODE.replace(/[-]/g, '\\-')}$`));
    await link.getByRole('button', { name: 'Copy the link' }).click();
    await expect(link.getByRole('status')).toHaveText('Copied.');
    const sent = `${new URL(baseURL!).origin}/join#${CODE}`;
    expect(await page.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual([sent]);
    if (browserName === 'chromium')
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(sent);
    await expect(page.getByText('Invite: Mum')).toBeVisible();
    await expect(page.getByRole('meter', { name: 'Room Left' })).toBeVisible();
    expect(state.posted).toContainEqual({
      url: '/api/family/invites',
      body: { purpose: 'join', note: 'Mum' },
    });
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    await expectNoHorizontalScroll(page);

    if (isPhone(info)) await page.getByRole('button', { name: 'Menu' }).click();
    const scope = isPhone(info)
      ? page.getByRole('dialog', { name: 'Menu' })
      : page.getByRole('navigation', { name: 'Main' });
    await scope.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(new RegExp(`^${new URL(baseURL!).origin}/$`));
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
    expect(state.signedIn).toBe(false);
    expectClean(w, baseURL!);
  });
});
