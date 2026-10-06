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
 * The relationship map in a real browser, on a phone and on a desktop,
 * against an in-browser fake of the API (page.route) as the other journeys
 * do: a story with three characters, a tie made from a profile, the map
 * drawn on the story page, the kind changed, the tie removed.
 */

const STORY = {
  id: '00000000-0000-4000-8000-000000000001',
  worldId: null,
  title: 'The Mossy Glade',
  kind: 'childrens_book',
  status: 'drafting',
  synopsis: '',
  targetWords: null,
  chapterCount: 0,
  wordCount: 0,
  archivedAt: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-02T10:00:00.000Z',
};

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

interface Relationship {
  id: string;
  storyId: string;
  characterA: { id: string; name: string };
  characterB: { id: string; name: string };
  kind: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

const character = (n: number, name: string, role = 'supporting'): Character => ({
  id: `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
  storyId: STORY.id,
  name,
  role,
  traits: '',
  backstory: '',
  arc: '',
  notes: '',
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
});
const WREN = character(11, 'Wren', 'protagonist');
const ASH = character(12, 'Ash');
const MOSS = character(13, 'Moss');

async function fakeApi(page: Page) {
  await answerAccount(page);
  await answerWorlds(page);
  await answerArt(page);
  const characters = [WREN, ASH, MOSS];
  let relationships: Relationship[] = [];
  let n = 100;
  const stamp = () => new Date().toISOString();
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

  await page.route(/\/api\/(stories|characters|relationships)(\/.*)?(\?.*)?$/, async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    const body = route.request().postDataJSON() as Record<string, string> | null;
    const path = url.pathname;

    if (path === `/api/stories/${STORY.id}`) return route.fulfill(json({ story: STORY }));
    if (path === '/api/stories') return route.fulfill(json({ stories: [STORY] }));
    if (path === `/api/stories/${STORY.id}/characters`) return route.fulfill(json({ characters }));
    const one = /^\/api\/characters\/([^/]+)$/.exec(path);
    if (one) {
      const found = characters.find((c) => c.id === one[1]);
      return route.fulfill(found ? json({ character: found }) : json({ error: 'No such character.' }, 404));
    }
    if (path === `/api/stories/${STORY.id}/relationships`) {
      if (method === 'GET') return route.fulfill(json({ relationships }));
      const a = characters.find((c) => c.id === body?.characterA)!;
      const b = characters.find((c) => c.id === body?.characterB)!;
      const [first, second] = a.id < b.id ? [a, b] : [b, a];
      n += 1;
      const made: Relationship = {
        id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
        storyId: STORY.id,
        characterA: { id: first.id, name: first.name },
        characterB: { id: second.id, name: second.name },
        kind: body?.kind ?? 'other',
        note: body?.note ?? '',
        createdAt: stamp(),
        updatedAt: stamp(),
      };
      relationships.push(made);
      return route.fulfill(json({ relationship: made }, 201));
    }
    const tie = /^\/api\/relationships\/([^/]+)$/.exec(path);
    if (tie) {
      const found = relationships.find((r) => r.id === tie[1]);
      if (!found) return route.fulfill(json({ error: 'No such relationship.' }, 404));
      if (method === 'PATCH') {
        Object.assign(found, body ?? {}, { updatedAt: stamp() });
        return route.fulfill(json({ relationship: found }));
      }
      if (method === 'DELETE') {
        relationships = relationships.filter((r) => r.id !== found.id);
        return route.fulfill({ status: 204 });
      }
      return route.fulfill(json({ relationship: found }));
    }
    return route.fulfill(json({ error: 'No such route.' }, 404));
  });

  // The editor (14b) also asks for the manuscript; here it is empty. Registered last, so it wins over the catch-all above.
  await page.route(/\/api\/stories\/[^/?]+\/manuscript$/, (route) => route.fulfill(json({ chapters: [] })));

  return { count: () => relationships.length };
}

test.describe('the relationship map', () => {
  test('a tie is made from a profile, drawn on the story page, changed, and removed', async ({
    page,
    baseURL,
  }) => {
    const w = watch(page);
    const store = await fakeApi(page);

    // The story page: a cast of three, no ties yet.
    await page.goto(`/stories/${STORY.id}`);
    const map = page.getByRole('region', { name: 'The Relationship Map' });
    await expect(map.getByText('No ties yet', { exact: false })).toBeVisible();

    // Wren's profile: tie Wren to Ash as rivals.
    await page.getByRole('region', { name: 'The Cast' }).getByRole('link', { name: /wren/i }).click();
    const ties = page.getByRole('region', { name: 'Relationships' });
    await expect(ties.getByText('No ties yet')).toBeVisible();
    await ties.getByLabel('With').selectOption({ label: 'Ash' });
    await ties.locator('#tie-kind').selectOption('rival');
    await ties.locator('#tie-note').fill('Since the orchard.');
    await ties.getByRole('button', { name: 'Add the tie' }).click();
    const row = ties.getByRole('form', { name: 'Tie with Ash' });
    await expect(row).toBeVisible();
    await expect(row.getByLabel('Kind')).toHaveValue('rival');
    expect(store.count()).toBe(1);

    // Seen from Ash's side too.
    await row.getByRole('link', { name: 'Ash' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ash');
    const fromAsh = page
      .getByRole('region', { name: 'Relationships' })
      .getByRole('form', { name: 'Tie with Wren' });
    await expect(fromAsh).toBeVisible();
    await expect(fromAsh.getByLabel('Note')).toHaveValue('Since the orchard.');

    // Change the kind in place.
    await fromAsh.getByLabel('Kind').selectOption('friend');
    await fromAsh.getByRole('button', { name: 'Save' }).click();
    await expect(fromAsh.getByRole('button', { name: 'Save' })).toBeDisabled();

    // The map on the story page draws the tie and lists it in words.
    await page.getByRole('link', { name: 'The Story' }).first().click();
    await expect(map.locator('svg circle')).toHaveCount(3);
    await expect(map.locator('svg line')).toHaveCount(1);
    const inWords = map.getByRole('list', { name: 'Every tie, in words' }).getByRole('listitem');
    await expect(inWords).toContainText('Ash');
    await expect(inWords).toContainText('Friend');
    await expect(inWords).toContainText('Wren');
    await expect(inWords).toContainText('Since the orchard.');
    await expectNoHorizontalScroll(page);

    // Remove it from Wren's profile; the map is empty again.
    await inWords.getByRole('link', { name: 'Wren' }).click();
    await page.getByRole('form', { name: 'Tie with Ash' }).getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('region', { name: 'Relationships' }).getByText('No ties yet')).toBeVisible();
    expect(store.count()).toBe(0);
    await page.getByRole('link', { name: 'The Story' }).first().click();
    await expect(map.getByText('No ties yet', { exact: false })).toBeVisible();

    expectClean(w, baseURL!);
  });

  test('a story page with a drawn map, and a profile with ties, have no accessibility violations', async ({
    page,
  }) => {
    test.slow(); // two pages through axe, on a phone too; over 30 s once under a full run
    const store = await fakeApi(page);
    expect(store.count()).toBe(0);
    await page.goto(`/stories/${STORY.id}/characters/${WREN.id}`);
    const ties = page.getByRole('region', { name: 'Relationships' });
    await ties.getByLabel('With').selectOption({ label: 'Moss' });
    await ties.locator('#tie-kind').selectOption('mentor');
    await ties.getByRole('button', { name: 'Add the tie' }).click();
    await expect(ties.getByRole('form', { name: 'Tie with Moss' })).toBeVisible();
    // Each page, and the thing that shows the tie has arrived (not the word in a hidden <option>).
    const pages: Array<[string, () => import('@playwright/test').Locator]> = [
      [`/stories/${STORY.id}/characters/${WREN.id}`, () => page.getByRole('form', { name: 'Tie with Moss' })],
      [
        `/stories/${STORY.id}`,
        () => page.getByRole('region', { name: 'The Relationship Map' }).locator('svg line'),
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
