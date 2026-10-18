import { describe, expect, it } from 'vitest';
import {
  CreateStorySchema,
  DeleteStoryQuerySchema,
  ListStoriesQuerySchema,
  STORY_KINDS,
  STORY_STATUSES,
  StoryIdSchema,
  SYNOPSIS_MAX,
  TARGET_WORDS_MAX,
  TITLE_MAX,
  UpdateStorySchema,
} from './stories.schemas';

const UUID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

/** Strings an attacker would try. Every one must be either accepted as plain text or refused, never interpreted. */
const HOSTILE = [
  "'; DROP TABLE stories; --",
  '" OR 1=1 --',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '../../etc/passwd',
  '\u0000null byte',
  '{{7*7}}',
];

describe('StoryIdSchema', () => {
  it('accepts a UUID and nothing else', () => {
    expect(StoryIdSchema.safeParse(UUID).success).toBe(true);
    for (const bad of [
      '',
      '7',
      'seven',
      UUID.slice(1),
      `${UUID}'`,
      '00000000-0000-0000-0000-000000000000x',
      ...HOSTILE,
    ]) {
      expect(StoryIdSchema.safeParse(bad).success, bad).toBe(false);
    }
    expect(StoryIdSchema.safeParse(42).success).toBe(false);
    expect(StoryIdSchema.safeParse({ id: UUID }).success).toBe(false);
  });
});

describe('CreateStorySchema', () => {
  it('needs only a title and fills in the defaults', () => {
    expect(CreateStorySchema.parse({ title: 'Mist' })).toEqual({
      title: 'Mist',
      kind: 'novel',
      status: 'idea',
      synopsis: '',
      worldId: null,
      targetWords: null,
    });
  });

  it('trims the title and refuses an empty or blank one', () => {
    expect(CreateStorySchema.parse({ title: '  Mist  ' }).title).toBe('Mist');
    for (const title of ['', '   ', '\n\t']) {
      const result = CreateStorySchema.safeParse({ title });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0]?.message).toBe('A story needs a title.');
    }
  });

  it('holds every text to the database limit', () => {
    expect(CreateStorySchema.safeParse({ title: 'x'.repeat(TITLE_MAX) }).success).toBe(true);
    expect(CreateStorySchema.safeParse({ title: 'x'.repeat(TITLE_MAX + 1) }).success).toBe(false);
    expect(CreateStorySchema.safeParse({ title: 'T', synopsis: 'x'.repeat(SYNOPSIS_MAX) }).success).toBe(
      true,
    );
    expect(CreateStorySchema.safeParse({ title: 'T', synopsis: 'x'.repeat(SYNOPSIS_MAX + 1) }).success).toBe(
      false,
    );
  });

  it('accepts every kind and status on the list, and nothing off it', () => {
    for (const kind of STORY_KINDS)
      expect(CreateStorySchema.safeParse({ title: 'T', kind }).success).toBe(true);
    for (const status of STORY_STATUSES)
      expect(CreateStorySchema.safeParse({ title: 'T', status }).success).toBe(true);
    expect(CreateStorySchema.safeParse({ title: 'T', kind: 'poem' }).success).toBe(false);
    expect(CreateStorySchema.safeParse({ title: 'T', kind: 'Novel' }).success).toBe(false);
    expect(CreateStorySchema.safeParse({ title: 'T', status: 'done' }).success).toBe(false);
  });

  it('takes a world as a UUID or null', () => {
    expect(CreateStorySchema.parse({ title: 'T', worldId: UUID }).worldId).toBe(UUID);
    expect(CreateStorySchema.parse({ title: 'T', worldId: null }).worldId).toBeNull();
    expect(CreateStorySchema.safeParse({ title: 'T', worldId: 'mine' }).success).toBe(false);
    expect(CreateStorySchema.safeParse({ title: 'T', worldId: 7 }).success).toBe(false);
  });

  it('refuses wrong types, unknown keys, and non-objects', () => {
    expect(CreateStorySchema.safeParse({ title: 7 }).success).toBe(false);
    expect(CreateStorySchema.safeParse({ title: ['Mist'] }).success).toBe(false);
    expect(CreateStorySchema.safeParse({ title: 'T', synopsis: { text: 'x' } }).success).toBe(false);
    expect(CreateStorySchema.safeParse({ title: 'T', accountId: UUID }).success).toBe(false);
    expect(CreateStorySchema.safeParse({ title: 'T', id: UUID }).success).toBe(false);
    expect(
      CreateStorySchema.safeParse({ title: 'T', __proto__: { admin: true }, constructor: 'x' }).success,
    ).toBe(false);
    for (const notAnObject of [undefined, null, 'Mist', 7, [], true]) {
      expect(CreateStorySchema.safeParse(notAnObject).success).toBe(false);
    }
  });

  it('keeps hostile strings as plain text: a title is just a title', () => {
    for (const text of HOSTILE) {
      const result = CreateStorySchema.parse({ title: text, synopsis: text });
      expect(result.title).toBe(text.trim());
      expect(result.synopsis).toBe(text);
    }
  });
});

describe('UpdateStorySchema', () => {
  it('takes any one field, or several', () => {
    expect(UpdateStorySchema.parse({ title: 'New' })).toEqual({ title: 'New' });
    expect(UpdateStorySchema.parse({ archived: true })).toEqual({ archived: true });
    expect(UpdateStorySchema.parse({ worldId: null })).toEqual({ worldId: null });
    expect(UpdateStorySchema.parse({ targetWords: 80000 })).toEqual({ targetWords: 80000 });
    expect(UpdateStorySchema.parse({ targetWords: null })).toEqual({ targetWords: null });
    for (const bad of [0, -1, 1.5, '80000', TARGET_WORDS_MAX + 1, [], {}]) {
      expect(UpdateStorySchema.safeParse({ targetWords: bad }).success, String(bad)).toBe(false);
      expect(CreateStorySchema.safeParse({ title: 'T', targetWords: bad }).success, String(bad)).toBe(false);
    }
    expect(CreateStorySchema.parse({ title: 'T', targetWords: TARGET_WORDS_MAX }).targetWords).toBe(
      TARGET_WORDS_MAX,
    );
    expect(UpdateStorySchema.parse({ kind: 'short_story', status: 'drafting', synopsis: 'S' })).toEqual({
      kind: 'short_story',
      status: 'drafting',
      synopsis: 'S',
    });
  });

  it('refuses an empty change', () => {
    const result = UpdateStorySchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Nothing to change.');
  });

  it('applies the same rules as creating', () => {
    expect(UpdateStorySchema.safeParse({ title: '' }).success).toBe(false);
    expect(UpdateStorySchema.safeParse({ title: 'x'.repeat(TITLE_MAX + 1) }).success).toBe(false);
    expect(UpdateStorySchema.safeParse({ kind: 'poem' }).success).toBe(false);
    expect(UpdateStorySchema.safeParse({ archived: 'yes' }).success).toBe(false);
    expect(UpdateStorySchema.safeParse({ archived: 1 }).success).toBe(false);
    expect(UpdateStorySchema.safeParse({ title: 'T', createdAt: '2000-01-01' }).success).toBe(false);
    expect(UpdateStorySchema.safeParse({ title: 'T', accountId: UUID }).success).toBe(false);
  });
});

describe('DeleteStoryQuerySchema', () => {
  it('keeps the cast as sketches unless told to delete them', () => {
    expect(DeleteStoryQuerySchema.parse({})).toEqual({ characters: 'keep' });
    expect(DeleteStoryQuerySchema.parse({ characters: 'keep' })).toEqual({ characters: 'keep' });
    expect(DeleteStoryQuerySchema.parse({ characters: 'delete' })).toEqual({ characters: 'delete' });
  });

  it('refuses any other choice, and anything else in the query string', () => {
    for (const bad of ['', 'Delete', 'burn', 'true', '1', "delete'; DROP TABLE characters; --"])
      expect(DeleteStoryQuerySchema.safeParse({ characters: bad }).success, bad).toBe(false);
    expect(DeleteStoryQuerySchema.safeParse({ characters: ['delete'] }).success).toBe(false);
    expect(DeleteStoryQuerySchema.safeParse({ cast: 'delete' }).success).toBe(false);
    expect(DeleteStoryQuerySchema.safeParse({ characters: 'keep', accountId: UUID }).success).toBe(false);
  });
});

describe('ListStoriesQuerySchema', () => {
  it('shows the shelf by default and the archive on request', () => {
    expect(ListStoriesQuerySchema.parse({})).toEqual({ archived: false });
    expect(ListStoriesQuerySchema.parse({ archived: 'false' })).toEqual({ archived: false });
    expect(ListStoriesQuerySchema.parse({ archived: 'true' })).toEqual({ archived: true });
  });

  it('refuses anything else in the query string', () => {
    expect(ListStoriesQuerySchema.safeParse({ archived: 'yes' }).success).toBe(false);
    expect(ListStoriesQuerySchema.safeParse({ archived: '1' }).success).toBe(false);
    expect(ListStoriesQuerySchema.safeParse({ archived: 'TRUE' }).success).toBe(false);
    expect(ListStoriesQuerySchema.safeParse({ accountId: UUID }).success).toBe(false);
    expect(ListStoriesQuerySchema.safeParse({ limit: '10' }).success).toBe(false);
  });
});
