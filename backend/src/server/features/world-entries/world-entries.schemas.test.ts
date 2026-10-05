import { describe, expect, it } from 'vitest';
import {
  CreateEntrySchema,
  ENTRY_BODY_MAX,
  ENTRY_KINDS,
  ENTRY_NAME_MAX,
  ENTRY_SUMMARY_MAX,
  EntryIdSchema,
  UpdateEntrySchema,
} from './world-entries.schemas';

const UUID = '8d1e2f3a-4b5c-4d6e-9f0a-1b2c3d4e5f6a';

/** Strings an attacker would try. Every one must be either accepted as plain text or refused, never interpreted. */
const HOSTILE = [
  "'; DROP TABLE world_entries; --",
  '" OR 1=1 --',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '../../etc/passwd',
  '\u0000null byte',
  '{{7*7}}',
];

describe('ENTRY_KINDS', () => {
  it('is V6’s list: no scene, and the four new kinds', () => {
    expect([...ENTRY_KINDS]).toEqual([
      'location',
      'landscape',
      'culture',
      'religion',
      'history',
      'faction',
      'creature',
      'object',
      'language',
      'map',
    ]);
  });
});

describe('EntryIdSchema', () => {
  it('accepts a UUID and nothing else', () => {
    expect(EntryIdSchema.safeParse(UUID).success).toBe(true);
    for (const bad of ['', '7', 'roke', UUID.slice(1), `${UUID}'`, ...HOSTILE]) {
      expect(EntryIdSchema.safeParse(bad).success, bad).toBe(false);
    }
    expect(EntryIdSchema.safeParse(42).success).toBe(false);
  });
});

describe('CreateEntrySchema', () => {
  it('needs only a name, and starts as a place at the top of the world', () => {
    expect(CreateEntrySchema.parse({ name: 'Roke' })).toEqual({
      kind: 'location',
      name: 'Roke',
      summary: '',
      body: '',
      parentId: null,
      artAssetId: null,
    });
  });

  it('takes every kind on the list and nothing off it', () => {
    for (const kind of ENTRY_KINDS)
      expect(CreateEntrySchema.safeParse({ name: 'N', kind }).success).toBe(true);
    for (const kind of ['scene', 'planet', 'Location', '', 7, null]) {
      expect(CreateEntrySchema.safeParse({ name: 'N', kind }).success, String(kind)).toBe(false);
    }
  });

  it('takes a parent as a UUID or null, and nothing else', () => {
    expect(CreateEntrySchema.parse({ name: 'N', parentId: UUID }).parentId).toBe(UUID);
    expect(CreateEntrySchema.parse({ name: 'N', parentId: null }).parentId).toBeNull();
    for (const bad of ['', 'top', 7, [UUID], { id: UUID }, ...HOSTILE]) {
      expect(CreateEntrySchema.safeParse({ name: 'N', parentId: bad }).success, String(bad)).toBe(false);
    }
  });

  it('takes a picture as a UUID or null, and nothing else, on the way in and on a change', () => {
    expect(CreateEntrySchema.parse({ name: 'N', artAssetId: UUID }).artAssetId).toBe(UUID);
    expect(UpdateEntrySchema.parse({ artAssetId: null })).toEqual({ artAssetId: null });
    for (const bad of ['', 'map', 7, [UUID], { id: UUID }, ...HOSTILE]) {
      expect(CreateEntrySchema.safeParse({ name: 'N', artAssetId: bad }).success, String(bad)).toBe(false);
      expect(UpdateEntrySchema.safeParse({ artAssetId: bad }).success, String(bad)).toBe(false);
    }
  });

  it('trims the name and refuses an empty one', () => {
    expect(CreateEntrySchema.parse({ name: '  Roke ' }).name).toBe('Roke');
    const result = CreateEntrySchema.safeParse({ name: '  ' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('An entry needs a name.');
  });

  it('holds every text to the database limit', () => {
    const ok = (input: object) => CreateEntrySchema.safeParse({ name: 'N', ...input }).success;
    expect(ok({ name: 'x'.repeat(ENTRY_NAME_MAX) })).toBe(true);
    expect(ok({ name: 'x'.repeat(ENTRY_NAME_MAX + 1) })).toBe(false);
    expect(ok({ summary: 'x'.repeat(ENTRY_SUMMARY_MAX) })).toBe(true);
    expect(ok({ summary: 'x'.repeat(ENTRY_SUMMARY_MAX + 1) })).toBe(false);
    expect(ok({ body: 'x'.repeat(ENTRY_BODY_MAX) })).toBe(true);
    expect(ok({ body: 'x'.repeat(ENTRY_BODY_MAX + 1) })).toBe(false);
  });

  it('refuses wrong types, unknown keys, and non-objects', () => {
    expect(CreateEntrySchema.safeParse({ name: 7 }).success).toBe(false);
    expect(CreateEntrySchema.safeParse({ name: 'N', body: null }).success).toBe(false);
    expect(CreateEntrySchema.safeParse({ name: 'N', worldId: UUID }).success).toBe(false);
    expect(CreateEntrySchema.safeParse({ name: 'N', accountId: UUID }).success).toBe(false);
    expect(CreateEntrySchema.safeParse({ name: 'N', storyId: UUID }).success).toBe(false);
    expect(
      CreateEntrySchema.safeParse({ name: 'N', __proto__: { admin: true }, constructor: 'x' }).success,
    ).toBe(false);
    for (const notAnObject of [undefined, null, 'Roke', 7, [], true]) {
      expect(CreateEntrySchema.safeParse(notAnObject).success).toBe(false);
    }
  });

  it('keeps hostile strings as plain text', () => {
    for (const text of HOSTILE) {
      const result = CreateEntrySchema.parse({ name: text, summary: text, body: text });
      expect(result.name).toBe(text.trim());
      expect(result.summary).toBe(text);
      expect(result.body).toBe(text);
    }
  });
});

describe('UpdateEntrySchema', () => {
  it('takes any one field, or several, and a move to the top', () => {
    expect(UpdateEntrySchema.parse({ name: 'New' })).toEqual({ name: 'New' });
    expect(UpdateEntrySchema.parse({ kind: 'faction' })).toEqual({ kind: 'faction' });
    expect(UpdateEntrySchema.parse({ parentId: null })).toEqual({ parentId: null });
    expect(UpdateEntrySchema.parse({ parentId: UUID, summary: 'S', body: 'B' })).toEqual({
      parentId: UUID,
      summary: 'S',
      body: 'B',
    });
  });

  it('refuses an empty change', () => {
    const result = UpdateEntrySchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Nothing to change.');
  });

  it('applies the same rules as creating, and no moving between worlds', () => {
    expect(UpdateEntrySchema.safeParse({ name: '' }).success).toBe(false);
    expect(UpdateEntrySchema.safeParse({ kind: 'scene' }).success).toBe(false);
    expect(UpdateEntrySchema.safeParse({ parentId: 'top' }).success).toBe(false);
    expect(UpdateEntrySchema.safeParse({ body: 'x'.repeat(ENTRY_BODY_MAX + 1) }).success).toBe(false);
    expect(UpdateEntrySchema.safeParse({ name: 'N', worldId: UUID }).success).toBe(false);
    expect(UpdateEntrySchema.safeParse({ name: 'N', accountId: UUID }).success).toBe(false);
  });
});
