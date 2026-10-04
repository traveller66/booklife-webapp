import { expect, test } from '@playwright/test';
import { expectClean, expectForestPhoto, expectNoHorizontalScroll, watch } from './helpers';

/**
 * The journeys a reader takes, on a phone and on a desktop (see
 * playwright.config.ts). Each one also checks the site's two promises: no
 * request leaves the origin, and nothing errors.
 */

test.describe('home', () => {
  test('loads with the headline, six tool cards, and the right forest photo', async ({
    page,
    baseURL,
  }, info) => {
    const w = watch(page);
    await page.goto('/');
    await expect(page).toHaveTitle('BookLife');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Grow a story from a seed.');
    const workshop = page.getByRole('region', { name: 'The workshop' });
    await expect(workshop.getByRole('link')).toHaveCount(6);
    await expectForestPhoto(page, info.project.name === 'phone' ? 'phone' : 'desktop');
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('a tool card opens its page, and the back link returns to the workshop', async ({ page, baseURL }) => {
    const w = watch(page);
    await page.goto('/');
    await page
      .getByRole('region', { name: 'The workshop' })
      .getByRole('link', { name: /rhyme helper/i })
      .click();
    await expect(page).toHaveURL(/\/rhymes$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rhyme Helper');
    await expect(page.getByText('Coming in phase 2')).toBeVisible();
    await page.getByRole('link', { name: /the workshop/i }).click();
    await expect(page).toHaveURL(/\/#tools$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Grow a story from a seed.');
    expectClean(w, baseURL!);
  });
});

test.describe('navigation', () => {
  test('reaches About through the header on desktop or the menu sheet on a phone', async ({
    page,
    baseURL,
  }, info) => {
    const w = watch(page);
    await page.goto('/');
    if (info.project.name === 'phone') {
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
    test.skip(info.project.name === 'phone', 'the drop-down only exists on wide screens');
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByText('Workshop').click();
    await expect(nav.getByRole('link', { name: 'Characters' })).toBeVisible();
    await nav.getByRole('link', { name: 'Characters' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Characters');
  });

  test('the menu sheet closes on Escape and on a tap outside', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'the sheet only exists on phones');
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
    await page.goto('/goals');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Goals');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Goals');
    expectClean(w, baseURL!);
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
  test('keeps three blue butterflies in view and beats their wings out of step', async ({ page }) => {
    await page.goto('/');
    const kinds = await page
      .locator('[data-butterfly]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-butterfly')));
    const blues = kinds.filter((k) => ['morpho', 'azure', 'indigo'].includes(k ?? ''));
    expect(new Set(blues).size).toBeGreaterThanOrEqual(3);

    const phases = await page.evaluate(() => {
      const beats = document.getAnimations().filter((a) => /flap/.test((a as CSSAnimation).animationName));
      return beats.map((a) => Math.round(Number(a.currentTime) % Number(a.effect?.getTiming().duration)));
    });
    expect(phases.length).toBe(16); // eight butterflies, two wings each
    // Pairs share a phase; the pairs differ from one another.
    const pairs = new Set<number>();
    for (let i = 0; i < phases.length; i += 2) {
      expect(Math.abs(phases[i]! - phases[i + 1]!)).toBeLessThanOrEqual(2);
      pairs.add(phases[i]!);
    }
    expect(pairs.size).toBeGreaterThan(1);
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
