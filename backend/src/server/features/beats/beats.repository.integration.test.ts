import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BeatError } from './beats.errors';
import { createBeatsRepository, type BeatsRepository } from './beats.repository';
import { BEATS } from './beats.schemas';

/**
 * The beats SQL against a real Postgres (the Docker database locally, a
 * service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, so the database is left
 * as it was found. Injection strings are stored and read back unchanged: the
 * proof that parameter binding holds.
 */
const url = process.env.TEST_DATABASE_URL;
const LOCAL_ACCOUNT = '00000000-0000-4000-8000-000000000001';
const NOBODY = '11111111-1111-4111-8111-111111111111';

const HOSTILE = [
  "'; DROP TABLE story_beats; --",
  "Robert'); DELETE FROM story_beats WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '\\x27 \\u0027',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

describe.skipIf(!url)('the beats repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: BeatsRepository;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createBeatsRepository(db);
  });

  afterAll(async () => {
    db.release();
    await pool.end();
  });

  beforeEach(async () => {
    await db.query('BEGIN');
  });

  afterEach(async () => {
    await db.query('ROLLBACK');
  });

  async function stranger(): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      "INSERT INTO accounts (display_name) VALUES ('Someone else') RETURNING id",
    );
    return rows[0]!.id;
  }

  /** A story with one chapter and one scene, for the given account. */
  async function book(accountId = LOCAL_ACCOUNT) {
    const story = await db.query<{ id: string }>(
      "INSERT INTO stories (account_id, title) VALUES ($1, 'S') RETURNING id",
      [accountId],
    );
    const storyId = story.rows[0]!.id;
    const chapter = await db.query<{ id: string }>(
      'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
      [accountId, storyId],
    );
    const scene = await db.query<{ id: string }>(
      'INSERT INTO scenes (account_id, story_id, chapter_id, position) VALUES ($1, $2, $3, 1) RETURNING id',
      [accountId, storyId, chapter.rows[0]!.id],
    );
    return { storyId, sceneId: scene.rows[0]!.id };
  }

  it('makes a beat’s row on the first save, with the defaults for what was not given', async () => {
    const { storyId } = await book();
    const noteOnly = await repo.save(LOCAL_ACCOUNT, storyId, 'catalyst', { note: 'The cyclone.' });
    expect(noteOnly).toMatchObject({ storyId, beat: 'catalyst', note: 'The cyclone.', sceneId: null });
    expect(noteOnly!.id).toMatch(/^[0-9a-f-]{36}$/);
    const nothingGiven = await repo.save(LOCAL_ACCOUNT, storyId, 'midpoint', {});
    expect(nothingGiven).toMatchObject({ beat: 'midpoint', note: '', sceneId: null });
  });

  it('changes only the fields given on a later save, and links or unlinks the scene', async () => {
    const { storyId, sceneId } = await book();
    await repo.save(LOCAL_ACCOUNT, storyId, 'catalyst', { note: 'The cyclone.' });
    const linked = await repo.save(LOCAL_ACCOUNT, storyId, 'catalyst', { sceneId });
    expect(linked).toMatchObject({ note: 'The cyclone.', sceneId });
    const renoted = await repo.save(LOCAL_ACCOUNT, storyId, 'catalyst', {
      note: 'The cyclone lifts the house.',
    });
    expect(renoted).toMatchObject({ note: 'The cyclone lifts the house.', sceneId });
    const unlinked = await repo.save(LOCAL_ACCOUNT, storyId, 'catalyst', { sceneId: null });
    expect(unlinked).toMatchObject({ note: 'The cyclone lifts the house.', sceneId: null });
    expect(unlinked!.id).toBe(linked!.id);
    const count = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM story_beats WHERE story_id = $1',
      [storyId],
    );
    expect(count.rows[0]!.n).toBe(1);
  });

  it('accepts every one of the fifteen beats, and lists them by key', async () => {
    const { storyId } = await book();
    for (const beat of BEATS) await repo.save(LOCAL_ACCOUNT, storyId, beat, { note: beat });
    const list = await repo.list(LOCAL_ACCOUNT, storyId);
    expect(list.map((b) => b.beat)).toEqual([...BEATS].sort());
    expect(list.every((b) => b.note === b.beat)).toBe(true);
  });

  it('returns null for a story that is not this account’s, and writes nothing', async () => {
    const theirs = await book(await stranger());
    expect(await repo.save(LOCAL_ACCOUNT, theirs.storyId, 'setup', { note: 'x' })).toBeNull();
    expect(await repo.save(LOCAL_ACCOUNT, NOBODY, 'setup', { note: 'x' })).toBeNull();
    const count = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM story_beats WHERE story_id = $1',
      [theirs.storyId],
    );
    expect(count.rows[0]!.n).toBe(0);
  });

  it('refuses a scene from another story, naming the field', async () => {
    const mine = await book();
    const elsewhere = await book();
    const theirs = await book(await stranger());
    for (const sceneId of [elsewhere.sceneId, theirs.sceneId, NOBODY]) {
      await db.query('SAVEPOINT expected');
      await expect(
        repo.save(LOCAL_ACCOUNT, mine.storyId, 'finale', { sceneId }),
        sceneId,
      ).rejects.toMatchObject({
        code: 'scene_not_found',
        issues: [{ path: 'sceneId', message: 'That scene is not in this story.' }],
      });
      await db.query('ROLLBACK TO SAVEPOINT expected');
    }
    await db.query('SAVEPOINT expected2');
    await expect(
      repo.save(LOCAL_ACCOUNT, mine.storyId, 'finale', { sceneId: NOBODY }),
    ).rejects.toBeInstanceOf(BeatError);
    await db.query('ROLLBACK TO SAVEPOINT expected2');
    expect(await repo.list(LOCAL_ACCOUNT, mine.storyId)).toEqual([]);
  });

  it('keeps hostile strings as the exact text they were, and the table survives', async () => {
    const { storyId } = await book();
    for (const [i, text] of HOSTILE.entries()) {
      // .at() rather than [i]: the index is a loop counter, not input, but the lint rule cannot tell.
      const beat = BEATS.at(i)!;
      const saved = await repo.save(LOCAL_ACCOUNT, storyId, beat, { note: text });
      expect(saved!.note).toBe(text);
    }
    const list = await repo.list(LOCAL_ACCOUNT, storyId);
    expect(list).toHaveLength(HOSTILE.length);
    expect(list.map((b) => b.note).sort()).toEqual([...HOSTILE].sort());
  });

  it('knows whether a story exists for this account', async () => {
    const mine = await book();
    const theirs = await book(await stranger());
    expect(await repo.storyExists(LOCAL_ACCOUNT, mine.storyId)).toBe(true);
    expect(await repo.storyExists(LOCAL_ACCOUNT, theirs.storyId)).toBe(false);
    expect(await repo.storyExists(LOCAL_ACCOUNT, NOBODY)).toBe(false);
  });

  it('never shows, changes or deletes another account’s beat', async () => {
    const other = await stranger();
    const theirBook = await book(other);
    await db.query(
      "INSERT INTO story_beats (account_id, story_id, beat, note) VALUES ($1, $2, 'setup', 'Theirs')",
      [other, theirBook.storyId],
    );
    expect(await repo.list(LOCAL_ACCOUNT, theirBook.storyId)).toEqual([]);
    expect(await repo.save(LOCAL_ACCOUNT, theirBook.storyId, 'setup', { note: 'Hijacked' })).toBeNull();
    expect(await repo.remove(LOCAL_ACCOUNT, theirBook.storyId, 'setup')).toBe(false);
    const still = await db.query<{ note: string }>('SELECT note FROM story_beats WHERE story_id = $1', [
      theirBook.storyId,
    ]);
    expect(still.rows).toEqual([{ note: 'Theirs' }]);
  });

  it('clears a beat, and says so only once', async () => {
    const { storyId } = await book();
    await repo.save(LOCAL_ACCOUNT, storyId, 'setup', { note: 'x' });
    expect(await repo.remove(LOCAL_ACCOUNT, storyId, 'setup')).toBe(true);
    expect(await repo.remove(LOCAL_ACCOUNT, storyId, 'setup')).toBe(false);
    expect(await repo.remove(LOCAL_ACCOUNT, storyId, 'finale')).toBe(false);
    expect(await repo.list(LOCAL_ACCOUNT, storyId)).toEqual([]);
  });

  it('loses only the scene link when the scene goes, and goes with its story', async () => {
    const { storyId, sceneId } = await book();
    await repo.save(LOCAL_ACCOUNT, storyId, 'catalyst', { note: 'Kept.', sceneId });
    await db.query('DELETE FROM scenes WHERE id = $1', [sceneId]);
    expect(await repo.list(LOCAL_ACCOUNT, storyId)).toMatchObject([
      { beat: 'catalyst', note: 'Kept.', sceneId: null },
    ]);
    await db.query('DELETE FROM stories WHERE id = $1', [storyId]);
    expect(await repo.list(LOCAL_ACCOUNT, storyId)).toEqual([]);
  });
});
