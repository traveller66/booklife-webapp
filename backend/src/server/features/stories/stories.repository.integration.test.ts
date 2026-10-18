import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StoryError } from './stories.errors';
import { createStoriesRepository, type StoriesRepository } from './stories.repository';

/**
 * The stories SQL against a real Postgres (the Docker database locally, a
 * service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, so the database is left
 * as it was found. Injection strings are stored and read back unchanged: the
 * proof that parameter binding holds.
 */
const url = process.env.TEST_DATABASE_URL;
const LOCAL_ACCOUNT = '00000000-0000-4000-8000-000000000001';
const NOBODY = '11111111-1111-4111-8111-111111111111';

const HOSTILE = [
  "'; DROP TABLE stories; --",
  "Robert'); DELETE FROM stories WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '\\x27 \\u0027',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

describe.skipIf(!url)('the stories repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: StoriesRepository;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createStoriesRepository(db);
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

  const fresh = (title = 'Mist') =>
    repo.create(LOCAL_ACCOUNT, {
      title,
      kind: 'novel',
      status: 'idea',
      synopsis: '',
      worldId: null,
      targetWords: null,
    });

  async function stranger(): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      "INSERT INTO accounts (display_name) VALUES ('Someone else') RETURNING id",
    );
    return rows[0]!.id;
  }

  it('creates a story with the defaults and reads it back', async () => {
    const story = await fresh();
    expect(story).toMatchObject({
      title: 'Mist',
      kind: 'novel',
      status: 'idea',
      synopsis: '',
      worldId: null,
      targetWords: null,
      chapterCount: 0,
      wordCount: 0,
      archivedAt: null,
    });
    expect(story.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(story.createdAt).toBe(story.updatedAt);
    expect(await repo.get(LOCAL_ACCOUNT, story.id)).toEqual(story);
  });

  it('stores every field', async () => {
    const world = await db.query<{ id: string }>(
      "INSERT INTO worlds (account_id, name) VALUES ($1, 'W') RETURNING id",
      [LOCAL_ACCOUNT],
    );
    const story = await repo.create(LOCAL_ACCOUNT, {
      title: 'Glade',
      kind: 'childrens_book',
      status: 'drafting',
      synopsis: 'A pixie clears the mist.',
      worldId: world.rows[0]!.id,
      targetWords: 80000,
    });
    expect(story).toMatchObject({
      title: 'Glade',
      kind: 'childrens_book',
      status: 'drafting',
      synopsis: 'A pixie clears the mist.',
      worldId: world.rows[0]!.id,
      targetWords: 80000,
    });
  });

  it('keeps hostile strings as the exact text they were, and the table survives', async () => {
    for (const text of HOSTILE) {
      const story = await repo.create(LOCAL_ACCOUNT, {
        title: text,
        kind: 'other',
        status: 'idea',
        synopsis: text,
        worldId: null,
        targetWords: null,
      });
      expect(story.title).toBe(text);
      expect(story.synopsis).toBe(text);
      expect((await repo.get(LOCAL_ACCOUNT, story.id))?.title).toBe(text);
    }
    const count = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM stories WHERE account_id = $1',
      [LOCAL_ACCOUNT],
    );
    expect(count.rows[0]!.n).toBeGreaterThanOrEqual(HOSTILE.length);
  });

  it('lists the shelf newest-edit first, and the archive separately', async () => {
    const first = await fresh('First');
    const second = await fresh('Second');
    const third = await fresh('Third');
    // now() is frozen inside a transaction and the trigger would re-stamp any
    // update, so set the clock by hand with the trigger out of the way.
    await db.query('ALTER TABLE stories DISABLE TRIGGER stories_set_updated_at');
    await db.query("UPDATE stories SET updated_at = now() - interval '2 hours' WHERE id = $1", [first.id]);
    await db.query("UPDATE stories SET updated_at = now() - interval '1 hour' WHERE id = $1", [second.id]);
    await db.query('ALTER TABLE stories ENABLE TRIGGER stories_set_updated_at');

    const shelf = (await repo.list(LOCAL_ACCOUNT, false)).map((s) => s.id);
    expect(shelf.indexOf(third.id)).toBeLessThan(shelf.indexOf(second.id));
    expect(shelf.indexOf(second.id)).toBeLessThan(shelf.indexOf(first.id));

    await repo.update(LOCAL_ACCOUNT, second.id, { archived: true });
    expect((await repo.list(LOCAL_ACCOUNT, false)).map((s) => s.id)).not.toContain(second.id);
    // The writer's own put-away stories may be here too; only ours are asserted.
    const archive = await repo.list(LOCAL_ACCOUNT, true);
    expect(archive.map((s) => s.id)).toContain(second.id);
    expect(archive.map((s) => s.id)).not.toContain(first.id);
    expect(archive.find((s) => s.id === second.id)!.archivedAt).not.toBeNull();
    expect(archive.every((s) => s.archivedAt !== null)).toBe(true);
  });

  it('updates only the fields given, and leaves the rest alone', async () => {
    const story = await repo.create(LOCAL_ACCOUNT, {
      title: 'Mist',
      kind: 'novel',
      status: 'idea',
      synopsis: 'Original.',
      worldId: null,
      targetWords: null,
    });
    const renamed = await repo.update(LOCAL_ACCOUNT, story.id, { title: 'Mist and Light' });
    expect(renamed).toMatchObject({
      title: 'Mist and Light',
      kind: 'novel',
      status: 'idea',
      synopsis: 'Original.',
    });
    const moved = await repo.update(LOCAL_ACCOUNT, story.id, { status: 'revising', kind: 'short_story' });
    expect(moved).toMatchObject({
      title: 'Mist and Light',
      kind: 'short_story',
      status: 'revising',
      synopsis: 'Original.',
    });
    const emptied = await repo.update(LOCAL_ACCOUNT, story.id, { synopsis: '' });
    expect(emptied?.synopsis).toBe('');
  });

  it('places a story in a world, and takes it out again with an explicit null', async () => {
    const world = await db.query<{ id: string }>(
      "INSERT INTO worlds (account_id, name) VALUES ($1, 'W') RETURNING id",
      [LOCAL_ACCOUNT],
    );
    const story = await fresh();
    const placed = await repo.update(LOCAL_ACCOUNT, story.id, { worldId: world.rows[0]!.id });
    expect(placed?.worldId).toBe(world.rows[0]!.id);
    const untouched = await repo.update(LOCAL_ACCOUNT, story.id, { title: 'Still placed' });
    expect(untouched?.worldId).toBe(world.rows[0]!.id);
    const unplaced = await repo.update(LOCAL_ACCOUNT, story.id, { worldId: null });
    expect(unplaced?.worldId).toBeNull();
  });

  it('archives once (the date does not move on a second archive) and unarchives', async () => {
    const story = await fresh();
    const archived = await repo.update(LOCAL_ACCOUNT, story.id, { archived: true });
    expect(archived?.archivedAt).not.toBeNull();
    const again = await repo.update(LOCAL_ACCOUNT, story.id, { archived: true, title: 'Still away' });
    expect(again?.archivedAt).toBe(archived?.archivedAt);
    const kept = await repo.update(LOCAL_ACCOUNT, story.id, { title: 'A rename does not unarchive' });
    expect(kept?.archivedAt).toBe(archived?.archivedAt);
    const back = await repo.update(LOCAL_ACCOUNT, story.id, { archived: false });
    expect(back?.archivedAt).toBeNull();
  });

  it('refuses a world that is not this account’s, as world_not_found', async () => {
    const other = await stranger();
    const theirWorld = await db.query<{ id: string }>(
      "INSERT INTO worlds (account_id, name) VALUES ($1, 'Theirs') RETURNING id",
      [other],
    );
    const story = await fresh();
    await db.query('SAVEPOINT expected');
    await expect(
      repo.update(LOCAL_ACCOUNT, story.id, { worldId: theirWorld.rows[0]!.id }),
    ).rejects.toMatchObject({ code: 'world_not_found' });
    await db.query('ROLLBACK TO SAVEPOINT expected');
    await db.query('SAVEPOINT expected2');
    const attempt = repo.create(LOCAL_ACCOUNT, {
      title: 'In their world',
      kind: 'novel',
      status: 'idea',
      synopsis: '',
      worldId: NOBODY,
      targetWords: null,
    });
    await expect(attempt).rejects.toBeInstanceOf(StoryError);
    await db.query('ROLLBACK TO SAVEPOINT expected2');
  });

  it('never shows, changes or deletes another account’s story', async () => {
    const other = await stranger();
    const theirs = await db.query<{ id: string }>(
      "INSERT INTO stories (account_id, title) VALUES ($1, 'Theirs') RETURNING id",
      [other],
    );
    const mine = await fresh('Mine');

    expect(await repo.get(LOCAL_ACCOUNT, theirs.rows[0]!.id)).toBeNull();
    expect((await repo.list(LOCAL_ACCOUNT, false)).map((s) => s.id)).not.toContain(theirs.rows[0]!.id);
    expect(await repo.update(LOCAL_ACCOUNT, theirs.rows[0]!.id, { title: 'Hijacked' })).toBeNull();
    expect(await repo.remove(LOCAL_ACCOUNT, theirs.rows[0]!.id, 'keep')).toBe(false);
    const still = await db.query<{ title: string }>('SELECT title FROM stories WHERE id = $1', [
      theirs.rows[0]!.id,
    ]);
    expect(still.rows[0]).toEqual({ title: 'Theirs' });

    expect(await repo.get(NOBODY, mine.id)).toBeNull();
    expect(await repo.remove(NOBODY, mine.id, 'keep')).toBe(false);
  });

  it('deletes, and says so only once', async () => {
    const story = await fresh();
    expect(await repo.remove(LOCAL_ACCOUNT, story.id, 'keep')).toBe(true);
    expect(await repo.remove(LOCAL_ACCOUNT, story.id, 'keep')).toBe(false);
    expect(await repo.get(LOCAL_ACCOUNT, story.id)).toBeNull();
  });

  describe('what happens to the cast when a story goes (V13)', () => {
    /** A story with two characters, one a scene's point of view, tied to each other, one in a picture. */
    async function storyWithCast() {
      const story = await fresh('Mist');
      const cast = await db.query<{ id: string }>(
        "INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'Wren'), ($1, $2, 'Ash') RETURNING id",
        [LOCAL_ACCOUNT, story.id],
      );
      const [wren, ash] = cast.rows.map((r) => r.id) as [string, string];
      const chapter = await db.query<{ id: string }>(
        'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
        [LOCAL_ACCOUNT, story.id],
      );
      await db.query(
        'INSERT INTO scenes (account_id, story_id, chapter_id, position, pov_character_id) VALUES ($1, $2, $3, 1, $4)',
        [LOCAL_ACCOUNT, story.id, chapter.rows[0]!.id, wren],
      );
      const [a, b] = [wren, ash].sort();
      await db.query(
        'INSERT INTO character_relationships (account_id, story_id, character_a, character_b) VALUES ($1, $2, $3, $4)',
        [LOCAL_ACCOUNT, story.id, a, b],
      );
      await db.query(
        `INSERT INTO art_assets (account_id, story_id, character_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256)
         VALUES ($1, $2, $3, 'character', 'Wren', 'image/webp', 10, 4, 3, $4, repeat('a', 64))`,
        [LOCAL_ACCOUNT, story.id, wren, `k-${wren}`],
      );
      return { story, wren, ash };
    }
    const rowsIn = async (sql: string, params: unknown[]) => (await db.query(sql, params)).rowCount ?? 0;

    it('keeps the cast as sketches by default: the profiles stay, what tied them to the story goes', async () => {
      const { story, wren, ash } = await storyWithCast();
      expect(await repo.remove(LOCAL_ACCOUNT, story.id, 'keep')).toBe(true);
      const left = await db.query<{ id: string; story_id: string | null; name: string }>(
        'SELECT id, story_id, name FROM characters WHERE id = ANY($1::uuid[]) ORDER BY name',
        [[wren, ash]],
      );
      expect(left.rows).toEqual([
        { id: ash, story_id: null, name: 'Ash' },
        { id: wren, story_id: null, name: 'Wren' },
      ]);
      expect(await rowsIn('SELECT 1 FROM scenes WHERE story_id = $1', [story.id])).toBe(0);
      expect(await rowsIn('SELECT 1 FROM character_relationships WHERE story_id = $1', [story.id])).toBe(0);
      expect(await rowsIn('SELECT 1 FROM art_assets WHERE story_id = $1', [story.id])).toBe(0);
    });

    it('deletes the cast too when asked, in the one statement', async () => {
      const { story, wren, ash } = await storyWithCast();
      expect(await repo.remove(LOCAL_ACCOUNT, story.id, 'delete')).toBe(true);
      expect(await rowsIn('SELECT 1 FROM characters WHERE id = ANY($1::uuid[])', [[wren, ash]])).toBe(0);
      expect(await rowsIn('SELECT 1 FROM scenes WHERE story_id = $1', [story.id])).toBe(0);
      expect(await repo.get(LOCAL_ACCOUNT, story.id)).toBeNull();
    });

    it('leaves a sketch, and another account’s story and cast, alone either way', async () => {
      const { story } = await storyWithCast();
      const sketch = await db.query<{ id: string }>(
        "INSERT INTO characters (account_id, name) VALUES ($1, 'Idea') RETURNING id",
        [LOCAL_ACCOUNT],
      );
      const other = await stranger();
      const theirs = await db.query<{ id: string }>(
        "INSERT INTO stories (account_id, title) VALUES ($1, 'Theirs') RETURNING id",
        [other],
      );
      await db.query("INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'Theirs')", [
        other,
        theirs.rows[0]!.id,
      ]);
      expect(await repo.remove(LOCAL_ACCOUNT, theirs.rows[0]!.id, 'delete')).toBe(false);
      expect(await repo.remove(LOCAL_ACCOUNT, story.id, 'delete')).toBe(true);
      const theirCast = await db.query('SELECT name FROM characters WHERE story_id = $1', [
        theirs.rows[0]!.id,
      ]);
      expect(theirCast.rows).toEqual([{ name: 'Theirs' }]);
      const idea = await db.query('SELECT name, story_id FROM characters WHERE id = $1', [
        sketch.rows[0]!.id,
      ]);
      expect(idea.rows).toEqual([{ name: 'Idea', story_id: null }]);
    });
  });

  it('returns null for an id no story has', async () => {
    expect(await repo.get(LOCAL_ACCOUNT, NOBODY)).toBeNull();
    expect(await repo.update(LOCAL_ACCOUNT, NOBODY, { title: 'T' })).toBeNull();
  });

  it('sets and clears the target length', async () => {
    const story = await fresh();
    expect(story.targetWords).toBeNull();
    const aimed = await repo.update(LOCAL_ACCOUNT, story.id, { targetWords: 80000 });
    expect(aimed?.targetWords).toBe(80000);
    expect((await repo.update(LOCAL_ACCOUNT, story.id, { title: 'Still aimed' }))?.targetWords).toBe(80000);
    expect((await repo.update(LOCAL_ACCOUNT, story.id, { targetWords: null }))?.targetWords).toBeNull();
  });

  it('counts the chapters and the words of the manuscript on every read', async () => {
    const story = await fresh('Counted');
    const other = await fresh('Not counted');
    const chapter = await db.query<{ id: string }>(
      'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1), ($1, $2, 2) RETURNING id',
      [LOCAL_ACCOUNT, story.id],
    );
    await db.query(
      "INSERT INTO scenes (account_id, story_id, chapter_id, position, body) VALUES ($1, $2, $3, 1, 'one two three'), ($1, $2, $3, 2, 'four five')",
      [LOCAL_ACCOUNT, story.id, chapter.rows[0]!.id],
    );
    expect(await repo.get(LOCAL_ACCOUNT, story.id)).toMatchObject({ chapterCount: 2, wordCount: 5 });
    expect(await repo.get(LOCAL_ACCOUNT, other.id)).toMatchObject({ chapterCount: 0, wordCount: 0 });
    const shelf = await repo.list(LOCAL_ACCOUNT, false);
    expect(shelf.find((s) => s.id === story.id)).toMatchObject({ chapterCount: 2, wordCount: 5 });
    expect(await repo.update(LOCAL_ACCOUNT, story.id, { title: 'Renamed' })).toMatchObject({
      chapterCount: 2,
      wordCount: 5,
    });
  });
});
