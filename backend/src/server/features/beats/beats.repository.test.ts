import { describe, expect, it, vi } from 'vitest';
import { BeatError } from './beats.errors';
import { createBeatsRepository, toStoryBeat, type Queryable } from './beats.repository';

/**
 * The repository's own logic, with a fake database: row mapping, the
 * foreign-key translation, the parameters sent, and the default pool. The
 * SQL itself is proven in beats.repository.integration.test.ts against a
 * real Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const SCENE = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const ID = '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(result: unknown) {
  const query = vi.fn().mockResolvedValue(result);
  return { db: { query } as unknown as Queryable, query };
}

function refusing(error: unknown) {
  const { db } = fakeDb(undefined);
  (db.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(error);
  return createBeatsRepository(db);
}

describe('toStoryBeat', () => {
  it('turns a row into camelCase with ISO dates and no account id', () => {
    const when = new Date('2026-10-04T09:00:00Z');
    expect(
      toStoryBeat({
        id: ID,
        story_id: STORY,
        beat: 'catalyst',
        note: 'The cyclone.',
        scene_id: SCENE,
        created_at: when,
        updated_at: when,
      }),
    ).toEqual({
      id: ID,
      storyId: STORY,
      beat: 'catalyst',
      note: 'The cyclone.',
      sceneId: SCENE,
      createdAt: '2026-10-04T09:00:00.000Z',
      updatedAt: '2026-10-04T09:00:00.000Z',
    });
  });
});

describe('the repository with a fake database', () => {
  const fk = (constraint: string) =>
    Object.assign(new Error('insert or update on table "story_beats" violates foreign key constraint'), {
      code: '23503',
      constraint,
    });

  it('translates the scene key into scene_not_found, naming the field', async () => {
    const repo = refusing(fk('story_beats_scene_fkey'));
    await expect(repo.save(ACCOUNT, STORY, 'catalyst', { sceneId: SCENE })).rejects.toMatchObject({
      code: 'scene_not_found',
      message: 'That scene is not in this story.',
      issues: [{ path: 'sceneId', message: 'That scene is not in this story.' }],
    });
    await expect(repo.save(ACCOUNT, STORY, 'catalyst', { sceneId: SCENE })).rejects.toBeInstanceOf(BeatError);
  });

  it('lets every other database error through untouched', async () => {
    const otherKey = fk('story_beats_story_fkey');
    await expect(refusing(otherKey).save(ACCOUNT, STORY, 'catalyst', { note: 'x' })).rejects.toBe(otherKey);
    const broken = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    await expect(refusing(broken).save(ACCOUNT, STORY, 'catalyst', { note: 'x' })).rejects.toBe(broken);
    await expect(refusing('not even an Error').save(ACCOUNT, STORY, 'catalyst', { note: 'x' })).rejects.toBe(
      'not even an Error',
    );
  });

  it('returns null from save, an empty list, and no story, when there are no rows', async () => {
    const { db } = fakeDb({ rows: [] });
    const repo = createBeatsRepository(db);
    expect(await repo.save(ACCOUNT, STORY, 'catalyst', { note: 'x' })).toBeNull();
    expect(await repo.list(ACCOUNT, STORY)).toEqual([]);
    expect(await repo.storyExists(ACCOUNT, STORY)).toBe(false);
  });

  it('says a story exists when the row is there', async () => {
    const { db, query } = fakeDb({ rows: [{ '?column?': 1 }] });
    expect(await createBeatsRepository(db).storyExists(ACCOUNT, STORY)).toBe(true);
    expect(query.mock.calls[0]![1]).toEqual([STORY, ACCOUNT]);
  });

  it('sends an unset note as null, and says whether the scene was given', async () => {
    const { db, query } = fakeDb({ rows: [] });
    const repo = createBeatsRepository(db);
    await repo.save(ACCOUNT, STORY, 'catalyst', { note: 'x' });
    expect(query.mock.calls[0]![1]).toEqual([ACCOUNT, STORY, 'catalyst', 'x', false, null]);
    await repo.save(ACCOUNT, STORY, 'catalyst', { sceneId: SCENE });
    expect(query.mock.calls[1]![1]).toEqual([ACCOUNT, STORY, 'catalyst', null, true, SCENE]);
    await repo.save(ACCOUNT, STORY, 'catalyst', { sceneId: null, note: '' });
    expect(query.mock.calls[2]![1]).toEqual([ACCOUNT, STORY, 'catalyst', '', true, null]);
  });

  it('reports a delete that found nothing, even when pg gives no row count', async () => {
    const { db, query } = fakeDb({ rowCount: null, rows: [] });
    expect(await createBeatsRepository(db).remove(ACCOUNT, STORY, 'catalyst')).toBe(false);
    expect(query.mock.calls[0]![1]).toEqual([STORY, 'catalyst', ACCOUNT]);
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createBeatsRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.list(ACCOUNT, STORY)).toEqual([]);
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([STORY, ACCOUNT]);
  });
});
