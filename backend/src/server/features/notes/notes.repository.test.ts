import { describe, expect, it, vi } from 'vitest';
import { NoteError } from './notes.errors';
import { createNotesRepository, EXCERPT_LENGTH, toNote, toSummary, type Queryable } from './notes.repository';
import { NOTES_LIMIT } from './notes.schemas';

/**
 * The repository's own logic, with a fake database: row mapping, the
 * parameters sent, the list's limit, the refusals translated, and the
 * default pool. The SQL itself is proven in
 * notes.repository.integration.test.ts against a real Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const NOTE = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const STORY = '5b2c9d8e-1a2b-4c3d-9e8f-7a6b5c4d3e2f';
const when = new Date('2026-10-05T09:00:00Z');

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(result: unknown) {
  const query = vi.fn().mockResolvedValue(result);
  return { db: { query } as unknown as Queryable, query };
}

function failingDb(error: unknown) {
  return { query: vi.fn().mockRejectedValue(error) } as unknown as Queryable;
}

const row = {
  id: NOTE,
  story_id: STORY,
  story_title: 'The Archipelago',
  title: 'Harbour',
  body: 'A dragon sleeps under the harbour.',
  source: 'Dragon lore, p. 3',
  tags: ['dragons'],
  created_at: when,
  updated_at: when,
};

describe('row mapping', () => {
  it('turns rows into camelCase with ISO dates', () => {
    expect(toNote(row)).toEqual({
      id: NOTE,
      storyId: STORY,
      storyTitle: 'The Archipelago',
      title: 'Harbour',
      body: 'A dragon sleeps under the harbour.',
      source: 'Dragon lore, p. 3',
      tags: ['dragons'],
      createdAt: '2026-10-05T09:00:00.000Z',
      updatedAt: '2026-10-05T09:00:00.000Z',
    });
    expect(toSummary({ ...row, excerpt: 'A dragon' })).toMatchObject({
      excerpt: 'A dragon',
      storyTitle: 'The Archipelago',
    });
  });
});

describe('the repository with a fake database', () => {
  it('sends every filter as a parameter, null when absent, and asks for one more than it answers', async () => {
    const { db, query } = fakeDb({ rows: [] });
    const repo = createNotesRepository(db);
    expect(await repo.list(ACCOUNT, {})).toEqual({ notes: [], more: false });
    expect(query.mock.calls[0]![1]).toEqual([ACCOUNT, null, null, null, NOTES_LIMIT + 1, EXCERPT_LENGTH]);
    await repo.list(ACCOUNT, { q: 'dragon', tag: 'north', storyId: STORY });
    expect(query.mock.calls[1]![1]).toEqual([
      ACCOUNT,
      'dragon',
      'north',
      STORY,
      NOTES_LIMIT + 1,
      EXCERPT_LENGTH,
    ]);
  });

  it('answers at most the limit, and says when there were more', async () => {
    const rows = Array.from({ length: NOTES_LIMIT + 1 }, () => ({ ...row, excerpt: '' }));
    const { notes, more } = await createNotesRepository(fakeDb({ rows }).db).list(ACCOUNT, {});
    expect(notes).toHaveLength(NOTES_LIMIT);
    expect(more).toBe(true);
  });

  it('sends a partial update with nulls for what stays, and a flag for the story', async () => {
    const { db, query } = fakeDb({ rows: [] });
    const repo = createNotesRepository(db);
    expect(await repo.update(ACCOUNT, NOTE, { title: 'New' })).toBeNull();
    expect(query.mock.calls[0]![1]).toEqual([NOTE, ACCOUNT, 'New', null, null, null, false, null]);
    await repo.update(ACCOUNT, NOTE, { storyId: null, tags: [] });
    expect(query.mock.calls[1]![1]).toEqual([NOTE, ACCOUNT, null, null, null, [], true, null]);
    await repo.update(ACCOUNT, NOTE, { storyId: STORY, body: 'B', source: 'S' });
    expect(query.mock.calls[2]![1]).toEqual([NOTE, ACCOUNT, null, 'B', 'S', null, true, STORY]);
  });

  it('creates with every value as a parameter, and reads and deletes by id and account', async () => {
    const { db, query } = fakeDb({ rows: [row], rowCount: 1 });
    const repo = createNotesRepository(db);
    const input = { title: 'T', body: 'B', source: 'S', tags: ['a'], storyId: STORY };
    expect(await repo.create(ACCOUNT, input)).toMatchObject({ id: NOTE });
    expect(query.mock.calls[0]![1]).toEqual([ACCOUNT, STORY, 'T', 'B', 'S', ['a']]);
    expect(await repo.get(ACCOUNT, NOTE)).toMatchObject({ id: NOTE });
    expect(query.mock.calls[1]![1]).toEqual([NOTE, ACCOUNT]);
    expect(await repo.remove(ACCOUNT, NOTE)).toBe(true);
    expect(query.mock.calls[2]![1]).toEqual([NOTE, ACCOUNT]);
    expect(await createNotesRepository(fakeDb({ rows: [], rowCount: 0 }).db).remove(ACCOUNT, NOTE)).toBe(
      false,
    );
    expect(await createNotesRepository(fakeDb({ rows: [], rowCount: null }).db).remove(ACCOUNT, NOTE)).toBe(
      false,
    );
    expect(await createNotesRepository(fakeDb({ rows: [] }).db).get(ACCOUNT, NOTE)).toBeNull();
  });

  it('passes the tag counts through', async () => {
    const tags = [{ tag: 'dragons', count: 3 }];
    expect(await createNotesRepository(fakeDb({ rows: tags }).db).tags(ACCOUNT)).toEqual(tags);
  });

  it('turns Postgres refusing a story, an empty note or a tag into the feature’s own errors', async () => {
    const pg = (code: string, constraint: string) =>
      Object.assign(new Error('refused'), { code, constraint });
    const input = { title: '', body: 'B', source: '', tags: [], storyId: STORY };
    const cases: Array<[Error, string, string]> = [
      [pg('23503', 'notes_story_fkey'), 'story_not_found', 'storyId'],
      [pg('23514', 'notes_not_empty'), 'invalid', 'body'],
      [pg('23514', 'notes_tags_check'), 'invalid', 'tags'],
    ];
    for (const [error, code, path] of cases) {
      const repo = createNotesRepository(failingDb(error));
      for (const attempt of [repo.create(ACCOUNT, input), repo.update(ACCOUNT, NOTE, { body: '' })]) {
        const caught = await attempt.catch((e: unknown) => e);
        expect(caught).toBeInstanceOf(NoteError);
        expect(caught).toMatchObject({ code, issues: [{ path }] });
      }
    }
  });

  it('passes on every other failure as it was', async () => {
    for (const surprise of [
      Object.assign(new Error('other key'), { code: '23503', constraint: 'notes_account_id_fkey' }),
      Object.assign(new Error('other check'), { code: '23514', constraint: 'notes_title_check' }),
      new Error('boom'),
      'not even an error',
    ]) {
      const repo = createNotesRepository(failingDb(surprise));
      await expect(
        repo.create(ACCOUNT, { title: 'T', body: '', source: '', tags: [], storyId: null }),
      ).rejects.toBe(surprise);
    }
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createNotesRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT, NOTE)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
  });
});
