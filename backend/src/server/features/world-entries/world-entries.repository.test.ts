import { describe, expect, it, vi } from 'vitest';
import { EntryError } from './world-entries.errors';
import { createEntriesRepository, toEntry, type Queryable } from './world-entries.repository';

/**
 * The repository's own logic, with a fake database: row mapping, the
 * translation of Postgres's refusals, and the default pool. The SQL itself
 * is proven in world-entries.repository.integration.test.ts against a real
 * Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const WORLD = '3c9e1f2a-4b5d-4e6f-8a7b-9c0d1e2f3a4b';
const ID = '8d1e2f3a-4b5c-4d6e-9f0a-1b2c3d4e5f6a';
const PARENT = '9e2f3a4b-5c6d-4e7f-8a0b-2c3d4e5f6a7b';
const ART = 'af3a4b5c-6d7e-4f80-9a1b-3c4d5e6f7a8b';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(result: unknown) {
  const query = vi.fn().mockResolvedValue(result);
  return { db: { query } as unknown as Queryable, query };
}

function refusal(code: string, constraint?: string) {
  return Object.assign(new Error(`refused by ${constraint ?? code}`), { code, constraint });
}

const input = {
  kind: 'location' as const,
  name: 'Roke',
  summary: '',
  body: '',
  parentId: PARENT,
  artAssetId: null,
};

describe('toEntry', () => {
  it('turns a row into camelCase with ISO dates and no account id', () => {
    const created = new Date('2026-10-04T09:00:00Z');
    expect(
      toEntry({
        id: ID,
        world_id: WORLD,
        parent_id: PARENT,
        art_asset_id: ART,
        kind: 'culture',
        name: 'The Kargs',
        summary: 'From the east.',
        body: 'Long.',
        created_at: created,
        updated_at: created,
      }),
    ).toEqual({
      id: ID,
      worldId: WORLD,
      parentId: PARENT,
      artAssetId: ART,
      kind: 'culture',
      name: 'The Kargs',
      summary: 'From the east.',
      body: 'Long.',
      createdAt: '2026-10-04T09:00:00.000Z',
      updatedAt: '2026-10-04T09:00:00.000Z',
    });
  });
});

describe('the repository with a fake database', () => {
  it('turns a parent from another world into parent_not_found, on create and on a move', async () => {
    const { db, query } = fakeDb(undefined);
    query.mockRejectedValue(refusal('23503', 'world_entries_parent_fkey'));
    const repo = createEntriesRepository(db);
    for (const attempt of [
      repo.create(ACCOUNT, WORLD, input),
      repo.update(ACCOUNT, ID, { parentId: PARENT }),
    ]) {
      const error = await attempt.catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(EntryError);
      expect(error).toMatchObject({
        code: 'parent_not_found',
        issues: [{ path: 'parentId', message: 'That entry is not in this world.' }],
      });
    }
  });

  it('turns a picture that is not the account’s into art_not_found, on create and on a change', async () => {
    const { db, query } = fakeDb(undefined);
    query.mockRejectedValue(refusal('23503', 'world_entries_art_fkey'));
    const repo = createEntriesRepository(db);
    for (const attempt of [
      repo.create(ACCOUNT, WORLD, { ...input, artAssetId: ART }),
      repo.update(ACCOUNT, ID, { artAssetId: ART }),
    ]) {
      await expect(attempt).rejects.toMatchObject({
        code: 'art_not_found',
        issues: [{ path: 'artAssetId', message: 'That picture is not in Art Grab.' }],
      });
    }
  });

  it('turns a loop, near or far, into loop', async () => {
    const { db, query } = fakeDb(undefined);
    const repo = createEntriesRepository(db);
    for (const constraint of ['world_entries_no_loops', 'world_entries_not_own_parent']) {
      query.mockRejectedValue(refusal('23514', constraint));
      await expect(repo.update(ACCOUNT, ID, { parentId: PARENT })).rejects.toMatchObject({
        code: 'loop',
        issues: [
          { path: 'parentId', message: 'An entry cannot sit inside itself, or inside anything it holds.' },
        ],
      });
    }
  });

  it('lets every other database error through untouched', async () => {
    const { db, query } = fakeDb(undefined);
    const repo = createEntriesRepository(db);
    for (const other of [
      refusal('23503', 'world_entries_world_fkey'),
      refusal('23514', 'world_entries_name_check'),
      refusal('40P01'),
    ]) {
      query.mockRejectedValue(other);
      await expect(repo.update(ACCOUNT, ID, { name: 'N' })).rejects.toBe(other);
    }
    query.mockRejectedValue('not even an Error');
    await expect(repo.create(ACCOUNT, WORLD, input)).rejects.toBe('not even an Error');
  });

  it('reports a delete that found nothing, even when pg gives no row count', async () => {
    const { db } = fakeDb({ rowCount: null, rows: [] });
    expect(await createEntriesRepository(db).remove(ACCOUNT, ID)).toBe(false);
  });

  it('returns null and empty lists when there are no rows', async () => {
    const { db } = fakeDb({ rows: [] });
    const repo = createEntriesRepository(db);
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(await repo.create(ACCOUNT, WORLD, input)).toBeNull();
    expect(await repo.update(ACCOUNT, ID, { name: 'N' })).toBeNull();
    expect(await repo.list(ACCOUNT, WORLD)).toEqual([]);
    expect(await repo.worldExists(ACCOUNT, WORLD)).toBe(false);
  });

  it('says a world exists when the row is there', async () => {
    const { db, query } = fakeDb({ rows: [{ '?column?': 1 }] });
    expect(await createEntriesRepository(db).worldExists(ACCOUNT, WORLD)).toBe(true);
    expect(query.mock.calls[0]![1]).toEqual([WORLD, ACCOUNT]);
  });

  it('sends an unset field as null, and says whether the parent or the picture is being changed', async () => {
    const { db, query } = fakeDb({ rows: [] });
    const repo = createEntriesRepository(db);
    await repo.update(ACCOUNT, ID, { summary: '' });
    expect(query.mock.calls[0]![1]).toEqual([ID, ACCOUNT, null, null, '', null, false, null, false, null]);
    await repo.update(ACCOUNT, ID, { parentId: null });
    expect(query.mock.calls[1]![1]).toEqual([ID, ACCOUNT, null, null, null, null, true, null, false, null]);
    await repo.update(ACCOUNT, ID, { artAssetId: null });
    expect(query.mock.calls[2]![1]).toEqual([ID, ACCOUNT, null, null, null, null, false, null, true, null]);
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createEntriesRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([ID, ACCOUNT]);
  });
});
