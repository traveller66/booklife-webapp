import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SceneError } from './scenes.errors';
import { createScenesRepository, type ScenesRepository } from './scenes.repository';

/**
 * The scenes SQL against a real Postgres (the Docker database locally, a
 * service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, so the database is left
 * as it was found. Injection strings are stored and read back unchanged: the
 * proof that parameter binding holds.
 */
const url = process.env.TEST_DATABASE_URL;
const LOCAL_ACCOUNT = '00000000-0000-4000-8000-000000000001';
const NOBODY = '11111111-1111-4111-8111-111111111111';

const HOSTILE = [
  "'; DROP TABLE scenes; --",
  "Robert'); DELETE FROM scenes WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '\\x27 \\u0027',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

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

describe.skipIf(!url)('the scenes repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: ScenesRepository;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createScenesRepository(db);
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

  /** A story with one character and one chapter, for the given account. */
  async function book(accountId = LOCAL_ACCOUNT) {
    const story = await db.query<{ id: string }>(
      "INSERT INTO stories (account_id, title) VALUES ($1, 'S') RETURNING id",
      [accountId],
    );
    const storyId = story.rows[0]!.id;
    const character = await db.query<{ id: string }>(
      "INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'Wren') RETURNING id",
      [accountId, storyId],
    );
    const chapter = await db.query<{ id: string }>(
      'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
      [accountId, storyId],
    );
    return { storyId, characterId: character.rows[0]!.id, chapterId: chapter.rows[0]!.id };
  }

  async function chapter(storyId: string, position: number): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, $3) RETURNING id',
      [LOCAL_ACCOUNT, storyId, position],
    );
    return rows[0]!.id;
  }

  const fresh = (chapterId: string, body = '') => repo.create(LOCAL_ACCOUNT, chapterId, { ...blank, body });

  it('appends a scene to its chapter with the defaults, counts its words, and reads it back', async () => {
    const { storyId, chapterId } = await book();
    const first = await fresh(chapterId);
    expect(first).toMatchObject({ ...blank, storyId, chapterId, position: 1, wordCount: 0 });
    expect(first!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(first!.createdAt).toBe(first!.updatedAt);
    const second = await fresh(chapterId, '  The mist came up the lane,\n\nand Wren waited.  ');
    expect(second).toMatchObject({ position: 2, wordCount: 9 });
    expect(await repo.get(LOCAL_ACCOUNT, second!.id)).toEqual(second);
  });

  it('stores every field', async () => {
    const { chapterId, characterId } = await book();
    const scene = await repo.create(LOCAL_ACCOUNT, chapterId, {
      title: 'The lane',
      summary: 'Wren waits.',
      goal: 'Show her patience.',
      location: 'The lane below the glade',
      povCharacterId: characterId,
      tension: 2,
      status: 'first_draft',
      body: 'She waited.',
    });
    expect(scene).toMatchObject({
      title: 'The lane',
      summary: 'Wren waits.',
      goal: 'Show her patience.',
      location: 'The lane below the glade',
      povCharacterId: characterId,
      tension: 2,
      status: 'first_draft',
      body: 'She waited.',
      wordCount: 2,
    });
  });

  it('changes a status, takes it away, and leaves it alone when a change does not name it', async () => {
    const { chapterId } = await book();
    const scene = await fresh(chapterId);
    expect(scene!.status).toBeNull();
    expect((await repo.update(LOCAL_ACCOUNT, scene!.id, { status: 'revised' }))!.status).toBe('revised');
    expect((await repo.update(LOCAL_ACCOUNT, scene!.id, { title: 'Still revised' }))!.status).toBe('revised');
    expect((await repo.list(LOCAL_ACCOUNT, chapterId))[0]!.status).toBe('revised');
    expect((await repo.get(LOCAL_ACCOUNT, scene!.id))!.status).toBe('revised');
    expect((await repo.update(LOCAL_ACCOUNT, scene!.id, { status: null }))!.status).toBeNull();
  });

  it('returns null for a chapter that is not this account’s, and writes nothing', async () => {
    const theirs = await book(await stranger());
    expect(await fresh(theirs.chapterId)).toBeNull();
    expect(await fresh(NOBODY)).toBeNull();
    const count = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM scenes WHERE chapter_id = $1',
      [theirs.chapterId],
    );
    expect(count.rows[0]!.n).toBe(0);
  });

  it('refuses a point-of-view character from another story, naming the field', async () => {
    const mine = await book();
    const elsewhere = await book();
    await db.query('SAVEPOINT expected');
    await expect(
      repo.create(LOCAL_ACCOUNT, mine.chapterId, { ...blank, povCharacterId: elsewhere.characterId }),
    ).rejects.toMatchObject({
      code: 'character_not_found',
      issues: [{ path: 'povCharacterId', message: 'That character is not in this story.' }],
    });
    await db.query('ROLLBACK TO SAVEPOINT expected');
    const scene = await fresh(mine.chapterId);
    await db.query('SAVEPOINT expected2');
    await expect(
      repo.update(LOCAL_ACCOUNT, scene!.id, { povCharacterId: elsewhere.characterId }),
    ).rejects.toBeInstanceOf(SceneError);
    await db.query('ROLLBACK TO SAVEPOINT expected2');
    expect(
      (await repo.update(LOCAL_ACCOUNT, scene!.id, { povCharacterId: mine.characterId }))?.povCharacterId,
    ).toBe(mine.characterId);
    expect(
      (await repo.update(LOCAL_ACCOUNT, scene!.id, { povCharacterId: null }))?.povCharacterId,
    ).toBeNull();
  });

  it('keeps hostile strings as the exact text they were, and the table survives', async () => {
    const { chapterId } = await book();
    for (const text of HOSTILE) {
      const scene = await repo.create(LOCAL_ACCOUNT, chapterId, {
        ...blank,
        title: text,
        summary: text,
        goal: text,
        location: text,
        body: text,
      });
      expect(scene!.title).toBe(text);
      expect(scene!.body).toBe(text);
      expect((await repo.get(LOCAL_ACCOUNT, scene!.id))?.goal).toBe(text);
    }
    const count = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM scenes WHERE chapter_id = $1',
      [chapterId],
    );
    expect(count.rows[0]!.n).toBe(HOSTILE.length);
  });

  it('lists the scenes of one chapter in order, without their prose', async () => {
    const { storyId, chapterId } = await book();
    const other = await chapter(storyId, 2);
    const a = await fresh(chapterId, 'a');
    const b = await fresh(chapterId, 'b b');
    await fresh(other, 'elsewhere');
    const list = await repo.list(LOCAL_ACCOUNT, chapterId);
    expect(list.map((s) => s.id)).toEqual([a!.id, b!.id]);
    expect(list.map((s) => s.wordCount)).toEqual([1, 2]);
    expect(list[0]).not.toHaveProperty('body');
    expect(await repo.list(LOCAL_ACCOUNT, NOBODY)).toEqual([]);
  });

  it('knows whether a chapter exists for this account', async () => {
    const mine = await book();
    const theirs = await book(await stranger());
    expect(await repo.chapterExists(LOCAL_ACCOUNT, mine.chapterId)).toBe(true);
    expect(await repo.chapterExists(LOCAL_ACCOUNT, theirs.chapterId)).toBe(false);
    expect(await repo.chapterExists(LOCAL_ACCOUNT, NOBODY)).toBe(false);
    expect(await repo.chapterExists(NOBODY, mine.chapterId)).toBe(false);
  });

  it('updates only the fields given, recounts the words, and leaves the rest alone', async () => {
    const { chapterId } = await book();
    const scene = await repo.create(LOCAL_ACCOUNT, chapterId, {
      ...blank,
      title: 'Lane',
      summary: 'Waiting.',
      tension: 2,
      status: null,
      body: 'one two',
    });
    const retitled = await repo.update(LOCAL_ACCOUNT, scene!.id, { title: 'The lane' });
    expect(retitled).toMatchObject({
      title: 'The lane',
      summary: 'Waiting.',
      tension: 2,
      status: null,
      body: 'one two',
      wordCount: 2,
    });
    const written = await repo.update(LOCAL_ACCOUNT, scene!.id, { body: 'one two three four', goal: 'G' });
    expect(written).toMatchObject({ title: 'The lane', goal: 'G', wordCount: 4, tension: 2 });
    const calmed = await repo.update(LOCAL_ACCOUNT, scene!.id, { tension: null });
    expect(calmed?.tension).toBeNull();
    const tense = await repo.update(LOCAL_ACCOUNT, scene!.id, { tension: 5, location: 'L' });
    expect(tense).toMatchObject({ tension: 5, location: 'L', chapterId, position: 1 });
  });

  it('moves a scene to the end of another chapter of the same story, and nowhere else', async () => {
    const { storyId, chapterId } = await book();
    const other = await chapter(storyId, 2);
    const stayed = await fresh(other, 'already here');
    const scene = await fresh(chapterId, 'moving');
    const moved = await repo.update(LOCAL_ACCOUNT, scene!.id, { chapterId: other, title: 'Moved' });
    expect(moved).toMatchObject({ chapterId: other, position: 2, title: 'Moved', body: 'moving' });
    expect((await repo.list(LOCAL_ACCOUNT, other)).map((s) => s.id)).toEqual([stayed!.id, moved!.id]);
    expect(await repo.list(LOCAL_ACCOUNT, chapterId)).toEqual([]);
    // Naming its own chapter changes nothing.
    const same = await repo.update(LOCAL_ACCOUNT, moved!.id, { chapterId: other });
    expect(same).toMatchObject({ chapterId: other, position: 2 });

    const elsewhere = await book();
    const theirs = await book(await stranger());
    for (const target of [elsewhere.chapterId, theirs.chapterId, NOBODY]) {
      await db.query('SAVEPOINT expected');
      await expect(
        repo.update(LOCAL_ACCOUNT, moved!.id, { chapterId: target }),
        target,
      ).rejects.toMatchObject({
        code: 'chapter_not_found',
        issues: [{ path: 'chapterId', message: 'That chapter is not in this story.' }],
      });
      await db.query('ROLLBACK TO SAVEPOINT expected');
    }
    expect((await repo.get(LOCAL_ACCOUNT, moved!.id))?.chapterId).toBe(other);
  });

  it('puts the scenes in the order given, in one statement', async () => {
    const { chapterId } = await book();
    const a = await fresh(chapterId, 'a');
    const b = await fresh(chapterId, 'b');
    const c = await fresh(chapterId, 'c');
    expect(await repo.reorder(LOCAL_ACCOUNT, chapterId, [c!.id, a!.id, b!.id])).toBe(3);
    const list = await repo.list(LOCAL_ACCOUNT, chapterId);
    expect(list.map((s) => s.id)).toEqual([c!.id, a!.id, b!.id]);
    expect(list.map((s) => s.position)).toEqual([1, 2, 3]);
    expect(await repo.reorder(LOCAL_ACCOUNT, chapterId, [a!.id, c!.id, b!.id])).toBe(3);
    expect((await repo.list(LOCAL_ACCOUNT, chapterId)).map((s) => s.id)).toEqual([a!.id, c!.id, b!.id]);
  });

  it('changes nothing unless the order names every scene of the chapter exactly once', async () => {
    const { storyId, chapterId } = await book();
    const a = await fresh(chapterId, 'a');
    const b = await fresh(chapterId, 'b');
    const elsewhere = await fresh(await chapter(storyId, 2), 'x');
    const attempts: string[][] = [
      [a!.id],
      [a!.id, b!.id, elsewhere!.id],
      [a!.id, elsewhere!.id],
      [a!.id, a!.id],
      [b!.id, NOBODY],
    ];
    for (const order of attempts) {
      expect(await repo.reorder(LOCAL_ACCOUNT, chapterId, order), order.join()).toBe(0);
      expect((await repo.list(LOCAL_ACCOUNT, chapterId)).map((s) => s.id)).toEqual([a!.id, b!.id]);
    }
    expect(await repo.reorder(NOBODY, chapterId, [a!.id, b!.id])).toBe(0);
    expect(await repo.reorder(LOCAL_ACCOUNT, NOBODY, [NOBODY])).toBe(0);
  });

  it('never shows, changes or deletes another account’s scene', async () => {
    const other = await stranger();
    const theirBook = await book(other);
    const theirs = await db.query<{ id: string }>(
      "INSERT INTO scenes (account_id, story_id, chapter_id, position, title) VALUES ($1, $2, $3, 1, 'Theirs') RETURNING id",
      [other, theirBook.storyId, theirBook.chapterId],
    );
    const mine = await fresh((await book()).chapterId);

    expect(await repo.get(LOCAL_ACCOUNT, theirs.rows[0]!.id)).toBeNull();
    expect(await repo.list(LOCAL_ACCOUNT, theirBook.chapterId)).toEqual([]);
    expect(await repo.update(LOCAL_ACCOUNT, theirs.rows[0]!.id, { title: 'Hijacked' })).toBeNull();
    expect(await repo.remove(LOCAL_ACCOUNT, theirs.rows[0]!.id)).toBe(false);
    const still = await db.query<{ title: string }>('SELECT title FROM scenes WHERE id = $1', [
      theirs.rows[0]!.id,
    ]);
    expect(still.rows[0]).toEqual({ title: 'Theirs' });

    expect(await repo.get(NOBODY, mine!.id)).toBeNull();
    expect(await repo.remove(NOBODY, mine!.id)).toBe(false);
  });

  it('deletes, and says so only once', async () => {
    const scene = await fresh((await book()).chapterId);
    expect(await repo.remove(LOCAL_ACCOUNT, scene!.id)).toBe(true);
    expect(await repo.remove(LOCAL_ACCOUNT, scene!.id)).toBe(false);
    expect(await repo.get(LOCAL_ACCOUNT, scene!.id)).toBeNull();
  });

  it('goes with its chapter, and loses only its point of view when the character goes', async () => {
    const { chapterId, characterId } = await book();
    const scene = await repo.create(LOCAL_ACCOUNT, chapterId, { ...blank, povCharacterId: characterId });
    await db.query('DELETE FROM characters WHERE id = $1', [characterId]);
    expect((await repo.get(LOCAL_ACCOUNT, scene!.id))?.povCharacterId).toBeNull();
    await db.query('DELETE FROM chapters WHERE id = $1', [chapterId]);
    expect(await repo.get(LOCAL_ACCOUNT, scene!.id)).toBeNull();
  });

  it('returns null for an id no scene has', async () => {
    expect(await repo.get(LOCAL_ACCOUNT, NOBODY)).toBeNull();
    expect(await repo.update(LOCAL_ACCOUNT, NOBODY, { title: 'W' })).toBeNull();
  });
});
