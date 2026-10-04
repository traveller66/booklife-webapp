import { describe, expect, it } from 'vitest';
import { BEAT_NOTE_MAX, BEATS, BeatKeySchema, SaveBeatSchema, StoryIdSchema } from './beats.schemas';

const UUID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

/** Strings an attacker would try. Every one must be either accepted as plain text or refused, never interpreted. */
const HOSTILE = [
  "'; DROP TABLE story_beats; --",
  '" OR 1=1 --',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '../../etc/passwd',
  '\u0000null byte',
  '{{7*7}}',
];

describe('the beat list', () => {
  it('has the fifteen beats of three acts, in reading order, each once', () => {
    expect(BEATS).toHaveLength(15);
    expect(new Set(BEATS).size).toBe(15);
    expect(BEATS[0]).toBe('opening_image');
    expect(BEATS[7]).toBe('fun_and_games');
    expect(BEATS[14]).toBe('final_image');
  });
});

describe('StoryIdSchema and BeatKeySchema', () => {
  it('accept a UUID and a key on the list, and nothing else', () => {
    expect(StoryIdSchema.safeParse(UUID).success).toBe(true);
    for (const bad of ['', '7', UUID.slice(1), ...HOSTILE])
      expect(StoryIdSchema.safeParse(bad).success, bad).toBe(false);
    for (const beat of BEATS) expect(BeatKeySchema.safeParse(beat).success).toBe(true);
    for (const bad of ['', 'Catalyst', 'inciting_incident', 'opening-image', 7, null, ...HOSTILE]) {
      expect(BeatKeySchema.safeParse(bad).success, String(bad)).toBe(false);
    }
  });
});

describe('SaveBeatSchema', () => {
  it('takes a note, a scene, or both, and lets the scene be cleared', () => {
    expect(SaveBeatSchema.parse({ note: 'The cyclone.' })).toEqual({ note: 'The cyclone.' });
    expect(SaveBeatSchema.parse({ sceneId: UUID })).toEqual({ sceneId: UUID });
    expect(SaveBeatSchema.parse({ sceneId: null })).toEqual({ sceneId: null });
    expect(SaveBeatSchema.parse({ note: '', sceneId: UUID })).toEqual({ note: '', sceneId: UUID });
  });

  it('refuses an empty save', () => {
    const result = SaveBeatSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Nothing to save.');
  });

  it('holds the note to the database limit, naming the field', () => {
    expect(SaveBeatSchema.safeParse({ note: 'x'.repeat(BEAT_NOTE_MAX) }).success).toBe(true);
    const result = SaveBeatSchema.safeParse({ note: 'x'.repeat(BEAT_NOTE_MAX + 1) });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['note']);
      expect(result.error.issues[0]?.message).toBe(`A note is at most ${BEAT_NOTE_MAX} characters.`);
    }
  });

  it('refuses wrong types, unknown keys, and non-objects', () => {
    expect(SaveBeatSchema.safeParse({ note: 7 }).success).toBe(false);
    expect(SaveBeatSchema.safeParse({ note: ['x'] }).success).toBe(false);
    expect(SaveBeatSchema.safeParse({ sceneId: 'the lane' }).success).toBe(false);
    expect(SaveBeatSchema.safeParse({ sceneId: 7 }).success).toBe(false);
    expect(SaveBeatSchema.safeParse({ note: 'x', beat: 'catalyst' }).success).toBe(false);
    expect(SaveBeatSchema.safeParse({ note: 'x', storyId: UUID }).success).toBe(false);
    expect(SaveBeatSchema.safeParse({ note: 'x', accountId: UUID }).success).toBe(false);
    expect(
      SaveBeatSchema.safeParse({ note: 'x', __proto__: { admin: true }, constructor: 'x' }).success,
    ).toBe(false);
    for (const notAnObject of [undefined, null, 'x', 7, [], true]) {
      expect(SaveBeatSchema.safeParse(notAnObject).success).toBe(false);
    }
  });

  it('keeps hostile strings as plain text: a note is just a note', () => {
    for (const text of HOSTILE) expect(SaveBeatSchema.parse({ note: text }).note).toBe(text);
  });
});
