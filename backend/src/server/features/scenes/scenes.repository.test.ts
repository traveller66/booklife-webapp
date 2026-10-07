import { describe, expect, it, vi } from 'vitest';
import { SceneError } from './scenes.errors';
import { createScenesRepository, toScene, toSceneSummary, type Queryable } from './scenes.repository';

/**
 * The repository's own logic, with a fake database: row mapping, the
 * foreign-key translation, the parameters sent, and the default pool. The
 * SQL itself is proven in scenes.repository.integration.test.ts against a
 * real Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const CHAPTER = '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(result: unknown) {
  const query = vi.fn().mockResolvedValue(result);
  return { db: { query } as unknown as Queryable, query };
}

function refusing(error: unknown) {
  const { db } = fakeDb(undefined);
  (db.query as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(error);
  return createScenesRepository(db);
}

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
const when = new Date('2026-10-04T09:00:00Z');
const row = {
  id: ID,
  story_id: STORY,
  chapter_id: CHAPTER,
  position: 2,
  title: 'The lane',
  summary: 'Waiting.',
  goal: 'Patience.',
  location: 'The lane',
  pov_character_id: null,
  tension: 3,
  status: null,
  word_count: 2,
  created_at: when,
  updated_at: when,
};

describe('toSceneSummary and toScene', () => {
  it('turn a row into camelCase with ISO dates and no account id', () => {
    const summary = toSceneSummary(row);
    expect(summary).toEqual({
      id: ID,
      storyId: STORY,
      chapterId: CHAPTER,
      position: 2,
      title: 'The lane',
      summary: 'Waiting.',
      goal: 'Patience.',
      location: 'The lane',
      povCharacterId: null,
      tension: 3,
      status: null,
      wordCount: 2,
      createdAt: '2026-10-04T09:00:00.000Z',
      updatedAt: '2026-10-04T09:00:00.000Z',
    });
    expect(summary).not.toHaveProperty('body');
    expect(toScene({ ...row, body: 'She waited.' })).toEqual({ ...summary, body: 'She waited.' });
  });
});

describe('the repository with a fake database', () => {
  const fk = (constraint: string) =>
    Object.assign(new Error('insert or update on table "scenes" violates foreign key constraint'), {
      code: '23503',
      constraint,
    });

  it('translates the chapter key into chapter_not_found, naming the field', async () => {
    const repo = refusing(fk('scenes_chapter_fkey'));
    await expect(repo.update(ACCOUNT, ID, { chapterId: CHAPTER })).rejects.toMatchObject({
      code: 'chapter_not_found',
      message: 'That chapter is not in this story.',
      issues: [{ path: 'chapterId', message: 'That chapter is not in this story.' }],
    });
    await expect(repo.update(ACCOUNT, ID, { chapterId: CHAPTER })).rejects.toBeInstanceOf(SceneError);
  });

  it('translates the point-of-view key into character_not_found, on create and update', async () => {
    const repo = refusing(fk('scenes_pov_fkey'));
    await expect(repo.create(ACCOUNT, CHAPTER, { ...blank, povCharacterId: ID })).rejects.toMatchObject({
      code: 'character_not_found',
      issues: [{ path: 'povCharacterId', message: 'That character is not in this story.' }],
    });
    await expect(repo.update(ACCOUNT, ID, { povCharacterId: ID })).rejects.toMatchObject({
      code: 'character_not_found',
    });
  });

  it('lets every other database error through untouched', async () => {
    const otherKey = fk('scenes_story_fkey');
    await expect(refusing(otherKey).create(ACCOUNT, CHAPTER, blank)).rejects.toBe(otherKey);
    const noConstraint = Object.assign(new Error('violates foreign key constraint'), { code: '23503' });
    await expect(refusing(noConstraint).update(ACCOUNT, ID, { title: 'T' })).rejects.toBe(noConstraint);
    const broken = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    await expect(refusing(broken).create(ACCOUNT, CHAPTER, blank)).rejects.toBe(broken);
    await expect(refusing('not even an Error').update(ACCOUNT, ID, { title: 'T' })).rejects.toBe(
      'not even an Error',
    );
  });

  it('returns null from get, create and update, an empty list, and no chapter, when there are no rows', async () => {
    const { db } = fakeDb({ rows: [] });
    const repo = createScenesRepository(db);
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(await repo.create(ACCOUNT, CHAPTER, blank)).toBeNull();
    expect(await repo.update(ACCOUNT, ID, { title: 'W' })).toBeNull();
    expect(await repo.list(ACCOUNT, CHAPTER)).toEqual([]);
    expect(await repo.chapterExists(ACCOUNT, CHAPTER)).toBe(false);
  });

  it('says a chapter exists when the row is there', async () => {
    const { db, query } = fakeDb({ rows: [{ '?column?': 1 }] });
    expect(await createScenesRepository(db).chapterExists(ACCOUNT, CHAPTER)).toBe(true);
    expect(query.mock.calls[0]![1]).toEqual([CHAPTER, ACCOUNT]);
  });

  it('sends every field of a new scene in order, after the account and the chapter', async () => {
    const { db, query } = fakeDb({ rows: [] });
    await createScenesRepository(db).create(ACCOUNT, CHAPTER, {
      title: 'T',
      summary: 'S',
      goal: 'G',
      location: 'L',
      povCharacterId: ID,
      tension: 4,
      status: 'revised',
      body: 'B',
    });
    expect(query.mock.calls[0]![1]).toEqual([ACCOUNT, CHAPTER, 'T', 'S', 'G', 'L', ID, 4, 'B', 'revised']);
  });

  it('sends an unset field as null, and a set-to-null field as an explicit change', async () => {
    const { db, query } = fakeDb({ rows: [] });
    const repo = createScenesRepository(db);
    await repo.update(ACCOUNT, ID, { summary: 'S', tension: null });
    expect(query.mock.calls[0]![1]).toEqual([
      ID,
      ACCOUNT,
      null,
      'S',
      null,
      null,
      false,
      null,
      true,
      null,
      null,
      null,
      false,
      null,
    ]);
    await repo.update(ACCOUNT, ID, { povCharacterId: STORY, chapterId: CHAPTER, body: '' });
    expect(query.mock.calls[1]![1]).toEqual([
      ID,
      ACCOUNT,
      null,
      null,
      null,
      null,
      true,
      STORY,
      false,
      null,
      '',
      CHAPTER,
      false,
      null,
    ]);
    // A status set, and a status taken away, are both explicit changes.
    await repo.update(ACCOUNT, ID, { status: 'done' });
    expect(query.mock.calls[2]![1]!.slice(-2)).toEqual([true, 'done']);
    await repo.update(ACCOUNT, ID, { status: null });
    expect(query.mock.calls[3]![1]!.slice(-2)).toEqual([true, null]);
  });

  it('sends the order as one array parameter and reports the rows renumbered', async () => {
    const { db, query } = fakeDb({ rowCount: 2 });
    expect(await createScenesRepository(db).reorder(ACCOUNT, CHAPTER, [STORY, ID])).toBe(2);
    expect(query.mock.calls[0]![1]).toEqual([CHAPTER, ACCOUNT, [STORY, ID]]);
  });

  it('reports a delete or a reorder that changed nothing, even when pg gives no row count', async () => {
    const { db } = fakeDb({ rowCount: null, rows: [] });
    expect(await createScenesRepository(db).remove(ACCOUNT, ID)).toBe(false);
    expect(await createScenesRepository(db).reorder(ACCOUNT, CHAPTER, [ID])).toBe(0);
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createScenesRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([ID, ACCOUNT]);
  });
});
