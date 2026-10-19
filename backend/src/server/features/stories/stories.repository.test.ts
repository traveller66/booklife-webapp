import { describe, expect, it, vi } from 'vitest';
import { StoryError } from './stories.errors';
import { createStoriesRepository, toStory, type Queryable } from './stories.repository';

/**
 * The repository's own logic, with a fake database: row mapping, the
 * foreign-key translation, and the default pool. The SQL itself is proven in
 * stories.repository.integration.test.ts against a real Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(result: unknown) {
  const query = vi.fn().mockResolvedValue(result);
  return { db: { query } as unknown as Queryable, query };
}

describe('toStory', () => {
  it('turns a row into camelCase with ISO dates and no account id', () => {
    const created = new Date('2026-10-03T20:00:00Z');
    expect(
      toStory({
        id: ID,
        world_id: null,
        title: 'Mist',
        kind: 'novel',
        status: 'idea',
        synopsis: '',
        target_words: 80000,
        chapter_count: 3,
        word_count: 1200,
        archived_at: null,
        created_at: created,
        updated_at: created,
      }),
    ).toEqual({
      id: ID,
      worldId: null,
      title: 'Mist',
      kind: 'novel',
      status: 'idea',
      synopsis: '',
      targetWords: 80000,
      chapterCount: 3,
      wordCount: 1200,
      archivedAt: null,
      createdAt: '2026-10-03T20:00:00.000Z',
      updatedAt: '2026-10-03T20:00:00.000Z',
    });
  });

  it('keeps the archive date when there is one', () => {
    const when = new Date('2026-10-04T08:00:00Z');
    const story = toStory({
      id: ID,
      world_id: ID,
      title: 'T',
      kind: 'other',
      status: 'finished',
      synopsis: 'S',
      target_words: null,
      chapter_count: 0,
      word_count: 0,
      archived_at: when,
      created_at: when,
      updated_at: when,
    });
    expect(story.archivedAt).toBe('2026-10-04T08:00:00.000Z');
    expect(story.worldId).toBe(ID);
  });
});

describe('the repository with a fake database', () => {
  it('translates a foreign-key refusal into world_not_found, on create and update', async () => {
    const refused = Object.assign(new Error('insert or update on table "stories" violates foreign key'), {
      code: '23503',
    });
    const { db } = fakeDb(undefined);
    (db.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(refused);
    const repo = createStoriesRepository(db);
    const input = {
      title: 'T',
      kind: 'novel' as const,
      status: 'idea' as const,
      synopsis: '',
      worldId: ID,
      targetWords: null,
    };
    await expect(repo.create(ACCOUNT, input)).rejects.toMatchObject({
      code: 'world_not_found',
      issues: [{ path: 'worldId' }],
    });
    await expect(repo.update(ACCOUNT, ID, { worldId: ID })).rejects.toBeInstanceOf(StoryError);
  });

  it('lets every other database error through untouched', async () => {
    const { db } = fakeDb(undefined);
    const broken = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    (db.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(broken);
    const repo = createStoriesRepository(db);
    await expect(
      repo.create(ACCOUNT, {
        title: 'T',
        kind: 'novel',
        status: 'idea',
        synopsis: '',
        worldId: null,
        targetWords: null,
      }),
    ).rejects.toBe(broken);
    (db.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue('not even an Error');
    await expect(repo.update(ACCOUNT, ID, { title: 'T' })).rejects.toBe('not even an Error');
  });

  it('reports a delete that found nothing, even when pg gives no row count', async () => {
    const { db } = fakeDb({ rowCount: null, rows: [] });
    expect(await createStoriesRepository(db).remove(ACCOUNT, ID, 'keep')).toBe(false);
  });

  it('deletes the cast first only when asked, in the one statement', async () => {
    const { db, query } = fakeDb({ rowCount: 1, rows: [] });
    const repo = createStoriesRepository(db);
    expect(await repo.remove(ACCOUNT, ID, 'keep')).toBe(true);
    expect(query.mock.calls[0]![1]).toEqual([ID, ACCOUNT, false]);
    expect(String(query.mock.calls[0]![0])).toMatch(/DELETE FROM characters[\s\S]*DELETE FROM stories/);
    await repo.remove(ACCOUNT, ID, 'delete');
    expect(query.mock.calls[1]![1]).toEqual([ID, ACCOUNT, true]);
  });

  it('returns null from get and update when there is no row', async () => {
    const { db } = fakeDb({ rows: [] });
    const repo = createStoriesRepository(db);
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(await repo.update(ACCOUNT, ID, { title: 'T' })).toBeNull();
  });

  it('sends an unset field as null and a set-to-null field as an explicit change', async () => {
    const { db, query } = fakeDb({ rows: [] });
    await createStoriesRepository(db).update(ACCOUNT, ID, { worldId: null, archived: false });
    const params = query.mock.calls[0]![1] as unknown[];
    expect(params).toEqual([ID, ACCOUNT, null, null, null, null, true, null, true, false, false, null]);
    await createStoriesRepository(db).update(ACCOUNT, ID, { targetWords: 90000 });
    expect((query.mock.calls[1]![1] as unknown[]).slice(10)).toEqual([true, 90000]);
    await createStoriesRepository(db).update(ACCOUNT, ID, { targetWords: null });
    expect((query.mock.calls[2]![1] as unknown[]).slice(10)).toEqual([true, null]);
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createStoriesRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([ID, ACCOUNT]);
  });
});
