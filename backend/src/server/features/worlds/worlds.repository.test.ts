import { describe, expect, it, vi } from 'vitest';
import { createWorldsRepository, toWorld, type Queryable } from './worlds.repository';

/**
 * The repository's own logic, with a fake database: row mapping and the
 * default pool. The SQL itself is proven in
 * worlds.repository.integration.test.ts against a real Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const ID = '3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(result: unknown) {
  const query = vi.fn().mockResolvedValue(result);
  return { db: { query } as unknown as Queryable, query };
}

describe('toWorld', () => {
  it('turns a row into camelCase with ISO dates and no account id', () => {
    const created = new Date('2026-10-04T09:00:00Z');
    expect(
      toWorld({
        id: ID,
        name: 'Earthsea',
        description: 'Islands.',
        rules: 'True names.',
        entry_count: 4,
        story_count: 2,
        created_at: created,
        updated_at: created,
      }),
    ).toEqual({
      id: ID,
      name: 'Earthsea',
      description: 'Islands.',
      rules: 'True names.',
      entryCount: 4,
      storyCount: 2,
      createdAt: '2026-10-04T09:00:00.000Z',
      updatedAt: '2026-10-04T09:00:00.000Z',
    });
  });
});

describe('the repository with a fake database', () => {
  it('reports a delete that found nothing, even when pg gives no row count', async () => {
    const { db } = fakeDb({ rowCount: null, rows: [] });
    expect(await createWorldsRepository(db).remove(ACCOUNT, ID)).toBe(false);
  });

  it('returns null from get and update, and empty lists, when there are no rows', async () => {
    const { db } = fakeDb({ rows: [] });
    const repo = createWorldsRepository(db);
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(await repo.update(ACCOUNT, ID, { name: 'W' })).toBeNull();
    expect(await repo.list(ACCOUNT)).toEqual([]);
    expect(await repo.stories(ACCOUNT, ID)).toEqual([]);
  });

  it('sends an unset field as null so COALESCE keeps the stored value', async () => {
    const { db, query } = fakeDb({ rows: [] });
    await createWorldsRepository(db).update(ACCOUNT, ID, { rules: '' });
    expect(query.mock.calls[0]![1]).toEqual([ID, ACCOUNT, null, null, '']);
  });

  it('lets a database error through untouched', async () => {
    const broken = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    const { db, query } = fakeDb(undefined);
    query.mockRejectedValue(broken);
    await expect(
      createWorldsRepository(db).create(ACCOUNT, { name: 'W', description: '', rules: '' }),
    ).rejects.toBe(broken);
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createWorldsRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([ID, ACCOUNT]);
  });
});
