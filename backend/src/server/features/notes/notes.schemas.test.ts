import { describe, expect, it } from 'vitest';
import {
  cleanTag,
  CreateNoteSchema,
  ListNotesQuerySchema,
  NOTE_BODY_MAX,
  NOTE_SOURCE_MAX,
  NOTE_TITLE_MAX,
  NoteIdSchema,
  SEARCH_MAX,
  TAG_MAX,
  TAGS_MAX,
  UpdateNoteSchema,
} from './notes.schemas';

/** Strings an attacker would try. Every one must be either kept as plain text or refused, never interpreted. */
const HOSTILE = [
  "'; DROP TABLE notes; --",
  '" OR 1=1 --',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '../../etc/passwd',
  '{{7*7}}',
];
const STORY = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

const pathOf = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[] }> } }) =>
  result.success ? null : result.error!.issues[0]!.path.map(String).join('.');

describe('cleanTag', () => {
  it('lowercases, trims and folds the spaces inside, as V8 keeps a tag', () => {
    expect(cleanTag('  Old   Map ')).toBe('old map');
    expect(cleanTag('Sea\tLore\n')).toBe('sea lore');
    expect(cleanTag('DRAGONS')).toBe('dragons');
    expect(cleanTag('   ')).toBe('');
  });
});

describe('CreateNoteSchema', () => {
  it('takes a body alone, or a title alone, filling in the rest', () => {
    expect(CreateNoteSchema.parse({ body: 'A dragon under the harbour.' })).toEqual({
      title: '',
      body: 'A dragon under the harbour.',
      source: '',
      tags: [],
      storyId: null,
    });
    expect(CreateNoteSchema.parse({ title: 'Harbour' }).title).toBe('Harbour');
  });

  it('takes a source, a story, and tags, cleaned, with empty ones and repeats dropped', () => {
    expect(
      CreateNoteSchema.parse({
        body: 'B',
        source: 'Dragon lore, p. 3',
        storyId: STORY,
        tags: ['Dragons', ' dragons ', 'Old  Map', '', '   '],
      }),
    ).toMatchObject({ source: 'Dragon lore, p. 3', storyId: STORY, tags: ['dragons', 'old map'] });
  });

  it('refuses a note with nothing written, naming the body', () => {
    for (const empty of [{}, { title: '' }, { title: '  ', body: '\n\t' }, { source: 'Only a source' }]) {
      const result = CreateNoteSchema.safeParse(empty);
      expect(result.success, JSON.stringify(empty)).toBe(false);
      expect(pathOf(result)).toBe('body');
    }
  });

  it('holds every text to its bounds, naming the field', () => {
    expect(pathOf(CreateNoteSchema.safeParse({ title: 'x'.repeat(NOTE_TITLE_MAX + 1) }))).toBe('title');
    expect(pathOf(CreateNoteSchema.safeParse({ body: 'x'.repeat(NOTE_BODY_MAX + 1) }))).toBe('body');
    expect(pathOf(CreateNoteSchema.safeParse({ body: 'B', source: 'x'.repeat(NOTE_SOURCE_MAX + 1) }))).toBe(
      'source',
    );
    expect(
      CreateNoteSchema.safeParse({
        title: 'x'.repeat(NOTE_TITLE_MAX),
        body: 'x'.repeat(NOTE_BODY_MAX),
        source: 'x'.repeat(NOTE_SOURCE_MAX),
      }).success,
    ).toBe(true);
  });

  it('holds the tags to V8’s rules: forty characters, no commas, twenty at most', () => {
    expect(CreateNoteSchema.safeParse({ body: 'B', tags: ['x'.repeat(TAG_MAX)] }).success).toBe(true);
    expect(pathOf(CreateNoteSchema.safeParse({ body: 'B', tags: ['x'.repeat(TAG_MAX + 1)] }))).toBe('tags.0');
    expect(pathOf(CreateNoteSchema.safeParse({ body: 'B', tags: ['a,b'] }))).toBe('tags.0');
    const many = Array.from({ length: TAGS_MAX + 1 }, (_, i) => `tag ${i}`);
    expect(pathOf(CreateNoteSchema.safeParse({ body: 'B', tags: many }))).toBe('tags');
    // Twenty-one written, twenty once the repeats fold: fine.
    expect(
      CreateNoteSchema.safeParse({ body: 'B', tags: [...many.slice(0, TAGS_MAX), 'TAG 0'] }).success,
    ).toBe(true);
  });

  it('refuses wrong types, a story that is not an id, unknown keys and non-objects', () => {
    for (const bad of [
      { body: 7 },
      { body: ['B'] },
      { body: 'B', tags: 'dragons' },
      { body: 'B', tags: [7] },
      { body: 'B', tags: [null] },
      { body: 'B', storyId: 'not-an-id' },
      { body: 'B', storyId: 42 },
      { body: 'B', accountId: STORY },
      { body: 'B', search: 'x' },
      { body: 'B', id: STORY },
    ]) {
      expect(CreateNoteSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
    for (const notAnObject of [undefined, null, 'B', 7, [], true]) {
      expect(CreateNoteSchema.safeParse(notAnObject).success).toBe(false);
    }
  });

  it('keeps hostile strings as plain text: a note is just words', () => {
    for (const text of HOSTILE) {
      const note = CreateNoteSchema.parse({
        title: text,
        body: text,
        source: text,
        tags: [text.replace(/,/g, '')],
      });
      expect(note.title).toBe(text);
      expect(note.body).toBe(text);
      expect(note.source).toBe(text);
    }
  });
});

describe('UpdateNoteSchema', () => {
  it('takes any field alone, cleans tags, and takes a story away with null', () => {
    expect(UpdateNoteSchema.parse({ title: 'New' })).toEqual({ title: 'New' });
    expect(UpdateNoteSchema.parse({ tags: [' A ', 'a'] })).toEqual({ tags: ['a'] });
    expect(UpdateNoteSchema.parse({ tags: [] })).toEqual({ tags: [] });
    expect(UpdateNoteSchema.parse({ storyId: null })).toEqual({ storyId: null });
    // Emptying the body alone is the database's call: the title may still hold something.
    expect(UpdateNoteSchema.parse({ body: '' })).toEqual({ body: '' });
  });

  it('refuses an empty change, unknown keys and wrong types', () => {
    expect(UpdateNoteSchema.safeParse({}).success).toBe(false);
    expect(UpdateNoteSchema.safeParse({ title: 'T', createdAt: 'x' }).success).toBe(false);
    expect(UpdateNoteSchema.safeParse({ tags: 'x' }).success).toBe(false);
    expect(UpdateNoteSchema.safeParse({ storyId: 'x' }).success).toBe(false);
  });
});

describe('ListNotesQuerySchema', () => {
  it('takes words, a tag and a story, each optional, the words trimmed and the tag cleaned', () => {
    expect(ListNotesQuerySchema.parse({})).toEqual({});
    expect(ListNotesQuerySchema.parse({ q: '  dragon -harbour ', tag: ' Old  Map', storyId: STORY })).toEqual(
      {
        q: 'dragon -harbour',
        tag: 'old map',
        storyId: STORY,
      },
    );
  });

  it('takes any text as words to search for, hostile or not, within the length', () => {
    for (const q of [...HOSTILE, '"unclosed', ':* & | !', '((((']) {
      expect(ListNotesQuerySchema.parse({ q }).q).toBe(q.trim());
    }
    expect(pathOf(ListNotesQuerySchema.safeParse({ q: 'x'.repeat(SEARCH_MAX + 1) }))).toBe('q');
    expect(pathOf(ListNotesQuerySchema.safeParse({ tag: 'x'.repeat(TAG_MAX + 1) }))).toBe('tag');
  });

  it('refuses a story that is not an id, and anything else in the query string', () => {
    expect(pathOf(ListNotesQuerySchema.safeParse({ storyId: "' OR 1=1 --" }))).toBe('storyId');
    expect(ListNotesQuerySchema.safeParse({ limit: '1000' }).success).toBe(false);
    expect(ListNotesQuerySchema.safeParse({ accountId: STORY }).success).toBe(false);
  });
});

describe('NoteIdSchema', () => {
  it('takes a UUID and nothing else', () => {
    expect(NoteIdSchema.safeParse(STORY).success).toBe(true);
    for (const bad of ['', 'tags', '../etc', "1' OR '1'='1", 7, null]) {
      expect(NoteIdSchema.safeParse(bad).success).toBe(false);
    }
  });
});
