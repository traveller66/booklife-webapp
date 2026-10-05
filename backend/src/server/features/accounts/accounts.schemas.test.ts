import { describe, expect, it } from 'vitest';
import { DISPLAY_NAME_MAX, UpdateAccountSchema } from './accounts.schemas';

/** Strings an attacker would try. Every one must be either accepted as plain text or refused, never interpreted. */
const HOSTILE = [
  "'; DROP TABLE accounts; --",
  '" OR 1=1 --',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '../../etc/passwd',
  '\u0000null byte',
  '{{7*7}}',
];

describe('UpdateAccountSchema', () => {
  it('takes a name, trimmed', () => {
    expect(UpdateAccountSchema.parse({ displayName: '  Natahlia ' })).toEqual({ displayName: 'Natahlia' });
    expect(UpdateAccountSchema.parse({ displayName: 'Local writer' })).toEqual({
      displayName: 'Local writer',
    });
  });

  it('refuses an empty or blank name, and one that is too long, naming the field', () => {
    for (const bad of ['', '   ', '\n\t']) {
      const result = UpdateAccountSchema.safeParse({ displayName: bad });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual(['displayName']);
        expect(result.error.issues[0]?.message).toBe('A name needs at least one letter.');
      }
    }
    expect(UpdateAccountSchema.safeParse({ displayName: 'x'.repeat(DISPLAY_NAME_MAX) }).success).toBe(true);
    const long = UpdateAccountSchema.safeParse({ displayName: 'x'.repeat(DISPLAY_NAME_MAX + 1) });
    expect(long.success).toBe(false);
    if (!long.success)
      expect(long.error.issues[0]?.message).toBe(`A name is at most ${DISPLAY_NAME_MAX} characters.`);
  });

  it('refuses wrong types, unknown keys, and non-objects', () => {
    expect(UpdateAccountSchema.safeParse({}).success).toBe(false);
    expect(UpdateAccountSchema.safeParse({ displayName: 7 }).success).toBe(false);
    expect(UpdateAccountSchema.safeParse({ displayName: ['N'] }).success).toBe(false);
    expect(UpdateAccountSchema.safeParse({ displayName: null }).success).toBe(false);
    expect(UpdateAccountSchema.safeParse({ displayName: 'N', id: 'x' }).success).toBe(false);
    expect(UpdateAccountSchema.safeParse({ displayName: 'N', accountId: 'x' }).success).toBe(false);
    expect(
      UpdateAccountSchema.safeParse({ displayName: 'N', __proto__: { admin: true }, constructor: 'x' })
        .success,
    ).toBe(false);
    for (const notAnObject of [undefined, null, 'N', 7, [], true]) {
      expect(UpdateAccountSchema.safeParse(notAnObject).success).toBe(false);
    }
  });

  it('keeps hostile strings as plain text: a name is just a name', () => {
    for (const text of HOSTILE)
      expect(UpdateAccountSchema.parse({ displayName: text }).displayName).toBe(text.trim());
  });
});
