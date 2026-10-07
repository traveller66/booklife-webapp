import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  answerAccount,
  answerArt,
  answerWorlds,
  expectClean,
  expectNoHorizontalScroll,
  isPhone,
  underLivePolicy,
  watch,
} from './helpers';

/**
 * The book editor in a real browser, on a phone and on a desktop. As with
 * the other journeys, the site under test is the static production build
 * with no backend behind it, so the API is answered from a small in-memory
 * store inside the browser (page.route), with the shapes and statuses the
 * real routes return. The real backend is covered by its own tests and by
 * hand against the dev servers.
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

interface Chapter {
  id: string;
  storyId: string;
  position: number;
  title: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
}

interface Scene {
  id: string;
  storyId: string;
  chapterId: string;
  position: number;
  title: string;
  summary: string;
  goal: string;
  location: string;
  povCharacterId: string | null;
  tension: number | null;
  status: string | null;
  wordCount: number;
  body: string;
  createdAt: string;
  updatedAt: string;
}

const STORY: Story = {
  id: '00000000-0000-4000-8000-000000000001',
  worldId: null,
  title: 'The Mossy Glade',
  kind: 'childrens_book',
  status: 'drafting',
  synopsis: 'A pixie clears the mist.',
  targetWords: 1000,
  chapterCount: 0,
  wordCount: 0,
  archivedAt: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-02T10:00:00.000Z',
};

const countWords = (text: string) => (text.trim() === '' ? 0 : text.trim().split(/\s+/).length);

async function fakeApi(
  page: Page,
  initialChapters: Chapter[] = [],
  initialScenes: Scene[] = [],
  cast: Array<{ id: string; name: string }> = [],
) {
  await answerAccount(page);
  await answerWorlds(page);
  await answerArt(page);
  const story = { ...STORY };
  let chapters = [...initialChapters];
  let scenes = [...initialScenes];
  let beats: Array<{
    id: string;
    storyId: string;
    beat: string;
    note: string;
    sceneId: string | null;
    createdAt: string;
    updatedAt: string;
  }> = [];
  let n = 100;
  const stamp = () => new Date().toISOString();
  const nextId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  const refuse = (status: number, error: string, path = '') =>
    json({ error, issues: [{ path, message: error }] }, status);
  const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;
  const summaryOf = ({ body, ...rest }: Scene) => {
    void body;
    return rest;
  };
  const withCounts = () => ({
    ...story,
    chapterCount: chapters.length,
    wordCount: scenes.reduce((sum, s) => sum + s.wordCount, 0),
  });
  const tree = () =>
    chapters.sort(byPosition).map((chapter) => {
      const own = scenes
        .filter((s) => s.chapterId === chapter.id)
        .sort(byPosition)
        .map(summaryOf);
      return { ...chapter, scenes: own, wordCount: own.reduce((sum, s) => sum + s.wordCount, 0) };
    });
  const nextPosition = (rows: Array<{ position: number }>) => Math.max(0, ...rows.map((r) => r.position)) + 1;
  const sameSet = (order: unknown, rows: Array<{ id: string }>) =>
    Array.isArray(order) &&
    order.length === rows.length &&
    new Set(order).size === order.length &&
    rows.every((row) => order.includes(row.id));

  await page.route(/\/api\/(stories|chapters|scenes)(\/.*)?(\?.*)?$/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    let m: RegExpExecArray | null;

    if (/^\/api\/stories$/.test(path)) return route.fulfill(json({ stories: [withCounts()] }));
    if ((m = /^\/api\/stories\/([^/]+)$/.exec(path))) {
      if (m[1] !== story.id) return route.fulfill(json({ error: 'No such story.' }, 404));
      if (method === 'PATCH') Object.assign(story, body, { updatedAt: stamp() });
      return route.fulfill(json({ story: withCounts() }));
    }
    if (/\/characters$/.test(path))
      return route.fulfill(
        json({
          characters: cast.map((c, i) => ({
            role: 'supporting',
            traits: '',
            backstory: '',
            arc: '',
            notes: '',
            storyId: story.id,
            createdAt: `2026-10-01T10:0${i}:00.000Z`,
            updatedAt: `2026-10-01T10:0${i}:00.000Z`,
            ...c,
          })),
        }),
      );
    if (/\/relationships$/.test(path)) return route.fulfill(json({ relationships: [] }));
    if (/\/manuscript$/.test(path)) return route.fulfill(json({ chapters: tree() }));
    if (/\/manuscript\/prose$/.test(path))
      return route.fulfill(
        json({
          chapters: chapters.sort(byPosition).map(({ id, position, title }) => ({
            id,
            position,
            title,
            scenes: scenes
              .filter((s) => s.chapterId === id)
              .sort(byPosition)
              .map((s) => ({ id: s.id, position: s.position, title: s.title, body: s.body })),
          })),
        }),
      );
    if ((m = /^\/api\/stories\/([^/]+)\/beats$/.exec(path))) return route.fulfill(json({ beats }));
    if ((m = /^\/api\/stories\/([^/]+)\/beats\/([^/]+)$/.exec(path))) {
      const key = m[2]!;
      const existing = beats.find((b) => b.beat === key);
      if (method === 'DELETE') {
        if (!existing) return route.fulfill(json({ error: 'No such beat.' }, 404));
        beats = beats.filter((b) => b !== existing);
        return route.fulfill({ status: 204 });
      }
      if (body.sceneId && !scenes.some((s) => s.id === body.sceneId))
        return route.fulfill(refuse(400, 'That scene is not in this story.', 'sceneId'));
      if (existing) {
        if (body.note !== undefined) existing.note = String(body.note);
        if (body.sceneId !== undefined) existing.sceneId = body.sceneId as string | null;
        return route.fulfill(json({ beat: existing }));
      }
      const row = {
        id: nextId(),
        storyId: story.id,
        beat: key,
        note: String(body.note ?? ''),
        sceneId: (body.sceneId as string | null | undefined) ?? null,
        createdAt: stamp(),
        updatedAt: stamp(),
      };
      beats.push(row);
      return route.fulfill(json({ beat: row }));
    }
    if ((m = /^\/api\/stories\/([^/]+)\/chapters\/order$/.exec(path))) {
      if (!sameSet(body.order, chapters))
        return route.fulfill(
          refuse(400, 'The order must name every chapter of this story exactly once.', 'order'),
        );
      for (const chapter of chapters) chapter.position = (body.order as string[]).indexOf(chapter.id) + 1;
      return route.fulfill(json({ chapters: tree() }));
    }
    if ((m = /^\/api\/stories\/([^/]+)\/chapters$/.exec(path))) {
      const chapter: Chapter = {
        id: nextId(),
        storyId: story.id,
        position: nextPosition(chapters),
        title: String(body.title ?? '').trim(),
        summary: String(body.summary ?? ''),
        createdAt: stamp(),
        updatedAt: stamp(),
      };
      chapters.push(chapter);
      return route.fulfill(json({ chapter }, 201));
    }
    if ((m = /^\/api\/chapters\/([^/]+)\/scenes\/order$/.exec(path))) {
      const own = scenes.filter((s) => s.chapterId === m![1]);
      if (!sameSet(body.order, own))
        return route.fulfill(
          refuse(400, 'The order must name every scene of this chapter exactly once.', 'order'),
        );
      for (const scene of own) scene.position = (body.order as string[]).indexOf(scene.id) + 1;
      return route.fulfill(json({ scenes: own.sort(byPosition).map(summaryOf) }));
    }
    if ((m = /^\/api\/chapters\/([^/]+)\/scenes$/.exec(path))) {
      const chapter = chapters.find((c) => c.id === m![1]);
      if (!chapter) return route.fulfill(json({ error: 'No such chapter.' }, 404));
      const text = String(body.body ?? '');
      const scene: Scene = {
        id: nextId(),
        storyId: story.id,
        chapterId: chapter.id,
        position: nextPosition(scenes.filter((s) => s.chapterId === chapter.id)),
        title: String(body.title ?? '').trim(),
        summary: String(body.summary ?? ''),
        goal: String(body.goal ?? ''),
        location: String(body.location ?? ''),
        povCharacterId: null,
        tension: typeof body.tension === 'number' ? body.tension : null,
        status: typeof body.status === 'string' ? body.status : null,
        wordCount: countWords(text),
        body: text,
        createdAt: stamp(),
        updatedAt: stamp(),
      };
      scenes.push(scene);
      return route.fulfill(json({ scene }, 201));
    }
    if ((m = /^\/api\/chapters\/([^/]+)$/.exec(path))) {
      const chapter = chapters.find((c) => c.id === m![1]);
      if (!chapter) return route.fulfill(json({ error: 'No such chapter.' }, 404));
      if (method === 'PATCH') {
        Object.assign(chapter, body, { updatedAt: stamp() });
        return route.fulfill(json({ chapter }));
      }
      if (method === 'DELETE') {
        chapters = chapters.filter((c) => c.id !== chapter.id);
        scenes = scenes.filter((s) => s.chapterId !== chapter.id);
        return route.fulfill({ status: 204 });
      }
      return route.fulfill(json({ chapter }));
    }
    if ((m = /^\/api\/scenes\/([^/]+)$/.exec(path))) {
      const scene = scenes.find((s) => s.id === m![1]);
      if (!scene) return route.fulfill(json({ error: 'No such scene.' }, 404));
      if (method === 'PATCH') {
        if (typeof body.chapterId === 'string' && body.chapterId !== scene.chapterId)
          scene.position = nextPosition(scenes.filter((s) => s.chapterId === body.chapterId));
        Object.assign(scene, body, { updatedAt: stamp() });
        scene.wordCount = countWords(scene.body);
        return route.fulfill(json({ scene }));
      }
      if (method === 'DELETE') {
        scenes = scenes.filter((s) => s.id !== scene.id);
        return route.fulfill({ status: 204 });
      }
      return route.fulfill(json({ scene }));
    }
    return route.fulfill(json({ error: 'No such route.' }, 404));
  });

  return {
    chapters: () => chapters,
    scenes: () => scenes,
    beats: () => beats,
  };
}

/**
 * The corkboard journeys' book: three chapters (the last empty), four scenes, two of the cast;
 * and the tools to read the store, find a card and its handle, and carry one with the mouse.
 */
async function corkboardBook(page: Page) {
  const at = '2026-10-01T10:00:00.000Z';
  const chapter = (n: number, position: number, title: string): Chapter => ({
    id: `00000000-0000-4000-8000-00000000008${n}`,
    storyId: STORY.id,
    position,
    title,
    summary: '',
    createdAt: at,
    updatedAt: at,
  });
  const wren = { id: '00000000-0000-4000-8000-000000000071', name: 'Wren' };
  const ash = { id: '00000000-0000-4000-8000-000000000072', name: 'Ash' };
  const scene = (n: number, of: Chapter, position: number, title: string, pov: string | null): Scene => ({
    id: `00000000-0000-4000-8000-00000000009${n}`,
    storyId: STORY.id,
    chapterId: of.id,
    position,
    title,
    summary: `What happens in ${title}.`,
    goal: '',
    location: '',
    povCharacterId: pov,
    tension: null,
    status: null,
    wordCount: 0,
    body: '',
    createdAt: at,
    updatedAt: at,
  });
  const [turning, glade, last] = [
    chapter(1, 1, 'the turning'),
    chapter(2, 2, 'into the glade'),
    chapter(3, 3, ''),
  ];
  const store = await fakeApi(
    page,
    [turning, glade, last],
    [
      scene(1, turning, 1, 'the lane', wren.id),
      scene(2, turning, 2, 'the gate', ash.id),
      scene(3, turning, 3, 'night', null),
      scene(4, glade, 1, 'dawn', wren.id),
    ],
    [wren, ash],
  );
  const titlesIn = (of: Chapter) =>
    store
      .scenes()
      .filter((s) => s.chapterId === of.id)
      .sort((x, y) => x.position - y.position)
      .map((s) => s.title);
  const handle = (title: string) => page.getByRole('button', { name: `Move: ${title}`, exact: true });
  const dragTo = async (title: string, target: Locator) => {
    const from = (await handle(title).boundingBox())!;
    const to = (await target.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 8, from.y + from.height / 2 + 8, { steps: 4 });
    // Once a card is lifted, dnd-kit measures where everything is over the next frames; a hand
    // never moves faster than that, and neither does this one.
    await page.waitForTimeout(150);
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 24 });
    await page.mouse.move(to.x + to.width / 2 + 2, to.y + to.height / 2 + 2, { steps: 2 });
    await page.waitForTimeout(150);
    await page.mouse.up();
  };
  const card = (title: string) =>
    page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { level: 4, name: title, exact: true }) });
  return { store, turning, glade, last, wren, ash, titlesIn, handle, dragTo, card };
}

test.describe('the book editor', () => {
  test('from the shelf into the editor: a chapter and a scene are made, the scene is written and saves itself, its card on the corkboard is filled in', async ({
    page,
    baseURL,
  }) => {
    test.slow(); // a long journey: shelf, manuscript, writing page, corkboard and back, on a phone too
    const w = watch(page);
    const store = await fakeApi(page);

    // The shelf card is the way in.
    await page.goto('/stories');
    const card = page
      .getByRole('region', { name: 'On the shelf' })
      .getByRole('link', { name: /the mossy glade/i });
    await expect(card).toContainText('Open in the editor');
    await expect(card).toContainText('no chapters yet · no words yet');
    await card.click();
    await expect(page).toHaveURL(new RegExp(`/stories/${STORY.id}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Mossy Glade');
    const rail = page.getByRole('navigation', { name: 'Parts of the book' });
    const counts = page.locator('nav[aria-label="Parts of the book"] ~ dl');
    await expect(rail.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
    await expect(counts).toContainText('0% of 1,000 target');

    // The manuscript: empty, then a chapter.
    await rail.getByRole('link', { name: 'Manuscript' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'The Manuscript' })).toBeVisible();
    await expect(page.getByText('No chapters yet. Add the first one below', { exact: false })).toBeVisible();
    await page.getByLabel('Title').fill('First Light');
    await page.getByRole('button', { name: 'Add the chapter' }).click();
    await expect(page.getByRole('heading', { level: 3, name: 'First Light' })).toBeVisible();
    await expect(counts).toContainText('1 chapter');
    expect(store.chapters()).toHaveLength(1);

    // A scene: added, then written. The words save themselves.
    await page.getByRole('button', { name: 'Add a scene', exact: true }).click();
    await expect(page).toHaveURL(/\/write\/[0-9a-f-]{36}$/);
    await expect(page.getByText('Chapter 1 · Scene 1')).toBeVisible();
    await expect(rail.getByRole('link', { name: 'Manuscript' })).toHaveAttribute('aria-current', 'true');
    await page.getByLabel('Scene title').fill('The lane');
    await page.getByLabel('The scene').fill('The mist came up the lane, and Wren waited for it to lift.');
    await expect(page.getByText('13 words · 1 page')).toBeVisible();
    const proseForm = page.getByRole('form', { name: 'The Lane' });
    await expect(proseForm.getByRole('status')).toHaveText(/Unsaved changes.|Saved./);
    await expect(proseForm.getByRole('status')).toHaveText('Saved.', { timeout: 5000 });
    expect(store.scenes()[0]).toMatchObject({ title: 'The lane', wordCount: 13 });
    await expect(counts).toContainText('13 words');
    await expect(counts).toContainText('1% of 1,000 target');

    // Back in the manuscript, the scene is there with its words; a second scene follows.
    await page.getByRole('link', { name: 'The Manuscript' }).click();
    const first = page.getByRole('listitem', { name: 'First Light' });
    await expect(first.getByRole('link', { name: /the lane/i })).toContainText('13 words');
    await page.getByRole('button', { name: 'Add a scene', exact: true }).click();
    await expect(page.getByText('Chapter 1 · Scene 2')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Previous scene' })).toBeVisible();
    await page.getByRole('link', { name: 'The Manuscript' }).click();
    // The scenes' links; the chapter's own "Read as one" (step 29b) follows them.
    const sceneLinks = first.getByRole('link').filter({ hasNotText: 'Read as one' });
    await expect(sceneLinks).toHaveCount(2);
    await expect(first.getByRole('link', { name: 'Read as one: First Light' })).toBeVisible();
    await first.getByRole('button', { name: 'Move up: Scene 2' }).click();
    await expect(sceneLinks.first()).toContainText('Scene 1');
    await expect(sceneLinks.nth(1)).toContainText('The Lane');

    // The corkboard: the scene's card, edited in place.
    await rail.getByRole('link', { name: 'Corkboard' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'The Corkboard' })).toBeVisible();
    const laneCard = page.getByRole('heading', { level: 4, name: 'The Lane' }).locator('..').locator('..');
    await expect(laneCard).toContainText('Not yet said');
    await laneCard.getByRole('button', { name: 'Edit: The Lane' }).click();
    await laneCard.getByLabel('What happens').fill('The mist rises and Wren waits.');
    await laneCard.getByLabel('Tension').selectOption('4');
    await laneCard.getByLabel('Where it has got to').selectOption({ label: 'First Draft' });
    await laneCard.getByRole('button', { name: 'Save' }).click();
    await expect(laneCard).toContainText('The mist rises and Wren waits.');
    await expect(laneCard).toContainText('Tense');
    // The status is stamped on the card, and a screen reader hears what it is.
    await expect(laneCard.getByText('Status: First Draft')).toBeVisible();
    expect(store.scenes().find((s) => s.title === 'The lane')).toMatchObject({
      tension: 4,
      status: 'first_draft',
    });

    // Deleting the chapter asks first, and takes its scenes with it.
    await rail.getByRole('link', { name: 'Manuscript' }).click();
    await page.getByRole('button', { name: 'Delete this chapter: First Light' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete This Chapter for Good?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep it' }).click();
    await expect(dialog).toBeHidden();
    expect(store.chapters()).toHaveLength(1);
    await page.getByRole('button', { name: 'Delete this chapter: First Light' }).click();
    await dialog.getByRole('button', { name: 'Delete it' }).click();
    await expect(page.getByText('No chapters yet. Add the first one below', { exact: false })).toBeVisible();
    expect(store.chapters()).toHaveLength(0);
    expect(store.scenes()).toHaveLength(0);
    await expect(counts).toContainText('no chapters yet');

    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('the beat sheet explains each beat on hover, keeps a note and a scene for it, and says where the scene falls', async ({
    page,
    baseURL,
  }) => {
    test.slow(); // fifteen cards, hovers and saves, on a phone too
    const w = watch(page);
    const chapter: Chapter = {
      id: '00000000-0000-4000-8000-000000000010',
      storyId: STORY.id,
      position: 1,
      title: 'First Light',
      summary: '',
      createdAt: '2026-10-01T10:00:00.000Z',
      updatedAt: '2026-10-01T10:00:00.000Z',
    };
    const words = (n: number) => Array(n).fill('word').join(' ');
    const scenes: Scene[] = [1, 2].map((position) => ({
      id: `00000000-0000-4000-8000-00000000001${position}`,
      storyId: STORY.id,
      chapterId: chapter.id,
      position,
      title: position === 1 ? 'The lane' : '',
      summary: '',
      goal: '',
      location: '',
      povCharacterId: null,
      tension: null,
      status: null,
      wordCount: position === 1 ? 100 : 400,
      body: words(position === 1 ? 100 : 400),
      createdAt: '2026-10-01T10:00:00.000Z',
      updatedAt: '2026-10-01T10:00:00.000Z',
    }));
    const store = await fakeApi(page, [chapter], scenes);
    await page.goto(`/stories/${STORY.id}/beats`);
    await expect(page.getByRole('heading', { level: 2, name: 'The Beat Sheet' })).toBeVisible();
    await expect(page.getByText('0 of 15 beats written about')).toBeVisible();
    const rail = page.getByRole('navigation', { name: 'Parts of the book' });
    await expect(rail.getByRole('link', { name: 'Beat sheet' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 4 })).toHaveCount(15);

    // The explanation and the example appear on hover, and on a press.
    const catalyst = page.getByRole('heading', { level: 4, name: 'Catalyst' }).locator('..').locator('..');
    const tip = catalyst.getByRole('tooltip');
    await expect(tip).toBeHidden();
    await catalyst.getByRole('button', { name: 'What this beat is: Catalyst' }).hover();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('The Wonderful Wizard of Oz');
    await page.mouse.move(0, 0);
    await catalyst.getByRole('button', { name: 'What this beat is: Catalyst' }).click();
    await expect(tip).toBeVisible();
    // Never past the card's right edge nor off the window, on any screen (it ran 206 px off an iPhone, 2026-10-06).
    const [bubble, inside] = [(await tip.boundingBox())!, (await catalyst.boundingBox())!];
    expect(bubble.x).toBeGreaterThanOrEqual(0);
    expect(bubble.x + bubble.width).toBeLessThanOrEqual(
      Math.min(inside.x + inside.width, page.viewportSize()!.width),
    );
    await expectNoHorizontalScroll(page);
    await catalyst.getByRole('button', { name: 'What this beat is: Catalyst' }).click();
    // Closed by the press, but still shown while the button keeps keyboard focus (by design); move on.
    await catalyst.getByLabel('In this story').focus();
    await page.mouse.move(0, 0);
    await expect(tip).toBeHidden();

    // A note and a scene, saved; the placement check against the 1,000-word target.
    await catalyst.getByLabel('In this story').fill('The cyclone lifts the house.');
    await catalyst
      .getByLabel('The scene it happens in')
      .selectOption({ label: 'Chapter 1 · Scene 1 · The Lane' });
    await catalyst.getByRole('button', { name: 'Save' }).click();
    await expect(catalyst.getByRole('status')).toHaveText('Saved.');
    // Scene 1's middle is at 50 of 1,000 words: 5%, early for a 10–12% beat.
    await expect(catalyst.getByText('Early by 5 points', { exact: false })).toBeVisible();
    await expect(page.getByText('1 of 15 beats written about')).toBeVisible();
    expect(store.beats()).toMatchObject([{ beat: 'catalyst', note: 'The cyclone lifts the house.' }]);

    // Scene 2's middle is at 100 + 200 = 300 of 1,000: 30%, on time for fun and games (30–50%).
    const fun = page.getByRole('heading', { level: 4, name: 'Fun and Games' }).locator('..').locator('..');
    await fun.getByLabel('The scene it happens in').selectOption({ label: 'Chapter 1 · Scene 2' });
    await fun.getByRole('button', { name: 'Save' }).click();
    await expect(fun.getByText('On time', { exact: false })).toBeVisible();

    // Cleared again.
    await catalyst.getByRole('button', { name: 'Clear this beat: Catalyst' }).click();
    await expect(catalyst.getByLabel('In this story')).toHaveValue('');
    await expect(page.getByText('1 of 15 beats written about')).toBeVisible();
    expect(store.beats()).toHaveLength(1);

    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('these journeys can run under the live site’s policy, and it refuses an inline style sheet', async ({
    page,
  }) => {
    const w = watch(page);
    await underLivePolicy(page);
    await fakeApi(page);
    await page.goto(`/stories/${STORY.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Mossy Glade');
    const colour = await page.evaluate(() => {
      const sheet = document.createElement('style');
      sheet.textContent = 'body { color: rgb(255, 0, 0) }';
      document.head.append(sheet);
      return getComputedStyle(document.body).color;
    });
    expect(colour).not.toBe('rgb(255, 0, 0)');
    await expect
      .poll(() => w.consoleErrors.some((e) => e.includes('Refused by the policy: style-src')))
      .toBe(true);
  });

  test('the binder: every chapter and scene down the side, a scene opened, a chapter closed, a scene added', async ({
    page,
    baseURL,
  }, info) => {
    test.slow(); // five scenes opened, on a phone through a drawer each time
    const phone = isPhone(info);
    const w = watch(page);
    await underLivePolicy(page);
    const at = '2026-10-01T10:00:00.000Z';
    const chapter = (n: number, position: number, title: string): Chapter => ({
      id: `00000000-0000-4000-8000-00000000004${n}`,
      storyId: STORY.id,
      position,
      title,
      summary: '',
      createdAt: at,
      updatedAt: at,
    });
    const scene = (n: number, of: Chapter, position: number, title: string, body: string): Scene => ({
      id: `00000000-0000-4000-8000-00000000005${n}`,
      storyId: STORY.id,
      chapterId: of.id,
      position,
      title,
      summary: '',
      goal: '',
      location: '',
      povCharacterId: null,
      tension: null,
      status: null,
      wordCount: body.split(/\s+/).length,
      body,
      createdAt: at,
      updatedAt: at,
    });
    const [turning, second] = [chapter(1, 1, 'the turning'), chapter(2, 2, '')];
    const lane = scene(1, turning, 1, 'the lane', 'She waited.');
    const store = await fakeApi(
      page,
      [turning, second],
      [lane, scene(2, turning, 2, '', 'Night came.'), scene(3, second, 1, 'dawn', 'Light.')],
    );
    await page.goto(`/stories/${STORY.id}/manuscript`);

    // A column on a wide screen; a drawer behind a button on a phone.
    const opener = page.getByRole('button', { name: 'Chapters and scenes' });
    const book = () =>
      phone
        ? page.getByRole('dialog', { name: 'The Book', exact: true })
        : page.getByRole('navigation', { name: 'The Book', exact: true });
    const openBook = async () => {
      if (!phone) return;
      await opener.click();
      await expect(book()).toBeVisible();
    };
    if (phone) await expect(page.getByRole('navigation', { name: 'The Book', exact: true })).toHaveCount(0);
    else await expect(opener).toBeHidden();

    await openBook();
    await expect(book().getByRole('button', { name: 'The Turning', exact: true })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await book().getByRole('link', { name: 'The Lane', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/write/${lane.id}$`));
    await expect(page.getByLabel('The scene')).toHaveValue('She waited.');
    if (phone) await expect(page.getByRole('dialog', { name: 'The Book', exact: true })).toBeHidden();

    await openBook();
    await expect(book().getByRole('link', { name: 'The Lane', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await book().getByRole('link', { name: 'Dawn', exact: true }).click();
    await expect(page.getByLabel('The scene')).toHaveValue('Light.');

    // A chapter closes and opens again.
    await openBook();
    const toggle = book().getByRole('button', { name: 'The Turning', exact: true });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(book().getByRole('link', { name: 'The Lane', exact: true })).toBeHidden();
    await toggle.click();
    await expect(book().getByRole('link', { name: 'The Lane', exact: true })).toBeVisible();

    // A scene added to the second chapter opens at once, to be written.
    await book().getByRole('button', { name: 'Add a scene to Chapter 2' }).click();
    await expect.poll(() => store.scenes().length).toBe(4);
    const added = store.scenes().at(-1)!;
    expect(added.chapterId).toBe(second.id);
    await expect(page).toHaveURL(new RegExp(`/write/${added.id}$`));
    await expect(page.getByLabel('The scene')).toHaveValue('');
    await openBook();
    await expect(book().locator('a[aria-current="page"]')).toHaveAttribute(
      'href',
      `/stories/${STORY.id}/write/${added.id}`,
    );
    if (phone) {
      await book().getByRole('button', { name: 'Close the book' }).click();
      await expect(page.getByRole('dialog', { name: 'The Book', exact: true })).toBeHidden();
    }
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('a chapter read as one: every scene on one page, two written into and saved, kept after a reload, the next chapter', async ({
    page,
    baseURL,
  }, info) => {
    test.slow(); // two chapters opened, a reload, and two saves waited for
    const phone = isPhone(info);
    const w = watch(page);
    await underLivePolicy(page);
    const at = '2026-10-01T10:00:00.000Z';
    const chapter = (n: number, position: number, title: string): Chapter => ({
      id: `00000000-0000-4000-8000-0000000000a${n}`,
      storyId: STORY.id,
      position,
      title,
      summary: '',
      createdAt: at,
      updatedAt: at,
    });
    const scene = (n: number, of: Chapter, position: number, title: string, body: string): Scene => ({
      id: `00000000-0000-4000-8000-0000000000b${n}`,
      storyId: STORY.id,
      chapterId: of.id,
      position,
      title,
      summary: '',
      goal: '',
      location: '',
      povCharacterId: null,
      tension: null,
      status: null,
      wordCount: body.split(/\s+/).length,
      body,
      createdAt: at,
      updatedAt: at,
    });
    const [turning, second] = [chapter(1, 1, 'the turning'), chapter(2, 2, '')];
    const lane = scene(1, turning, 1, 'the lane', 'She waited.');
    const night = scene(2, turning, 2, '', 'Night came.');
    const store = await fakeApi(
      page,
      [turning, second],
      [lane, night, scene(3, second, 1, 'dawn', 'Light.')],
    );
    await page.goto(`/stories/${STORY.id}/manuscript`);

    // In from the chapter's card in the manuscript.
    await page.getByRole('link', { name: 'Read as one: The Turning' }).click();
    await expect(page).toHaveURL(new RegExp(`/chapters/${turning.id}$`));
    await expect(page.getByRole('heading', { level: 2, name: 'The Turning' })).toBeVisible();
    const laneBox = page.getByRole('textbox', { name: 'The Lane' });
    const nightBox = page.getByRole('textbox', { name: 'Scene 2' });
    await expect(laneBox).toHaveValue('She waited.');
    await expect(nightBox).toHaveValue('Night came.');
    await expect(page.getByRole('separator', { name: 'Scene break' })).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Previous chapter' })).toHaveCount(0);

    // Two scenes written into, one after the other; each saves itself.
    const longer = Array.from(
      { length: 12 },
      (_, i) => `Night came, and the mist with it, line ${i + 1}.`,
    ).join('\n\n');
    const short = (await nightBox.boundingBox())!.height;
    await laneBox.fill('She waited at the end of the lane.');
    await nightBox.fill(longer);
    // The box grew with its words rather than scrolling inside itself.
    expect((await nightBox.boundingBox())!.height).toBeGreaterThan(short * 3);
    expect(await nightBox.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    const laneRegion = page.getByRole('region', { name: 'The Lane' });
    const nightRegion = page.getByRole('region', { name: 'Scene 2' });
    await expect(laneRegion.getByRole('status')).toHaveText('Saved.', { timeout: 5000 });
    await expect(nightRegion.getByRole('status')).toHaveText('Saved.', { timeout: 5000 });
    await expect(laneRegion).toContainText('8 words');
    expect(store.scenes().find((s) => s.id === lane.id)!.body).toBe('She waited at the end of the lane.');
    expect(store.scenes().find((s) => s.id === night.id)!.body).toBe(longer);

    // A reload shows what was kept.
    await page.reload();
    await expect(laneBox).toHaveValue('She waited at the end of the lane.');
    await expect(nightBox).toHaveValue(longer);

    // The next chapter, then back through the book down the side, which marks the chapter being read.
    await page.getByRole('link', { name: 'Next chapter' }).click();
    await expect(page).toHaveURL(new RegExp(`/chapters/${second.id}$`));
    await expect(page.getByRole('textbox', { name: 'Dawn' })).toHaveValue('Light.');
    await expect(laneBox).toHaveCount(0);
    if (phone) {
      await page.getByRole('button', { name: 'Chapters and scenes' }).click();
      await expect(page.getByRole('dialog', { name: 'The Book', exact: true })).toBeVisible();
    }
    const book = phone
      ? page.getByRole('dialog', { name: 'The Book', exact: true })
      : page.getByRole('navigation', { name: 'The Book', exact: true });
    await expect(book.getByRole('link', { name: 'Read Chapter 2 as one' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await book.getByRole('link', { name: 'Read The Turning as one' }).click();
    await expect(page).toHaveURL(new RegExp(`/chapters/${turning.id}$`));
    await expect(laneBox).toHaveValue('She waited at the end of the lane.');
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('the corkboard: cards dragged by mouse and by keyboard, across chapters, and between points of view', async ({
    page,
    baseURL,
  }, info) => {
    test.slow(); // five moves, each saved and the board reloaded
    const phone = isPhone(info);
    // Taller than the whole board, so nothing can scroll: the drag is under test, not autoscroll. At 1500 a
    // desktop's empty chapter sat in autoscroll's band at the window's foot, and Firefox, a quarter-second
    // a mouse step, scrolled it away before the drop (2026-10-07).
    await page.setViewportSize({ width: page.viewportSize()!.width, height: 2600 });
    const w = watch(page);
    await underLivePolicy(page);
    const { store, turning, last, ash, titlesIn, handle, dragTo, card } = await corkboardBook(page);

    await page.goto(`/stories/${STORY.id}/corkboard`);
    await expect(page.getByRole('heading', { level: 2, name: 'The Corkboard' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Whose eyes' })).toContainText('Wren');
    await expect(card('The Lane')).toContainText('What happens in the lane.');

    // By mouse, into the empty chapter: the scene moves there.
    await dragTo('The Lane', page.getByRole('region', { name: 'Chapter 3', exact: true }).locator('ol'));
    await expect.poll(() => titlesIn(last)).toEqual(['the lane']);
    expect(titlesIn(turning)).toEqual(['the gate', 'night']);
    await expect(page.getByRole('region', { name: 'Chapter 3', exact: true })).toContainText('The Lane');

    // By mouse, within a chapter: Night before The Gate.
    await dragTo('Night', card('The Gate'));
    await expect.poll(() => titlesIn(turning)).toEqual(['night', 'the gate']);

    // By keyboard: The Gate picked up, moved back one place, put down (once the last move is saved
    // and the board unlocked, as a writer would see it).
    await expect(handle('The Gate')).toHaveAttribute('aria-disabled', 'false');
    await handle('The Gate').focus();
    await page.keyboard.press('Space');
    // Each key waits for what a screen reader would say, as a listener would: picked up, then
    // over Night (dnd-kit takes a moment after each key to measure where the cards are).
    const said = page.locator('[aria-live]');
    await expect(said).toHaveText('The Gate: The Gate, The Turning.');
    await page.waitForTimeout(100); // the arrows are listened for from the next tick
    await page.keyboard.press(phone ? 'ArrowUp' : 'ArrowLeft');
    await expect(said).toHaveText('The Gate: Night, The Turning.');
    await page.keyboard.press('Space');
    await expect(said).toHaveText('The Gate dropped at Night, The Turning.');
    await expect.poll(() => titlesIn(turning)).toEqual(['the gate', 'night']);

    // By point of view: a row each, and Night given to Ash by dropping it in Ash's row.
    await page.getByRole('button', { name: 'By point of view' }).click();
    await expect(page).toHaveURL(/\?by=pov$/);
    const row = (name: string) => page.getByRole('region', { name: new RegExp(`^${name}\\b`) });
    await expect(row('Wren')).toContainText('2 scenes');
    await dragTo('Night', row('Ash').locator('ol'));
    await expect.poll(() => store.scenes().find((s) => s.title === 'night')?.povCharacterId).toBe(ash.id);
    await expect(row('Ash')).toContainText('2 scenes');
    await expect(row('No point of view yet')).toContainText('No scenes through these eyes yet');

    await page.setViewportSize({ width: phone ? 412 : 1360, height: 800 });
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('on a phone, a finger carries a card by its handle, through the browser’s own touch input', async ({
    page,
    baseURL,
    browserName,
  }, info) => {
    test.skip(!isPhone(info), 'a finger is a phone’s');
    test.skip(browserName !== 'chromium', 'the touch input is sent through Chromium’s own protocol (CDP)');
    const w = watch(page);
    await underLivePolicy(page);
    const { turning, titlesIn, handle, card } = await corkboardBook(page);
    await page.goto(`/stories/${STORY.id}/corkboard`);
    await expect(card('The Lane')).toBeVisible();
    // Chapter 1's three cards on the screen at once, at an ordinary phone's height.
    await card('The Lane').evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 80));
    const from = (await handle('Night').boundingBox())!;
    const to = (await card('The Lane').boundingBox())!;
    // Chrome's touch input, as a phone's screen sends it: touch events, and the pointer events they make.
    const touch = await page.context().newCDPSession(page);
    const at = (x: number, y: number) => [{ x: Math.round(x), y: Math.round(y) }];
    const [x0, y0] = [from.x + from.width / 2, from.y + from.height / 2];
    const [x1, y1] = [to.x + to.width / 2, to.y + 40];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(x0, y0) });
    for (let i = 1; i <= 20; i++) {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: at(x0 + ((x1 - x0) * i) / 20, y0 + ((y1 - y0) * i) / 20),
      });
      if (i === 1) await page.waitForTimeout(150); // lifted: let the board measure itself
    }
    await page.waitForTimeout(150);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => titlesIn(turning)).toEqual(['night', 'the lane', 'the gate']);
    expectClean(w, baseURL!);
  });

  test('a card carried to the edge of the window scrolls the page, into a chapter that was out of sight', async ({
    page,
    baseURL,
  }, info) => {
    test.slow();
    const phone = isPhone(info);
    // With motion, whatever the project asks for: the page's smooth scrolling is what stopped this
    // drag in Firefox and WebKit (2026-10-07).
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const w = watch(page);
    await underLivePolicy(page);
    const { last, titlesIn, handle } = await corkboardBook(page);
    await page.goto(`/stories/${STORY.id}/corkboard`);
    const target = page.getByRole('region', { name: 'Chapter 3', exact: true }).locator('ol');
    await handle('The Lane').scrollIntoViewIfNeeded();
    const height = page.viewportSize()!.height;
    // Chapter 3 starts below the window: that is the point.
    expect((await target.boundingBox())!.y).toBeGreaterThan(height);

    const from = (await handle('The Lane').boundingBox())!;
    const x = from.x + from.width / 2;
    await page.mouse.move(x, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(x + 8, from.y + from.height / 2 + 8, { steps: 4 });
    await page.waitForTimeout(150);
    // Held at the bottom edge, as a hand does, until the empty chapter is in sight.
    for (let i = 0; i < 60; i++) {
      await page.mouse.move(x + (i % 2), height - 6, { steps: 2 });
      await page.waitForTimeout(100);
      const box = await target.boundingBox();
      if (box && box.y < height - 100) break; // enough of it in sight to drop on
    }
    const box = (await target.boundingBox())!;
    expect(box.y).toBeLessThan(height - 100);
    await page.mouse.move(box.x + box.width / 2, box.y + 40, { steps: 12 });
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect.poll(() => titlesIn(last)).toEqual(['the lane']);
    if (phone) await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('the whole book downloads as plain text and as Markdown, made on the page from the saved prose', async ({
    page,
    baseURL,
  }) => {
    const w = watch(page);
    const at = '2026-10-01T10:00:00.000Z';
    const chapter = (n: number, position: number, title: string): Chapter => ({
      id: `00000000-0000-4000-8000-00000000002${n}`,
      storyId: STORY.id,
      position,
      title,
      summary: '',
      createdAt: at,
      updatedAt: at,
    });
    const [turning, untitled] = [chapter(1, 1, 'the turning'), chapter(2, 2, '')];
    const scene = (n: number, of: Chapter, position: number, body: string, title = ''): Scene => ({
      id: `00000000-0000-4000-8000-00000000003${n}`,
      storyId: STORY.id,
      chapterId: of.id,
      position,
      title,
      summary: '',
      goal: '',
      location: '',
      povCharacterId: null,
      tension: null,
      status: null,
      wordCount: body.trim() === '' ? 0 : body.trim().split(/\s+/).length,
      body,
      createdAt: at,
      updatedAt: at,
    });
    await fakeApi(
      page,
      [untitled, turning],
      [
        scene(1, turning, 1, 'The mist came down.\n\n# Not a heading, <b>not bold</b>.', 'Not in the book'),
        scene(2, turning, 2, ''),
        scene(3, turning, 3, 'She waited.'),
        scene(4, untitled, 1, 'Night.'),
      ],
    );
    await page.goto(`/stories/${STORY.id}/manuscript`);
    const panel = page.getByRole('region', { name: 'Download the Manuscript' });
    await expect(panel).toBeVisible();
    const before = w.requests.length;

    const save = async (button: string) => {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        panel.getByRole('button', { name: button }).click(),
      ]);
      return { name: download.suggestedFilename(), text: readFileSync((await download.path())!, 'utf8') };
    };

    const text = await save('Plain text (.txt)');
    expect(text.name).toBe('The Mossy Glade.txt');
    expect(text.text).toBe(
      '﻿The Mossy Glade\n\n\nThe Turning\n\nThe mist came down.\n\n# Not a heading, <b>not bold</b>.\n\n* * *\n\nShe waited.\n\n\nChapter 2\n\nNight.\n',
    );
    await expect(panel.getByText('“The Mossy Glade.txt” is ready in your downloads.')).toBeVisible();

    const markdown = await save('Markdown (.md)');
    expect(markdown.name).toBe('The Mossy Glade.md');
    expect(markdown.text).toBe(
      '# The Mossy Glade\n\n\n## The Turning\n\nThe mist came down.\n\n\\# Not a heading, \\<b\\>not bold\\</b\\>.\n\n* * *\n\nShe waited.\n\n\n## Chapter 2\n\nNight.\n',
    );
    await expect(panel.getByText('“The Mossy Glade.md” is ready in your downloads.')).toBeVisible();

    // Read, never written: the only calls the two downloads made were GETs of the prose.
    const during = w.requests.slice(before);
    expect(during.map((r) => `${r.method()} ${new URL(r.url()).pathname}`)).toEqual([
      `GET /api/stories/${STORY.id}/manuscript/prose`,
      `GET /api/stories/${STORY.id}/manuscript/prose`,
    ]);
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('the manuscript, the writing page, a chapter read as one, the corkboard both ways and the beat sheet have no accessibility violations, colour contrast included', async ({
    page,
  }) => {
    // Six pages through axe on a phone takes longer than the default budget on a busy machine.
    test.slow();
    const chapter: Chapter = {
      id: '00000000-0000-4000-8000-000000000010',
      storyId: STORY.id,
      position: 1,
      title: 'First Light',
      summary: 'In which Wren waits.',
      createdAt: '2026-10-01T10:00:00.000Z',
      updatedAt: '2026-10-01T10:00:00.000Z',
    };
    const scene: Scene = {
      id: '00000000-0000-4000-8000-000000000011',
      storyId: STORY.id,
      chapterId: chapter.id,
      position: 1,
      title: 'The lane',
      summary: 'The mist rises.',
      goal: 'Set the mood.',
      location: 'The lane',
      povCharacterId: null,
      tension: 4,
      // The amber stamp, the lowest-contrast ink, so axe weighs it against the card.
      status: 'in_progress',
      wordCount: 2,
      body: 'She waited.',
      createdAt: '2026-10-01T10:00:00.000Z',
      updatedAt: '2026-10-01T10:00:00.000Z',
    };
    // A second scene, so the chapter read as one has a scene break to weigh.
    const after: Scene = {
      ...scene,
      id: '00000000-0000-4000-8000-000000000012',
      position: 2,
      title: '',
      status: null,
    };
    await fakeApi(page, [chapter], [scene, after]);
    for (const path of [
      `/stories/${STORY.id}/manuscript`,
      `/stories/${STORY.id}/write/${scene.id}`,
      `/stories/${STORY.id}/chapters/${chapter.id}`,
      `/stories/${STORY.id}/corkboard`,
      `/stories/${STORY.id}/corkboard?by=pov`,
      `/stories/${STORY.id}/beats`,
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Mossy Glade');
      await expect(page.locator('nav[aria-label="Parts of the book"] ~ dl')).toContainText('1 chapter');
      if (path.includes('/corkboard')) {
        await page.getByRole('button', { name: 'Edit: The Lane' }).click();
        await expect(page.getByLabel('What happens')).toBeVisible();
      }
      if (path.includes('/chapters/')) {
        await expect(page.getByRole('textbox', { name: 'Scene 2' })).toHaveValue('She waited.');
      }
      if (path.includes('/write/')) {
        await expect(page.getByLabel('The scene')).toHaveValue('She waited.');
      }
      if (path.endsWith('/beats')) {
        await page.getByRole('button', { name: 'What this beat is: Catalyst' }).click();
        await expect(page.getByRole('tooltip').first()).toBeVisible();
      }
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const violations = results.violations.map(
        (v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).join('\n  ')}`,
      );
      expect(violations, path).toEqual([]);
      await expectNoHorizontalScroll(page);
    }
  });
});
