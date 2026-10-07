import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Request } from '@playwright/test';
import { answerAccount, expectClean, expectNoHorizontalScroll, watch } from './helpers';

/**
 * Art Grab in a real browser, on a phone and on a desktop. The site under
 * test is the static production build with no backend behind it, so the art
 * routes are answered from a small store inside the browser (page.route),
 * with the real routes' shapes. The file is never re-encoded here: the
 * thumbnail and the picture are the bytes sent, so the browser really draws
 * them. sharp's work is covered by the backend's tests.
 */

/** A 4 × 3 PNG, orange, for the browser to draw. Whole: the one before had a broken IDAT chunk,
 * which Chromium drew without a word and Firefox called corrupt (2026-10-07). */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGP42iUPRww4OQCEqhNpX87i2AAAAABJRU5ErkJggg==',
  'base64',
);

interface Picture {
  id: string;
  storyId: string | null;
  storyTitle: string | null;
  characterId: string | null;
  characterName: string | null;
  kind: string;
  title: string;
  altText: string;
  mimeType: string;
  width: number;
  height: number;
  byteSize: number;
  pagePosition: number | null;
  createdAt: string;
  updatedAt: string;
}

const STORY = { id: '00000000-0000-4000-8000-0000000000a1', title: 'The Lighthouse' };

/** The parts of a multipart form: text fields, and the file's name. */
function formOf(request: Request): { fields: Record<string, string>; fileName: string | null } {
  const type = request.headers()['content-type'] ?? '';
  const boundary = /boundary=(.+)$/.exec(type)?.[1];
  const body = request.postDataBuffer()?.toString('latin1') ?? '';
  const fields: Record<string, string> = {};
  let fileName: string | null = null;
  for (const part of boundary ? body.split(`--${boundary}`) : []) {
    const name = /name="([^"]+)"/.exec(part)?.[1];
    if (!name) continue;
    const file = /filename="([^"]*)"/.exec(part)?.[1];
    if (file !== undefined) fileName = file;
    else fields[name] = part.split('\r\n\r\n')[1]?.replace(/\r\n$/, '') ?? '';
  }
  return { fields, fileName };
}

async function fakeArt(page: Page, pictures: Picture[] = []) {
  await answerAccount(page);
  let n = 100;
  const sent: Array<{ method: string; url: string; body: unknown }> = [];
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  await page.route(/\/api\/stories(\?.*)?$/, (route) =>
    route.fulfill(
      json({
        stories: [
          {
            ...STORY,
            worldId: null,
            kind: 'childrens_book',
            status: 'drafting',
            synopsis: '',
            targetWords: null,
            chapterCount: 0,
            wordCount: 0,
            archivedAt: null,
            createdAt: '2026-10-01T00:00:00.000Z',
            updatedAt: '2026-10-01T00:00:00.000Z',
          },
        ],
      }),
    ),
  );
  await page.route(/\/api\/stories\/[^/]+\/characters$/, (route) => route.fulfill(json({ characters: [] })));
  await page.route(/\/api\/stories\/[^/]+\/pages\/order$/, async (route) => {
    const { order } = route.request().postDataJSON() as { order: string[] };
    sent.push({ method: 'PUT', url: new URL(route.request().url()).pathname, body: { order } });
    for (const p of pictures) if (order.includes(p.id)) p.pagePosition = order.indexOf(p.id) + 1;
    return route.fulfill(json({ pages: order.map((id) => pictures.find((p) => p.id === id)) }));
  });
  await page.route(/\/api\/art(\/[^?]*)?(\?.*)?$/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (url.pathname === '/api/art') {
      if (method === 'POST') {
        const { fields, fileName } = formOf(request);
        sent.push({ method, url: url.pathname, body: { ...fields, file: fileName } });
        const stamp = new Date().toISOString();
        const kind = fields.kind ?? 'other';
        const storyId = fields.storyId ?? null;
        const picture: Picture = {
          id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
          storyId,
          storyTitle: storyId ? STORY.title : null,
          characterId: null,
          characterName: null,
          kind,
          title: fields.title ?? (fileName ?? 'Untitled').replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' '),
          altText: fields.altText ?? '',
          mimeType: 'image/png',
          width: 4,
          height: 3,
          byteSize: PNG.length,
          pagePosition:
            kind === 'page' && storyId
              ? pictures.filter((p) => p.kind === 'page' && p.storyId === storyId).length + 1
              : null,
          createdAt: stamp,
          updatedAt: stamp,
        };
        pictures.unshift(picture);
        return route.fulfill(json({ picture: { ...picture, worldEntries: [] } }, 201));
      }
      const storyId = url.searchParams.get('storyId');
      const kind = url.searchParams.get('kind');
      const found = pictures
        .filter((p) => (!storyId || p.storyId === storyId) && (!kind || p.kind === kind))
        .sort((a, b) => (storyId ? (a.pagePosition ?? 1e9) - (b.pagePosition ?? 1e9) : 0));
      return route.fulfill(json({ pictures: found, more: false }));
    }
    const [, , , id, which] = url.pathname.split('/');
    const picture = pictures.find((p) => p.id === id);
    if (!picture) return route.fulfill(json({ error: 'No such picture.' }, 404));
    if (which === 'image' || which === 'thumbnail')
      return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (method === 'PATCH') {
      const patch = request.postDataJSON() as Partial<Picture>;
      sent.push({ method, url: url.pathname, body: patch });
      Object.assign(picture, patch, { updatedAt: new Date().toISOString() });
      return route.fulfill(json({ picture: { ...picture, worldEntries: [] } }));
    }
    if (method === 'DELETE') {
      sent.push({ method, url: url.pathname, body: null });
      pictures.splice(pictures.indexOf(picture), 1);
      return route.fulfill({ status: 204 });
    }
    return route.fulfill(json({ picture: { ...picture, worldEntries: [] } }));
  });
  return { pictures: () => pictures, sent: () => sent };
}

/** True once the browser has decoded the image and drawn it at some size. */
const drawn = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);

test.describe('Art Grab', () => {
  test('a picture is chosen, shown before it is sent, added, opened, renamed and deleted', async ({
    page,
    baseURL,
  }) => {
    test.slow(); // two pages, an upload, and axe with real colour contrast, on a phone too
    const w = watch(page);
    const api = await fakeArt(page);
    await page.goto('/art');
    await expect(page.getByRole('heading', { level: 1, name: 'Your Pictures' })).toBeVisible();
    await expect(page.getByText('No pictures yet.', { exact: false })).toBeVisible();

    const form = page.getByRole('form', { name: 'Add a Picture' });
    await form.getByRole('button', { name: 'Add to Art Grab' }).click();
    await expect(form.getByRole('alert')).toHaveText('Choose a picture first.');
    await form
      .getByLabel('The picture')
      .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
    await expect(form.getByRole('alert')).toContainText('PNG, JPEG, WebP or GIF');

    await form
      .getByLabel('The picture')
      .setInputFiles({ name: 'lighthouse_at-dusk.png', mimeType: 'image/png', buffer: PNG });
    const preview = form.getByRole('img', { name: 'The picture you chose' });
    await expect(preview).toBeVisible();
    await expect.poll(() => drawn(page, 'form img')).toBe(true);
    await form.getByLabel('Description').fill('A lighthouse at dusk, its lamp just lit.');
    await form.getByLabel('Kind').selectOption('cover');
    await form.getByRole('button', { name: 'Add to Art Grab' }).click();
    await expect(form.getByRole('status')).toHaveText('Added to Art Grab.');
    await expect(preview).toBeHidden();
    expect(api.sent()).toEqual([
      {
        method: 'POST',
        url: '/api/art',
        body: {
          altText: 'A lighthouse at dusk, its lamp just lit.',
          kind: 'cover',
          file: 'lighthouse_at-dusk.png',
        },
      },
    ]);

    const gallery = page.getByRole('region', { name: 'Your Pictures' });
    const card = gallery.getByRole('link', { name: /Lighthouse at Dusk/ });
    await expect(card).toBeVisible();
    await expect.poll(() => drawn(page, 'main ul img')).toBe(true);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    await expectNoHorizontalScroll(page);

    // Its own page: shown whole, renamed, then deleted.
    await card.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Lighthouse at Dusk' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'A lighthouse at dusk, its lamp just lit.' })).toBeVisible();
    await expect.poll(() => drawn(page, 'figure img')).toBe(true);
    const editor = page.getByRole('form', { name: 'Edit the picture' });
    await editor.getByLabel('Title').fill('the lamp is lit');
    await editor.getByRole('button', { name: 'Save changes' }).click();
    await expect(editor.getByRole('status')).toHaveText('Saved.');
    await expect(page.getByRole('heading', { level: 1, name: 'The Lamp Is Lit' })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await editor.getByRole('button', { name: 'Delete this picture' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete it' }).click();
    await expect(page).toHaveURL(/\/art$/);
    await expect(page.getByText('No pictures yet.', { exact: false })).toBeVisible();
    expect(api.pictures()).toEqual([]);
    expectClean(w, baseURL!);
  });

  test('a story’s picture book is shown in order, and a page moved', async ({ page, baseURL }) => {
    const w = watch(page);
    const page_ = (n: number, title: string): Picture => ({
      id: `00000000-0000-4000-8000-0000000000b${n}`,
      storyId: STORY.id,
      storyTitle: STORY.title,
      characterId: null,
      characterName: null,
      kind: 'page',
      title,
      altText: '',
      mimeType: 'image/png',
      width: 4,
      height: 3,
      byteSize: PNG.length,
      pagePosition: n,
      createdAt: '2026-10-05T00:00:00.000Z',
      updatedAt: '2026-10-05T00:00:00.000Z',
    });
    const api = await fakeArt(page, [page_(1, 'The Shore'), page_(2, 'The Climb'), page_(3, 'The Lamp')]);
    await page.goto(`/art?story=${STORY.id}`);
    const book = page.getByRole('region', { name: 'The Picture Book' });
    await expect(book.getByRole('link')).toHaveText(['The Shore', 'The Climb', 'The Lamp']);
    await book.getByRole('button', { name: 'Move down: The Shore' }).click();
    await expect(book.getByRole('link')).toHaveText(['The Climb', 'The Shore', 'The Lamp']);
    expect(api.sent()).toEqual([
      {
        method: 'PUT',
        url: `/api/stories/${STORY.id}/pages/order`,
        body: {
          order: [
            '00000000-0000-4000-8000-0000000000b2',
            '00000000-0000-4000-8000-0000000000b1',
            '00000000-0000-4000-8000-0000000000b3',
          ],
        },
      },
    ]);
    // The story is the one a new picture is kept with.
    await expect(page.getByRole('form', { name: 'Add a Picture' }).getByLabel('Story')).toHaveValue(STORY.id);
    await expectNoHorizontalScroll(page);
    expectClean(w, baseURL!);
  });
});
