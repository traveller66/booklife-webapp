import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  altOf,
  deletePicture,
  diffPicture,
  draftOfPicture,
  fileProblem,
  fitInside,
  formatBytes,
  getPicture,
  isArtKind,
  listPictures,
  MAX_UPLOAD_BYTES,
  pictureSrc,
  reorderPages,
  stripOrder,
  titleFromFileName,
  updatePicture,
  uploadPicture,
  type Picture,
} from './art';

const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const STORY = '8b5e4d2f-3a4c-4d6e-9f0a-1b2c3d4e5f6a';
const CHARACTER = '9c6f5e3a-4b5d-4e7f-8a1b-2c3d4e5f6a7b';

function picture(overrides: Partial<Picture> = {}): Picture {
  return {
    id: ID,
    storyId: null,
    storyTitle: null,
    characterId: null,
    characterName: null,
    kind: 'other',
    title: 'Lighthouse',
    altText: '',
    mimeType: 'image/webp',
    width: 800,
    height: 600,
    byteSize: 1000,
    pagePosition: null,
    createdAt: '2026-10-05T09:00:00.000Z',
    updatedAt: '2026-10-05T09:00:00.000Z',
    ...overrides,
  };
}

describe('the Art Grab API', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const answer = (body: unknown, status = 200) =>
    new Response(status === 204 ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists with the filters given, and none when there are none', async () => {
    fetchMock.mockImplementation(async () => answer({ pictures: [], more: false }));
    await listPictures();
    await listPictures({ storyId: STORY, characterId: CHARACTER, kind: 'page' });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/art',
      `/api/art?storyId=${STORY}&characterId=${CHARACTER}&kind=page`,
    ]);
  });

  it('reads, changes and deletes one picture at its own address, escaped', async () => {
    fetchMock.mockImplementation(async () => answer({ picture: picture() }));
    expect((await getPicture(ID)).id).toBe(ID);
    await updatePicture(ID, { title: 'T' });
    fetchMock.mockImplementation(async () => answer(null, 204));
    await deletePicture('a/b?c');
    const calls = fetchMock.mock.calls.map(([url, init]) => [url, init?.method, init?.body]);
    expect(calls).toEqual([
      [`/api/art/${ID}`, 'GET', undefined],
      [`/api/art/${ID}`, 'PATCH', '{"title":"T"}'],
      ['/api/art/a%2Fb%3Fc', 'DELETE', undefined],
    ]);
  });

  it('uploads a form: the file with its name, and only the fields that say something', async () => {
    fetchMock.mockImplementation(async () => answer({ picture: picture() }, 201));
    const file = new File([new Uint8Array([1, 2, 3])], 'cover.png', { type: 'image/png' });
    await uploadPicture({
      file,
      title: '  ',
      altText: 'A lamp.',
      kind: 'cover',
      storyId: STORY,
      characterId: CHARACTER,
    });
    await uploadPicture({ file, characterId: CHARACTER });
    await uploadPicture({ file, title: 'The Cover' });
    const [first, second, third] = fetchMock.mock.calls.map(([, init]) => init?.body as FormData);
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/art');
    expect(fetchMock.mock.calls[0]![1]?.method).toBe('POST');
    expect((first!.get('file') as File).name).toBe('cover.png');
    expect([...first!.keys()]).toEqual(['file', 'altText', 'kind', 'storyId', 'characterId']);
    // A character without a story is not sent: it could only be refused.
    expect([...second!.keys()]).toEqual(['file']);
    expect(third!.get('title')).toBe('The Cover');
  });

  it('puts the pages in order and answers them', async () => {
    fetchMock.mockImplementation(async () => answer({ pages: [picture({ kind: 'page' })] }));
    expect(await reorderPages(STORY, [ID])).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect([url, init?.method, init?.body]).toEqual([
      `/api/stories/${STORY}/pages/order`,
      'PUT',
      JSON.stringify({ order: [ID] }),
    ]);
  });
});

describe('pictureSrc', () => {
  it('names the picture or its thumbnail on the site’s own API', () => {
    expect(pictureSrc(ID)).toBe(`/api/art/${ID}/image`);
    expect(pictureSrc(ID, 'thumbnail')).toBe(`/api/art/${ID}/thumbnail`);
    expect(pictureSrc('../x')).toBe('/api/art/..%2Fx/image');
  });
});

describe('fileProblem', () => {
  it('lets a PNG, JPEG, WebP or GIF through, up to the limit', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
      expect(fileProblem({ type, size: 10 })).toBeNull();
    expect(fileProblem({ type: 'image/png', size: MAX_UPLOAD_BYTES })).toBeNull();
  });

  it('says why anything else will not do', () => {
    for (const type of ['image/svg+xml', 'image/tiff', 'text/html', 'application/pdf', ''])
      expect(fileProblem({ type, size: 10 })).toMatch(/PNG, JPEG, WebP or GIF/);
    expect(fileProblem({ type: 'image/png', size: 0 })).toBe('That file is empty.');
    expect(fileProblem({ type: 'image/png', size: MAX_UPLOAD_BYTES + 1 })).toMatch(/at most 10 MB/);
  });
});

describe('formatBytes', () => {
  it('says a size in bytes, KB or MB, without a needless .0', () => {
    expect(formatBytes(900)).toBe('900 bytes');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3 MB');
  });
});

describe('titleFromFileName', () => {
  it('makes a title as the server does', () => {
    expect(titleFromFileName('my_cover-idea.png')).toBe('my cover idea');
    expect(titleFromFileName('C:\\pictures\\Lighthouse at dusk.jpg')).toBe('Lighthouse at dusk');
    expect(titleFromFileName('.png')).toBe('Untitled picture');
    expect(titleFromFileName(`${'a'.repeat(300)}.gif`)).toHaveLength(200);
  });
});

describe('fitInside', () => {
  it('shrinks to fit the side, keeping the shape, and never enlarges', () => {
    expect(fitInside(2000, 1000)).toEqual({ width: 400, height: 200 });
    expect(fitInside(600, 1800)).toEqual({ width: 133, height: 400 });
    expect(fitInside(120, 80)).toEqual({ width: 120, height: 80 });
    expect(fitInside(1000, 1000, 96)).toEqual({ width: 96, height: 96 });
    expect(fitInside(0, 0)).toEqual({ width: 1, height: 1 });
  });
});

describe('altOf and isArtKind', () => {
  it('describes a picture by its description, or else its title', () => {
    expect(altOf({ altText: ' A lamp. ', title: 'T' })).toBe('A lamp.');
    expect(altOf({ altText: '  ', title: 'Lighthouse' })).toBe('Lighthouse');
  });

  it('knows the five kinds and nothing else', () => {
    expect(['cover', 'character', 'page', 'map', 'other'].every(isArtKind)).toBe(true);
    for (const value of ['Cover', 'svg', '', '__proto__']) expect(isArtKind(value)).toBe(false);
  });
});

describe('stripOrder', () => {
  it('puts covers first, then characters, the book’s pages in order, maps and the rest, newest first within each', () => {
    const old = '2026-10-01T00:00:00.000Z';
    const ordered = stripOrder([
      picture({ id: 'other', kind: 'other' }),
      picture({ id: 'page2', kind: 'page', pagePosition: 2 }),
      picture({ id: 'map', kind: 'map' }),
      picture({ id: 'old cover', kind: 'cover', createdAt: old }),
      picture({ id: 'page1', kind: 'page', pagePosition: 1 }),
      picture({ id: 'new cover', kind: 'cover' }),
      picture({ id: 'mira', kind: 'character' }),
    ]);
    expect(ordered.map((p) => p.id)).toEqual([
      'new cover',
      'old cover',
      'mira',
      'page1',
      'page2',
      'map',
      'other',
    ]);
  });
});

describe('draftOfPicture and diffPicture', () => {
  const loaded = picture({
    title: 'Mira',
    altText: 'A girl.',
    kind: 'character',
    storyId: STORY,
    storyTitle: 'The Lighthouse',
    characterId: CHARACTER,
    characterName: 'Mira',
  });

  it('holds the editable fields, with empty text for no story or character', () => {
    expect(draftOfPicture(loaded)).toEqual({
      title: 'Mira',
      altText: 'A girl.',
      kind: 'character',
      storyId: STORY,
      characterId: CHARACTER,
    });
    expect(draftOfPicture(picture())).toMatchObject({ storyId: '', characterId: '' });
  });

  it('sends only what changed, trimmed', () => {
    const draft = draftOfPicture(loaded);
    expect(diffPicture(loaded, draft)).toEqual({});
    expect(diffPicture(loaded, { ...draft, title: ' Mira at the Lamp ', kind: 'cover' })).toEqual({
      title: 'Mira at the Lamp',
      kind: 'cover',
    });
    expect(diffPicture(loaded, { ...draft, altText: 'A girl. ' })).toEqual({});
  });

  it('lets the character go with the story, and sends a new one', () => {
    const draft = draftOfPicture(loaded);
    expect(diffPicture(loaded, { ...draft, storyId: '' })).toEqual({ storyId: null, characterId: null });
    expect(diffPicture(loaded, { ...draft, characterId: '' })).toEqual({ characterId: null });
    expect(
      diffPicture(picture({ storyId: STORY }), {
        ...draftOfPicture(picture({ storyId: STORY })),
        characterId: CHARACTER,
      }),
    ).toEqual({
      characterId: CHARACTER,
    });
  });
});
