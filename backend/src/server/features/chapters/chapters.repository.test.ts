import { describe, expect, it, vi } from 'vitest';
import type { SceneSummary } from '../scenes/scenes.repository';
import {
  assembleManuscript,
  assembleProse,
  createChaptersRepository,
  toChapter,
  type Chapter,
  type Queryable,
} from './chapters.repository';

/**
 * The repository's own logic, with a fake database: row mapping, the
 * manuscript assembly, the parameters sent, and the default pool. The SQL
 * itself is proven in chapters.repository.integration.test.ts against a real
 * Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const OTHER = '9c8b7a6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(result: unknown) {
  const query = vi.fn().mockResolvedValue(result);
  return { db: { query } as unknown as Queryable, query };
}

const when = new Date('2026-10-04T09:00:00Z');
const chapter = (id: string, position: number): Chapter => ({
  id,
  storyId: STORY,
  position,
  title: '',
  summary: '',
  createdAt: when.toISOString(),
  updatedAt: when.toISOString(),
});
const scene = (id: string, chapterId: string, position: number, wordCount: number): SceneSummary => ({
  id,
  storyId: STORY,
  chapterId,
  position,
  title: '',
  summary: '',
  goal: '',
  location: '',
  povCharacterId: null,
  tension: null,
  status: null,
  wordCount,
  createdAt: when.toISOString(),
  updatedAt: when.toISOString(),
});

describe('toChapter', () => {
  it('turns a row into camelCase with ISO dates and no account id', () => {
    expect(
      toChapter({
        id: ID,
        story_id: STORY,
        position: 3,
        title: 'Three',
        summary: 'In which.',
        created_at: when,
        updated_at: when,
      }),
    ).toEqual({
      id: ID,
      storyId: STORY,
      position: 3,
      title: 'Three',
      summary: 'In which.',
      createdAt: '2026-10-04T09:00:00.000Z',
      updatedAt: '2026-10-04T09:00:00.000Z',
    });
  });
});

describe('assembleManuscript', () => {
  it('hangs each scene under its chapter in the orders given and sums the words', () => {
    const result = assembleManuscript(
      [chapter(ID, 1), chapter(OTHER, 2)],
      [scene('s1', ID, 1, 300), scene('s2', ID, 2, 200), scene('s3', OTHER, 1, 50)],
    );
    expect(result.map((c) => c.id)).toEqual([ID, OTHER]);
    expect(result[0]!.scenes.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(result[0]!.wordCount).toBe(500);
    expect(result[1]!.scenes.map((s) => s.id)).toEqual(['s3']);
    expect(result[1]!.wordCount).toBe(50);
  });

  it('gives a chapter with no scenes an empty list and zero words', () => {
    expect(assembleManuscript([chapter(ID, 1)], [])).toEqual([
      { ...chapter(ID, 1), scenes: [], wordCount: 0 },
    ]);
    expect(assembleManuscript([], [])).toEqual([]);
  });

  it('leaves out a scene whose chapter is not in the list, without throwing', () => {
    const result = assembleManuscript([chapter(ID, 1)], [scene('s1', 'nowhere', 1, 10)]);
    expect(result[0]!.scenes).toEqual([]);
    expect(result[0]!.wordCount).toBe(0);
  });

  it('does not change what it was given', () => {
    const chapters = [chapter(ID, 1)];
    const scenes = [scene('s1', ID, 1, 10)];
    assembleManuscript(chapters, scenes);
    expect(chapters[0]).not.toHaveProperty('scenes');
    expect(scenes).toHaveLength(1);
  });
});

describe('assembleProse', () => {
  const row = (id: string, chapterId: string, position: number, body: string) => ({
    id,
    chapter_id: chapterId,
    position,
    title: '',
    body,
  });

  it('hangs each scene’s prose under its chapter in the orders given, with nothing else', () => {
    const result = assembleProse(
      [
        { id: ID, position: 1, title: 'One' },
        { id: OTHER, position: 2, title: '' },
      ],
      [row('s1', ID, 1, 'First.'), row('s2', ID, 2, 'Second.'), row('s3', OTHER, 1, 'Third.')],
    );
    expect(result).toEqual([
      {
        id: ID,
        position: 1,
        title: 'One',
        scenes: [
          { id: 's1', position: 1, title: '', body: 'First.' },
          { id: 's2', position: 2, title: '', body: 'Second.' },
        ],
      },
      { id: OTHER, position: 2, title: '', scenes: [{ id: 's3', position: 1, title: '', body: 'Third.' }] },
    ]);
  });

  it('gives a chapter with no scenes an empty list, leaves out a scene with no chapter, and never throws', () => {
    expect(assembleProse([{ id: ID, position: 1, title: '' }], [row('s1', 'nowhere', 1, 'Lost.')])).toEqual([
      { id: ID, position: 1, title: '', scenes: [] },
    ]);
    expect(assembleProse([], [])).toEqual([]);
  });

  it('does not change what it was given', () => {
    const chapters = [{ id: ID, position: 1, title: '' }];
    assembleProse(chapters, [row('s1', ID, 1, 'Words.')]);
    expect(chapters[0]).not.toHaveProperty('scenes');
  });
});

describe('the repository with a fake database', () => {
  it('returns null from get, create and update, an empty manuscript, and no story, when there are no rows', async () => {
    const { db } = fakeDb({ rows: [] });
    const repo = createChaptersRepository(db);
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(await repo.create(ACCOUNT, STORY, { title: '', summary: '' })).toBeNull();
    expect(await repo.update(ACCOUNT, ID, { title: 'W' })).toBeNull();
    expect(await repo.manuscript(ACCOUNT, STORY)).toEqual([]);
    expect(await repo.prose(ACCOUNT, STORY)).toEqual([]);
    expect(await repo.storyExists(ACCOUNT, STORY)).toBe(false);
  });

  it('says a story exists when the row is there', async () => {
    const { db, query } = fakeDb({ rows: [{ '?column?': 1 }] });
    expect(await createChaptersRepository(db).storyExists(ACCOUNT, STORY)).toBe(true);
    expect(query.mock.calls[0]![1]).toEqual([STORY, ACCOUNT]);
  });

  it('reads the manuscript with two queries, both for this story and account', async () => {
    const { db, query } = fakeDb({ rows: [] });
    await createChaptersRepository(db).manuscript(ACCOUNT, STORY);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]![1]).toEqual([STORY, ACCOUNT]);
    expect(query.mock.calls[1]![1]).toEqual([STORY, ACCOUNT]);
    expect(String(query.mock.calls[0]![0])).toMatch(/FROM chapters/);
    expect(String(query.mock.calls[1]![0])).toMatch(/FROM scenes/);
  });

  it('reads the prose with two queries, both for this story and account, the second with the body', async () => {
    const { db, query } = fakeDb({ rows: [] });
    await createChaptersRepository(db).prose(ACCOUNT, STORY);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]![1]).toEqual([STORY, ACCOUNT]);
    expect(query.mock.calls[1]![1]).toEqual([STORY, ACCOUNT]);
    expect(String(query.mock.calls[0]![0])).toMatch(/FROM chapters/);
    expect(String(query.mock.calls[1]![0])).toMatch(/\bbody\b[\s\S]*FROM scenes/);
  });

  it('sends an unset field as null so COALESCE keeps the stored value', async () => {
    const { db, query } = fakeDb({ rows: [] });
    await createChaptersRepository(db).update(ACCOUNT, ID, { summary: 'S' });
    expect(query.mock.calls[0]![1]).toEqual([ID, ACCOUNT, null, 'S']);
  });

  it('sends the order as one array parameter and reports the rows renumbered', async () => {
    const { db, query } = fakeDb({ rowCount: 2 });
    expect(await createChaptersRepository(db).reorder(ACCOUNT, STORY, [OTHER, ID])).toBe(2);
    expect(query.mock.calls[0]![1]).toEqual([STORY, ACCOUNT, [OTHER, ID]]);
  });

  it('reports a delete or a reorder that changed nothing, even when pg gives no row count', async () => {
    const { db } = fakeDb({ rowCount: null, rows: [] });
    expect(await createChaptersRepository(db).remove(ACCOUNT, ID)).toBe(false);
    expect(await createChaptersRepository(db).reorder(ACCOUNT, STORY, [ID])).toBe(0);
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createChaptersRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([ID, ACCOUNT]);
  });
});
