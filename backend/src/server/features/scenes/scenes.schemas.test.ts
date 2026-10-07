import { describe, expect, it } from 'vitest';
import {
  CreateSceneSchema,
  ORDER_MAX,
  SCENE_BODY_MAX,
  SCENE_GOAL_MAX,
  SCENE_LOCATION_MAX,
  SCENE_SUMMARY_MAX,
  SCENE_TITLE_MAX,
  SCENE_STATUSES,
  SceneIdSchema,
  SceneOrderSchema,
  TENSION_MAX,
  TENSION_MIN,
  UpdateSceneSchema,
} from './scenes.schemas';

const UUID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const OTHER = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';

/** Strings an attacker would try. Every one must be either accepted as plain text or refused, never interpreted. */
const HOSTILE = [
  "'; DROP TABLE scenes; --",
  '" OR 1=1 --',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '../../etc/passwd',
  '\u0000null byte',
  '{{7*7}}',
];

const blank = {
  title: '',
  summary: '',
  goal: '',
  location: '',
  povCharacterId: null,
  tension: null,
  status: null,
  body: '',
};

describe('SceneIdSchema', () => {
  it('accepts a UUID and nothing else', () => {
    expect(SceneIdSchema.safeParse(UUID).success).toBe(true);
    for (const bad of ['', '7', 'seven', UUID.slice(1), `${UUID}'`, ...HOSTILE]) {
      expect(SceneIdSchema.safeParse(bad).success, bad).toBe(false);
    }
    expect(SceneIdSchema.safeParse(42).success).toBe(false);
    expect(SceneIdSchema.safeParse({ id: UUID }).success).toBe(false);
  });
});

describe('CreateSceneSchema', () => {
  it('needs nothing and fills in the defaults', () => {
    expect(CreateSceneSchema.parse({})).toEqual(blank);
  });

  it('takes a status as one of five words, or none, and nothing else', () => {
    for (const status of SCENE_STATUSES) expect(CreateSceneSchema.parse({ status }).status).toBe(status);
    expect(CreateSceneSchema.parse({ status: null }).status).toBeNull();
    expect(UpdateSceneSchema.parse({ status: null })).toEqual({ status: null });
    for (const bad of [
      'Done',
      'draft',
      '',
      "done'; DROP TABLE scenes; --",
      3,
      true,
      ['done'],
      { status: 'done' },
    ]) {
      const parsed = UpdateSceneSchema.safeParse({ status: bad });
      expect(parsed.success, JSON.stringify(bad)).toBe(false);
      expect(parsed.error?.issues[0]?.message).toBe(
        'A status is to do, in progress, first draft, revised or done.',
      );
    }
    expect(SCENE_STATUSES).toEqual(['to_do', 'in_progress', 'first_draft', 'revised', 'done']);
  });

  it('trims the title and the location, and lets them be empty', () => {
    const parsed = CreateSceneSchema.parse({ title: '  The lane ', location: ' Glade ' });
    expect(parsed.title).toBe('The lane');
    expect(parsed.location).toBe('Glade');
    expect(CreateSceneSchema.parse({ title: '   ' }).title).toBe('');
  });

  it('keeps the body exactly as typed: whitespace is the writer’s', () => {
    expect(CreateSceneSchema.parse({ body: '  Two spaces.\n\nA paragraph.  ' }).body).toBe(
      '  Two spaces.\n\nA paragraph.  ',
    );
  });

  it('holds every text to the database limit, naming the field', () => {
    const ok = (input: object) => CreateSceneSchema.safeParse(input).success;
    expect(ok({ title: 'x'.repeat(SCENE_TITLE_MAX) })).toBe(true);
    expect(ok({ title: 'x'.repeat(SCENE_TITLE_MAX + 1) })).toBe(false);
    expect(ok({ summary: 'x'.repeat(SCENE_SUMMARY_MAX) })).toBe(true);
    expect(ok({ summary: 'x'.repeat(SCENE_SUMMARY_MAX + 1) })).toBe(false);
    expect(ok({ goal: 'x'.repeat(SCENE_GOAL_MAX) })).toBe(true);
    expect(ok({ goal: 'x'.repeat(SCENE_GOAL_MAX + 1) })).toBe(false);
    expect(ok({ location: 'x'.repeat(SCENE_LOCATION_MAX) })).toBe(true);
    expect(ok({ location: 'x'.repeat(SCENE_LOCATION_MAX + 1) })).toBe(false);
    expect(ok({ body: 'x'.repeat(SCENE_BODY_MAX) })).toBe(true);
    const body = CreateSceneSchema.safeParse({ body: 'x'.repeat(SCENE_BODY_MAX + 1) });
    expect(body.success).toBe(false);
    if (!body.success) {
      expect(body.error.issues[0]?.path).toEqual(['body']);
      expect(body.error.issues[0]?.message).toBe(`A scene is at most ${SCENE_BODY_MAX} characters.`);
    }
  });

  it('takes tension as a whole number from 1 to 5, or null', () => {
    for (let tension = TENSION_MIN; tension <= TENSION_MAX; tension++) {
      expect(CreateSceneSchema.parse({ tension }).tension).toBe(tension);
    }
    expect(CreateSceneSchema.parse({ tension: null }).tension).toBeNull();
    for (const bad of [0, 6, 2.5, '3', -1, Number.NaN, Number.POSITIVE_INFINITY, true, [3]]) {
      const result = CreateSceneSchema.safeParse({ tension: bad });
      expect(result.success, String(bad)).toBe(false);
      if (!result.success)
        expect(result.error.issues[0]?.message).toBe('Tension is a whole number from 1 to 5.');
    }
  });

  it('takes a point-of-view character as a UUID or null', () => {
    expect(CreateSceneSchema.parse({ povCharacterId: UUID }).povCharacterId).toBe(UUID);
    expect(CreateSceneSchema.parse({ povCharacterId: null }).povCharacterId).toBeNull();
    for (const bad of ['Wren', 7, UUID.slice(1), ...HOSTILE]) {
      expect(CreateSceneSchema.safeParse({ povCharacterId: bad }).success, String(bad)).toBe(false);
    }
  });

  it('refuses wrong types, unknown keys, and non-objects', () => {
    expect(CreateSceneSchema.safeParse({ title: 7 }).success).toBe(false);
    expect(CreateSceneSchema.safeParse({ body: ['text'] }).success).toBe(false);
    expect(CreateSceneSchema.safeParse({ summary: null }).success).toBe(false);
    expect(CreateSceneSchema.safeParse({ position: 1 }).success).toBe(false);
    expect(CreateSceneSchema.safeParse({ wordCount: 10 }).success).toBe(false);
    expect(CreateSceneSchema.safeParse({ chapterId: UUID }).success).toBe(false);
    expect(CreateSceneSchema.safeParse({ storyId: UUID }).success).toBe(false);
    expect(CreateSceneSchema.safeParse({ accountId: UUID }).success).toBe(false);
    expect(CreateSceneSchema.safeParse({ id: UUID }).success).toBe(false);
    expect(CreateSceneSchema.safeParse({ __proto__: { admin: true }, constructor: 'x' }).success).toBe(false);
    for (const notAnObject of [undefined, null, 'One', 7, [], true]) {
      expect(CreateSceneSchema.safeParse(notAnObject).success).toBe(false);
    }
  });

  it('keeps hostile strings as plain text: prose is just prose', () => {
    for (const text of HOSTILE) {
      const result = CreateSceneSchema.parse({
        title: text,
        summary: text,
        goal: text,
        location: text,
        body: text,
      });
      expect(result.title).toBe(text.trim());
      expect(result.location).toBe(text.trim());
      expect(result.summary).toBe(text);
      expect(result.goal).toBe(text);
      expect(result.body).toBe(text);
    }
  });
});

describe('UpdateSceneSchema', () => {
  it('takes any one field, or several, including a move', () => {
    expect(UpdateSceneSchema.parse({ body: 'New words.' })).toEqual({ body: 'New words.' });
    expect(UpdateSceneSchema.parse({ tension: 4 })).toEqual({ tension: 4 });
    expect(UpdateSceneSchema.parse({ tension: null, povCharacterId: null })).toEqual({
      tension: null,
      povCharacterId: null,
    });
    expect(UpdateSceneSchema.parse({ chapterId: UUID })).toEqual({ chapterId: UUID });
    expect(UpdateSceneSchema.parse({ title: 'T', summary: 'S', goal: 'G', location: 'L' })).toEqual({
      title: 'T',
      summary: 'S',
      goal: 'G',
      location: 'L',
    });
  });

  it('refuses an empty change', () => {
    const result = UpdateSceneSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Nothing to change.');
  });

  it('applies the same rules as creating, and never takes the position, the words or the story', () => {
    expect(UpdateSceneSchema.safeParse({ title: 'x'.repeat(SCENE_TITLE_MAX + 1) }).success).toBe(false);
    expect(UpdateSceneSchema.safeParse({ body: 'x'.repeat(SCENE_BODY_MAX + 1) }).success).toBe(false);
    expect(UpdateSceneSchema.safeParse({ tension: 9 }).success).toBe(false);
    expect(UpdateSceneSchema.safeParse({ povCharacterId: 'Wren' }).success).toBe(false);
    expect(UpdateSceneSchema.safeParse({ chapterId: null }).success).toBe(false);
    expect(UpdateSceneSchema.safeParse({ chapterId: 'two' }).success).toBe(false);
    expect(UpdateSceneSchema.safeParse({ title: 'T', position: 2 }).success).toBe(false);
    expect(UpdateSceneSchema.safeParse({ title: 'T', wordCount: 5 }).success).toBe(false);
    expect(UpdateSceneSchema.safeParse({ title: 'T', storyId: UUID }).success).toBe(false);
    expect(UpdateSceneSchema.safeParse({ title: 'T', accountId: UUID }).success).toBe(false);
  });
});

describe('SceneOrderSchema', () => {
  it('takes a list of UUIDs', () => {
    expect(SceneOrderSchema.parse({ order: [UUID] })).toEqual({ order: [UUID] });
    expect(SceneOrderSchema.parse({ order: [OTHER, UUID] })).toEqual({ order: [OTHER, UUID] });
  });

  it('refuses an empty list, a list that is too long, and anything that is not a UUID', () => {
    const empty = SceneOrderSchema.safeParse({ order: [] });
    expect(empty.success).toBe(false);
    if (!empty.success) expect(empty.error.issues[0]?.message).toBe('Nothing to order.');
    expect(SceneOrderSchema.safeParse({ order: Array(ORDER_MAX).fill(UUID) }).success).toBe(true);
    expect(SceneOrderSchema.safeParse({ order: Array(ORDER_MAX + 1).fill(UUID) }).success).toBe(false);
    for (const bad of ['7', 1, null, UUID.slice(1), ...HOSTILE]) {
      expect(SceneOrderSchema.safeParse({ order: [UUID, bad] }).success, String(bad)).toBe(false);
    }
  });

  it('refuses wrong shapes and unknown keys', () => {
    expect(SceneOrderSchema.safeParse({ order: UUID }).success).toBe(false);
    expect(SceneOrderSchema.safeParse({ order: [UUID], chapterId: UUID }).success).toBe(false);
    expect(SceneOrderSchema.safeParse([UUID]).success).toBe(false);
    for (const notAnObject of [undefined, null, 'x', 7, true]) {
      expect(SceneOrderSchema.safeParse(notAnObject).success).toBe(false);
    }
  });
});
