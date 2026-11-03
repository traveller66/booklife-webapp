import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { answerAccount, expectClean, underLivePolicy, watch } from './helpers';

/**
 * Natahlia's birthday (step 35): on 3 November, the account the content names
 * is greeted on arrival with the card, the confetti and the tune, and again
 * half an hour later; Hooray! closes it. Under the live site's policy, so a
 * canvas or the Web Audio API refused by it would fail the journey. Anyone
 * else, and any other day, sees nothing. The clock is the browser's, faked.
 *
 * The address is the one the content's fingerprint was made from; the
 * repository is private, and the site's JavaScript carries only the
 * fingerprint.
 */

const NATAHLIA = 'nfammon@gmail.com';
const card = (page: import('@playwright/test').Page) =>
  page.getByRole('dialog', { name: 'Happy Birthday, Natahlia!' });

test.describe('a birthday', () => {
  test('greets Natahlia on 3 November, and again half an hour later', async ({ page, baseURL }) => {
    test.slow();
    const w = watch(page);
    await underLivePolicy(page);
    await page.clock.install({ time: new Date(2026, 10, 3, 9, 0, 0) });
    await answerAccount(page, 'Natahlia', NATAHLIA);
    await page.goto('/');

    const party = card(page);
    await expect(party).toBeVisible();
    await expect(party.getByRole('heading', { level: 2 })).toHaveText('Happy Birthday, Natahlia!');
    await expect(party.getByText('Your parents love you!!!')).toBeVisible();
    // The confetti falls across the whole window, and the sound graph is built without complaint.
    const stage = party.locator('canvas');
    await expect(stage).toHaveJSProperty('width', await page.evaluate(() => window.innerWidth));
    await expect(stage).toHaveJSProperty('height', await page.evaluate(() => window.innerHeight));
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

    await party.getByRole('button', { name: 'Hooray!' }).click();
    await expect(party).toBeHidden();

    await page.clock.fastForward(29 * 60 * 1000);
    await expect(party).toBeHidden();
    await page.clock.fastForward(60 * 1000);
    await expect(party).toBeVisible();
    await party.getByRole('button', { name: 'Hooray!' }).click();
    await expect(party).toBeHidden();

    expectClean(w, baseURL!);
  });

  test('greets no one else, and not on another day', async ({ page, baseURL }) => {
    const w = watch(page);
    await page.clock.install({ time: new Date(2026, 10, 3, 9, 0, 0) });
    await answerAccount(page, 'Rick');
    await page.goto('/about');
    // Jot is in the header for someone signed in, on a phone and a desktop alike.
    await expect(page.getByRole('button', { name: 'Jot' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.clock.setSystemTime(new Date(2026, 10, 4, 9, 0, 0));
    await answerAccount(page, 'Natahlia', NATAHLIA);
    await page.goto('/about');
    await expect(page.getByRole('button', { name: 'Jot' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    expectClean(w, baseURL!);
  });
});
