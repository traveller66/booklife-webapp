import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NoteError } from './notes.errors';
import { createNotesRepository, EXCERPT_LENGTH, type NotesRepository } from './notes.repository';
import { NOTES_LIMIT, type CreateNoteInput } from './notes.schemas';

/**
 * The notes SQL against a real Postgres (the Docker database locally, a
 * service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, under an account of
 * its own, so the local writer's notes are neither touched nor counted.
 * Injection strings are stored and read back unchanged, and searched for
 * without an error: the proof that parameter binding holds.
 */
const url = process.env.TEST_DATABASE_URL;
const NOBODY = '11111111-1111-4111-8111-111111111111';

const HOSTILE = [
  "'; DROP TABLE notes; --",
  "Robert'); DELETE FROM notes WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '\\x27 \\u0027',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

describe.skipIf(!url)('the notes repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: NotesRepository;
  let writer: string;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createNotesRepository(db);
  });

  afterAll(async () => {
    db.release();
    await pool.end();
  });

  beforeEach(async () => {
    await db.query('BEGIN');
    writer = await account('Notes test');
  });

  afterEach(async () => {
    await db.query('ROLLBACK');
  });

  async function account(name: string): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO accounts (display_name) VALUES ($1) RETURNING id',
      [name],
    );
    return rows[0]!.id;
  }

  async function story(accountId: string, title: string): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO stories (account_id, title) VALUES ($1, $2) RETURNING id',
      [accountId, title],
    );
    return rows[0]!.id;
  }

  const blank: CreateNoteInput = { title: '', body: '', source: '', tags: [], storyId: null };
  const make = (input: Partial<CreateNoteInput>, accountId = writer) =>
    repo.create(accountId, { ...blank, ...input });

  /** Runs `attempt` inside a savepoint, so a refusal does not end the test's transaction. */
  async function refused(attempt: () => Promise<unknown>): Promise<unknown> {
    await db.query('SAVEPOINT refused');
    const caught = await attempt().then(
      () => null,
      (error: unknown) => error,
    );
    await db.query('ROLLBACK TO SAVEPOINT refused');
    return caught;
  }

  it('creates a note, tied to a story, and reads it back whole with the story’s title', async () => {
    const storyId = await story(writer, 'The Archipelago');
    const note = await make({
      title: 'Harbour',
      body: 'A dragon sleeps under the harbour.',
      source: 'Dragon lore, p. 3',
      tags: ['dragons', 'old map'],
      storyId,
    });
    expect(note).toMatchObject({
      title: 'Harbour',
      storyId,
      storyTitle: 'The Archipelago',
      tags: ['dragons', 'old map'],
      source: 'Dragon lore, p. 3',
    });
    expect(await repo.get(writer, note.id)).toEqual(note);
    expect(note.createdAt).toMatch(/^\d{4}-/);
  });

  it('lists the newest edit first, with the body cut to an excerpt', async () => {
    // now() is frozen inside the test's transaction, and an update would be
    // stamped with it; a note written yesterday is inserted as one.
    await db.query(
      "INSERT INTO notes (account_id, title, body, updated_at) VALUES ($1, 'First', $2, now() - interval '1 day')",
      [writer, 'x'.repeat(EXCERPT_LENGTH + 50)],
    );
    await make({ title: 'Second', body: 'Short.' });
    const { notes, more } = await repo.list(writer, {});
    expect(notes.map((n) => n.title)).toEqual(['Second', 'First']);
    expect(notes[1]!.excerpt).toHaveLength(EXCERPT_LENGTH);
    expect(notes[0]).not.toHaveProperty('body');
    expect(more).toBe(false);
  });

  it('searches in English, best match first, and narrows by tag and by story', async () => {
    const archipelago = await story(writer, 'The Archipelago');
    await make({ title: 'Dragons of the north', body: 'Cold scales.', tags: ['dragons', 'north'] });
    await make({ title: 'Harbour', body: 'A dragon sleeps under the harbour.', storyId: archipelago });
    await make({
      title: 'Sources',
      body: 'Notes on ships.',
      source: 'Dragon lore, chapter 3',
      tags: ['north'],
    });
    await make({ title: 'Bread', body: 'Salt and flour.' });
    const titles = async (filter: Parameters<NotesRepository['list']>[1]) =>
      (await repo.list(writer, filter)).notes.map((n) => n.title);
    expect(await titles({ q: 'dragons' })).toEqual(['Dragons of the north', 'Harbour', 'Sources']);
    expect(await titles({ q: '"dragon sleeps"' })).toEqual(['Harbour']);
    // A word left out gives what is left an equal rank, so only the set is certain.
    expect((await titles({ q: 'dragon -harbour' })).sort()).toEqual(['Dragons of the north', 'Sources']);
    // Written in one transaction, these share a time, so only the set is certain.
    expect((await titles({ tag: 'north' })).sort()).toEqual(['Dragons of the north', 'Sources']);
    expect(await titles({ q: 'dragon', tag: 'north' })).toEqual(['Dragons of the north', 'Sources']);
    expect(await titles({ storyId: archipelago })).toEqual(['Harbour']);
    expect(await titles({ q: 'the of and' })).toEqual([]);
    expect(await titles({ tag: 'nothing-here' })).toEqual([]);
  });

  it('never shows, changes or deletes another account’s notes, nor ties a note to another’s story', async () => {
    const stranger = await account('Someone else');
    const theirs = await make({ title: 'Theirs', body: 'A dragon.', tags: ['dragons'] }, stranger);
    expect((await repo.list(writer, {})).notes).toEqual([]);
    expect((await repo.list(writer, { q: 'dragon' })).notes).toEqual([]);
    expect(await repo.tags(writer)).toEqual([]);
    expect(await repo.get(writer, theirs.id)).toBeNull();
    expect(await repo.update(writer, theirs.id, { title: 'Mine now' })).toBeNull();
    expect(await repo.remove(writer, theirs.id)).toBe(false);
    expect((await repo.get(stranger, theirs.id))?.title).toBe('Theirs');
    const theirStory = await story(stranger, 'Their story');
    const error = await refused(() => make({ body: 'Spy', storyId: theirStory }));
    expect(error).toBeInstanceOf(NoteError);
    expect(error).toMatchObject({ code: 'story_not_found' });
    expect(await refused(() => make({ body: 'Nowhere', storyId: NOBODY }))).toMatchObject({
      code: 'story_not_found',
    });
  });

  it('changes what it is given and leaves the rest, ties and unties a story, and keeps the note when the story goes', async () => {
    const storyId = await story(writer, 'S');
    const note = await make({ title: 'T', body: 'B', source: 'S', tags: ['a'] });
    expect(await repo.update(writer, note.id, { body: 'B2', storyId })).toMatchObject({
      title: 'T',
      body: 'B2',
      source: 'S',
      tags: ['a'],
      storyId,
      storyTitle: 'S',
    });
    expect(await repo.update(writer, note.id, { tags: [] })).toMatchObject({ tags: [], storyId });
    expect(await repo.update(writer, note.id, { storyId: null })).toMatchObject({
      storyId: null,
      storyTitle: null,
    });
    await repo.update(writer, note.id, { storyId });
    await db.query('DELETE FROM stories WHERE id = $1', [storyId]);
    expect(await repo.get(writer, note.id)).toMatchObject({ storyId: null, body: 'B2' });
  });

  it('refuses to empty a note entirely, and refuses tags Postgres would not keep, as the feature’s errors', async () => {
    const note = await make({ title: '', body: 'Only a body' });
    expect(await refused(() => repo.update(writer, note.id, { body: '   ' }))).toMatchObject({
      code: 'invalid',
      issues: [{ path: 'body' }],
    });
    expect(await refused(() => repo.update(writer, note.id, { tags: ['Not Clean'] }))).toMatchObject({
      code: 'invalid',
      issues: [{ path: 'tags' }],
    });
    expect(await repo.update(writer, note.id, { title: 'A title', body: '' })).toMatchObject({
      title: 'A title',
    });
  });

  it('counts the tags, the most used first', async () => {
    await make({ body: 'A', tags: ['dragons', 'north'] });
    await make({ body: 'B', tags: ['north'] });
    await make({ body: 'C', tags: ['north', 'sea'] });
    expect(await repo.tags(writer)).toEqual([
      { tag: 'north', count: 3 },
      { tag: 'dragons', count: 1 },
      { tag: 'sea', count: 1 },
    ]);
  });

  it('answers at most the limit, and says there are more', async () => {
    await db.query(
      `INSERT INTO notes (account_id, title) SELECT $1, 'Note ' || g FROM generate_series(1, $2::integer) AS g`,
      [writer, NOTES_LIMIT + 5],
    );
    const { notes, more } = await repo.list(writer, {});
    expect(notes).toHaveLength(NOTES_LIMIT);
    expect(more).toBe(true);
  });

  it('deletes a note for good', async () => {
    const note = await make({ body: 'Gone soon.' });
    expect(await repo.remove(writer, note.id)).toBe(true);
    expect(await repo.get(writer, note.id)).toBeNull();
    expect(await repo.remove(writer, note.id)).toBe(false);
  });

  it('keeps hostile strings as the exact text they were, searches for them without error, and the table survives', async () => {
    for (const text of HOSTILE) {
      const note = await make({
        title: text,
        body: text,
        source: text,
        tags: [text.toLowerCase().slice(0, 40)],
      });
      expect(await repo.get(writer, note.id)).toMatchObject({ title: text, body: text, source: text });
      expect(Array.isArray((await repo.list(writer, { q: text })).notes)).toBe(true);
      expect(Array.isArray((await repo.list(writer, { tag: text })).notes)).toBe(true);
    }
    const { rows } = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM notes WHERE account_id = $1',
      [writer],
    );
    expect(rows[0]!.n).toBe(HOSTILE.length);
  });
});
