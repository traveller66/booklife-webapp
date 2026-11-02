import { expect, test } from '@playwright/test';
import { expectClean, expectForestPhoto, expectNoHorizontalScroll, isPhone, watch } from './helpers';

/**
 * The journeys a reader takes, on a phone and on a desktop (see
 * playwright.config.ts). Each one also checks the site's two promises: no
 * request leaves the origin, and nothing errors.
 */

test.describe('home', () => {
  test('loads with the headline, seven tool cards, and the right forest photo', async ({
    page,
    baseURL,
  }, info) => {
    const w = watch(page);
    await page.goto('/');
    await expect(page).toHaveTitle('BookLife');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Grow a Story from a Seed.');
    const workshop = page.getByRole('region', { name: 'The Workshop' });
    await expect(workshop.getByRole('link')).toHaveCount(7);
    await expectForestPhoto(page, isPhone(info) ? 'phone' : 'desktop');
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('a tool card opens its page, and the back link returns to the workshop', async ({ page, baseURL }) => {
    const w = watch(page);
    await page.goto('/');
    await page
      .getByRole('region', { name: 'The Workshop' })
      .getByRole('link', { name: /art grab/i })
      .click();
    await expect(page).toHaveURL(/\/art$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your Pictures');
    await page.getByRole('link', { name: /the workshop/i }).click();
    await expect(page).toHaveURL(/\/#tools$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Grow a Story from a Seed.');
    // No backend behind the build: Art Grab's requests are answered 404, as expected here.
    expectClean(w, baseURL!, [/status of 404 .*\/api\/(art|stories)/]);
  });
});

test.describe('navigation', () => {
  test('reaches About through the header on desktop or the menu sheet on a phone', async ({
    page,
    baseURL,
  }, info) => {
    const w = watch(page);
    await page.goto('/');
    if (isPhone(info)) {
      await page.getByRole('button', { name: 'Menu' }).click();
      const sheet = page.getByRole('dialog', { name: 'Menu' });
      await expect(sheet).toBeVisible();
      await sheet.getByRole('link', { name: 'About' }).click();
      await expect(sheet).toBeHidden();
    } else {
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'About' }).click();
    }
    await expect(page).toHaveURL(/\/about$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Why BookLife?');
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(5); // the five stages
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('the desktop Workshop drop-down lists every tool', async ({ page }, info) => {
    test.skip(isPhone(info), 'the drop-down only exists on wide screens');
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByText('Workshop').click();
    await expect(nav.getByRole('link', { name: 'Characters' })).toBeVisible();
    await nav.getByRole('link', { name: 'Characters' }).click();
    // Characters is live (step 13a; since V12 everyone the writer has, sketches first).
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Characters');
  });

  test('the menu sheet closes on Escape and on a tap outside', async ({ page }, info) => {
    test.skip(!isPhone(info), 'the sheet only exists on phones');
    await page.goto('/');
    await page.getByRole('button', { name: 'Menu' }).click();
    const sheet = page.getByRole('dialog', { name: 'Menu' });
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(sheet).toBeVisible();
    await page.mouse.click(10, 10); // the dimmed backdrop, above the sheet
    await expect(sheet).toBeHidden();
  });
});

test.describe('addresses', () => {
  test('a deep link survives a refresh (client-side routing on the server)', async ({ page, baseURL }) => {
    const w = watch(page);
    await page.goto('/art');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your Pictures');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your Pictures');
    expectClean(w, baseURL!, [/status of 404 .*\/api\/(art|stories)/]);
  });

  test('an unknown address gets the friendly not-found page, never an echo of the address', async ({
    page,
    baseURL,
  }) => {
    const w = watch(page);
    await page.goto('/no-such-page/<script>alert(1)</script>');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page has fluttered off.');
    await expect(page.locator('body')).not.toContainText('alert(1)');
    await page.getByRole('link', { name: /back to the garden/i }).click();
    await expect(page).toHaveURL(/\/$/);
    expectClean(w, baseURL!);
  });
});

test.describe('the forest', () => {
  test('has pixies and lights, with blue among them, moving out of step', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' }); // about motion, whatever the project asks for
    await page.goto('/');
    const hues = await page
      .locator('[data-pixie]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-pixie')));
    expect(hues.length).toBeGreaterThanOrEqual(3);
    expect(hues).toContain('blue');
    expect(new Set(hues).size).toBeGreaterThanOrEqual(3);

    const phases = await page.evaluate(() => {
      const drifts = document
        .getAnimations()
        .filter((a) => /wander|float|twirl/.test((a as CSSAnimation).animationName));
      return drifts.map((a) =>
        Math.round((Number(a.currentTime) / Number(a.effect?.getTiming().duration)) * 100),
      );
    });
    expect(phases.length).toBeGreaterThanOrEqual(30);
    expect(new Set(phases).size).toBeGreaterThan(5); // scattered, not in lockstep
  });

  test('each pixie and the pocket it clears in the mist move in step', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' }); // about motion, whatever the project asks for
    await page.goto('/');
    const pairs = await page.evaluate(() => {
      const timeOf = (el: Element | null, name: RegExp) =>
        el
          ?.getAnimations({ subtree: true })
          .filter((a) => name.test((a as CSSAnimation).animationName))
          .map((a) => Number(a.currentTime)) ?? [];
      return [...document.querySelectorAll('[data-pixie]')].map((pixie) => {
        const hue = pixie.getAttribute('data-pixie');
        const clearing = document.querySelector(`mask [data-clearing="${hue}"]`);
        return {
          hue,
          pixie: timeOf(pixie, /wander|pixie/),
          clearing: timeOf(clearing, /wander|pixie/),
        };
      });
    });
    expect(pairs.length).toBeGreaterThanOrEqual(3);
    for (const pair of pairs) {
      expect(pair.pixie.length, pair.hue ?? '').toBeGreaterThanOrEqual(3); // wander, breathe, jitter
      expect(pair.clearing, pair.hue ?? '').toEqual(pair.pixie);
    }
  });

  test('stops moving for readers who prefer reduced motion', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(baseURL!);
    const running = await page.evaluate(
      () => document.getAnimations().filter((a) => Number(a.effect?.getTiming().duration) > 100).length,
    );
    expect(running).toBe(0);
    await context.close();
  });
});
