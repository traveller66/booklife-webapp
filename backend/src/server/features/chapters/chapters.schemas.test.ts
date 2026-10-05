import { describe, expect, it } from 'vitest';
import {
  CHAPTER_SUMMARY_MAX,
  CHAPTER_TITLE_MAX,
  ChapterIdSchema,
  ChapterOrderSchema,
  CreateChapterSchema,
  ORDER_MAX,
  UpdateChapterSchema,
} from './chapters.schemas';

const UUID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const OTHER = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';

/** Strings an attacker would try. Every one must be either accepted as plain text or refused, never interpreted. */
const HOSTILE = [
  "'; DROP TABLE chapters; --",
  '" OR 1=1 --',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '../../etc/passwd',
  '\u0000null byte',
  '{{7*7}}',
];

describe('ChapterIdSchema', () => {
  it('accepts a UUID and nothing else', () => {
    expect(ChapterIdSchema.safeParse(UUID).success).toBe(true);
    for (const bad of ['', '7', 'seven', UUID.slice(1), `${UUID}'`, ...HOSTILE]) {
      expect(ChapterIdSchema.safeParse(bad).success, bad).toBe(false);
    }
    expect(ChapterIdSchema.safeParse(42).success).toBe(false);
    expect(ChapterIdSchema.safeParse({ id: UUID }).success).toBe(false);
  });
});

describe('CreateChapterSchema', () => {
  it('needs nothing and fills in the defaults', () => {
    expect(CreateChapterSchema.parse({})).toEqual({ title: '', summary: '' });
  });

  it('trims the title and lets it be empty', () => {
    expect(CreateChapterSchema.parse({ title: '  One  ' }).title).toBe('One');
    expect(CreateChapterSchema.parse({ title: '   ' }).title).toBe('');
  });

  it('holds every text to the database limit, naming the field', () => {
    expect(CreateChapterSchema.safeParse({ title: 'x'.repeat(CHAPTER_TITLE_MAX) }).success).toBe(true);
    const title = CreateChapterSchema.safeParse({ title: 'x'.repeat(CHAPTER_TITLE_MAX + 1) });
    expect(title.success).toBe(false);
    if (!title.success) {
      expect(title.error.issues[0]?.path).toEqual(['title']);
      expect(title.error.issues[0]?.message).toBe(`A title is at most ${CHAPTER_TITLE_MAX} characters.`);
    }
    expect(CreateChapterSchema.safeParse({ summary: 'x'.repeat(CHAPTER_SUMMARY_MAX) }).success).toBe(true);
    const summary = CreateChapterSchema.safeParse({ summary: 'x'.repeat(CHAPTER_SUMMARY_MAX + 1) });
    expect(summary.success).toBe(false);
    if (!summary.success)
      expect(summary.error.issues[0]?.message).toBe(
        `A summary is at most ${CHAPTER_SUMMARY_MAX} characters.`,
      );
  });

  it('refuses wrong types, unknown keys, and non-objects', () => {
    expect(CreateChapterSchema.safeParse({ title: 7 }).success).toBe(false);
    expect(CreateChapterSchema.safeParse({ title: ['One'] }).success).toBe(false);
    expect(CreateChapterSchema.safeParse({ summary: null }).success).toBe(false);
    expect(CreateChapterSchema.safeParse({ position: 1 }).success).toBe(false);
    expect(CreateChapterSchema.safeParse({ storyId: UUID }).success).toBe(false);
    expect(CreateChapterSchema.safeParse({ accountId: UUID }).success).toBe(false);
    expect(CreateChapterSchema.safeParse({ id: UUID }).success).toBe(false);
    expect(CreateChapterSchema.safeParse({ __proto__: { admin: true }, constructor: 'x' }).success).toBe(
      false,
    );
    for (const notAnObject of [undefined, null, 'One', 7, [], true]) {
      expect(CreateChapterSchema.safeParse(notAnObject).success).toBe(false);
    }
  });

  it('keeps hostile strings as plain text: a title is just a title', () => {
    for (const text of HOSTILE) {
      const result = CreateChapterSchema.parse({ title: text, summary: text });
      expect(result.title).toBe(text.trim());
      expect(result.summary).toBe(text);
    }
  });
});

describe('UpdateChapterSchema', () => {
  it('takes either field, or both', () => {
    expect(UpdateChapterSchema.parse({ title: 'New' })).toEqual({ title: 'New' });
    expect(UpdateChapterSchema.parse({ summary: 'S' })).toEqual({ summary: 'S' });
    expect(UpdateChapterSchema.parse({ title: '', summary: '' })).toEqual({ title: '', summary: '' });
  });

  it('refuses an empty change', () => {
    const result = UpdateChapterSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Nothing to change.');
  });

  it('applies the same rules as creating, and never takes the position or the story', () => {
    expect(UpdateChapterSchema.safeParse({ title: 'x'.repeat(CHAPTER_TITLE_MAX + 1) }).success).toBe(false);
    expect(UpdateChapterSchema.safeParse({ summary: 'x'.repeat(CHAPTER_SUMMARY_MAX + 1) }).success).toBe(
      false,
    );
    expect(UpdateChapterSchema.safeParse({ title: 'T', position: 2 }).success).toBe(false);
    expect(UpdateChapterSchema.safeParse({ title: 'T', storyId: UUID }).success).toBe(false);
    expect(UpdateChapterSchema.safeParse({ title: 'T', accountId: UUID }).success).toBe(false);
    expect(UpdateChapterSchema.safeParse({ title: 'T', createdAt: '2000-01-01' }).success).toBe(false);
  });
});

describe('ChapterOrderSchema', () => {
  it('takes a list of UUIDs', () => {
    expect(ChapterOrderSchema.parse({ order: [UUID] })).toEqual({ order: [UUID] });
    expect(ChapterOrderSchema.parse({ order: [OTHER, UUID] })).toEqual({ order: [OTHER, UUID] });
  });

  it('refuses an empty list, a list that is too long, and anything that is not a UUID', () => {
    const empty = ChapterOrderSchema.safeParse({ order: [] });
    expect(empty.success).toBe(false);
    if (!empty.success) expect(empty.error.issues[0]?.message).toBe('Nothing to order.');
    expect(ChapterOrderSchema.safeParse({ order: Array(ORDER_MAX).fill(UUID) }).success).toBe(true);
    expect(ChapterOrderSchema.safeParse({ order: Array(ORDER_MAX + 1).fill(UUID) }).success).toBe(false);
    for (const bad of ['7', 1, null, UUID.slice(1), ...HOSTILE]) {
      expect(ChapterOrderSchema.safeParse({ order: [UUID, bad] }).success, String(bad)).toBe(false);
    }
  });

  it('refuses wrong shapes and unknown keys', () => {
    expect(ChapterOrderSchema.safeParse({ order: UUID }).success).toBe(false);
    expect(ChapterOrderSchema.safeParse({ order: { 0: UUID } }).success).toBe(false);
    expect(ChapterOrderSchema.safeParse({ order: [UUID], storyId: UUID }).success).toBe(false);
    expect(ChapterOrderSchema.safeParse([UUID]).success).toBe(false);
    for (const notAnObject of [undefined, null, 'x', 7, true]) {
      expect(ChapterOrderSchema.safeParse(notAnObject).success).toBe(false);
    }
  });
});
