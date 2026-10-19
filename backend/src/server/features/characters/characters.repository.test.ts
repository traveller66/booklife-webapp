import { describe, expect, it, vi } from 'vitest';
import { CharacterError } from './characters.errors';
import { createCharactersRepository, toCharacter, toSummary, type Queryable } from './characters.repository';

/**
 * The repository's own logic, with a fake database: row mapping, the
 * foreign-key translation, and the default pool. The SQL itself is proven in
 * characters.repository.integration.test.ts against a real Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(result: unknown) {
  const query = vi.fn().mockResolvedValue(result);
  return { db: { query } as unknown as Queryable, query };
}

const BLANK = {
  traits: '',
  backstory: '',
  arc: '',
  notes: '',
  tagline: '',
  appearance: '',
  voice: '',
  wants: '',
  fears: '',
  wound: '',
  secret: '',
};
const input = { name: 'Wren', role: 'protagonist' as const, ...BLANK };

/** What Postgres says when a key refuses a change. */
const refusal = (constraint: string, table?: string) =>
  Object.assign(new Error(`insert or update on table "characters" violates foreign key "${constraint}"`), {
    code: '23503',
    constraint,
    table,
  });

describe('toCharacter', () => {
  it('turns a row into camelCase with ISO dates and no account id', () => {
    const created = new Date('2026-10-04T09:00:00Z');
    expect(
      toCharacter({
        id: ID,
        story_id: STORY,
        story_title: 'Mist',
        name: 'Wren',
        role: 'protagonist',
        traits: 'Quick, kind.',
        backstory: '',
        arc: '',
        notes: '',
        tagline: 'A pixie who clears the mist.',
        appearance: 'Small, sharp-eyed.',
        voice: '',
        wants: '',
        fears: 'Heights.',
        wound: '',
        secret: '',
        created_at: created,
        updated_at: created,
      }),
    ).toEqual({
      id: ID,
      storyId: STORY,
      storyTitle: 'Mist',
      name: 'Wren',
      role: 'protagonist',
      traits: 'Quick, kind.',
      backstory: '',
      arc: '',
      notes: '',
      tagline: 'A pixie who clears the mist.',
      appearance: 'Small, sharp-eyed.',
      voice: '',
      wants: '',
      fears: 'Heights.',
      wound: '',
      secret: '',
      createdAt: '2026-10-04T09:00:00.000Z',
      updatedAt: '2026-10-04T09:00:00.000Z',
    });
  });

  it('keeps a sketch’s story and title as null', () => {
    const now = new Date();
    const sketch = toCharacter({
      id: ID,
      story_id: null,
      story_title: null,
      name: 'Idea',
      role: 'minor',
      ...BLANK,
      created_at: now,
      updated_at: now,
    });
    expect(sketch.storyId).toBeNull();
    expect(sketch.storyTitle).toBeNull();
  });
});

describe('toSummary', () => {
  it('keeps who, where and the line, with the story’s put-away flag', () => {
    const now = new Date('2026-10-18T09:00:00Z');
    expect(
      toSummary({
        id: ID,
        story_id: STORY,
        story_title: 'Mist',
        story_archived: true,
        name: 'Wren',
        role: 'minor',
        tagline: 'A line.',
        created_at: now,
        updated_at: now,
      }),
    ).toEqual({
      id: ID,
      storyId: STORY,
      storyTitle: 'Mist',
      storyArchived: true,
      name: 'Wren',
      role: 'minor',
      tagline: 'A line.',
      createdAt: '2026-10-18T09:00:00.000Z',
      updatedAt: '2026-10-18T09:00:00.000Z',
    });
  });
});

describe('the repository with a fake database', () => {
  it('translates the story key refusing a create or a move into story_not_found, on storyId', async () => {
    const { db } = fakeDb(undefined);
    (db.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(refusal('characters_story_fkey'));
    const repo = createCharactersRepository(db);
    await expect(repo.create(ACCOUNT, STORY, input)).rejects.toMatchObject({
      code: 'story_not_found',
      message: 'That story is not on your shelf.',
      issues: [{ path: 'storyId', message: 'That story is not on your shelf.' }],
    });
    await expect(repo.create(ACCOUNT, STORY, input)).rejects.toBeInstanceOf(CharacterError);
    await expect(repo.update(ACCOUNT, ID, { storyId: STORY })).rejects.toMatchObject({
      code: 'story_not_found',
    });
  });

  it('translates any other key refusing a move into in_story, naming what holds them', async () => {
    const { db } = fakeDb(undefined);
    const repo = createCharactersRepository(db);
    const cases: Array<[string, string | undefined, string]> = [
      ['scenes_pov_fkey', 'scenes', 'A scene is told from their point of view. Change that scene first.'],
      [
        'character_relationships_character_a_story_id_account_id_fkey',
        'character_relationships',
        'They are tied to someone in the cast. Remove the tie first.',
      ],
      [
        'art_assets_character_fkey',
        'art_assets',
        'A picture shows them. Move the picture, or untie it from them, first.',
      ],
      ['some_future_fkey', 'some_table', 'They are still part of their story. Untie them from it first.'],
      ['some_future_fkey', undefined, 'They are still part of their story. Untie them from it first.'],
    ];
    for (const [constraint, table, why] of cases) {
      (db.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(refusal(constraint, table));
      await expect(repo.update(ACCOUNT, ID, { storyId: null }), constraint).rejects.toMatchObject({
        code: 'in_story',
        message: 'They are still part of their story.',
        issues: [{ path: 'storyId', message: why }],
      });
    }
  });

  it('lets every other database error through untouched', async () => {
    const { db } = fakeDb(undefined);
    const broken = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    (db.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(broken);
    const repo = createCharactersRepository(db);
    await expect(repo.create(ACCOUNT, STORY, input)).rejects.toBe(broken);
    (db.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue('not even an Error');
    await expect(repo.create(ACCOUNT, STORY, input)).rejects.toBe('not even an Error');
    await expect(repo.update(ACCOUNT, ID, { name: 'W' })).rejects.toBe('not even an Error');
  });

  it('reports a delete that found nothing, even when pg gives no row count', async () => {
    const { db } = fakeDb({ rowCount: null, rows: [] });
    expect(await createCharactersRepository(db).remove(ACCOUNT, ID)).toBe(false);
  });

  it('returns null from get and update, empty lists, and no story, when there are no rows', async () => {
    const { db } = fakeDb({ rows: [] });
    const repo = createCharactersRepository(db);
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(await repo.update(ACCOUNT, ID, { name: 'W' })).toBeNull();
    expect(await repo.list(ACCOUNT, STORY)).toEqual([]);
    expect(await repo.listAll(ACCOUNT)).toEqual([]);
    expect(await repo.storyExists(ACCOUNT, STORY)).toBe(false);
  });

  it('says a story exists when the row is there', async () => {
    const { db, query } = fakeDb({ rows: [{ '?column?': 1 }] });
    expect(await createCharactersRepository(db).storyExists(ACCOUNT, STORY)).toBe(true);
    expect(query.mock.calls[0]![1]).toEqual([STORY, ACCOUNT]);
  });

  it('sends an unset field as null so COALESCE keeps the stored value, and the story only when given', async () => {
    const { db, query } = fakeDb({ rows: [] });
    const repo = createCharactersRepository(db);
    await repo.update(ACCOUNT, ID, { role: 'minor', notes: '', wound: 'Lost the lighthouse.' });
    expect(query.mock.calls[0]![1]).toEqual([
      ID,
      ACCOUNT,
      null,
      'minor',
      null,
      null,
      null,
      '',
      null,
      null,
      null,
      null,
      null,
      'Lost the lighthouse.',
      null,
      false,
      null,
    ]);
    await repo.update(ACCOUNT, ID, { storyId: null });
    expect((query.mock.calls[1]![1] as unknown[]).slice(-2)).toEqual([true, null]);
    await repo.update(ACCOUNT, ID, { storyId: STORY });
    expect((query.mock.calls[2]![1] as unknown[]).slice(-2)).toEqual([true, STORY]);
  });

  it('creates a sketch with no story when given null', async () => {
    const { db, query } = fakeDb({ rows: [] });
    await createCharactersRepository(db)
      .create(ACCOUNT, null, input)
      .catch(() => undefined);
    expect((query.mock.calls[0]![1] as unknown[]).slice(0, 3)).toEqual([ACCOUNT, null, 'Wren']);
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createCharactersRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([ID, ACCOUNT]);
  });
});
