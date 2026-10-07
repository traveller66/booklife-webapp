import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createChaptersRepository, type ChaptersRepository } from './chapters.repository';

/**
 * The chapters SQL against a real Postgres (the Docker database locally, a
 * service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, so the database is left
 * as it was found. Injection strings are stored and read back unchanged: the
 * proof that parameter binding holds.
 */
const url = process.env.TEST_DATABASE_URL;
const LOCAL_ACCOUNT = '00000000-0000-4000-8000-000000000001';
const NOBODY = '11111111-1111-4111-8111-111111111111';

const HOSTILE = [
  "'; DROP TABLE chapters; --",
  "Robert'); DELETE FROM chapters WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '\\x27 \\u0027',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

describe.skipIf(!url)('the chapters repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: ChaptersRepository;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createChaptersRepository(db);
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

  async function story(accountId = LOCAL_ACCOUNT, title = 'Mist'): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO stories (account_id, title) VALUES ($1, $2) RETURNING id',
      [accountId, title],
    );
    return rows[0]!.id;
  }

  async function stranger(): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      "INSERT INTO accounts (display_name) VALUES ('Someone else') RETURNING id",
    );
    return rows[0]!.id;
  }

  async function scene(storyId: string, chapterId: string, position: number, body = ''): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO scenes (account_id, story_id, chapter_id, position, body) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [LOCAL_ACCOUNT, storyId, chapterId, position, body],
    );
    return rows[0]!.id;
  }

  const fresh = (storyId: string, title = '') => repo.create(LOCAL_ACCOUNT, storyId, { title, summary: '' });

  it('appends a chapter to its story with the defaults and reads it back', async () => {
    const storyId = await story();
    const first = await fresh(storyId);
    expect(first).toMatchObject({ storyId, position: 1, title: '', summary: '' });
    expect(first!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(first!.createdAt).toBe(first!.updatedAt);
    const second = await repo.create(LOCAL_ACCOUNT, storyId, { title: 'Two', summary: 'In which.' });
    expect(second).toMatchObject({ position: 2, title: 'Two', summary: 'In which.' });
    expect(await repo.get(LOCAL_ACCOUNT, second!.id)).toEqual(second);
  });

  it('appends after a gap, never into it', async () => {
    const storyId = await story();
    const a = await fresh(storyId, 'A');
    const b = await fresh(storyId, 'B');
    await fresh(storyId, 'C');
    await db.query('DELETE FROM chapters WHERE id = $1', [b!.id]);
    const d = await fresh(storyId, 'D');
    expect(d!.position).toBe(4);
    expect((await repo.manuscript(LOCAL_ACCOUNT, storyId)).map((c) => c.title)).toEqual(['A', 'C', 'D']);
    expect(a!.position).toBe(1);
  });

  it('returns null for a story that is not this account’s, and writes nothing', async () => {
    const theirs = await story(await stranger(), 'Theirs');
    expect(await fresh(theirs)).toBeNull();
    expect(await fresh(NOBODY)).toBeNull();
    const count = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM chapters WHERE story_id = $1',
      [theirs],
    );
    expect(count.rows[0]!.n).toBe(0);
  });

  it('keeps hostile strings as the exact text they were, and the table survives', async () => {
    const storyId = await story();
    for (const text of HOSTILE) {
      const chapter = await repo.create(LOCAL_ACCOUNT, storyId, { title: text, summary: text });
      expect(chapter!.title).toBe(text);
      expect((await repo.get(LOCAL_ACCOUNT, chapter!.id))?.summary).toBe(text);
    }
    const count = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM chapters WHERE story_id = $1',
      [storyId],
    );
    expect(count.rows[0]!.n).toBe(HOSTILE.length);
  });

  it('reads the manuscript: chapters in order, each with its scenes in order and their words', async () => {
    const storyId = await story();
    const one = await fresh(storyId, 'One');
    const two = await fresh(storyId, 'Two');
    const s2 = await scene(storyId, one!.id, 2, 'four five six seven');
    const s1 = await scene(storyId, one!.id, 1, 'one two three');
    const s3 = await scene(storyId, two!.id, 1, '');
    const elsewhere = await story(LOCAL_ACCOUNT, 'Elsewhere');
    await scene(elsewhere, (await fresh(elsewhere, 'X'))!.id, 1, 'not here');

    const manuscript = await repo.manuscript(LOCAL_ACCOUNT, storyId);
    expect(manuscript.map((c) => c.title)).toEqual(['One', 'Two']);
    expect(manuscript[0]!.scenes.map((s) => s.id)).toEqual([s1, s2]);
    expect(manuscript[0]!.scenes.map((s) => s.wordCount)).toEqual([3, 4]);
    expect(manuscript[0]!.wordCount).toBe(7);
    expect(manuscript[1]!.scenes.map((s) => s.id)).toEqual([s3]);
    expect(manuscript[1]!.wordCount).toBe(0);
    expect(manuscript[0]!.scenes[0]).not.toHaveProperty('body');
    expect(manuscript[0]!.scenes[0]).toMatchObject({
      storyId,
      chapterId: one!.id,
      position: 1,
      title: '',
      summary: '',
      goal: '',
      location: '',
      povCharacterId: null,
      tension: null,
      status: null,
    });
    expect(await repo.manuscript(LOCAL_ACCOUNT, NOBODY)).toEqual([]);
  });

  it('reads the prose: chapters in order, each scene’s exact text in order, and nothing of anyone else’s', async () => {
    const storyId = await story();
    const one = await fresh(storyId, 'One');
    const two = await fresh(storyId, '');
    const s2 = await scene(storyId, one!.id, 2, 'Then the mist.\n\nAnd after it, the lane.');
    const s1 = await scene(storyId, one!.id, 1, HOSTILE.join('\n\n'));
    const elsewhere = await story(LOCAL_ACCOUNT, 'Elsewhere');
    await scene(elsewhere, (await fresh(elsewhere, 'X'))!.id, 1, 'not here');
    const someone = await stranger();
    const theirs = await story(someone, 'Theirs');
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
      [someone, theirs],
    );
    await db.query(
      "INSERT INTO scenes (account_id, story_id, chapter_id, position, body) VALUES ($1, $2, $3, 1, 'Theirs alone.')",
      [someone, theirs, rows[0]!.id],
    );

    expect(await repo.prose(LOCAL_ACCOUNT, storyId)).toEqual([
      {
        id: one!.id,
        position: 1,
        title: 'One',
        scenes: [
          { id: s1, position: 1, title: '', body: HOSTILE.join('\n\n') },
          { id: s2, position: 2, title: '', body: 'Then the mist.\n\nAnd after it, the lane.' },
        ],
      },
      { id: two!.id, position: 2, title: '', scenes: [] },
    ]);
    expect(await repo.prose(LOCAL_ACCOUNT, NOBODY)).toEqual([]);
    expect(await repo.prose(LOCAL_ACCOUNT, theirs)).toEqual([]);
    expect(await repo.prose(NOBODY, storyId)).toEqual([]);
    expect((await repo.prose(someone, theirs))[0]!.scenes.map((s) => s.body)).toEqual(['Theirs alone.']);
  });

  it('knows whether a story exists for this account', async () => {
    const mine = await story();
    const theirs = await story(await stranger(), 'Theirs');
    expect(await repo.storyExists(LOCAL_ACCOUNT, mine)).toBe(true);
    expect(await repo.storyExists(LOCAL_ACCOUNT, theirs)).toBe(false);
    expect(await repo.storyExists(LOCAL_ACCOUNT, NOBODY)).toBe(false);
    expect(await repo.storyExists(NOBODY, mine)).toBe(false);
  });

  it('updates only the fields given, and leaves the rest alone', async () => {
    const storyId = await story();
    const chapter = await repo.create(LOCAL_ACCOUNT, storyId, { title: 'One', summary: 'First.' });
    const renamed = await repo.update(LOCAL_ACCOUNT, chapter!.id, { title: 'First Light' });
    expect(renamed).toMatchObject({ title: 'First Light', summary: 'First.', position: 1 });
    const emptied = await repo.update(LOCAL_ACCOUNT, chapter!.id, { title: '', summary: 'Changed.' });
    expect(emptied).toMatchObject({ title: '', summary: 'Changed.' });
  });

  it('puts the chapters in the order given, in one statement', async () => {
    const storyId = await story();
    const a = await fresh(storyId, 'A');
    const b = await fresh(storyId, 'B');
    const c = await fresh(storyId, 'C');
    expect(await repo.reorder(LOCAL_ACCOUNT, storyId, [c!.id, a!.id, b!.id])).toBe(3);
    const manuscript = await repo.manuscript(LOCAL_ACCOUNT, storyId);
    expect(manuscript.map((ch) => ch.title)).toEqual(['C', 'A', 'B']);
    expect(manuscript.map((ch) => ch.position)).toEqual([1, 2, 3]);
    // A swap passes through a duplicate position; the deferred key allows it.
    expect(await repo.reorder(LOCAL_ACCOUNT, storyId, [a!.id, c!.id, b!.id])).toBe(3);
    expect((await repo.manuscript(LOCAL_ACCOUNT, storyId)).map((ch) => ch.title)).toEqual(['A', 'C', 'B']);
  });

  it('changes nothing unless the order names every chapter of the story exactly once', async () => {
    const storyId = await story();
    const a = await fresh(storyId, 'A');
    const b = await fresh(storyId, 'B');
    const elsewhere = await fresh(await story(LOCAL_ACCOUNT, 'Other'), 'X');
    const theirs = await story(await stranger(), 'Theirs');
    const attempts: string[][] = [
      [a!.id], // one missing
      [a!.id, b!.id, elsewhere!.id], // one too many
      [a!.id, elsewhere!.id], // right length, wrong chapter
      [a!.id, a!.id], // a duplicate
      [b!.id, NOBODY],
    ];
    for (const order of attempts) {
      expect(await repo.reorder(LOCAL_ACCOUNT, storyId, order), order.join()).toBe(0);
      expect((await repo.manuscript(LOCAL_ACCOUNT, storyId)).map((ch) => ch.title)).toEqual(['A', 'B']);
    }
    expect(await repo.reorder(LOCAL_ACCOUNT, theirs, [a!.id, b!.id])).toBe(0);
    expect(await repo.reorder(NOBODY, storyId, [a!.id, b!.id])).toBe(0);
    expect(await repo.reorder(LOCAL_ACCOUNT, NOBODY, [NOBODY])).toBe(0);
  });

  it('never shows, changes or deletes another account’s chapter', async () => {
    const other = await stranger();
    const theirStory = await story(other, 'Theirs');
    const theirs = await db.query<{ id: string }>(
      "INSERT INTO chapters (account_id, story_id, position, title) VALUES ($1, $2, 1, 'Theirs') RETURNING id",
      [other, theirStory],
    );
    const mine = await fresh(await story(), 'Mine');

    expect(await repo.get(LOCAL_ACCOUNT, theirs.rows[0]!.id)).toBeNull();
    expect(await repo.manuscript(LOCAL_ACCOUNT, theirStory)).toEqual([]);
    expect(await repo.update(LOCAL_ACCOUNT, theirs.rows[0]!.id, { title: 'Hijacked' })).toBeNull();
    expect(await repo.remove(LOCAL_ACCOUNT, theirs.rows[0]!.id)).toBe(false);
    const still = await db.query<{ title: string }>('SELECT title FROM chapters WHERE id = $1', [
      theirs.rows[0]!.id,
    ]);
    expect(still.rows[0]).toEqual({ title: 'Theirs' });

    expect(await repo.get(NOBODY, mine!.id)).toBeNull();
    expect(await repo.remove(NOBODY, mine!.id)).toBe(false);
  });

  it('deletes, and says so only once, and takes its scenes with it', async () => {
    const storyId = await story();
    const chapter = await fresh(storyId);
    const sceneId = await scene(storyId, chapter!.id, 1, 'gone with it');
    expect(await repo.remove(LOCAL_ACCOUNT, chapter!.id)).toBe(true);
    expect(await repo.remove(LOCAL_ACCOUNT, chapter!.id)).toBe(false);
    expect(await repo.get(LOCAL_ACCOUNT, chapter!.id)).toBeNull();
    expect((await db.query('SELECT 1 FROM scenes WHERE id = $1', [sceneId])).rowCount).toBe(0);
  });

  it('goes with its story when the story is deleted', async () => {
    const storyId = await story();
    const chapter = await fresh(storyId);
    await db.query('DELETE FROM stories WHERE id = $1', [storyId]);
    expect(await repo.get(LOCAL_ACCOUNT, chapter!.id)).toBeNull();
  });

  it('returns null for an id no chapter has', async () => {
    expect(await repo.get(LOCAL_ACCOUNT, NOBODY)).toBeNull();
    expect(await repo.update(LOCAL_ACCOUNT, NOBODY, { title: 'W' })).toBeNull();
  });
});
