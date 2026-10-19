import { expect, test, type Page } from '@playwright/test';
import { answerAccount, answerArt, answerWorlds, expectClean, watch } from './helpers';

/**
 * The words are never lost to a workshop that is away (step 33). The API is
 * answered from inside the browser, and can be made to fail saves the way
 * a sleeping database or a waking host would (a 503), then to answer again.
 */

const STORY = {
  id: '00000000-0000-4000-8000-000000000001',
  worldId: null,
  title: 'The Mossy Glade',
  kind: 'novel',
  status: 'drafting',
  synopsis: '',
  targetWords: null,
  chapterCount: 1,
  wordCount: 2,
  archivedAt: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-02T10:00:00.000Z',
};
const CHAPTER = {
  id: '00000000-0000-4000-8000-000000000010',
  storyId: STORY.id,
  position: 1,
  title: 'One',
  summary: '',
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
};

async function fakeApi(page: Page) {
  await answerAccount(page);
  await answerWorlds(page);
  await answerArt(page);
  const scene = {
    id: '00000000-0000-4000-8000-000000000100',
    storyId: STORY.id,
    chapterId: CHAPTER.id,
    position: 1,
    title: 'The Lane',
    summary: '',
    goal: '',
    location: '',
    povCharacterId: null,
    tension: null,
    status: null,
    wordCount: 2,
    body: 'She waited.',
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
  };
  const state = { away: false, saves: 0 };
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  const { body: _body, ...summary } = scene;
  void _body;
  const tree = () => [
    { ...CHAPTER, scenes: [{ ...summary, wordCount: scene.wordCount }], wordCount: scene.wordCount },
  ];

  await page.route(/\/api\/(stories|chapters|scenes)(\/.*)?(\?.*)?$/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === '/api/stories') return route.fulfill(json({ stories: [STORY] }));
    if (path === `/api/stories/${STORY.id}`) return route.fulfill(json({ story: STORY }));
    if (path === `/api/stories/${STORY.id}/manuscript`) return route.fulfill(json({ chapters: tree() }));
    if (path === `/api/stories/${STORY.id}/characters`) return route.fulfill(json({ characters: [] }));
    if (path === `/api/stories/${STORY.id}/relationships`) return route.fulfill(json({ relationships: [] }));
    if (path === `/api/scenes/${scene.id}`) {
      if (method === 'GET') return route.fulfill(json({ scene }));
      if (method === 'PATCH') {
        if (state.away) return route.fulfill(json({ error: 'Could not save the change.' }, 503));
        const patch = (request.postDataJSON() ?? {}) as { body?: string; title?: string };
        if (patch.body !== undefined) {
          scene.body = patch.body;
          scene.wordCount = patch.body.trim() === '' ? 0 : patch.body.trim().split(/\s+/).length;
        }
        if (patch.title !== undefined) scene.title = patch.title;
        scene.updatedAt = new Date().toISOString();
        state.saves += 1;
        return route.fulfill(json({ scene }));
      }
    }
    return route.fulfill(json({ error: 'No such route.' }, 404));
  });

  return { state, scene: () => scene };
}

test.describe('autosave when the workshop is away', () => {
  test('says it is trying again, keeps the words in the browser across a reload, offers them back, and lands them when the workshop answers', async ({
    page,
    baseURL,
  }) => {
    test.slow(); // real waits: the autosave moment, then the first retry
    const w = watch(page);
    const api = await fakeApi(page);
    const address = `/stories/${STORY.id}/write/${api.scene().id}`;

    await page.goto(address);
    const box = page.getByLabel('The scene');
    await expect(box).toHaveValue('She waited.');
    const form = page.getByRole('form', { name: 'The Lane' });

    // A normal save first.
    await box.fill('She waited. The mist rose.');
    await expect(form.getByRole('status')).toHaveText('Saved.', { timeout: 5000 });
    expect(api.scene().body).toBe('She waited. The mist rose.');

    // The workshop goes away: the save fails, the page says it will try again, and the words stay in the browser.
    api.state.away = true;
    await box.fill('She waited. The mist rose. Then the lantern.');
    await expect(form.getByRole('status')).toHaveText(
      'Not saved yet. Your words are safe here; trying again shortly.',
      { timeout: 5000 },
    );
    await expect(form.getByRole('alert')).toBeVisible();
    const kept = await page.evaluate((id) => localStorage.getItem(`booklife:draft:${id}`), api.scene().id);
    expect(kept).toContain('Then the lantern.');
    expect(api.scene().body).toBe('She waited. The mist rose.');

    // The tab is closed and opened again while the workshop is still away: the words are offered back.
    await page.goto(address);
    await expect(page.getByLabel('The scene')).toHaveValue('She waited. The mist rose.');
    const notice = page.getByRole('region', { name: 'Words Never Saved' });
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('were never saved');
    await notice.getByRole('button', { name: 'Restore them' }).click();
    await expect(page.getByLabel('The scene')).toHaveValue('She waited. The mist rose. Then the lantern.');
    await expect(notice).toBeHidden();

    // The workshop answers again: the restored words land by themselves, and the browser lets go of its copy.
    api.state.away = false;
    await expect(page.getByRole('form', { name: 'The Lane' }).getByRole('status')).toHaveText('Saved.', {
      timeout: 10_000,
    });
    expect(api.scene().body).toBe('She waited. The mist rose. Then the lantern.');
    expect(
      await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('booklife:draft:'))),
    ).toEqual([]);

    // The refused save is a 503 the browser logs; it is the point of the journey.
    expectClean(w, baseURL!, [/status of 503 .*\/api\/scenes\//]);
  });

  test('words the server already has are not offered back, and discarding forgets them', async ({
    page,
    baseURL,
  }) => {
    const w = watch(page);
    const api = await fakeApi(page);
    const address = `/stories/${STORY.id}/write/${api.scene().id}`;
    await page.goto(address);
    await page.evaluate(
      (id) =>
        localStorage.setItem(
          `booklife:draft:${id}`,
          JSON.stringify({ patch: { body: 'She waited.' }, at: new Date().toISOString() }),
        ),
      api.scene().id,
    );
    await page.goto(address);
    await expect(page.getByLabel('The scene')).toHaveValue('She waited.');
    await expect(page.getByRole('region', { name: 'Words Never Saved' })).toHaveCount(0);

    await page.evaluate(
      (id) =>
        localStorage.setItem(
          `booklife:draft:${id}`,
          JSON.stringify({ patch: { body: 'Something else.' }, at: new Date().toISOString() }),
        ),
      api.scene().id,
    );
    await page.goto(address);
    const notice = page.getByRole('region', { name: 'Words Never Saved' });
    await expect(notice).toBeVisible();
    await notice.getByRole('button', { name: 'Discard them' }).click();
    await expect(notice).toBeHidden();
    await expect(page.getByLabel('The scene')).toHaveValue('She waited.');
    expect(
      await page.evaluate((id) => localStorage.getItem(`booklife:draft:${id}`), api.scene().id),
    ).toBeNull();
    expectClean(w, baseURL!);
  });
});
