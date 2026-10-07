import { expect, test, type Page } from '@playwright/test';
import { answerAccount, expectClean, expectNoHorizontalScroll, isPhone, watch } from './helpers';

/**
 * Tesni, the Siamese on the home page's Workshop cards (step 25): away on
 * every load; "Call Tesni" (signed in only) brings her running in, "Spray
 * Tesni" sends her running off. On a phone the switch is in the menu sheet.
 */

const cat = (page: Page) => page.locator('[data-cat] > g');

async function press(page: Page, name: string, phone: boolean) {
  if (phone) await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name }).click();
}

test.describe('Tesni', () => {
  test('is called in, stands on the cards, hunts, and is sprayed off again', async ({
    page,
    baseURL,
  }, info) => {
    test.skip(
      info.project.use.contextOptions?.reducedMotion === 'reduce',
      'run with reduced motion: headless Firefox and WebKit paint the moving forest at one or two frames a second, and her hunt needs sixty',
    );
    test.slow();
    const phone = isPhone(info);
    const w = watch(page);
    await answerAccount(page);
    await page.goto('/');
    await expect(cat(page)).toHaveAttribute('visibility', 'hidden');
    // Every pose she takes, recorded in the page: under a full run, a sample from here could miss
    // her dash in (it failed 4 times in 16 that way, 2026-10-06).
    await page.evaluate(() => {
      const g = document.querySelector('[data-cat] > g')!;
      const poses: string[] = [];
      Object.assign(window, { tesniPoses: poses });
      new MutationObserver(() => poses.push(g.getAttribute('data-pose') ?? '')).observe(g, {
        attributes: true,
        attributeFilter: ['data-pose'],
      });
    });
    await press(page, 'Call Tesni', phone);
    await expect(cat(page)).not.toHaveAttribute('visibility');
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { tesniPoses: string[] }).tesniPoses))
      .toContain('run');
    // Once in, her feet are on the top edge of the cards whenever she is on the ground (she sits
    // only a moment before she spots a pixie, so this is measured in the page, frame by frame).
    const gap = await page.waitForFunction(
      () => {
        const g = document.querySelector('[data-cat] > g')!;
        if (!['sit', 'crouch'].includes(g.getAttribute('data-pose') ?? '')) return false;
        const card = document.querySelector('#tools a')!.getBoundingClientRect();
        return Math.abs(g.getBoundingClientRect().bottom - card.top);
      },
      null,
      { timeout: 8_000, polling: 'raf' },
    );
    expect(await gap.jsonValue()).toBeLessThanOrEqual(6); // her tail curls a little over the edge
    // She goes after a pixie when one is low enough; on a phone, scroll the cards up to the pixies.
    await page.evaluate(() =>
      window.scrollTo(
        0,
        document.querySelector('#tools')!.getBoundingClientRect().top + window.scrollY - innerHeight * 0.6,
      ),
    );
    await expectNoHorizontalScroll(page);
    await press(page, 'Spray Tesni', phone);
    await expect(cat(page)).toHaveAttribute('visibility', 'hidden', { timeout: 10_000 });
    await expect(page.locator('[data-hold][transform]')).toHaveCount(0); // every pixie home
    if (!phone) await expect(page.getByRole('button', { name: 'Call Tesni' })).toBeVisible();
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('has her switch beside Jot on a wide screen, in the menu sheet on a phone', async ({ page }, info) => {
    await answerAccount(page);
    await page.goto('/');
    const inHeader = page.getByRole('banner').getByRole('button', { name: 'Call Tesni' });
    if (isPhone(info)) {
      await expect(inHeader).toBeHidden();
      await page.getByRole('button', { name: 'Menu' }).click();
      await expect(
        page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Call Tesni' }),
      ).toBeVisible();
    } else {
      await expect(inHeader).toBeVisible();
      await expect(page.getByRole('button', { name: 'Jot' })).toBeVisible();
    }
  });

  test('is for people signed in, on the home page only', async ({ page, baseURL }) => {
    const w = watch(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /Tesni/ })).toHaveCount(0);
    await answerAccount(page);
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /Tesni/ })).toHaveCount(0);
    await expect(page.locator('[data-cat]')).toHaveCount(0);
    // No backend behind the build: the signed-out visit's session question is answered 404, as expected here.
    expectClean(w, baseURL!, [/status of 404 .*\/api\//]);
  });

  test('just sits there while called, for people who prefer reduced motion', async ({ page }, info) => {
    test.slow();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await answerAccount(page);
    await page.goto('/');
    await press(page, 'Call Tesni', isPhone(info));
    await expect(cat(page)).not.toHaveAttribute('visibility');
    const first = await cat(page).getAttribute('transform');
    await page.waitForTimeout(4_000);
    expect(await cat(page).getAttribute('transform')).toBe(first);
    await expect(cat(page)).toHaveAttribute('data-pose', 'sit');
  });
});
