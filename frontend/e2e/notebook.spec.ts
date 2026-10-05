import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { answerAccount, expectClean, expectNoHorizontalScroll, watch } from './helpers';

/**
 * The Notebook and Jot in a real browser, on a phone and on a desktop. The
 * site under test is the static production build with no backend behind it,
 * so the notes routes are answered from a small store inside the browser
 * (page.route), with the real routes' shapes and refusals. The search here
 * only matches words as typed; Postgres's English search is covered by the
 * backend's tests.
 */

interface Note {
  id: string;
  storyId: string | null;
  storyTitle: string | null;
  title: string;
  body: string;
  source: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

async function fakeNotes(page: Page) {
  await answerAccount(page);
  let notes: Note[] = [];
  let n = 100;
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  const clean = (tag: string) => tag.toLowerCase().replace(/\s+/g, ' ').trim();
  await page.route(/\/api\/stories(\?.*)?$/, (route) => route.fulfill(json({ stories: [] })));
  await page.route(/\/api\/notes(\/[^?]*)?(\?.*)?$/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (url.pathname === '/api/notes/tags') {
      const counts = new Map<string, number>();
      for (const note of notes) for (const tag of note.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
      return route.fulfill(json({ tags: [...counts].map(([tag, count]) => ({ tag, count })) }));
    }
    if (url.pathname === '/api/notes') {
      if (method === 'POST') {
        const body = request.postDataJSON() as Partial<Note>;
        if (!/\S/.test(body.title ?? '') && !/\S/.test(body.body ?? ''))
          return route.fulfill(
            json(
              {
                error: 'That note cannot be saved as it is.',
                issues: [{ path: 'body', message: 'A note needs a few words.' }],
              },
              400,
            ),
          );
        const stamp = new Date().toISOString();
        const note: Note = {
          id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
          storyId: null,
          storyTitle: null,
          title: body.title ?? '',
          body: body.body ?? '',
          source: body.source ?? '',
          tags: [...new Set((body.tags ?? []).map(clean))],
          createdAt: stamp,
          updatedAt: stamp,
        };
        notes = [note, ...notes];
        return route.fulfill(json({ note }, 201));
      }
      const q = (url.searchParams.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const tag = url.searchParams.get('tag');
      const found = notes.filter(
        (note) =>
          q.every((word) => `${note.title} ${note.body}`.toLowerCase().includes(word)) &&
          (!tag || note.tags.includes(tag)),
      );
      return route.fulfill(
        json({
          notes: found.map(({ body, ...rest }) => ({ ...rest, excerpt: body.slice(0, 280) })),
          more: false,
        }),
      );
    }
    const id = url.pathname.split('/').pop();
    const note = notes.find((x) => x.id === id);
    if (!note) return route.fulfill(json({ error: 'No such note.' }, 404));
    if (method === 'PATCH') {
      const patch = request.postDataJSON() as Partial<Note>;
      Object.assign(note, patch, { updatedAt: new Date().toISOString() });
      return route.fulfill(json({ note }));
    }
    if (method === 'DELETE') {
      notes = notes.filter((x) => x !== note);
      return route.fulfill({ status: 204 });
    }
    return route.fulfill(json({ note }));
  });
  return { notes: () => notes };
}

test.describe('the notebook', () => {
  test('a note jotted, found by a word and by a tag, renamed, and deleted', async ({ page, baseURL }) => {
    test.slow(); // two pages, several saves, and axe with real colour contrast, on a phone too
    const w = watch(page);
    const api = await fakeNotes(page);
    await page.goto('/notebook');
    await expect(page.getByRole('heading', { level: 1, name: 'Your Notebook' })).toBeVisible();
    await expect(page.getByText('Nothing jotted yet.', { exact: false })).toBeVisible();

    // Two notes from the page's own form, the first with nothing in it.
    const form = page.getByRole('form', { name: 'Jot Something Down' });
    await form.getByRole('button', { name: 'Add to the notebook' }).click();
    await expect(form.getByRole('alert')).toHaveText('A note needs a few words.');
    await form
      .getByLabel('The note')
      .fill('A dragon sleeps under the harbour.\nThe fishermen leave it bread.');
    await form.getByLabel('Tags').fill('Dragons, Sea');
    await form.getByRole('button', { name: 'Add to the notebook' }).click();
    await expect(form.getByRole('status')).toHaveText('Added to the notebook.');
    await form.getByLabel('The note').fill('A lighthouse keeper who hates the sea.');
    await form.getByLabel('Tags').fill('sea');
    await form.getByRole('button', { name: 'Add to the notebook' }).click();
    const list = page.getByRole('region', { name: 'Your Notebook' });
    await expect(list.getByRole('heading', { level: 3 })).toHaveText([
      'A lighthouse keeper who hates the sea.',
      'A dragon sleeps under the harbour.',
    ]);

    // Found by a word, then by a tag.
    await page.getByLabel('Search your notes').fill('dragon');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page).toHaveURL(/\?q=dragon$/);
    await expect(list.getByRole('heading', { level: 3 })).toHaveText(['A dragon sleeps under the harbour.']);
    await page.getByRole('button', { name: 'Show every note' }).click();
    await page.getByRole('button', { name: /^dragons 1$/ }).click();
    await expect(list.getByRole('heading', { level: 3 })).toHaveText(['A dragon sleeps under the harbour.']);
    await expect(page.getByRole('button', { name: /^dragons 1$/ })).toHaveAttribute('aria-pressed', 'true');

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    await expectNoHorizontalScroll(page);

    // Its own page: renamed, then deleted.
    await list.getByRole('link', { name: 'A dragon sleeps under the harbour.' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'A dragon sleeps under the harbour.' }),
    ).toBeVisible();
    const editor = page.getByRole('form', { name: 'Edit the note' });
    await editor.getByLabel('Title').fill('the harbour dragon');
    await editor.getByRole('button', { name: 'Save changes' }).click();
    await expect(editor.getByRole('status')).toHaveText('Saved.');
    await expect(page.getByRole('heading', { level: 1, name: 'The Harbour Dragon' })).toBeVisible();
    await editor.getByRole('button', { name: 'Delete this note' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete it' }).click();
    await expect(page).toHaveURL(/\/notebook$/);
    await expect(list.getByRole('heading', { level: 3 })).toHaveText([
      'A lighthouse keeper who hates the sea.',
    ]);
    expect(api.notes().map((note) => note.tags)).toEqual([['sea']]);
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!, [/status of 400 .*\/api\/notes/]);
  });

  test('Jot catches a note from any page, and leads to it', async ({ page, baseURL }) => {
    const w = watch(page);
    const api = await fakeNotes(page);
    await page.goto('/about');
    await page.getByRole('button', { name: 'Jot', exact: true }).click();
    const jot = page.getByRole('dialog', { name: 'Jot It Down' });
    await expect(jot.getByLabel('What is on your mind?')).toBeFocused();
    await jot.getByLabel('What is on your mind?').fill('The tide turns twice a day in the bay.');
    await jot.getByLabel('Tags').fill('tides');
    await jot.getByRole('button', { name: 'Save the note' }).click();
    await expect(jot.getByRole('status')).toContainText('Saved to your notebook.');
    await expect(jot.getByLabel('What is on your mind?')).toHaveValue('');
    await expectNoHorizontalScroll(page);
    await jot.getByRole('link', { name: 'Open it' }).click();
    await expect(jot).toBeHidden();
    await expect(
      page.getByRole('heading', { level: 1, name: 'The tide turns twice a day in the bay.' }),
    ).toBeVisible();
    expect(api.notes()).toEqual([expect.objectContaining({ tags: ['tides'], storyId: null })]);
    expectClean(w, baseURL!);
  });
});
