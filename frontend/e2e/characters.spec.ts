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
 * routes return. The real backend is covered by its own tests and by hand.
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
  storyId: string;
  name: string;
  role: string;
  traits: string;
  backstory: string;
  arc: string;
  notes: string;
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

async function fakeApi(page: Page, stories: Story[], initial: Character[] = []) {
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

    const cast = /^\/api\/stories\/([^/]+)\/characters$/.exec(url.pathname);
    if (cast) {
      const story = stories.find((s) => s.id === cast[1]);
      if (!story) return route.fulfill(json({ error: 'No such story.' }, 404));
      if (method === 'GET')
        return route.fulfill(
          json({ characters: characters.filter((c) => c.storyId === story.id).sort(byName) }),
        );
      const name = String(body?.name ?? '').trim();
      if (!name)
        return route.fulfill(
          json(
            {
              error: 'That character cannot be saved as it is.',
              issues: [{ path: 'name', message: 'A character needs a name.' }],
            },
            400,
          ),
        );
      n += 1;
      const character: Character = {
        id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
        storyId: story.id,
        name,
        role: String(body?.role ?? 'supporting'),
        traits: '',
        backstory: '',
        arc: '',
        notes: '',
        createdAt: stamp(),
        updatedAt: stamp(),
      };
      characters.push(character);
      return route.fulfill(json({ character }, 201));
    }

    const one = /^\/api\/characters\/([^/]+)$/.exec(url.pathname);
    if (one) {
      const character = characters.find((c) => c.id === one[1]);
      if (!character) return route.fulfill(json({ error: 'No such character.' }, 404));
      if (method === 'GET') return route.fulfill(json({ character }));
      if (method === 'PATCH') {
        Object.assign(character, body ?? {}, { updatedAt: stamp() });
        return route.fulfill(json({ character }));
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

  return { count: () => characters.length };
}

test.describe('characters', () => {
  test('from the workshop, the way in is a story; its cast is added to, opened, edited and deleted', async ({
    page,
    baseURL,
  }) => {
    test.slow(); // a long journey on a phone, in a suite that has grown; the default budget is tight under load
    const w = watch(page);
    const store = await fakeApi(page, [STORY]);

    // The Characters tool lists the stories as doors.
    await page.goto('/characters');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Whose Story?');
    const door = page.getByRole('link', { name: /the mossy glade/i });
    await expect(door).toBeVisible();
    await door.click();
    await expect(page).toHaveURL(new RegExp(`/stories/${STORY.id}$`));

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
    await page.getByLabel('Traits').fill('Quick, kind, afraid of heights.');
    await page.getByLabel('Arc').fill('From fear to flight.');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status')).toHaveText('Saved.');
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

  test('a refusal is shown in the API’s words, and a hostile name stays text', async ({ page, baseURL }) => {
    const w = watch(page);
    await fakeApi(
      page,
      [STORY],
      [
        {
          id: '00000000-0000-4000-8000-000000000099',
          storyId: STORY.id,
          name: '<img src=x onerror=alert(1)>',
          role: 'minor',
          traits: '',
          backstory: '',
          arc: '',
          notes: '',
          createdAt: '2026-10-01T10:00:00.000Z',
          updatedAt: '2026-10-01T10:00:00.000Z',
        },
      ],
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

  test('the way in, a story with its cast, and a profile have no accessibility violations, colour contrast included', async ({
    page,
  }) => {
    test.slow(); // three pages through axe on a phone
    await fakeApi(
      page,
      [STORY],
      [
        {
          id: '00000000-0000-4000-8000-000000000050',
          storyId: STORY.id,
          name: 'Wren',
          role: 'protagonist',
          traits: 'Quick.',
          backstory: 'Born in the mist.',
          arc: 'From fear to flight.',
          notes: 'Dry voice.',
          createdAt: '2026-10-01T10:00:00.000Z',
          updatedAt: '2026-10-02T10:00:00.000Z',
        },
      ],
    );
    // Each page, and the thing that shows its data has arrived.
    const pages: Array<[string, () => import('@playwright/test').Locator]> = [
      ['/characters', () => page.getByRole('link', { name: /the mossy glade/i })],
      [
        `/stories/${STORY.id}`,
        () => page.getByRole('region', { name: 'The Cast' }).getByRole('link', { name: /wren/i }),
      ],
      [
        `/stories/${STORY.id}/characters/00000000-0000-4000-8000-000000000050`,
        () => page.getByLabel('Traits'),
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
