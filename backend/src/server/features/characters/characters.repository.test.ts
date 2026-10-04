import { describe, expect, it, vi } from 'vitest';
import { CharacterError } from './characters.errors';
import { createCharactersRepository, toCharacter, type Queryable } from './characters.repository';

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

const input = { name: 'Wren', role: 'protagonist' as const, traits: '', backstory: '', arc: '', notes: '' };

describe('toCharacter', () => {
  it('turns a row into camelCase with ISO dates and no account id', () => {
    const created = new Date('2026-10-04T09:00:00Z');
    expect(
      toCharacter({
        id: ID,
        story_id: STORY,
        name: 'Wren',
        role: 'protagonist',
        traits: 'Quick, kind.',
        backstory: '',
        arc: '',
        notes: '',
        created_at: created,
        updated_at: created,
      }),
    ).toEqual({
      id: ID,
      storyId: STORY,
      name: 'Wren',
      role: 'protagonist',
      traits: 'Quick, kind.',
      backstory: '',
      arc: '',
      notes: '',
      createdAt: '2026-10-04T09:00:00.000Z',
      updatedAt: '2026-10-04T09:00:00.000Z',
    });
  });
});

describe('the repository with a fake database', () => {
  it('translates a foreign-key refusal on create into not_found: no such story', async () => {
    const refused = Object.assign(new Error('insert or update on table "characters" violates foreign key'), {
      code: '23503',
    });
    const { db } = fakeDb(undefined);
    (db.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(refused);
    const repo = createCharactersRepository(db);
    await expect(repo.create(ACCOUNT, STORY, input)).rejects.toMatchObject({
      code: 'not_found',
      message: 'No such story.',
    });
    await expect(repo.create(ACCOUNT, STORY, input)).rejects.toBeInstanceOf(CharacterError);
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

  it('returns null from get and update, an empty list, and no story, when there are no rows', async () => {
    const { db } = fakeDb({ rows: [] });
    const repo = createCharactersRepository(db);
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(await repo.update(ACCOUNT, ID, { name: 'W' })).toBeNull();
    expect(await repo.list(ACCOUNT, STORY)).toEqual([]);
    expect(await repo.storyExists(ACCOUNT, STORY)).toBe(false);
  });

  it('says a story exists when the row is there', async () => {
    const { db, query } = fakeDb({ rows: [{ '?column?': 1 }] });
    expect(await createCharactersRepository(db).storyExists(ACCOUNT, STORY)).toBe(true);
    expect(query.mock.calls[0]![1]).toEqual([STORY, ACCOUNT]);
  });

  it('sends an unset field as null so COALESCE keeps the stored value', async () => {
    const { db, query } = fakeDb({ rows: [] });
    await createCharactersRepository(db).update(ACCOUNT, ID, { role: 'minor', notes: '' });
    const params = query.mock.calls[0]![1] as unknown[];
    expect(params).toEqual([ID, ACCOUNT, null, 'minor', null, null, null, '']);
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createCharactersRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([ID, ACCOUNT]);
  });
});
