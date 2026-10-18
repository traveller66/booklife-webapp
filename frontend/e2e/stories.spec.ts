import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  answerAccount,
  answerArt,
  answerWorlds,
  expectClean,
  expectNoHorizontalScroll,
  watch,
} from './helpers';

/**
 * My Stories in a real browser, on a phone and on a desktop.
 *
 * The site under test is the static production build (or the live address),
 * which has no backend behind it. So one journey proves what a reader sees
 * then: the "out of reach" notice. The others answer `/api/stories…` from a
 * small in-memory store inside the browser (page.route), the same shapes and
 * statuses the real routes return, and walk the whole flow: create, open,
 * rename, put away, bring back, delete. The real backend is covered by its
 * own tests and by hand.
 */

interface Story {
  id: string;
  worldId: null;
  title: string;
  kind: string;
  status: string;
  synopsis: string;
  targetWords: number | null;
  chapterCount: number;
  wordCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

async function fakeApi(page: Page, initial: Story[] = []) {
  await answerAccount(page);
  await answerWorlds(page);
  await answerArt(page);
  let stories = [...initial];
  let n = initial.length;
  const stamp = () => new Date().toISOString();
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

  // The story page also asks for the story's cast (13a) and its ties (13b); here both are empty.
  await page.route(/\/api\/stories\/[^/?]+\/relationships$/, (route) =>
    route.fulfill(json({ relationships: [] })),
  );
  await page.route(/\/api\/stories\/[^/?]+\/characters$/, (route) => route.fulfill(json({ characters: [] })));
  // The editor (14b) also asks for the manuscript; here it is empty.
  await page.route(/\/api\/stories\/[^/?]+\/manuscript$/, (route) => route.fulfill(json({ chapters: [] })));

  await page.route(/\/api\/stories(\/[^/?]+)?(\?.*)?$/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const id = /\/api\/stories\/([^/?]+)/.exec(url.pathname)?.[1];
    const method = request.method();
    const body = request.postDataJSON() as Record<string, unknown> | null;

    if (!id && method === 'GET') {
      const archived = url.searchParams.get('archived') === 'true';
      return route.fulfill(json({ stories: stories.filter((s) => (s.archivedAt !== null) === archived) }));
    }
    if (!id && method === 'POST') {
      const title = String(body?.title ?? '').trim();
      if (!title)
        return route.fulfill(
          json(
            {
              error: 'That story cannot be saved as it is.',
              issues: [{ path: 'title', message: 'A story needs a title.' }],
            },
            400,
          ),
        );
      n += 1;
      const story: Story = {
        id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
        worldId: null,
        title,
        kind: String(body?.kind ?? 'novel'),
        status: 'idea',
        synopsis: '',
        targetWords: null,
        chapterCount: 0,
        wordCount: 0,
        archivedAt: null,
        createdAt: stamp(),
        updatedAt: stamp(),
      };
      stories.unshift(story);
      return route.fulfill(json({ story }, 201));
    }
    const story = stories.find((s) => s.id === id);
    if (!story) return route.fulfill(json({ error: 'No such story.' }, 404));
    if (method === 'GET') return route.fulfill(json({ story }));
    if (method === 'PATCH') {
      const { archived, ...fields } = body ?? {};
      Object.assign(story, fields, { updatedAt: stamp() });
      if (archived === true) story.archivedAt ??= stamp();
      if (archived === false) story.archivedAt = null;
      return route.fulfill(json({ story }));
    }
    if (method === 'DELETE') {
      stories = stories.filter((s) => s.id !== id);
      return route.fulfill({ status: 204 });
    }
    return route.fulfill(json({ error: 'Method not allowed.' }, 405));
  });

  return { count: () => stories.length };
}

test.describe('my stories', () => {
  test('with no backend behind the site, the shelf says the workshop is out of reach, calmly', async ({
    page,
    baseURL,
  }) => {
    // Against a live address (E2E_BASE_URL) there is a backend behind the site, so this cannot be seen there.
    test.skip(!!process.env.E2E_BASE_URL, 'the live site has a backend behind it');
    const w = watch(page);
    await page.goto('/stories');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Shelf');
    await expect(page.getByRole('heading', { level: 2, name: 'The Workshop Is Out of Reach' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to the shelf' })).toBeDisabled();
    await expect(page.locator('body')).not.toContainText(/localhost|8457|json|fetch/i);
    await expectNoHorizontalScroll(page);
    // The one request went to /api/stories on this origin. A static host with
    // no backend answers it with a 404 (vite preview) or the page itself
    // (Vercel); Chromium logs the 404 as a console error, and that is the
    // expected answer here, not a fault in the site.
    expectClean(w, baseURL!, [/status of 404 .*\/api\/stories/]);
  });

  test('a story is started, opened, renamed, put away, brought back and deleted', async ({
    page,
    baseURL,
  }) => {
    const w = watch(page);
    const store = await fakeApi(page);
    await page.goto('/stories');
    await expect(page.getByText('The shelf is empty', { exact: false })).toBeVisible();

    // Start one.
    await page.getByLabel('Title').fill('  The Mossy Glade  ');
    await page.getByLabel('What kind of story is it?').selectOption('childrens_book');
    await page.getByRole('button', { name: 'Add to the shelf' }).click();
    const shelf = page.getByRole('region', { name: 'On the shelf' });
    const card = shelf.getByRole('link', { name: /the mossy glade/i });
    await expect(card).toBeVisible();
    await expect(card).toContainText('Children’s book');
    await expect(card).toContainText('Edited just now');
    await expect(page.getByLabel('Title')).toHaveValue('');
    expect(store.count()).toBe(1);

    // Open and rename.
    await card.click();
    await expect(page).toHaveURL(/\/stories\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Mossy Glade');
    await page.getByLabel('Title').fill('The Mossy Glade, Revisited');
    await page.getByLabel('Status').selectOption('drafting');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Mossy Glade, Revisited');
    // The story form's own status line: the world section below has one too.
    await expect(page.getByRole('form', { name: 'Edit the story' }).getByRole('status')).toHaveText('Saved.');

    // Put away, and find it in the other view.
    await page.getByRole('button', { name: 'Put this story away' }).click();
    await expect(page.getByRole('button', { name: 'Back on the shelf' })).toBeVisible();
    await expect(page.getByText('This story is put away', { exact: false })).toBeVisible();
    await page.getByRole('link', { name: 'The Shelf' }).first().click();
    await expect(page.getByText('The shelf is empty', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Put away' }).click();
    const archive = page.getByRole('region', { name: 'Put away' });
    await expect(archive.getByRole('link', { name: /revisited/i })).toBeVisible();

    // Bring it back, then delete it, confirming first.
    await archive.getByRole('link', { name: /revisited/i }).click();
    await page.getByRole('button', { name: 'Back on the shelf' }).click();
    await expect(page.getByRole('button', { name: 'Put this story away' })).toBeVisible();
    await page.getByRole('button', { name: 'Delete this story' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete This Story for Good?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep it' }).click();
    await expect(dialog).toBeHidden();
    expect(store.count()).toBe(1);
    await page.getByRole('button', { name: 'Delete this story' }).click();
    // Keeping the cast as sketches is the default; choosing otherwise is sent in the address (V13).
    await expect(dialog.getByRole('radio', { name: /keep them as sketches/i })).toBeChecked();
    await dialog.getByRole('radio', { name: /delete them too/i }).check();
    const [deletion] = await Promise.all([
      page.waitForRequest((request) => request.method() === 'DELETE'),
      dialog.getByRole('button', { name: 'Delete it' }).click(),
    ]);
    expect(new URL(deletion.url()).searchParams.get('characters')).toBe('delete');
    await expect(page).toHaveURL(/\/stories$/);
    await expect(page.getByText('The shelf is empty', { exact: false })).toBeVisible();
    expect(store.count()).toBe(0);

    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('a refusal from the API is shown in its own words, and a hostile title stays text', async ({
    page,
    baseURL,
  }) => {
    const w = watch(page);
    await fakeApi(page, [
      {
        id: '00000000-0000-4000-8000-000000000099',
        worldId: null,
        title: '<img src=x onerror=alert(1)>',
        kind: 'novel',
        status: 'idea',
        synopsis: '',
        targetWords: null,
        chapterCount: 0,
        wordCount: 0,
        archivedAt: null,
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-01T10:00:00.000Z',
      },
    ]);
    await page.goto('/stories');
    const shelf = page.getByRole('region', { name: 'On the shelf' });
    // Shown in title case, still as text.
    await expect(shelf.getByRole('link')).toContainText('<Img Src=x Onerror=alert(1)>');
    expect(await shelf.locator('img').count()).toBe(0);

    await page.getByLabel('Title').fill('   ');
    await page.getByRole('button', { name: 'Add to the shelf' }).click();
    await expect(page.getByRole('alert')).toHaveText('A story needs a title.');
    expectClean(w, baseURL!);
  });

  test('the shelf takes the writer’s name, and every menu follows', async ({ page, baseURL }) => {
    const w = watch(page);
    await fakeApi(page);
    await page.goto('/stories');
    await expect(page.getByText('This shelf has no name yet.')).toBeVisible();
    await expect(page.locator('.eyebrow').first()).toHaveText('My Stories');

    await page.getByRole('button', { name: 'Put your name on it' }).click();
    await page.getByLabel('Your name').fill('  Natahlia ');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Writing as Natahlia.')).toBeVisible();
    await expect(page.locator('.eyebrow').first()).toHaveText('Natahlia’s Stories');
    // The Workshop menu and the footer name the shelf the same way.
    await expect(page.getByRole('link', { name: 'Natahlia’s Stories' }).first()).toBeAttached();
    await expect(page.getByRole('link', { name: 'My Stories' })).toHaveCount(0);

    // A blank name is refused on the spot.
    await page.getByRole('button', { name: 'Change your name' }).click();
    await expect(page.getByLabel('Your name')).toHaveValue('Natahlia');
    await page.getByLabel('Your name').fill('   ');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('alert')).toHaveText('A name needs at least one letter.');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText('Writing as Natahlia.')).toBeVisible();

    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('the shelf and a story page have no accessibility violations, colour contrast included', async ({
    page,
  }) => {
    test.slow(); // two pages through axe, on a phone too
    await fakeApi(page, [
      {
        id: '00000000-0000-4000-8000-000000000001',
        worldId: null,
        title: 'Mist',
        kind: 'short_story',
        status: 'revising',
        synopsis: 'A pixie clears the mist.',
        targetWords: null,
        chapterCount: 0,
        wordCount: 0,
        archivedAt: '2026-10-02T10:00:00.000Z',
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-02T10:00:00.000Z',
      },
    ]);
    for (const path of ['/stories', '/stories/00000000-0000-4000-8000-000000000001']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      if (path === '/stories') {
        await page.getByRole('button', { name: 'Put away' }).click();
        await expect(page.getByRole('region', { name: 'Put away' }).getByRole('link')).toBeVisible();
        // "On the shelf" has just turned from primary to secondary, and .btn fades
        // its background over 160 ms; axe must not sample it mid-fade (blue on blue).
        await expect(page.getByRole('button', { name: 'On the shelf' })).toHaveCSS(
          'background-color',
          'rgb(255, 255, 255)',
        );
      }
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const violations = results.violations.map(
        (v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).join('\n  ')}`,
      );
      expect(violations, path).toEqual([]);
    }
  });
});
