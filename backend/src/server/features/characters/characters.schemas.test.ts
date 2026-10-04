import { describe, expect, it } from 'vitest';
import {
  ARC_MAX,
  BACKSTORY_MAX,
  CHARACTER_ROLES,
  CharacterIdSchema,
  CreateCharacterSchema,
  NAME_MAX,
  NOTES_MAX,
  TRAITS_MAX,
  UpdateCharacterSchema,
} from './characters.schemas';

const UUID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

/** Strings an attacker would try. Every one must be either accepted as plain text or refused, never interpreted. */
const HOSTILE = [
  "'; DROP TABLE characters; --",
  '" OR 1=1 --',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '../../etc/passwd',
  '\u0000null byte',
  '{{7*7}}',
];

describe('CharacterIdSchema', () => {
  it('accepts a UUID and nothing else', () => {
    expect(CharacterIdSchema.safeParse(UUID).success).toBe(true);
    for (const bad of ['', '7', 'seven', UUID.slice(1), `${UUID}'`, ...HOSTILE]) {
      expect(CharacterIdSchema.safeParse(bad).success, bad).toBe(false);
    }
    expect(CharacterIdSchema.safeParse(42).success).toBe(false);
    expect(CharacterIdSchema.safeParse({ id: UUID }).success).toBe(false);
  });
});

describe('CreateCharacterSchema', () => {
  it('needs only a name and fills in the defaults', () => {
    expect(CreateCharacterSchema.parse({ name: 'Wren' })).toEqual({
      name: 'Wren',
      role: 'supporting',
      traits: '',
      backstory: '',
      arc: '',
      notes: '',
    });
  });

  it('trims the name and refuses an empty or blank one', () => {
    expect(CreateCharacterSchema.parse({ name: '  Wren  ' }).name).toBe('Wren');
    for (const name of ['', '   ', '\n\t']) {
      const result = CreateCharacterSchema.safeParse({ name });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0]?.message).toBe('A character needs a name.');
    }
  });

  it('holds every text to the database limit', () => {
    const ok = (input: object) => CreateCharacterSchema.safeParse({ name: 'W', ...input }).success;
    expect(ok({ name: 'x'.repeat(NAME_MAX) })).toBe(true);
    expect(ok({ name: 'x'.repeat(NAME_MAX + 1) })).toBe(false);
    expect(ok({ traits: 'x'.repeat(TRAITS_MAX) })).toBe(true);
    expect(ok({ traits: 'x'.repeat(TRAITS_MAX + 1) })).toBe(false);
    expect(ok({ backstory: 'x'.repeat(BACKSTORY_MAX) })).toBe(true);
    expect(ok({ backstory: 'x'.repeat(BACKSTORY_MAX + 1) })).toBe(false);
    expect(ok({ arc: 'x'.repeat(ARC_MAX) })).toBe(true);
    expect(ok({ arc: 'x'.repeat(ARC_MAX + 1) })).toBe(false);
    expect(ok({ notes: 'x'.repeat(NOTES_MAX) })).toBe(true);
    expect(ok({ notes: 'x'.repeat(NOTES_MAX + 1) })).toBe(false);
  });

  it('names the field in the message when a text is too long', () => {
    const result = CreateCharacterSchema.safeParse({ name: 'W', arc: 'x'.repeat(ARC_MAX + 1) });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['arc']);
      expect(result.error.issues[0]?.message).toBe(`An arc is at most ${ARC_MAX} characters.`);
    }
  });

  it('accepts every role on the list, and nothing off it', () => {
    for (const role of CHARACTER_ROLES)
      expect(CreateCharacterSchema.safeParse({ name: 'W', role }).success).toBe(true);
    expect(CreateCharacterSchema.safeParse({ name: 'W', role: 'hero' }).success).toBe(false);
    expect(CreateCharacterSchema.safeParse({ name: 'W', role: 'Protagonist' }).success).toBe(false);
    expect(CreateCharacterSchema.safeParse({ name: 'W', role: 1 }).success).toBe(false);
  });

  it('refuses wrong types, unknown keys, and non-objects', () => {
    expect(CreateCharacterSchema.safeParse({ name: 7 }).success).toBe(false);
    expect(CreateCharacterSchema.safeParse({ name: ['Wren'] }).success).toBe(false);
    expect(CreateCharacterSchema.safeParse({ name: 'W', traits: ['brave'] }).success).toBe(false);
    expect(CreateCharacterSchema.safeParse({ name: 'W', backstory: null }).success).toBe(false);
    expect(CreateCharacterSchema.safeParse({ name: 'W', storyId: UUID }).success).toBe(false);
    expect(CreateCharacterSchema.safeParse({ name: 'W', accountId: UUID }).success).toBe(false);
    expect(CreateCharacterSchema.safeParse({ name: 'W', id: UUID }).success).toBe(false);
    expect(
      CreateCharacterSchema.safeParse({ name: 'W', __proto__: { admin: true }, constructor: 'x' }).success,
    ).toBe(false);
    for (const notAnObject of [undefined, null, 'Wren', 7, [], true]) {
      expect(CreateCharacterSchema.safeParse(notAnObject).success).toBe(false);
    }
  });

  it('keeps hostile strings as plain text: a name is just a name', () => {
    for (const text of HOSTILE) {
      const result = CreateCharacterSchema.parse({
        name: text,
        traits: text,
        backstory: text,
        arc: text,
        notes: text,
      });
      expect(result.name).toBe(text.trim());
      expect(result.traits).toBe(text);
      expect(result.backstory).toBe(text);
      expect(result.arc).toBe(text);
      expect(result.notes).toBe(text);
    }
  });
});

describe('UpdateCharacterSchema', () => {
  it('takes any one field, or several', () => {
    expect(UpdateCharacterSchema.parse({ name: 'New' })).toEqual({ name: 'New' });
    expect(UpdateCharacterSchema.parse({ role: 'minor' })).toEqual({ role: 'minor' });
    expect(UpdateCharacterSchema.parse({ traits: 'T', backstory: 'B', arc: 'A', notes: 'N' })).toEqual({
      traits: 'T',
      backstory: 'B',
      arc: 'A',
      notes: 'N',
    });
  });

  it('refuses an empty change', () => {
    const result = UpdateCharacterSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Nothing to change.');
  });

  it('applies the same rules as creating', () => {
    expect(UpdateCharacterSchema.safeParse({ name: '' }).success).toBe(false);
    expect(UpdateCharacterSchema.safeParse({ name: 'x'.repeat(NAME_MAX + 1) }).success).toBe(false);
    expect(UpdateCharacterSchema.safeParse({ role: 'hero' }).success).toBe(false);
    expect(UpdateCharacterSchema.safeParse({ notes: 'x'.repeat(NOTES_MAX + 1) }).success).toBe(false);
    expect(UpdateCharacterSchema.safeParse({ name: 'W', createdAt: '2000-01-01' }).success).toBe(false);
    expect(UpdateCharacterSchema.safeParse({ name: 'W', storyId: UUID }).success).toBe(false);
    expect(UpdateCharacterSchema.safeParse({ name: 'W', accountId: UUID }).success).toBe(false);
  });
});
