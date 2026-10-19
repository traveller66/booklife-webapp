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
 * Characters in a real browser, on a phone and on a desktop. As with the
 * stories journeys, the site under test is the static production build with
 * no backend behind it, so the API is answered from a small in-memory store
 * inside the browser (page.route), with the shapes and statuses the real
 * routes return (V12: a character may have no story, and a move out of a
 * story is refused while a scene names them). The real backend is covered
 * by its own tests and by hand.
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

interface Character {
  id: string;
  storyId: string | null;
  storyTitle: string | null;
  name: string;
  role: string;
  traits: string;
  backstory: string;
  arc: string;
  notes: string;
  tagline: string;
  appearance: string;
  voice: string;
  wants: string;
  fears: string;
  wound: string;
  secret: string;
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
  targetWords: null,
  chapterCount: 0,
  wordCount: 0,
  archivedAt: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-02T10:00:00.000Z',
};

const BLANK = {
  traits: '',
  backstory: '',
  arc: '',
  notes: '',
  tagline: '',
  appearance: '',
  voice: '',
  wants: '',
  fears: '',
  wound: '',
  secret: '',
};

function someone(
  id: string,
  storyId: string | null,
  name: string,
  overrides: Partial<Character> = {},
): Character {
  return {
    id,
    storyId,
    storyTitle: null,
    name,
    role: 'supporting',
    ...BLANK,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  };
}

async function fakeApi(
  page: Page,
  stories: Story[],
  initial: Character[] = [],
  options: { povOf?: string[] } = {},
) {
  await answerAccount(page);
  await answerWorlds(page);
  await answerArt(page);
  let characters = [...initial];
  let n = 100;
  const stamp = () => new Date().toISOString();
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  const byName = (a: Character, b: Character) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  const titled = (c: Character): Character => ({
    ...c,
    storyTitle: stories.find((s) => s.id === c.storyId)?.title ?? null,
  });
  const summary = (c: Character) => {
    const story = stories.find((s) => s.id === c.storyId);
    return {
      id: c.id,
      storyId: story?.id ?? null,
      storyTitle: story?.title ?? null,
      storyArchived: story?.archivedAt != null,
      name: c.name,
      role: c.role,
      tagline: c.tagline,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  };
  const refused = (path: string, error: string, message = error) =>
    json({ error, issues: [{ path, message }] }, 400);

  // The story page and a profile also ask for the story's ties (13b); none here.
  await page.route(/\/api\/stories\/[^/?]+\/relationships$/, (route) =>
    route.fulfill(json({ relationships: [] })),
  );
  // The editor (14b) also asks for the manuscript; here it is empty.
  await page.route(/\/api\/stories\/[^/?]+\/manuscript$/, (route) => route.fulfill(json({ chapters: [] })));

  await page.route(/\/api\/(stories|characters)(\/[^/?]+)?(\/characters)?(\?.*)?$/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const body = request.postDataJSON() as Record<string, unknown> | null;

    // Everyone (V12): the Characters page, and a sketch started from it.
    if (url.pathname === '/api/characters') {
      if (method === 'GET')
        return route.fulfill(json({ characters: [...characters].sort(byName).map(summary) }));
      const name = String(body?.name ?? '').trim();
      if (!name)
        return route.fulfill(
          refused('name', 'That character cannot be saved as it is.', 'A character needs a name.'),
        );
      const storyId = (body?.storyId as string | null | undefined) ?? null;
      if (storyId !== null && !stories.some((s) => s.id === storyId))
        return route.fulfill(refused('storyId', 'That story is not on your shelf.'));
      n += 1;
      const character = someone(`00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, storyId, name, {
        tagline: String(body?.tagline ?? '').trim(),
        createdAt: stamp(),
        updatedAt: stamp(),
      });
      characters.push(character);
      return route.fulfill(json({ character: titled(character) }, 201));
    }

    const cast = /^\/api\/stories\/([^/]+)\/characters$/.exec(url.pathname);
    if (cast) {
      const story = stories.find((s) => s.id === cast[1]);
      if (!story) return route.fulfill(json({ error: 'No such story.' }, 404));
      if (method === 'GET')
        return route.fulfill(
          json({
            characters: characters
              .filter((c) => c.storyId === story.id)
              .sort(byName)
              .map(titled),
          }),
        );
      const name = String(body?.name ?? '').trim();
      if (!name)
        return route.fulfill(
          refused('name', 'That character cannot be saved as it is.', 'A character needs a name.'),
        );
      n += 1;
      const character = someone(`00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, story.id, name, {
        role: String(body?.role ?? 'supporting'),
        createdAt: stamp(),
        updatedAt: stamp(),
      });
      characters.push(character);
      return route.fulfill(json({ character: titled(character) }, 201));
    }

    const one = /^\/api\/characters\/([^/]+)$/.exec(url.pathname);
    if (one) {
      const character = characters.find((c) => c.id === one[1]);
      if (!character) return route.fulfill(json({ error: 'No such character.' }, 404));
      if (method === 'GET') return route.fulfill(json({ character: titled(character) }));
      if (method === 'PATCH') {
        const patch = body ?? {};
        if ('storyId' in patch && patch.storyId !== character.storyId) {
          if (patch.storyId !== null && !stories.some((s) => s.id === patch.storyId))
            return route.fulfill(refused('storyId', 'That story is not on your shelf.'));
          // V12: the keys from scenes hold a point-of-view character in their story.
          if (options.povOf?.includes(character.id))
            return route.fulfill(
              refused(
                'storyId',
                'They are still part of their story.',
                'A scene is told from their point of view. Change that scene first.',
              ),
            );
        }
        Object.assign(character, patch, { updatedAt: stamp() });
        return route.fulfill(json({ character: titled(character) }));
      }
      if (method === 'DELETE') {
        characters = characters.filter((c) => c.id !== character.id);
        return route.fulfill({ status: 204 });
      }
    }

    const story = /^\/api\/stories\/([^/]+)$/.exec(url.pathname);
    if (story) {
      const found = stories.find((s) => s.id === story[1]);
      return route.fulfill(found ? json({ story: found }) : json({ error: 'No such story.' }, 404));
    }
    if (url.pathname === '/api/stories') {
      const archived = url.searchParams.get('archived') === 'true';
      return route.fulfill(json({ stories: stories.filter((s) => (s.archivedAt !== null) === archived) }));
    }
    return route.fulfill(json({ error: 'No such route.' }, 404));
  });

  return { count: () => characters.length, find: (name: string) => characters.find((c) => c.name === name) };
}

test.describe('characters', () => {
  test('a sketch is started outside any story, sketched out, placed in a story, and met in its cast', async ({
    page,
    baseURL,
  }) => {
    test.slow(); // a long journey on a phone
    const w = watch(page);
    const store = await fakeApi(page, [STORY]);

    // The Characters page: no one yet, on either side.
    await page.goto('/characters');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Characters');
    const sketches = page.getByRole('region', { name: 'Character Sketches' });
    await expect(sketches.getByText('No sketches yet', { exact: false })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'In Their Stories' }).getByText('No one is in a story yet'),
    ).toBeVisible();

    // Start a sketch: a name and a line, no story.
    const start = page.getByRole('form', { name: 'Start a Sketch' });
    await start.getByLabel('Name').fill('  Moss  ');
    await start.getByLabel('In a Line').fill('A keeper of gulls who has never seen the sea.');
    await start.getByRole('button', { name: 'Start the sketch' }).click();
    const card = sketches.getByRole('link', { name: /moss/i });
    await expect(card).toBeVisible();
    await expect(card).toContainText('A keeper of gulls');
    await expect(start.getByRole('status')).toHaveText('Started. Open the sketch to fill it in.');
    await expect(start.getByLabel('Name')).toHaveValue('');
    expect(store.find('Moss')?.storyId).toBeNull();

    // Open it: a sketch, at its own address, with the prompts; fill two in.
    await card.click();
    await expect(page).toHaveURL(/\/characters\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Moss');
    await expect(page.getByText('A sketch: not in a story yet.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Relationships' })).toHaveCount(0);
    const sketch = page.getByRole('group', { name: 'The Sketch' });
    await sketch.getByLabel('Voice').fill('Talks to the birds more than to people.');
    await sketch.getByLabel('Wants').fill('To see the sea once.');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status').first()).toHaveText('Saved.');
    expect(store.find('Moss')?.wants).toBe('To see the sea once.');

    // Place the sketch in the story: the story's sections appear.
    await page.getByLabel('Story', { exact: true }).selectOption({ label: 'The Mossy Glade' });
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status').first()).toHaveText('Saved.');
    await expect(page.getByRole('link', { name: 'The Mossy Glade' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Relationships' })).toBeVisible();
    expect(store.find('Moss')?.storyId).toBe(STORY.id);

    // Back to the Characters page: Moss is now under the story, and the sketches are empty again.
    await page.getByRole('link', { name: 'All Characters' }).first().click();
    await expect(page).toHaveURL(/\/characters$/);
    await expect(sketches.getByText('No sketches yet', { exact: false })).toBeVisible();
    const glade = page.getByRole('list', { name: 'The cast of The Mossy Glade' });
    await expect(glade.getByRole('link', { name: /moss/i })).toBeVisible();
    await page
      .getByRole('heading', { level: 3, name: /the mossy glade/i })
      .getByRole('link')
      .click();
    await expect(page).toHaveURL(new RegExp(`/stories/${STORY.id}$`));
    await expect(
      page.getByRole('region', { name: 'The Cast' }).getByRole('link', { name: /moss/i }),
    ).toBeVisible();

    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('from a story, the cast is added to, opened, edited and deleted', async ({ page, baseURL }) => {
    test.slow(); // a long journey on a phone, in a suite that has grown; the default budget is tight under load
    const w = watch(page);
    const store = await fakeApi(page, [STORY]);

    await page.goto(`/stories/${STORY.id}`);
    // The cast section, empty, then with Wren in it.
    const cast = page.getByRole('region', { name: 'The Cast' });
    await expect(cast.getByText('No one yet', { exact: false })).toBeVisible();
    await cast.getByLabel('Name').fill('  Wren  ');
    await cast.getByLabel('Role').selectOption('protagonist');
    await cast.getByRole('button', { name: 'Add to the cast' }).click();
    const member = cast.getByRole('link', { name: /wren/i });
    await expect(member).toBeVisible();
    await expect(member).toContainText('Protagonist');
    await expect(cast.getByLabel('Name')).toHaveValue('');
    expect(store.count()).toBe(1);

    // Open the profile, fill it in, save only what changed.
    await member.click();
    await expect(page).toHaveURL(new RegExp(`/stories/${STORY.id}/characters/[0-9a-f-]{36}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wren');
    await expect(page.getByLabel('Story', { exact: true })).toHaveValue(STORY.id);
    await page.getByLabel('Traits').fill('Quick, kind, afraid of heights.');
    await page.getByLabel('Arc').fill('From fear to flight.');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status').first()).toHaveText('Saved.');
    await page.getByLabel('Name').fill('Wren of the Glade');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wren of the Glade');

    // Back to the story: the cast shows the new name.
    await page.getByRole('link', { name: 'The Story' }).first().click();
    await expect(page).toHaveURL(new RegExp(`/stories/${STORY.id}$`));
    await expect(cast.getByRole('link', { name: /wren of the glade/i })).toBeVisible();

    // Delete, after being asked.
    await cast.getByRole('link', { name: /wren of the glade/i }).click();
    await page.getByRole('button', { name: 'Delete this character' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete This Character for Good?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep them' }).click();
    await expect(dialog).toBeHidden();
    expect(store.count()).toBe(1);
    await page.getByRole('button', { name: 'Delete this character' }).click();
    await dialog.getByRole('button', { name: 'Delete them' }).click();
    await expect(page).toHaveURL(new RegExp(`/stories/${STORY.id}$`));
    await expect(cast.getByText('No one yet', { exact: false })).toBeVisible();
    expect(store.count()).toBe(0);

    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('a character a scene is told by cannot leave their story, and the page says why', async ({
    page,
    baseURL,
  }) => {
    const w = watch(page);
    const wren = someone('00000000-0000-4000-8000-000000000050', STORY.id, 'Wren', { role: 'protagonist' });
    await fakeApi(page, [STORY], [wren], { povOf: [wren.id] });
    await page.goto(`/characters/${wren.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wren');
    await page.getByLabel('Story', { exact: true }).selectOption({ label: 'None: a sketch' });
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'A scene is told from their point of view. Change that scene first.',
    );
    await expect(page.getByRole('link', { name: 'The Mossy Glade' })).toBeVisible();
    // The refusal is a 400 the browser logs; it is the point of the journey.
    expectClean(w, baseURL!, [/status of 400 .*\/api\/characters\//]);
  });

  test('a refusal is shown in the API’s words, and a hostile name stays text', async ({ page, baseURL }) => {
    const w = watch(page);
    await fakeApi(
      page,
      [STORY],
      [
        someone('00000000-0000-4000-8000-000000000099', STORY.id, '<img src=x onerror=alert(1)>', {
          role: 'minor',
        }),
        someone('00000000-0000-4000-8000-000000000098', null, '<svg onload=alert(2)>', {
          tagline: '"><script>alert(3)</script>',
        }),
      ],
    );
    await page.goto('/characters');
    const sketches = page.getByRole('region', { name: 'Character Sketches' });
    await expect(sketches.getByRole('link')).toContainText('<svg onload=alert(2)>');
    await expect(sketches.getByRole('link')).toContainText('<script>alert(3)</script>');
    expect(await page.locator('svg[onload], script:not([src])').count()).toBe(0);
    await page
      .getByRole('form', { name: 'Start a Sketch' })
      .getByRole('button', { name: 'Start the sketch' })
      .click();
    await expect(page.getByRole('form', { name: 'Start a Sketch' }).getByRole('alert')).toHaveText(
      'A character needs a name.',
    );

    await page.goto(`/stories/${STORY.id}`);
    const cast = page.getByRole('region', { name: 'The Cast' });
    await expect(cast.getByRole('link')).toContainText('<img src=x onerror=alert(1)>');
    expect(await cast.locator('img').count()).toBe(0);

    await cast.getByLabel('Name').fill('   ');
    await cast.getByRole('button', { name: 'Add to the cast' }).click();
    await expect(cast.getByRole('alert')).toHaveText('A character needs a name.');
    expectClean(w, baseURL!);
  });

  test('the Characters page, a story with its cast, a profile and a sketch have no accessibility violations, colour contrast included', async ({
    page,
  }) => {
    test.slow(); // four pages through axe on a phone
    await fakeApi(
      page,
      [STORY],
      [
        someone('00000000-0000-4000-8000-000000000050', STORY.id, 'Wren', {
          role: 'protagonist',
          traits: 'Quick.',
          backstory: 'Born in the mist.',
          arc: 'From fear to flight.',
          notes: 'Dry voice.',
          tagline: 'A pixie who clears the mist.',
          voice: 'Clipped.',
        }),
        someone('00000000-0000-4000-8000-000000000051', null, 'Moss', { tagline: 'A keeper of gulls.' }),
      ],
    );
    // Each page, and the thing that shows its data has arrived.
    const pages: Array<[string, () => import('@playwright/test').Locator]> = [
      ['/characters', () => page.getByRole('list', { name: 'The cast of The Mossy Glade' })],
      [
        `/stories/${STORY.id}`,
        () => page.getByRole('region', { name: 'The Cast' }).getByRole('link', { name: /wren/i }),
      ],
      [
        `/stories/${STORY.id}/characters/00000000-0000-4000-8000-000000000050`,
        () => page.getByLabel('Traits'),
      ],
      [
        '/characters/00000000-0000-4000-8000-000000000051',
        () => page.getByText('A sketch: not in a story yet.'),
      ],
    ];
    for (const [path, loaded] of pages) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(loaded()).toBeVisible();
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
