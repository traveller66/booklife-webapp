import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { answerAccount, answerArt, expectClean, expectNoHorizontalScroll, watch } from './helpers';

/**
 * Worldbuilding in a real browser, on a phone and on a desktop. As with the
 * other journeys, the site under test is the static production build with
 * no backend behind it, so the API is answered from a small in-memory store
 * inside the browser (page.route), with the shapes, statuses and refusals
 * the real routes return (a parent from another world, a loop). The real
 * backend and V6's rules are covered by their own tests.
 */

interface World {
  id: string;
  name: string;
  description: string;
  rules: string;
  createdAt: string;
  updatedAt: string;
}

interface Entry {
  id: string;
  worldId: string;
  parentId: string | null;
  kind: string;
  name: string;
  summary: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

const STORY = {
  id: '00000000-0000-4000-8000-000000000001',
  worldId: null as string | null,
  title: 'A Wizard of the Isles',
  kind: 'novel',
  status: 'drafting',
  synopsis: '',
  targetWords: null,
  chapterCount: 0,
  wordCount: 0,
  archivedAt: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-02T10:00:00.000Z',
};

async function fakeApi(page: Page, initialWorlds: World[] = []) {
  await answerAccount(page);
  await answerArt(page);
  const story = { ...STORY };
  let worlds = [...initialWorlds];
  let entries: Entry[] = [];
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
  const counted = (w: World) => ({
    ...w,
    entryCount: entries.filter((e) => e.worldId === w.id).length,
    storyCount: story.worldId === w.id ? 1 : 0,
  });
  const summaryOf = ({ body, ...rest }: Entry) => {
    void body;
    return rest;
  };
  /** V6's two rules, as the real routes report them. */
  const parentProblem = (entryId: string | null, worldId: string, parentId: string | null) => {
    if (parentId === null) return null;
    if (!entries.some((e) => e.id === parentId && e.worldId === worldId))
      return refuse(400, 'That entry is not in this world.', 'parentId');
    for (let at: string | null = parentId; at; at = entries.find((e) => e.id === at)?.parentId ?? null)
      if (at === entryId)
        return refuse(400, 'An entry cannot sit inside itself, or inside anything it holds.', 'parentId');
    return null;
  };

  // The story's overview also asks for its cast, its ties and its manuscript; none here.
  await page.route(/\/api\/stories\/[^/?]+\/(characters|relationships)$/, (route) =>
    route.fulfill(
      json(route.request().url().endsWith('characters') ? { characters: [] } : { relationships: [] }),
    ),
  );
  await page.route(/\/api\/stories\/[^/?]+\/manuscript$/, (route) => route.fulfill(json({ chapters: [] })));
  await page.route(/\/api\/stories(\?.*)?$/, (route) => route.fulfill(json({ stories: [story] })));
  await page.route(/\/api\/stories\/[^/?]+$/, (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') Object.assign(story, request.postDataJSON(), { updatedAt: stamp() });
    return route.fulfill(json({ story }));
  });

  await page.route(/\/api\/(worlds|entries)(\/.*)?$/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    let m: RegExpExecArray | null;

    if (path === '/api/worlds') {
      if (method === 'POST') {
        const name = String(body.name ?? '').trim();
        if (!name) return route.fulfill(refuse(400, 'A world needs a name.', 'name'));
        const world: World = {
          id: nextId(),
          name,
          description: '',
          rules: '',
          createdAt: stamp(),
          updatedAt: stamp(),
        };
        worlds = [world, ...worlds];
        return route.fulfill(json({ world: counted(world) }, 201));
      }
      return route.fulfill(json({ worlds: worlds.map(counted) }));
    }
    if ((m = /^\/api\/worlds\/([^/]+)\/entries$/.exec(path))) {
      const worldId = m[1]!;
      if (!worlds.some((w) => w.id === worldId)) return route.fulfill(refuse(404, 'No such world.'));
      if (method === 'POST') {
        const name = String(body.name ?? '').trim();
        if (!name) return route.fulfill(refuse(400, 'An entry needs a name.', 'name'));
        const parentId = (body.parentId as string | null | undefined) ?? null;
        const problem = parentProblem(null, worldId, parentId);
        if (problem) return route.fulfill(problem);
        const entry: Entry = {
          id: nextId(),
          worldId,
          parentId,
          kind: String(body.kind ?? 'location'),
          name,
          summary: '',
          body: '',
          createdAt: stamp(),
          updatedAt: stamp(),
        };
        entries.push(entry);
        return route.fulfill(json({ entry }, 201));
      }
      const own = entries.filter((e) => e.worldId === worldId).sort((a, b) => a.name.localeCompare(b.name));
      return route.fulfill(json({ entries: own.map(summaryOf) }));
    }
    if ((m = /^\/api\/worlds\/([^/]+)$/.exec(path))) {
      const world = worlds.find((w) => w.id === m![1]);
      if (!world) return route.fulfill(refuse(404, 'No such world.'));
      if (method === 'PATCH') Object.assign(world, body, { updatedAt: stamp() });
      if (method === 'DELETE') {
        worlds = worlds.filter((w) => w !== world);
        entries = entries.filter((e) => e.worldId !== world.id);
        if (story.worldId === world.id) story.worldId = null;
        return route.fulfill({ status: 204 });
      }
      const stories =
        story.worldId === world.id
          ? [{ id: story.id, title: story.title, status: story.status, archived: false }]
          : [];
      return route.fulfill(json({ world: counted(world), stories }));
    }
    if ((m = /^\/api\/entries\/([^/]+)$/.exec(path))) {
      const entry = entries.find((e) => e.id === m![1]);
      if (!entry) return route.fulfill(refuse(404, 'No such entry.'));
      if (method === 'PATCH') {
        if (body.parentId !== undefined) {
          const problem = parentProblem(entry.id, entry.worldId, body.parentId as string | null);
          if (problem) return route.fulfill(problem);
        }
        Object.assign(entry, body, { updatedAt: stamp() });
      }
      if (method === 'DELETE') {
        entries = entries.filter((e) => e !== entry);
        for (const child of entries) if (child.parentId === entry.id) child.parentId = null;
        return route.fulfill({ status: 204 });
      }
      return route.fulfill(json({ entry }));
    }
    return route.fulfill(refuse(404, 'No such route.'));
  });
  return { story: () => story, entries: () => entries };
}

test.describe('worldbuilding', () => {
  test('the workshop menu leads to the worlds, and a new world opens from its card', async ({
    page,
    baseURL,
  }) => {
    const w = watch(page);
    await fakeApi(page);
    await page.goto('/worlds');
    await expect(page.getByRole('heading', { level: 1, name: 'Your Worlds' })).toBeVisible();
    await expect(page.getByText('No worlds yet.', { exact: false })).toBeVisible();
    await page.getByLabel('Name').fill('earthsea');
    await page.getByRole('button', { name: 'Add the world' }).click();
    const card = page.getByRole('link', { name: /Earthsea/ });
    await expect(card).toContainText('no entries yet · no stories yet');
    await card.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Earthsea' })).toBeVisible();
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('build a world: a region, a town inside it, a move, and a delete that lifts what was inside', async ({
    page,
    baseURL,
  }) => {
    test.slow(); // four pages and several saves, on a phone too
    const w = watch(page);
    const api = await fakeApi(page, [
      {
        id: '00000000-0000-4000-8000-000000000050',
        name: 'Earthsea',
        description: '',
        rules: '',
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-01T10:00:00.000Z',
      },
    ]);
    await page.goto('/worlds/00000000-0000-4000-8000-000000000050');
    await expect(page.getByRole('heading', { level: 1, name: 'Earthsea' })).toBeVisible();

    // Rules, saved with the world.
    const worldForm = page.getByRole('form', { name: 'Edit the world' });
    await worldForm.getByLabel('Rules').fill('To know a thing’s true name is to hold it.');
    await worldForm.getByRole('button', { name: 'Save changes' }).click();
    await expect(worldForm.getByRole('status')).toHaveText('Saved.');

    // A region at the top, then a town inside it.
    const add = page.getByRole('form', { name: 'Add an Entry' });
    await add.getByLabel('Name').fill('Gont');
    await add.getByRole('button', { name: 'Add to the world' }).click();
    const tree = page.getByRole('list', { name: 'What Is in It' });
    await expect(tree.getByRole('link', { name: /Gont/ })).toBeVisible();
    await add.getByLabel('Name').fill('Re Albi');
    await add.getByLabel('Inside').selectOption({ label: 'Gont' });
    await add.getByRole('button', { name: 'Add to the world' }).click();
    const town = tree
      .getByRole('listitem')
      .filter({ hasText: 'Gont' })
      .getByRole('link', { name: /Re Albi/ });
    await expect(town).toBeVisible();
    await expect(page.getByText(/2 entries/)).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

    // The town's own page: where it sits; Gont cannot be moved inside its own town.
    await town.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Re Albi' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Where it sits' })).toContainText('Gont');
    await page.getByRole('navigation', { name: 'Where it sits' }).getByRole('link', { name: 'Gont' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Gont' })).toBeVisible();
    await expect(page.getByLabel('Inside').getByRole('option')).toHaveText(['Nothing: the top of the world']);
    await expect(
      page.getByRole('region', { name: 'Inside It' }).getByRole('link', { name: /Re Albi/ }),
    ).toBeVisible();

    // Delete Gont: the town moves up to the top of the world.
    await page.getByRole('button', { name: 'Delete this entry' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete it' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Earthsea' })).toBeVisible();
    await expect(tree.getByRole('link', { name: /Re Albi/ })).toBeVisible();
    await expect(tree.getByRole('link', { name: /Gont/ })).toHaveCount(0);
    expect(api.entries()).toEqual([expect.objectContaining({ name: 'Re Albi', parentId: null })]);
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('a story is set in a world from its overview, and the world lists it', async ({ page, baseURL }) => {
    test.slow();
    const w = watch(page);
    const api = await fakeApi(page, [
      {
        id: '00000000-0000-4000-8000-000000000050',
        name: 'Earthsea',
        description: '',
        rules: '',
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-01T10:00:00.000Z',
      },
    ]);
    await page.goto(`/stories/${STORY.id}`);
    const section = page.getByRole('region', { name: 'The World' });
    await section.getByLabel('World').selectOption({ label: 'Earthsea' });
    await expect(section.getByRole('status')).toHaveText('Saved.');
    expect(api.story().worldId).toBe('00000000-0000-4000-8000-000000000050');
    await section.getByRole('link', { name: 'Open the world' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Earthsea' })).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Stories Set Here' })
        .getByRole('link', { name: /A Wizard of the Isles/ }),
    ).toBeVisible();
    expectClean(w, baseURL!);
  });
});
