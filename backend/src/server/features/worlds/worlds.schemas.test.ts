import { describe, expect, it } from 'vitest';
import {
  CreateWorldSchema,
  UpdateWorldSchema,
  WORLD_DESCRIPTION_MAX,
  WORLD_NAME_MAX,
  WORLD_RULES_MAX,
  WorldIdSchema,
} from './worlds.schemas';

const UUID = '3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b';

/** Strings an attacker would try. Every one must be either accepted as plain text or refused, never interpreted. */
const HOSTILE = [
  "'; DROP TABLE worlds; --",
  '" OR 1=1 --',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '../../etc/passwd',
  '\u0000null byte',
  '{{7*7}}',
];

describe('WorldIdSchema', () => {
  it('accepts a UUID and nothing else', () => {
    expect(WorldIdSchema.safeParse(UUID).success).toBe(true);
    for (const bad of ['', '7', 'earthsea', UUID.slice(1), `${UUID}'`, ...HOSTILE]) {
      expect(WorldIdSchema.safeParse(bad).success, bad).toBe(false);
    }
    expect(WorldIdSchema.safeParse(42).success).toBe(false);
    expect(WorldIdSchema.safeParse({ id: UUID }).success).toBe(false);
  });
});

describe('CreateWorldSchema', () => {
  it('needs only a name and fills in the defaults', () => {
    expect(CreateWorldSchema.parse({ name: 'Earthsea' })).toEqual({
      name: 'Earthsea',
      description: '',
      rules: '',
    });
  });

  it('trims the name and refuses an empty or blank one', () => {
    expect(CreateWorldSchema.parse({ name: '  Earthsea  ' }).name).toBe('Earthsea');
    for (const name of ['', '   ', '\n\t']) {
      const result = CreateWorldSchema.safeParse({ name });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0]?.message).toBe('A world needs a name.');
    }
  });

  it('holds every text to the database limit, and names the field when it is too long', () => {
    const ok = (input: object) => CreateWorldSchema.safeParse({ name: 'W', ...input }).success;
    expect(ok({ name: 'x'.repeat(WORLD_NAME_MAX) })).toBe(true);
    expect(ok({ name: 'x'.repeat(WORLD_NAME_MAX + 1) })).toBe(false);
    expect(ok({ description: 'x'.repeat(WORLD_DESCRIPTION_MAX) })).toBe(true);
    expect(ok({ description: 'x'.repeat(WORLD_DESCRIPTION_MAX + 1) })).toBe(false);
    expect(ok({ rules: 'x'.repeat(WORLD_RULES_MAX) })).toBe(true);
    expect(ok({ rules: 'x'.repeat(WORLD_RULES_MAX + 1) })).toBe(false);
    const result = CreateWorldSchema.safeParse({ name: 'W', rules: 'x'.repeat(WORLD_RULES_MAX + 1) });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['rules']);
      expect(result.error.issues[0]?.message).toBe(`The rules are at most ${WORLD_RULES_MAX} characters.`);
    }
  });

  it('refuses wrong types, unknown keys, and non-objects', () => {
    expect(CreateWorldSchema.safeParse({ name: 7 }).success).toBe(false);
    expect(CreateWorldSchema.safeParse({ name: ['Earthsea'] }).success).toBe(false);
    expect(CreateWorldSchema.safeParse({ name: 'W', description: null }).success).toBe(false);
    expect(CreateWorldSchema.safeParse({ name: 'W', rules: { magic: true } }).success).toBe(false);
    expect(CreateWorldSchema.safeParse({ name: 'W', accountId: UUID }).success).toBe(false);
    expect(CreateWorldSchema.safeParse({ name: 'W', id: UUID }).success).toBe(false);
    expect(CreateWorldSchema.safeParse({ name: 'W', entryCount: 3 }).success).toBe(false);
    expect(
      CreateWorldSchema.safeParse({ name: 'W', __proto__: { admin: true }, constructor: 'x' }).success,
    ).toBe(false);
    for (const notAnObject of [undefined, null, 'Earthsea', 7, [], true]) {
      expect(CreateWorldSchema.safeParse(notAnObject).success).toBe(false);
    }
  });

  it('keeps hostile strings as plain text: a name is just a name', () => {
    for (const text of HOSTILE) {
      const result = CreateWorldSchema.parse({ name: text, description: text, rules: text });
      expect(result.name).toBe(text.trim());
      expect(result.description).toBe(text);
      expect(result.rules).toBe(text);
    }
  });
});

describe('UpdateWorldSchema', () => {
  it('takes any one field, or several', () => {
    expect(UpdateWorldSchema.parse({ name: 'New' })).toEqual({ name: 'New' });
    expect(UpdateWorldSchema.parse({ rules: '' })).toEqual({ rules: '' });
    expect(UpdateWorldSchema.parse({ description: 'D', rules: 'R' })).toEqual({
      description: 'D',
      rules: 'R',
    });
  });

  it('refuses an empty change', () => {
    const result = UpdateWorldSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Nothing to change.');
  });

  it('applies the same rules as creating', () => {
    expect(UpdateWorldSchema.safeParse({ name: '' }).success).toBe(false);
    expect(UpdateWorldSchema.safeParse({ name: 'x'.repeat(WORLD_NAME_MAX + 1) }).success).toBe(false);
    expect(UpdateWorldSchema.safeParse({ description: 'x'.repeat(WORLD_DESCRIPTION_MAX + 1) }).success).toBe(
      false,
    );
    expect(UpdateWorldSchema.safeParse({ name: 'W', createdAt: '2000-01-01' }).success).toBe(false);
    expect(UpdateWorldSchema.safeParse({ name: 'W', accountId: UUID }).success).toBe(false);
  });
});
