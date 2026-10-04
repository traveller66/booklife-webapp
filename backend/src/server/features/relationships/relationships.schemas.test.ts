import { describe, expect, it } from 'vitest';
import {
  CreateRelationshipSchema,
  NOTE_MAX,
  RELATIONSHIP_KINDS,
  RelationshipIdSchema,
  UpdateRelationshipSchema,
} from './relationships.schemas';

const A = '1a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const B = '2b4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

/** Strings an attacker would try. Every one must be either accepted as plain text or refused, never interpreted. */
const HOSTILE = [
  "'; DROP TABLE character_relationships; --",
  '" OR 1=1 --',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '../../etc/passwd',
  '\u0000null byte',
  '{{7*7}}',
];

describe('RelationshipIdSchema', () => {
  it('accepts a UUID and nothing else', () => {
    expect(RelationshipIdSchema.safeParse(A).success).toBe(true);
    for (const bad of ['', '7', A.slice(1), `${A}'`, ...HOSTILE])
      expect(RelationshipIdSchema.safeParse(bad).success, bad).toBe(false);
    expect(RelationshipIdSchema.safeParse(42).success).toBe(false);
  });
});

describe('CreateRelationshipSchema', () => {
  it('needs two characters and fills in the defaults', () => {
    expect(CreateRelationshipSchema.parse({ characterA: A, characterB: B })).toEqual({
      characterA: A,
      characterB: B,
      kind: 'other',
      note: '',
    });
  });

  it('takes the pair in either order; ordering is the service’s job', () => {
    expect(CreateRelationshipSchema.parse({ characterA: B, characterB: A })).toMatchObject({
      characterA: B,
      characterB: A,
    });
  });

  it('refuses a character related to themselves, naming the second field', () => {
    const result = CreateRelationshipSchema.safeParse({ characterA: A, characterB: A });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['characterB']);
      expect(result.error.issues[0]?.message).toBe('A character cannot be related to themselves.');
    }
  });

  it('accepts every kind on the list, and nothing off it', () => {
    for (const kind of RELATIONSHIP_KINDS)
      expect(CreateRelationshipSchema.safeParse({ characterA: A, characterB: B, kind }).success).toBe(true);
    for (const kind of ['nemesis', 'Friend', '', 1, null])
      expect(CreateRelationshipSchema.safeParse({ characterA: A, characterB: B, kind }).success).toBe(false);
  });

  it('holds the note to the database limit', () => {
    expect(
      CreateRelationshipSchema.safeParse({ characterA: A, characterB: B, note: 'x'.repeat(NOTE_MAX) })
        .success,
    ).toBe(true);
    const over = CreateRelationshipSchema.safeParse({
      characterA: A,
      characterB: B,
      note: 'x'.repeat(NOTE_MAX + 1),
    });
    expect(over.success).toBe(false);
    if (!over.success)
      expect(over.error.issues[0]?.message).toBe(`A note is at most ${NOTE_MAX} characters.`);
  });

  it('refuses missing or malformed characters, wrong types, unknown keys and non-objects', () => {
    expect(CreateRelationshipSchema.safeParse({ characterA: A }).success).toBe(false);
    expect(CreateRelationshipSchema.safeParse({ characterA: A, characterB: 'B' }).success).toBe(false);
    expect(CreateRelationshipSchema.safeParse({ characterA: 7, characterB: B }).success).toBe(false);
    expect(CreateRelationshipSchema.safeParse({ characterA: A, characterB: B, note: ['x'] }).success).toBe(
      false,
    );
    expect(CreateRelationshipSchema.safeParse({ characterA: A, characterB: B, storyId: A }).success).toBe(
      false,
    );
    expect(CreateRelationshipSchema.safeParse({ characterA: A, characterB: B, accountId: A }).success).toBe(
      false,
    );
    expect(
      CreateRelationshipSchema.safeParse({ characterA: A, characterB: B, __proto__: { admin: true } })
        .success,
    ).toBe(false);
    for (const notAnObject of [undefined, null, 'x', 7, [], true])
      expect(CreateRelationshipSchema.safeParse(notAnObject).success).toBe(false);
  });

  it('keeps hostile strings in the note as plain text', () => {
    for (const text of HOSTILE)
      expect(CreateRelationshipSchema.parse({ characterA: A, characterB: B, note: text }).note).toBe(text);
  });
});

describe('UpdateRelationshipSchema', () => {
  it('takes the kind, the note, or both', () => {
    expect(UpdateRelationshipSchema.parse({ kind: 'rival' })).toEqual({ kind: 'rival' });
    expect(UpdateRelationshipSchema.parse({ note: 'Since the orchard.' })).toEqual({
      note: 'Since the orchard.',
    });
    expect(UpdateRelationshipSchema.parse({ kind: 'ally', note: '' })).toEqual({ kind: 'ally', note: '' });
  });

  it('refuses an empty change', () => {
    const result = UpdateRelationshipSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Nothing to change.');
  });

  it('never lets the pair change, and applies the same rules as creating', () => {
    expect(UpdateRelationshipSchema.safeParse({ characterA: A }).success).toBe(false);
    expect(UpdateRelationshipSchema.safeParse({ characterB: B }).success).toBe(false);
    expect(UpdateRelationshipSchema.safeParse({ kind: 'nemesis' }).success).toBe(false);
    expect(UpdateRelationshipSchema.safeParse({ note: 'x'.repeat(NOTE_MAX + 1) }).success).toBe(false);
    expect(UpdateRelationshipSchema.safeParse({ kind: 'ally', accountId: A }).success).toBe(false);
  });
});
