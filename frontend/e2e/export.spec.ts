import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { answerAccount, expectClean, expectNoHorizontalScroll, watch } from './helpers';

/**
 * Export in a real browser, on a phone and on a desktop: the page offers
 * what there is, the browser really saves the zip the page made, and the
 * zip opens as the folder promised. The API is answered from inside the
 * browser (page.route) with the shapes the real routes return.
 */

const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const CHAPTER = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const SCENE = '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d';
const MARA = '2e3d4c5b-6a7f-4e8d-9c0b-1a2f3e4d5c6b';
const WHEN = '2026-10-01T10:00:00.000Z';

const story = {
  id: STORY,
  worldId: null,
  title: 'the lane in the mist',
  kind: 'novel',
  status: 'drafting',
  synopsis: 'A lane.',
  targetWords: null,
  chapterCount: 1,
  wordCount: 4,
  archivedAt: null,
  createdAt: WHEN,
  updatedAt: WHEN,
};
const mara = {
  id: MARA,
  storyId: STORY,
  storyTitle: story.title,
  name: 'Mara Vale',
  role: 'protagonist',
  traits: '',
  backstory: '',
  arc: '',
  notes: '',
  tagline: 'Never looks back.',
  appearance: 'Tall.',
  voice: '',
  wants: '',
  fears: '',
  wound: '',
  secret: '',
  createdAt: WHEN,
  updatedAt: WHEN,
};
const chapter = {
  id: CHAPTER,
  storyId: STORY,
  position: 1,
  title: 'The Turning',
  summary: '',
  createdAt: WHEN,
  updatedAt: WHEN,
};
const scene = {
  id: SCENE,
  storyId: STORY,
  chapterId: CHAPTER,
  position: 1,
  title: '',
  summary: '',
  goal: '',
  location: '',
  povCharacterId: MARA,
  tension: null,
  status: null,
  body: 'The mist came down.',
  wordCount: 4,
  createdAt: WHEN,
  updatedAt: WHEN,
};

async function fakeApi(page: Page) {
  await answerAccount(page);
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  await page.route(/\/api\/stories(\?archived=true)?$/, (route) =>
    route.fulfill(json({ stories: route.request().url().includes('archived') ? [] : [story] })),
  );
  await page.route(/\/api\/characters$/, (route) =>
    route.fulfill(json({ characters: [{ ...mara, storyArchived: false }] })),
  );
  await page.route(/\/api\/export\?.*$/, (route) => {
    const url = new URL(route.request().url());
    const target = url.searchParams.get('target');
    const nothing = {
      target,
      stories: [],
      characters: [],
      relationships: [],
      pictures: [],
      worlds: [],
      notes: [],
      goals: null,
    };
    if (target === 'story' && url.searchParams.get('id') === STORY)
      return route.fulfill(
        json({
          bundle: {
            ...nothing,
            stories: [
              {
                story,
                chapters: [{ ...chapter, scenes: [scene] }],
                characters: [mara],
                relationships: [],
                beats: [],
                notes: [],
                pictures: [],
              },
            ],
          },
        }),
      );
    if (target === 'character' && url.searchParams.get('id') === MARA)
      return route.fulfill(json({ bundle: { ...nothing, characters: [mara] } }));
    return route.fulfill(json({ error: 'No such story.' }, 404));
  });
}

test.describe('export', () => {
  test('a story becomes a zip the browser saves, which opens as the folder promised', async ({
    page,
    baseURL,
  }) => {
    const w = watch(page);
    await fakeApi(page);
    await page.goto(`/export?story=${STORY}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your Work as Files');
    await expect(page.getByRole('radio', { name: 'One story' })).toBeChecked();
    await expect(page.getByRole('combobox', { name: 'Which story' })).toHaveValue(STORY);

    const saving = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Make the file' }).click();
    const download = await saving;
    expect(download.suggestedFilename()).toBe('The Lane in the Mist.zip');
    await expect(page.getByRole('status')).toHaveText(
      '“The Lane in the Mist.zip” is ready in your downloads.',
    );

    const files = unzipSync(readFileSync((await download.path())!));
    expect(Object.keys(files)).toEqual([
      'The Lane in the Mist/About This Export.txt',
      'The Lane in the Mist/Story.txt',
      'The Lane in the Mist/The Lane in the Mist.txt',
      'The Lane in the Mist/Manuscript/01 The Turning/01 Scene 1.txt',
      'The Lane in the Mist/Characters/Mara Vale.txt',
      'The Lane in the Mist/booklife.json',
    ]);
    expect(strFromU8(files['The Lane in the Mist/Manuscript/01 The Turning/01 Scene 1.txt']!)).toContain(
      'Point of view: Mara Vale\n',
    );
    expect(
      new TextDecoder('utf-8', { ignoreBOM: true }).decode(
        files['The Lane in the Mist/The Lane in the Mist.txt']!,
      ),
    ).toBe('﻿The Lane in the Mist\n\n\nThe Turning\n\nThe mist came down.\n');
    const data = JSON.parse(strFromU8(files['The Lane in the Mist/booklife.json']!)) as { target: string };
    expect(data.target).toBe('story');

    const a11y = await new AxeBuilder({ page }).analyze();
    expect(a11y.violations).toEqual([]);
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });

  test('one character becomes one text file', async ({ page, baseURL }) => {
    const w = watch(page);
    await fakeApi(page);
    await page.goto(`/export?character=${MARA}`);
    await expect(page.getByRole('radio', { name: 'One character' })).toBeChecked();
    await page.getByRole('radio', { name: 'Markdown (.md)' }).check();
    const saving = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Make the file' }).click();
    const download = await saving;
    expect(download.suggestedFilename()).toBe('Mara Vale.md');
    const text = readFileSync((await download.path())!, 'utf8');
    expect(text).toContain(
      '# Mara Vale\n\n**Role:** Protagonist\\\n**Story:** The Lane in the Mist\\\n**In a line:** Never looks back.',
    );
    expect(text).toContain('\n\n## Appearance\n\nTall.\n');
    expectClean(w, baseURL!);
  });
});
