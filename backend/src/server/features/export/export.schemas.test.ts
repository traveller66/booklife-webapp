import { describe, expect, it } from 'vitest';
import { EXPORT_TARGETS, ExportQuerySchema, namesOne } from './export.schemas';

const UUID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

/** Strings an attacker would try. Every one must be refused, never interpreted. */
const HOSTILE = [
  "'; DROP TABLE stories; --",
  '" OR 1=1 --',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '../../etc/passwd',
  '\u0000null byte',
  '{{7*7}}',
  'x'.repeat(5000),
];

describe('namesOne', () => {
  it('is true for the two targets that name one thing', () => {
    expect(EXPORT_TARGETS.filter(namesOne)).toEqual(['story', 'character']);
  });
});

describe('ExportQuerySchema', () => {
  it('takes a story or a character with its id', () => {
    expect(ExportQuerySchema.parse({ target: 'story', id: UUID })).toEqual({ target: 'story', id: UUID });
    expect(ExportQuerySchema.parse({ target: 'character', id: UUID })).toEqual({
      target: 'character',
      id: UUID,
    });
  });

  it('takes the three targets of everything with no id', () => {
    for (const target of ['stories', 'characters', 'everything']) {
      expect(ExportQuerySchema.parse({ target })).toEqual({ target });
    }
  });

  it('refuses a story or a character with no id, and says which field', () => {
    for (const target of ['story', 'character']) {
      const result = ExportQuerySchema.safeParse({ target });
      expect(result.success, target).toBe(false);
      expect(result.error?.issues.map((issue) => issue.path)).toEqual([['id']]);
    }
  });

  it('refuses an id on an export of everything', () => {
    for (const target of ['stories', 'characters', 'everything']) {
      const result = ExportQuerySchema.safeParse({ target, id: UUID });
      expect(result.success, target).toBe(false);
      expect(result.error?.issues.map((issue) => issue.path)).toEqual([['id']]);
    }
  });

  it('refuses an id that is not a UUID', () => {
    for (const id of ['', '7', UUID.slice(1), `${UUID}'`, ...HOSTILE]) {
      expect(ExportQuerySchema.safeParse({ target: 'story', id }).success, id).toBe(false);
    }
  });

  it('refuses a target it does not know, however it is spelt', () => {
    for (const target of ['', 'all', 'Story', 'STORIES', 'story ', ...HOSTILE]) {
      expect(ExportQuerySchema.safeParse({ target }).success, target).toBe(false);
    }
    expect(ExportQuerySchema.safeParse({}).success).toBe(false);
    expect(ExportQuerySchema.safeParse({ target: ['story'] }).success).toBe(false);
  });

  it('refuses a key it does not know, rather than ignoring it', () => {
    expect(ExportQuerySchema.safeParse({ target: 'everything', accountId: UUID }).success).toBe(false);
    expect(ExportQuerySchema.safeParse({ target: 'story', id: UUID, storyId: UUID }).success).toBe(false);
  });

  it('refuses anything that is not an object', () => {
    for (const input of [undefined, null, 'story', 42, ['story']]) {
      expect(ExportQuerySchema.safeParse(input).success).toBe(false);
    }
  });
});
