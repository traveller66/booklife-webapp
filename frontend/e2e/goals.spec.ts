import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { answerAccount, expectClean, expectNoHorizontalScroll, watch } from './helpers';

/**
 * Goals in a real browser, on a phone and on a desktop. The site under test
 * is the static production build with no backend behind it, so /api/goals is
 * answered from a small store inside the browser (page.route), with the
 * shapes and refusals the real route returns. The counting itself (V7's
 * trigger, the streak, the writer's day) is the database's, and is covered
 * by the backend's tests against Postgres.
 */

interface WordsOnDay {
  day: string;
  words: number;
}

/** Thirty days ending Wednesday 7 October 2026, with `words` counted back from today (0 is today). */
function thirtyDays(words: Record<number, number>): WordsOnDay[] {
  return Array.from({ length: 30 }, (_, i) => {
    const back = 29 - i;
    const day = new Date(Date.UTC(2026, 9, 7 - back)).toISOString().slice(0, 10);
    return { day, words: words[back] ?? 0 };
  });
}

async function answerGoals(page: Page, words: Record<number, number>, streak: number) {
  const account = await answerAccount(page);
  const days = thirtyDays(words);
  let targets = { dailyTarget: null as number | null, weeklyTarget: null as number | null };
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  const goals = () => ({
    today: '2026-10-07',
    timeZone: account.timeZone(),
    ...targets,
    todayWords: days[29]!.words,
    weekStart: '2026-10-05',
    weekWords: days.slice(27).reduce((sum, d) => sum + d.words, 0),
    streak,
    days,
  });
  const patches: unknown[] = [];
  await page.route(/\/api\/goals$/, async (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      const body = request.postDataJSON() as Record<string, unknown>;
      patches.push(body);
      const bad = Object.entries(body).find(
        ([key, value]) =>
          !['dailyTarget', 'weeklyTarget'].includes(key) ||
          (value !== null && (typeof value !== 'number' || !Number.isInteger(value) || value < 1)),
      );
      if (bad)
        return route.fulfill(
          json(
            {
              error: 'Those targets cannot be saved as they are.',
              issues: [{ path: bad[0], message: 'A target is a whole number of words.' }],
            },
            400,
          ),
        );
      targets = { ...targets, ...(body as typeof targets) };
    }
    return route.fulfill(json({ goals: goals() }));
  });
  return { patches: () => patches, account };
}

test.describe('goals', () => {
  test('the days so far, then targets set, and today, the week and the streak follow', async ({
    page,
    baseURL,
  }) => {
    test.slow(); // axe with real colour contrast, on a phone too
    const w = watch(page);
    const api = await answerGoals(page, { 0: 320, 1: 600, 2: 450, 9: 2100, 20: 75 }, 3);
    await page.goto('/goals');
    await expect(page.getByRole('heading', { level: 1, name: 'Your Writing Days' })).toBeVisible();

    const today = page.getByRole('heading', { level: 2, name: 'Today' }).locator('..');
    const week = page.getByRole('heading', { level: 2, name: 'This Week' }).locator('..');
    const streak = page.getByRole('heading', { level: 2, name: 'Streak' }).locator('..');
    await expect(today).toContainText('320');
    await expect(today).toContainText('Set a daily target below');
    await expect(week).toContainText('1,370');
    await expect(streak).toContainText('3');
    await expect(streak).toContainText('days in a row with words written');

    // The chart: one bar for each day with words, and the same days in a table.
    const chart = page.getByRole('img', { name: /In thirty days: 3,545 words/ });
    await expect(chart).toBeVisible();
    await expect(chart.locator('path')).toHaveCount(5);
    await page.getByText('Show the days as a table').click();
    await expect(page.getByRole('table')).toContainText('Monday 28 September2,100');

    // Targets, with a slip first.
    const form = page.getByRole('form', { name: 'Your Targets' });
    await form.getByLabel('Words a day').fill('five hundred');
    await form.getByRole('button', { name: 'Save the targets' }).click();
    await expect(form.getByText('A target is a whole number of words.')).toBeVisible();
    expect(api.patches()).toEqual([]);
    await form.getByLabel('Words a day').fill('500');
    await form.getByLabel('Words a week').fill('3,000');
    await form.getByRole('button', { name: 'Save the targets' }).click();
    await expect(form.getByRole('status')).toHaveText('Saved.');
    expect(api.patches()).toEqual([{ dailyTarget: 500, weeklyTarget: 3000 }]);
    await expect(today).toContainText('of 500 words');
    await expect(today).toContainText('180 to go.');
    await expect(today.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '320');
    await expect(week).toContainText('of 3,000 words since Monday');
    await expect(streak).toContainText('days in a row at your daily target');
    await expect(chart.getByText('Daily target: 500')).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test.describe('in a browser that runs on Chicago time', () => {
    test.use({ timezoneId: 'America/Chicago' });

    test('the site tells the server the browser’s zone once, and the days are counted there', async ({
      page,
      baseURL,
    }) => {
      const w = watch(page);
      const api = await answerGoals(page, {}, 0);
      const zoneSent = page.waitForRequest(
        (request) => request.method() === 'PATCH' && /\/api\/account$/.test(request.url()),
      );
      await page.goto('/goals');
      expect((await zoneSent).postDataJSON()).toEqual({ timeZone: 'America/Chicago' });
      const how = page.getByRole('region', { name: 'How It Counts' });
      await expect(how).toContainText('Your days run midnight to midnight, America/Chicago time');
      expect(api.account.timeZone()).toBe('America/Chicago');
      await expect(
        page.getByText('Nothing written in the last thirty days yet.', { exact: false }),
      ).toBeVisible();
      await expectNoHorizontalScroll(page);
      expectClean(w, baseURL!);
    });
  });
});
