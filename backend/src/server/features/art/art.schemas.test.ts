import { describe, expect, it } from 'vitest';
import {
  ALT_TEXT_MAX,
  ART_KINDS,
  ART_TITLE_MAX,
  ArtIdSchema,
  ListArtQuerySchema,
  ORDER_MAX,
  PageOrderSchema,
  titleFromFileName,
  UpdateArtSchema,
  UploadFieldsSchema,
} from './art.schemas';

const UUID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const OTHER = '8b5e4d2f-3a4c-4d6e-9f0a-1b2c3d4e5f6a';
const HOSTILE = [
  "'; DROP TABLE art_assets; --",
  '<script>alert(1)</script>',
  '../../etc/passwd',
  '$1 $2',
  'ünïcödé 🦋',
];

describe('ArtIdSchema', () => {
  it('takes a UUID and nothing else', () => {
    expect(ArtIdSchema.safeParse(UUID).success).toBe(true);
    for (const bad of ['', 'cover', 7, null, `${UUID}x`, ...HOSTILE]) {
      expect(ArtIdSchema.safeParse(bad).success, String(bad)).toBe(false);
    }
  });
});

describe('UploadFieldsSchema', () => {
  it('needs nothing: a picture of another kind, kept on its own', () => {
    expect(UploadFieldsSchema.parse({})).toEqual({
      altText: '',
      kind: 'other',
      storyId: null,
      characterId: null,
    });
  });

  it('reads a form’s empty fields as none, and trims the text', () => {
    expect(
      UploadFieldsSchema.parse({
        title: '  The Cover ',
        altText: ' A lighthouse at dusk. ',
        kind: 'cover',
        storyId: '',
        characterId: '',
      }),
    ).toEqual({
      title: 'The Cover',
      altText: 'A lighthouse at dusk.',
      kind: 'cover',
      storyId: null,
      characterId: null,
    });
  });

  it('takes every kind on the list and nothing off it', () => {
    for (const kind of ART_KINDS) expect(UploadFieldsSchema.safeParse({ kind }).success).toBe(true);
    for (const kind of ['Cover', 'portrait', '', 'svg', 7]) {
      expect(UploadFieldsSchema.safeParse({ kind }).success, String(kind)).toBe(false);
    }
  });

  it('holds the title and the description to their limits, and a title to something', () => {
    expect(UploadFieldsSchema.safeParse({ title: 'x'.repeat(ART_TITLE_MAX) }).success).toBe(true);
    expect(UploadFieldsSchema.safeParse({ title: 'x'.repeat(ART_TITLE_MAX + 1) }).success).toBe(false);
    expect(UploadFieldsSchema.safeParse({ title: '   ' }).success).toBe(false);
    expect(UploadFieldsSchema.safeParse({ altText: 'x'.repeat(ALT_TEXT_MAX) }).success).toBe(true);
    expect(UploadFieldsSchema.safeParse({ altText: 'x'.repeat(ALT_TEXT_MAX + 1) }).success).toBe(false);
  });

  it('takes a story and a character as UUIDs, and a character only with a story', () => {
    expect(UploadFieldsSchema.parse({ storyId: UUID, characterId: OTHER })).toMatchObject({
      storyId: UUID,
      characterId: OTHER,
    });
    const alone = UploadFieldsSchema.safeParse({ characterId: OTHER });
    expect(alone.success).toBe(false);
    expect(alone.error?.issues[0]?.path).toEqual(['characterId']);
    for (const bad of ['story', 7, [UUID], ...HOSTILE]) {
      expect(UploadFieldsSchema.safeParse({ storyId: bad }).success, String(bad)).toBe(false);
      expect(UploadFieldsSchema.safeParse({ storyId: UUID, characterId: bad }).success, String(bad)).toBe(
        false,
      );
    }
  });

  it('refuses unknown fields, the account among them', () => {
    for (const field of ['accountId', 'file', 'sha256', 'storageKey', 'pagePosition', '__proto__']) {
      expect(UploadFieldsSchema.safeParse(Object.fromEntries([[field, 'x']])).success, field).toBe(false);
    }
  });

  it('keeps hostile strings as plain text', () => {
    for (const text of HOSTILE) expect(UploadFieldsSchema.parse({ title: text }).title).toBe(text.trim());
  });
});

describe('UpdateArtSchema', () => {
  it('takes any one field, and refuses nothing at all', () => {
    expect(UpdateArtSchema.parse({ kind: 'page' })).toEqual({ kind: 'page' });
    expect(UpdateArtSchema.parse({ storyId: null })).toEqual({ storyId: null });
    expect(UpdateArtSchema.parse({ characterId: null })).toEqual({ characterId: null });
    expect(UpdateArtSchema.safeParse({}).success).toBe(false);
  });

  it('refuses a character with no story when both are sent; leaves the rest to the database', () => {
    expect(UpdateArtSchema.safeParse({ storyId: null, characterId: OTHER }).success).toBe(false);
    expect(UpdateArtSchema.safeParse({ characterId: OTHER }).success).toBe(true);
    expect(UpdateArtSchema.safeParse({ storyId: UUID, characterId: OTHER }).success).toBe(true);
  });

  it('refuses wrong types and unknown keys', () => {
    for (const patch of [
      { title: 7 },
      { title: '' },
      { altText: null },
      { kind: 'svg' },
      { storyId: 'nope' },
      { id: UUID },
      { mimeType: 'image/svg+xml' },
      { width: 10 },
    ]) {
      expect(UpdateArtSchema.safeParse(patch).success, JSON.stringify(patch)).toBe(false);
    }
    for (const notAnObject of [undefined, null, 'cover', 7, []]) {
      expect(UpdateArtSchema.safeParse(notAnObject).success).toBe(false);
    }
  });
});

describe('ListArtQuerySchema', () => {
  it('takes a story, a character and a kind, each optional', () => {
    expect(ListArtQuerySchema.parse({})).toEqual({});
    expect(ListArtQuerySchema.parse({ storyId: UUID, characterId: OTHER, kind: 'page' })).toEqual({
      storyId: UUID,
      characterId: OTHER,
      kind: 'page',
    });
  });

  it('refuses malformed filters and unknown ones', () => {
    for (const query of [{ storyId: 'x' }, { characterId: "' OR 1=1" }, { kind: 'svg' }, { q: 'dragons' }]) {
      expect(ListArtQuerySchema.safeParse(query).success, JSON.stringify(query)).toBe(false);
    }
  });
});

describe('PageOrderSchema', () => {
  it('takes a list of picture ids, not empty and not endless', () => {
    expect(PageOrderSchema.parse({ order: [UUID, OTHER] })).toEqual({ order: [UUID, OTHER] });
    expect(PageOrderSchema.safeParse({ order: [] }).success).toBe(false);
    expect(PageOrderSchema.safeParse({ order: Array(ORDER_MAX + 1).fill(UUID) }).success).toBe(false);
    expect(PageOrderSchema.safeParse({ order: ['page one'] }).success).toBe(false);
    expect(PageOrderSchema.safeParse({ order: [UUID], extra: 1 }).success).toBe(false);
  });
});

describe('titleFromFileName', () => {
  it('drops the folder and the extension, and reads underscores and dashes as spaces', () => {
    expect(titleFromFileName('my_cover-idea.final.png')).toBe('my cover idea.final');
    expect(titleFromFileName('C:\\Users\\me\\Pictures\\Lighthouse at dusk.jpg')).toBe('Lighthouse at dusk');
    expect(titleFromFileName('../../etc/passwd')).toBe('passwd');
    expect(titleFromFileName('  spaced   out  .webp')).toBe('spaced out');
  });

  it('falls back to "Untitled picture", and cuts a long name to fit', () => {
    for (const name of ['', '.png', '___.gif', '/'])
      expect(titleFromFileName(name), name).toBe('Untitled picture');
    expect(titleFromFileName(`${'a'.repeat(300)}.png`)).toHaveLength(ART_TITLE_MAX);
  });
});
