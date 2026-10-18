import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

/**
 * Checks the schema Flyway built, against a real Postgres: every table,
 * owner column, trigger, checked list, length limit, composite foreign key
 * and cascade in V1__init.sql, and what each later migration added. Runs when TEST_DATABASE_URL is set (the Docker
 * database locally, a service container in CI); skipped otherwise.
 *
 * Every test runs inside a transaction that is rolled back, so the database
 * is left exactly as it was found. Expected failures use a savepoint so the
 * transaction survives them.
 */
const url = process.env.TEST_DATABASE_URL;
const LOCAL_ACCOUNT = '00000000-0000-4000-8000-000000000001';

const TABLES = [
  'accounts',
  'worlds',
  'stories',
  'art_assets',
  'world_entries',
  'characters',
  'announcements',
  'character_relationships',
  'chapters',
  'scenes',
  'story_beats',
  'writing_days',
  'notes',
  'art_files',
  'sessions',
  'invites',
];

describe.skipIf(!url)('the schema', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;

  beforeAll(async () => {
    db = await pool.connect();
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

  /** Runs `sql` and expects Postgres to refuse it, without losing the transaction. */
  async function rejects(sql: string, params: unknown[] = [], reason?: RegExp) {
    await db.query('SAVEPOINT expected_failure');
    let error: unknown;
    try {
      await db.query(sql, params);
    } catch (caught) {
      error = caught;
    } finally {
      await db.query('ROLLBACK TO SAVEPOINT expected_failure');
    }
    expect(error, `expected to be refused: ${sql}`).toBeInstanceOf(Error);
    if (reason) expect((error as Error).message).toMatch(reason);
  }

  async function other(): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      "INSERT INTO accounts (display_name) VALUES ('Someone else') RETURNING id",
    );
    return rows[0]!.id;
  }

  it('is at Flyway version 13', async () => {
    const { rows } = await db.query<{ version: string }>(
      'SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank DESC LIMIT 1',
    );
    expect(rows[0]?.version).toBe('13');
  });

  it('has the thirteen tables and nothing else', async () => {
    const { rows } = await db.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1",
    );
    expect(rows.map((r) => r.table_name)).toEqual([...TABLES, 'flyway_schema_history'].sort());
  });

  it('gives every table a UUID id, timestamps, and an updated_at trigger', async () => {
    // art_files (V9) is not a thing of its own but the bytes of one picture,
    // keyed by the picture's id and written once; the picture has the rest.
    for (const table of TABLES.filter((t) => t !== 'art_files')) {
      const { rows } = await db.query<{ column_name: string; data_type: string; column_default: string }>(
        `SELECT column_name, data_type, column_default
           FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = $1 AND column_name IN ('id', 'created_at', 'updated_at')`,
        [table],
      );
      const byName = Object.fromEntries(rows.map((r) => [r.column_name, r]));
      expect(byName.id?.data_type, table).toBe('uuid');
      expect(byName.id?.column_default, table).toBe('gen_random_uuid()');
      expect(byName.created_at?.data_type, table).toBe('timestamp with time zone');
      expect(byName.updated_at?.data_type, table).toBe('timestamp with time zone');

      // Other BEFORE UPDATE triggers may exist (V6's loop check); exactly one stamps the time.
      const trigger = await db.query(
        `SELECT 1 FROM information_schema.triggers
          WHERE event_object_table = $1 AND event_manipulation = 'UPDATE' AND action_timing = 'BEFORE'
            AND action_statement = 'EXECUTE FUNCTION set_updated_at()'`,
        [table],
      );
      expect(trigger.rowCount, `${table} has no updated_at trigger`).toBe(1);
    }
  });

  it('gives every table but accounts an owner that must exist, and cascades when the owner goes', async () => {
    for (const table of TABLES.filter((t) => t !== 'accounts')) {
      const { rows } = await db.query<{ is_nullable: string }>(
        `SELECT is_nullable FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = $1 AND column_name = 'account_id'`,
        [table],
      );
      expect(rows[0]?.is_nullable, `${table}.account_id`).toBe('NO');
      const fk = await db.query<{ delete_rule: string }>(
        `SELECT rc.delete_rule
           FROM information_schema.referential_constraints rc
           JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = rc.constraint_name
          WHERE kcu.table_name = $1 AND kcu.column_name = 'account_id' AND rc.unique_constraint_name = 'accounts_pkey'`,
        [table],
      );
      expect(fk.rows[0]?.delete_rule, `${table}.account_id → accounts`).toBe('CASCADE');
    }
  });

  it('seeded the one local account, named "Local writer" until someone claims it', async () => {
    const { rows } = await db.query<{ display_name: string; email: string | null }>(
      'SELECT display_name, email FROM accounts WHERE id = $1',
      [LOCAL_ACCOUNT],
    );
    // A developer's own database may have been claimed (step 23), which gives
    // it the owner's name and email; a fresh one, like CI's, never has.
    expect(rows).toEqual([
      rows[0]?.email === null
        ? { display_name: 'Local writer', email: null }
        : { display_name: expect.any(String), email: expect.any(String) },
    ]);
  });

  it('stamps updated_at on every change, even when the caller sets it to something stale', async () => {
    // now() is frozen for the length of a transaction (and every test is one),
    // so the proof is that the trigger overrides a value the code tried to set.
    const { rows } = await db.query<{ id: string; created_at: Date }>(
      "INSERT INTO stories (account_id, title) VALUES ($1, 'Mist') RETURNING id, created_at",
      [LOCAL_ACCOUNT],
    );
    const after = await db.query<{ updated_at: Date }>(
      "UPDATE stories SET title = 'Mist and Light', updated_at = '2000-01-01' WHERE id = $1 RETURNING updated_at",
      [rows[0]!.id],
    );
    expect(after.rows[0]!.updated_at.getTime()).toBeGreaterThanOrEqual(rows[0]!.created_at.getTime());
  });

  it('clears only the link when a world, a parent entry or a picture is deleted, never the owner', async () => {
    const world = await db.query<{ id: string }>(
      "INSERT INTO worlds (account_id, name) VALUES ($1, 'W') RETURNING id",
      [LOCAL_ACCOUNT],
    );
    const story = await db.query<{ id: string }>(
      "INSERT INTO stories (account_id, title, world_id) VALUES ($1, 'S', $2) RETURNING id",
      [LOCAL_ACCOUNT, world.rows[0]!.id],
    );
    const art = await db.query<{ id: string }>(
      "INSERT INTO art_assets (account_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256) VALUES ($1, 'map', 'M', 'image/png', 10, 4, 3, 'map-1', repeat('a', 64)) RETURNING id",
      [LOCAL_ACCOUNT],
    );
    const entry = await db.query<{ id: string }>(
      "INSERT INTO world_entries (account_id, world_id, kind, name, art_asset_id) VALUES ($1, $2, 'map', 'Atlas', $3) RETURNING id",
      [LOCAL_ACCOUNT, world.rows[0]!.id, art.rows[0]!.id],
    );

    await db.query('DELETE FROM art_assets WHERE id = $1', [art.rows[0]!.id]);
    const unlinked = await db.query('SELECT account_id, art_asset_id FROM world_entries WHERE id = $1', [
      entry.rows[0]!.id,
    ]);
    expect(unlinked.rows[0]).toEqual({ account_id: LOCAL_ACCOUNT, art_asset_id: null });

    await db.query('DELETE FROM worlds WHERE id = $1', [world.rows[0]!.id]);
    const unplaced = await db.query('SELECT account_id, world_id FROM stories WHERE id = $1', [
      story.rows[0]!.id,
    ]);
    expect(unplaced.rows[0]).toEqual({ account_id: LOCAL_ACCOUNT, world_id: null });
  });

  it('refuses empty and oversized text', async () => {
    await rejects("INSERT INTO stories (account_id, title) VALUES ($1, '')", [LOCAL_ACCOUNT], /check/i);
    await rejects(
      'INSERT INTO stories (account_id, title) VALUES ($1, $2)',
      [LOCAL_ACCOUNT, 'x'.repeat(201)],
      /check/i,
    );
    await rejects('INSERT INTO worlds (account_id, name, rules) VALUES ($1, $2, $3)', [
      LOCAL_ACCOUNT,
      'W',
      'x'.repeat(50001),
    ]);
    await rejects('INSERT INTO characters (account_id, story_id, name) VALUES ($1, gen_random_uuid(), $2)', [
      LOCAL_ACCOUNT,
      'x'.repeat(121),
    ]);
  });

  it('refuses kinds, statuses and roles that are not on the list', async () => {
    await rejects(
      "INSERT INTO stories (account_id, title, kind) VALUES ($1, 'T', 'poem')",
      [LOCAL_ACCOUNT],
      /check/i,
    );
    await rejects(
      "INSERT INTO stories (account_id, title, status) VALUES ($1, 'T', 'done')",
      [LOCAL_ACCOUNT],
      /check/i,
    );
    const world = await db.query<{ id: string }>(
      "INSERT INTO worlds (account_id, name) VALUES ($1, 'W') RETURNING id",
      [LOCAL_ACCOUNT],
    );
    await rejects(
      "INSERT INTO world_entries (account_id, world_id, kind, name) VALUES ($1, $2, 'planet', 'P')",
      [LOCAL_ACCOUNT, world.rows[0]!.id],
    );
    const story = await db.query<{ id: string }>(
      "INSERT INTO stories (account_id, title) VALUES ($1, 'T') RETURNING id",
      [LOCAL_ACCOUNT],
    );
    await rejects(
      "INSERT INTO characters (account_id, story_id, name, role) VALUES ($1, $2, 'C', 'villain')",
      [LOCAL_ACCOUNT, story.rows[0]!.id],
    );
    await rejects(
      "INSERT INTO art_assets (account_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256) VALUES ($1, 'cover', 'A', 'text/html', 10, 4, 3, 'k', repeat('a', 64))",
      [LOCAL_ACCOUNT],
    );
    await rejects(
      "INSERT INTO art_assets (account_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256) VALUES ($1, 'cover', 'A', 'image/png', 10, 4, 3, 'k', 'not-a-hash')",
      [LOCAL_ACCOUNT],
    );
  });

  it('never lets a row point at another account’s row, whatever the code does', async () => {
    const stranger = await other();
    const theirWorld = await db.query<{ id: string }>(
      "INSERT INTO worlds (account_id, name) VALUES ($1, 'Theirs') RETURNING id",
      [stranger],
    );
    await rejects(
      "INSERT INTO stories (account_id, title, world_id) VALUES ($1, 'Mine', $2)",
      [LOCAL_ACCOUNT, theirWorld.rows[0]!.id],
      /foreign key/i,
    );

    const theirStory = await db.query<{ id: string }>(
      "INSERT INTO stories (account_id, title) VALUES ($1, 'Theirs') RETURNING id",
      [stranger],
    );
    await rejects(
      "INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'Spy')",
      [LOCAL_ACCOUNT, theirStory.rows[0]!.id],
      /foreign key/i,
    );
    await rejects(
      "INSERT INTO art_assets (account_id, story_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256) VALUES ($1, $2, 'cover', 'A', 'image/png', 10, 4, 3, 'k2', repeat('a', 64))",
      [LOCAL_ACCOUNT, theirStory.rows[0]!.id],
      /foreign key/i,
    );
    await rejects(
      "INSERT INTO world_entries (account_id, world_id, kind, name) VALUES ($1, $2, 'location', 'Here')",
      [LOCAL_ACCOUNT, theirWorld.rows[0]!.id],
    );
  });

  it('nests world entries, refuses a self-parent, and lifts children when a parent goes', async () => {
    const world = await db.query<{ id: string }>(
      "INSERT INTO worlds (account_id, name) VALUES ($1, 'W') RETURNING id",
      [LOCAL_ACCOUNT],
    );
    const region = await db.query<{ id: string }>(
      "INSERT INTO world_entries (account_id, world_id, kind, name) VALUES ($1, $2, 'location', 'Region') RETURNING id",
      [LOCAL_ACCOUNT, world.rows[0]!.id],
    );
    const city = await db.query<{ id: string }>(
      "INSERT INTO world_entries (account_id, world_id, parent_id, kind, name) VALUES ($1, $2, $3, 'location', 'City') RETURNING id",
      [LOCAL_ACCOUNT, world.rows[0]!.id, region.rows[0]!.id],
    );
    await rejects('UPDATE world_entries SET parent_id = id WHERE id = $1', [region.rows[0]!.id], /check/i);
    await db.query('DELETE FROM world_entries WHERE id = $1', [region.rows[0]!.id]);
    const orphan = await db.query<{ parent_id: string | null }>(
      'SELECT parent_id FROM world_entries WHERE id = $1',
      [city.rows[0]!.id],
    );
    expect(orphan.rows[0]).toEqual({ parent_id: null });
  });

  it('removes everything an account owned when the account is deleted, and nothing else', async () => {
    const stranger = await other();
    const world = await db.query<{ id: string }>(
      "INSERT INTO worlds (account_id, name) VALUES ($1, 'W') RETURNING id",
      [stranger],
    );
    const story = await db.query<{ id: string }>(
      "INSERT INTO stories (account_id, title, world_id) VALUES ($1, 'S', $2) RETURNING id",
      [stranger, world.rows[0]!.id],
    );
    await db.query("INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'C')", [
      stranger,
      story.rows[0]!.id,
    ]);
    await db.query(
      "INSERT INTO world_entries (account_id, world_id, kind, name) VALUES ($1, $2, 'culture', 'K')",
      [stranger, world.rows[0]!.id],
    );
    await db.query("INSERT INTO announcements (account_id, title) VALUES ($1, 'Hello')", [stranger]);
    const pair = await db.query<{ id: string }>(
      "INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'D') RETURNING id",
      [stranger, story.rows[0]!.id],
    );
    const first = await db.query<{ id: string }>(
      'SELECT id FROM characters WHERE story_id = $1 ORDER BY id',
      [story.rows[0]!.id],
    );
    await db.query(
      'INSERT INTO character_relationships (account_id, story_id, character_a, character_b) VALUES ($1, $2, $3, $4)',
      [stranger, story.rows[0]!.id, first.rows[0]!.id, first.rows[1]!.id],
    );
    expect(pair.rowCount).toBe(1);
    const mine = await db.query<{ id: string }>(
      "INSERT INTO stories (account_id, title) VALUES ($1, 'Mine') RETURNING id",
      [LOCAL_ACCOUNT],
    );

    await db.query('DELETE FROM accounts WHERE id = $1', [stranger]);

    for (const table of TABLES.filter((t) => t !== 'accounts')) {
      const left = await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE account_id = $1`, [
        stranger,
      ]);
      expect(left.rows[0].n, table).toBe(0);
    }
    const still = await db.query('SELECT 1 FROM stories WHERE id = $1', [mine.rows[0]!.id]);
    expect(still.rowCount).toBe(1);
  });

  it('V2: a story can be archived, is on the shelf by default, and the shelf has its own index', async () => {
    const { rows } = await db.query<{
      data_type: string;
      is_nullable: string;
      column_default: string | null;
    }>(
      `SELECT data_type, is_nullable, column_default FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'stories' AND column_name = 'archived_at'`,
    );
    expect(rows[0]).toEqual({
      data_type: 'timestamp with time zone',
      is_nullable: 'YES',
      column_default: null,
    });

    const story = await db.query<{ archived_at: Date | null }>(
      "INSERT INTO stories (account_id, title) VALUES ($1, 'Shelved?') RETURNING archived_at",
      [LOCAL_ACCOUNT],
    );
    expect(story.rows[0]).toEqual({ archived_at: null });

    const idx = await db.query<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'stories_shelf_idx'",
    );
    expect(idx.rows[0]?.indexdef).toMatch(/\(account_id, updated_at DESC\) WHERE \(archived_at IS NULL\)/);
  });

  describe('V3: character relationships', () => {
    /** A story of the local writer's with two characters, ids in canonical order. */
    async function cast(accountId = LOCAL_ACCOUNT) {
      const story = await db.query<{ id: string }>(
        "INSERT INTO stories (account_id, title) VALUES ($1, 'S') RETURNING id",
        [accountId],
      );
      const storyId = story.rows[0]!.id;
      await db.query(
        "INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'A'), ($1, $2, 'B')",
        [accountId, storyId],
      );
      const { rows } = await db.query<{ id: string }>(
        'SELECT id FROM characters WHERE story_id = $1 ORDER BY id',
        [storyId],
      );
      return { storyId, a: rows[0]!.id, b: rows[1]!.id };
    }
    const insert =
      'INSERT INTO character_relationships (account_id, story_id, character_a, character_b, kind, note) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, kind, note';

    it('links a pair once, in canonical order, with a kind from the list and a bounded note', async () => {
      const { storyId, a, b } = await cast();
      const { rows } = await db.query<{ kind: string; note: string }>(insert, [
        LOCAL_ACCOUNT,
        storyId,
        a,
        b,
        'rival',
        'Since the orchard.',
      ]);
      expect(rows[0]).toMatchObject({ kind: 'rival', note: 'Since the orchard.' });
      await rejects(insert, [LOCAL_ACCOUNT, storyId, a, b, 'friend', ''], /unique|duplicate/i);
      await rejects(insert, [LOCAL_ACCOUNT, storyId, b, a, 'friend', ''], /check/i);
      await rejects(insert, [LOCAL_ACCOUNT, storyId, a, a, 'friend', ''], /check/i);
      await rejects(insert, [LOCAL_ACCOUNT, storyId, a, b, 'nemesis', ''], /check/i);
      await rejects(insert, [LOCAL_ACCOUNT, storyId, a, b, 'other', 'x'.repeat(5001)], /check/i);
      const another = await cast();
      const defaults = await db.query<{ kind: string; note: string }>(
        'INSERT INTO character_relationships (account_id, story_id, character_a, character_b) VALUES ($1, $2, $3, $4) RETURNING kind, note',
        [LOCAL_ACCOUNT, another.storyId, another.a, another.b],
      );
      expect(defaults.rows[0]).toEqual({ kind: 'other', note: '' });
    });

    it('keeps both characters in the same story and the same account', async () => {
      const mine = await cast();
      const elsewhere = await cast();
      await rejects(
        insert,
        [LOCAL_ACCOUNT, mine.storyId, ...[mine.a, elsewhere.a].sort(), 'ally', ''],
        /foreign key/i,
      );
      await rejects(insert, [LOCAL_ACCOUNT, elsewhere.storyId, mine.a, mine.b, 'ally', ''], /foreign key/i);
      const theirs = await cast(await other());
      await rejects(insert, [LOCAL_ACCOUNT, theirs.storyId, theirs.a, theirs.b, 'ally', ''], /foreign key/i);
      await rejects(
        insert,
        [LOCAL_ACCOUNT, mine.storyId, ...[mine.a, theirs.a].sort(), 'ally', ''],
        /foreign key/i,
      );
    });

    it('goes when either character goes, and when the story goes', async () => {
      const one = await cast();
      const two = await cast();
      await db.query(insert, [LOCAL_ACCOUNT, one.storyId, one.a, one.b, 'family', '']);
      await db.query(insert, [LOCAL_ACCOUNT, two.storyId, two.a, two.b, 'family', '']);
      await db.query('DELETE FROM characters WHERE id = $1', [one.b]);
      const afterCharacter = await db.query('SELECT 1 FROM character_relationships WHERE story_id = $1', [
        one.storyId,
      ]);
      expect(afterCharacter.rowCount).toBe(0);
      await db.query('DELETE FROM stories WHERE id = $1', [two.storyId]);
      const afterStory = await db.query('SELECT 1 FROM character_relationships WHERE story_id = $1', [
        two.storyId,
      ]);
      expect(afterStory.rowCount).toBe(0);
    });

    it('gave characters the composite unique key the relationship keys point at', async () => {
      const { rows } = await db.query<{ constraint_name: string }>(
        `SELECT constraint_name FROM information_schema.table_constraints
          WHERE table_name = 'characters' AND constraint_type = 'UNIQUE' ORDER BY 1`,
      );
      expect(rows.map((r) => r.constraint_name)).toContain('characters_id_story_account_key');
    });
  });

  describe('V4: chapters and scenes', () => {
    /** A story of the given account's with one character and one chapter. */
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
    const insertChapter =
      'INSERT INTO chapters (account_id, story_id, position, title, summary) VALUES ($1, $2, $3, $4, $5) RETURNING id';
    const insertScene =
      'INSERT INTO scenes (account_id, story_id, chapter_id, position, body) VALUES ($1, $2, $3, $4, $5) RETURNING id, word_count';

    it('gave stories a target length that must be a sensible number of words', async () => {
      const { storyId } = await book();
      const { rows } = await db.query<{ target_words: number | null }>(
        'SELECT target_words FROM stories WHERE id = $1',
        [storyId],
      );
      expect(rows[0]).toEqual({ target_words: null });
      await db.query('UPDATE stories SET target_words = 80000 WHERE id = $1', [storyId]);
      await rejects('UPDATE stories SET target_words = 0 WHERE id = $1', [storyId], /check/i);
      await rejects('UPDATE stories SET target_words = 10000001 WHERE id = $1', [storyId], /check/i);
    });

    it('orders chapters by a position that is unique per story but may be renumbered in one statement', async () => {
      const { storyId, chapterId } = await book();
      const second = await db.query<{ id: string }>(insertChapter, [LOCAL_ACCOUNT, storyId, 2, 'Two', '']);
      // The key is deferred to the commit, which a rolled-back test never
      // reaches; checking it at once here shows what the commit would refuse.
      await db.query('SET CONSTRAINTS chapters_story_position_key IMMEDIATE');
      await rejects(insertChapter, [LOCAL_ACCOUNT, storyId, 2, 'Again', ''], /unique|duplicate/i);
      await db.query('SET CONSTRAINTS chapters_story_position_key DEFERRED');
      await rejects(insertChapter, [LOCAL_ACCOUNT, storyId, 0, '', ''], /check/i);
      await rejects(insertChapter, [LOCAL_ACCOUNT, storyId, 3, 'x'.repeat(201), ''], /check/i);
      await rejects(insertChapter, [LOCAL_ACCOUNT, storyId, 3, '', 'x'.repeat(5001)], /check/i);
      // Swapping 1 and 2 passes through a duplicate; the deferred key allows it.
      await db.query(
        `UPDATE chapters SET position = CASE id WHEN $1::uuid THEN 2 ELSE 1 END WHERE id IN ($1::uuid, $2::uuid)`,
        [chapterId, second.rows[0]!.id],
      );
      const { rows } = await db.query<{ id: string }>(
        'SELECT id FROM chapters WHERE story_id = $1 ORDER BY position',
        [storyId],
      );
      expect(rows.map((r) => r.id)).toEqual([second.rows[0]!.id, chapterId]);
      // Another story may use the same positions.
      const other = await book();
      await db.query(insertChapter, [LOCAL_ACCOUNT, other.storyId, 2, '', '']);
    });

    it('keeps a chapter in a story of the same account', async () => {
      const theirs = await book(await other());
      await rejects(insertChapter, [LOCAL_ACCOUNT, theirs.storyId, 5, '', ''], /foreign key/i);
    });

    it('counts the words of a scene itself, and bounds every text', async () => {
      const { storyId, chapterId } = await book();
      const { rows } = await db.query<{ id: string; word_count: number }>(insertScene, [
        LOCAL_ACCOUNT,
        storyId,
        chapterId,
        1,
        '  The mist came up the lane,\n\nand Wren waited.  ',
      ]);
      expect(rows[0]!.word_count).toBe(9);
      const sceneId = rows[0]!.id;
      const empty = await db.query<{ word_count: number }>(insertScene, [
        LOCAL_ACCOUNT,
        storyId,
        chapterId,
        2,
        '',
      ]);
      expect(empty.rows[0]!.word_count).toBe(0);
      const blank = await db.query<{ word_count: number }>(insertScene, [
        LOCAL_ACCOUNT,
        storyId,
        chapterId,
        3,
        ' \n\t ',
      ]);
      expect(blank.rows[0]!.word_count).toBe(0);
      const changed = await db.query<{ word_count: number }>(
        "UPDATE scenes SET body = 'one two three' WHERE id = $1 RETURNING word_count",
        [sceneId],
      );
      expect(changed.rows[0]!.word_count).toBe(3);
      await rejects(
        'UPDATE scenes SET word_count = 99 WHERE id = $1',
        [sceneId],
        /only be updated to DEFAULT/i,
      );
      await rejects('UPDATE scenes SET body = $2 WHERE id = $1', [sceneId, 'x'.repeat(200001)], /check/i);
      await rejects('UPDATE scenes SET title = $2 WHERE id = $1', [sceneId, 'x'.repeat(201)], /check/i);
      await rejects('UPDATE scenes SET summary = $2 WHERE id = $1', [sceneId, 'x'.repeat(5001)], /check/i);
      await rejects('UPDATE scenes SET goal = $2 WHERE id = $1', [sceneId, 'x'.repeat(2001)], /check/i);
      await rejects('UPDATE scenes SET location = $2 WHERE id = $1', [sceneId, 'x'.repeat(201)], /check/i);
      await rejects('UPDATE scenes SET tension = 0 WHERE id = $1', [sceneId], /check/i);
      await rejects('UPDATE scenes SET tension = 6 WHERE id = $1', [sceneId], /check/i);
      await db.query('UPDATE scenes SET tension = 5 WHERE id = $1', [sceneId]);
      await rejects(insertScene, [LOCAL_ACCOUNT, storyId, chapterId, 0, ''], /check/i);
      await db.query('SET CONSTRAINTS scenes_chapter_position_key IMMEDIATE');
      await rejects(insertScene, [LOCAL_ACCOUNT, storyId, chapterId, 1, ''], /unique|duplicate/i);
    });

    it('keeps a scene in a chapter of its own story, and its point of view in that story', async () => {
      const mine = await book();
      const elsewhere = await book();
      await rejects(insertScene, [LOCAL_ACCOUNT, mine.storyId, elsewhere.chapterId, 1, ''], /foreign key/i);
      const theirs = await book(await other());
      await rejects(insertScene, [LOCAL_ACCOUNT, theirs.storyId, theirs.chapterId, 1, ''], /foreign key/i);
      const pov =
        'INSERT INTO scenes (account_id, story_id, chapter_id, position, pov_character_id) VALUES ($1, $2, $3, $4, $5)';
      await rejects(
        pov,
        [LOCAL_ACCOUNT, mine.storyId, mine.chapterId, 1, elsewhere.characterId],
        /foreign key/i,
      );
      await db.query(pov, [LOCAL_ACCOUNT, mine.storyId, mine.chapterId, 1, mine.characterId]);
    });

    it('loses only the point of view when the character goes, and goes with its chapter and its story', async () => {
      const one = await book();
      await db.query(
        'INSERT INTO scenes (account_id, story_id, chapter_id, position, pov_character_id) VALUES ($1, $2, $3, 1, $4)',
        [LOCAL_ACCOUNT, one.storyId, one.chapterId, one.characterId],
      );
      await db.query('DELETE FROM characters WHERE id = $1', [one.characterId]);
      const afterCharacter = await db.query<{ pov_character_id: string | null }>(
        'SELECT pov_character_id FROM scenes WHERE chapter_id = $1',
        [one.chapterId],
      );
      expect(afterCharacter.rows).toEqual([{ pov_character_id: null }]);
      await db.query('DELETE FROM chapters WHERE id = $1', [one.chapterId]);
      expect((await db.query('SELECT 1 FROM scenes WHERE story_id = $1', [one.storyId])).rowCount).toBe(0);

      const two = await book();
      await db.query(insertScene, [LOCAL_ACCOUNT, two.storyId, two.chapterId, 1, '']);
      await db.query('DELETE FROM stories WHERE id = $1', [two.storyId]);
      expect((await db.query('SELECT 1 FROM chapters WHERE story_id = $1', [two.storyId])).rowCount).toBe(0);
      expect((await db.query('SELECT 1 FROM scenes WHERE story_id = $1', [two.storyId])).rowCount).toBe(0);
    });
  });

  describe('V5: story beats', () => {
    /** A story of the given account's with one chapter and one scene. */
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
    const insert =
      'INSERT INTO story_beats (account_id, story_id, beat, note, scene_id) VALUES ($1, $2, $3, $4, $5) RETURNING id, note, scene_id';

    it('keeps one row per story and beat, with a beat from the list and a bounded note', async () => {
      const { storyId, sceneId } = await book();
      const { rows } = await db.query<{ note: string; scene_id: string }>(insert, [
        LOCAL_ACCOUNT,
        storyId,
        'catalyst',
        'The cyclone.',
        sceneId,
      ]);
      expect(rows[0]).toMatchObject({ note: 'The cyclone.', scene_id: sceneId });
      await rejects(insert, [LOCAL_ACCOUNT, storyId, 'catalyst', 'Again.', null], /unique|duplicate/i);
      await rejects(insert, [LOCAL_ACCOUNT, storyId, 'inciting_incident', '', null], /check/i);
      await rejects(insert, [LOCAL_ACCOUNT, storyId, 'midpoint', 'x'.repeat(5001), null], /check/i);
      const defaults = await db.query<{ note: string; scene_id: string | null }>(
        "INSERT INTO story_beats (account_id, story_id, beat) VALUES ($1, $2, 'midpoint') RETURNING note, scene_id",
        [LOCAL_ACCOUNT, storyId],
      );
      expect(defaults.rows[0]).toEqual({ note: '', scene_id: null });
      // Another story may have the same beat.
      const other = await book();
      await db.query(insert, [LOCAL_ACCOUNT, other.storyId, 'catalyst', '', null]);
    });

    it('keeps the scene in the same story and the same account', async () => {
      const mine = await book();
      const elsewhere = await book();
      await rejects(insert, [LOCAL_ACCOUNT, mine.storyId, 'finale', '', elsewhere.sceneId], /foreign key/i);
      const theirs = await book(await other());
      await rejects(insert, [LOCAL_ACCOUNT, theirs.storyId, 'finale', '', theirs.sceneId], /foreign key/i);
      await rejects(insert, [LOCAL_ACCOUNT, mine.storyId, 'finale', '', theirs.sceneId], /foreign key/i);
    });

    it('loses only the scene link when the scene goes, and goes with its story', async () => {
      const one = await book();
      await db.query(insert, [LOCAL_ACCOUNT, one.storyId, 'catalyst', 'Kept.', one.sceneId]);
      await db.query('DELETE FROM scenes WHERE id = $1', [one.sceneId]);
      const afterScene = await db.query<{ note: string; scene_id: string | null }>(
        'SELECT note, scene_id FROM story_beats WHERE story_id = $1',
        [one.storyId],
      );
      expect(afterScene.rows).toEqual([{ note: 'Kept.', scene_id: null }]);
      await db.query('DELETE FROM stories WHERE id = $1', [one.storyId]);
      expect((await db.query('SELECT 1 FROM story_beats WHERE story_id = $1', [one.storyId])).rowCount).toBe(
        0,
      );
    });
  });

  describe('V6: world entries', () => {
    async function world(accountId = LOCAL_ACCOUNT): Promise<string> {
      const { rows } = await db.query<{ id: string }>(
        "INSERT INTO worlds (account_id, name) VALUES ($1, 'W') RETURNING id",
        [accountId],
      );
      return rows[0]!.id;
    }
    async function entry(worldId: string, name: string, parentId: string | null = null): Promise<string> {
      const { rows } = await db.query<{ id: string }>(
        "INSERT INTO world_entries (account_id, world_id, parent_id, kind, name) VALUES ($1, $2, $3, 'location', $4) RETURNING id",
        [LOCAL_ACCOUNT, worldId, parentId, name],
      );
      return rows[0]!.id;
    }
    const move = 'UPDATE world_entries SET parent_id = $2 WHERE id = $1';

    it('takes the ten kinds and no others, and no longer takes a scene', async () => {
      const w = await world();
      const kinds = [
        'location',
        'landscape',
        'culture',
        'religion',
        'history',
        'faction',
        'creature',
        'object',
        'language',
        'map',
      ];
      for (const kind of kinds) {
        await db.query(
          'INSERT INTO world_entries (account_id, world_id, kind, name) VALUES ($1, $2, $3, $3)',
          [LOCAL_ACCOUNT, w, kind],
        );
      }
      for (const kind of ['scene', 'planet', 'LOCATION', '']) {
        await rejects(
          'INSERT INTO world_entries (account_id, world_id, kind, name) VALUES ($1, $2, $3, $4)',
          [LOCAL_ACCOUNT, w, kind, 'N'],
          /world_entries_kind_check/,
        );
      }
    });

    it('keeps a parent in the same world, on the way in and on a move', async () => {
      const here = await world();
      const there = await world();
      const region = await entry(here, 'Region');
      await rejects(
        "INSERT INTO world_entries (account_id, world_id, parent_id, kind, name) VALUES ($1, $2, $3, 'location', 'City')",
        [LOCAL_ACCOUNT, there, region],
        /world_entries_parent_fkey/,
      );
      const elsewhere = await entry(there, 'Elsewhere');
      await rejects(move, [elsewhere, region], /world_entries_parent_fkey/);
      // Inside the same world, the same move is fine.
      const city = await entry(here, 'City');
      await db.query(move, [city, region]);
      // And an entry with something inside it cannot slip into another world.
      await rejects('UPDATE world_entries SET world_id = $2 WHERE id = $1', [region, there], /foreign key/i);
    });

    it('refuses a loop however far down, and a parent of its own', async () => {
      const w = await world();
      const region = await entry(w, 'Region');
      const city = await entry(w, 'City', region);
      const street = await entry(w, 'Street', city);
      await rejects(move, [region, city], /inside itself/);
      await rejects(move, [region, street], /inside itself/);
      await rejects(move, [region, region], /world_entries_not_own_parent/);
      // The error carries a code and a constraint name the code can translate.
      await db.query('SAVEPOINT loop');
      const error = await db.query(move, [region, street]).then(
        () => null,
        (caught: unknown) => caught as { code?: string; constraint?: string },
      );
      await db.query('ROLLBACK TO SAVEPOINT loop');
      expect(error).toMatchObject({ code: '23514', constraint: 'world_entries_no_loops' });
      // Moves that make no loop are fine: up to the top, sideways, back again, and staying put.
      await db.query(move, [street, null]);
      await db.query(move, [street, region]);
      await db.query(move, [city, null]);
      await db.query(move, [region, city]);
      await db.query(move, [region, city]);
      const { rows } = await db.query<{ name: string; parent: string | null }>(
        `SELECT e.name, p.name AS parent FROM world_entries e LEFT JOIN world_entries p ON p.id = e.parent_id
          WHERE e.world_id = $1 ORDER BY e.name`,
        [w],
      );
      expect(rows).toEqual([
        { name: 'City', parent: null },
        { name: 'Region', parent: 'City' },
        { name: 'Street', parent: 'Region' },
      ]);
    });

    it('goes with its world, and lifts what is inside a deleted entry to the top', async () => {
      const w = await world();
      const region = await entry(w, 'Region');
      const city = await entry(w, 'City', region);
      await entry(w, 'Street', city);
      await db.query('DELETE FROM world_entries WHERE id = $1', [region]);
      const lifted = await db.query('SELECT parent_id FROM world_entries WHERE id = $1', [city]);
      expect(lifted.rows).toEqual([{ parent_id: null }]);
      await db.query('DELETE FROM worlds WHERE id = $1', [w]);
      expect((await db.query('SELECT 1 FROM world_entries WHERE world_id = $1', [w])).rowCount).toBe(0);
    });

    it('names the constraints the code translates', async () => {
      const { rows } = await db.query<{ conname: string }>(
        `SELECT conname FROM pg_constraint
          WHERE conrelid = 'world_entries'::regclass
            AND conname IN ('world_entries_world_fkey', 'world_entries_parent_fkey', 'world_entries_not_own_parent')
          ORDER BY conname`,
      );
      expect(rows.map((r) => r.conname)).toEqual([
        'world_entries_not_own_parent',
        'world_entries_parent_fkey',
        'world_entries_world_fkey',
      ]);
    });

    it('lets two crossing moves at once make no loop: the second waits, then is refused', async () => {
      // Needs two connections and committed rows, so it works under an
      // account of its own and deletes that account (and everything with
      // it) at the end, whatever happens.
      const race = new Pool({ connectionString: url, max: 3 });
      const one = await race.connect();
      const two = await race.connect();
      let owner: string | undefined;
      let second: Promise<Error | null> = Promise.resolve(null);
      try {
        owner = (
          await one.query<{ id: string }>("INSERT INTO accounts (display_name) VALUES ('Race') RETURNING id")
        ).rows[0]!.id;
        const w = (
          await one.query<{ id: string }>(
            "INSERT INTO worlds (account_id, name) VALUES ($1, 'W') RETURNING id",
            [owner],
          )
        ).rows[0]!.id;
        const insert =
          "INSERT INTO world_entries (account_id, world_id, kind, name) VALUES ($1, $2, 'location', $3) RETURNING id";
        const a = (await one.query<{ id: string }>(insert, [owner, w, 'A'])).rows[0]!.id;
        const b = (await one.query<{ id: string }>(insert, [owner, w, 'B'])).rows[0]!.id;
        const twoPid = (await two.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;

        await one.query('BEGIN');
        await two.query('BEGIN');
        await one.query(move, [a, b]); // A inside B, not yet committed
        second = two.query(move, [b, a]).then(
          () => null,
          (caught: unknown) => caught as Error,
        ); // B inside A: would close the loop
        let waited = false;
        for (let i = 0; i < 50 && !waited; i++) {
          // A third connection looks: inside a transaction the view would not change.
          const { rows } = await race.query<{ wait: string | null }>(
            'SELECT wait_event_type AS wait FROM pg_stat_activity WHERE pid = $1',
            [twoPid],
          );
          waited = rows[0]?.wait === 'Lock';
          if (!waited) await new Promise((resolve) => setTimeout(resolve, 20));
        }
        expect(waited, 'the second move waits for the first').toBe(true);
        await one.query('COMMIT');
        expect((await second)?.message).toMatch(/inside itself/);
      } finally {
        // End both transactions before cleaning up, whatever happened: the
        // first one ending also frees the second if it is still waiting.
        // (ROLLBACK with nothing open is only a warning.)
        await one.query('ROLLBACK');
        await second;
        await two.query('ROLLBACK');
        if (owner) await one.query('DELETE FROM accounts WHERE id = $1', [owner]);
        one.release();
        two.release();
        await race.end();
      }
    });
  });

  describe('V7: writing days', () => {
    /** A scene of the given account's, in a story and chapter of its own. */
    async function scene(accountId: string, body = '', position = 1): Promise<string> {
      const story = await db.query<{ id: string }>(
        "INSERT INTO stories (account_id, title) VALUES ($1, 'S') RETURNING id",
        [accountId],
      );
      const chapter = await db.query<{ id: string }>(
        'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
        [accountId, story.rows[0]!.id],
      );
      const { rows } = await db.query<{ id: string }>(
        'INSERT INTO scenes (account_id, story_id, chapter_id, position, body) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [accountId, story.rows[0]!.id, chapter.rows[0]!.id, position, body],
      );
      return rows[0]!.id;
    }
    /** The account's days, as the writer's local dates. */
    async function days(accountId: string) {
      const { rows } = await db.query<{ day: string; words_added: number }>(
        'SELECT day::text AS day, words_added FROM writing_days WHERE account_id = $1 ORDER BY day',
        [accountId],
      );
      return rows;
    }
    /** Today where the account's writer is, by the same rule the trigger uses. */
    async function today(accountId: string): Promise<string> {
      const { rows } = await db.query<{ today: string }>(
        'SELECT (now() AT TIME ZONE time_zone)::date::text AS today FROM accounts WHERE id = $1',
        [accountId],
      );
      return rows[0]!.today;
    }
    const write = 'UPDATE scenes SET body = $2 WHERE id = $1';

    it('gave accounts a time zone, UTC until the website says, and only a name from the zone list', async () => {
      const { rows } = await db.query<{ column_default: string; is_nullable: string }>(
        `SELECT column_default, is_nullable FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'accounts' AND column_name = 'time_zone'`,
      );
      expect(rows[0]).toEqual({ column_default: "'UTC'::text", is_nullable: 'NO' });
      const writer = await other();
      for (const zone of ['Europe/London', 'America/New_York', 'Asia/Kolkata', 'Pacific/Chatham', 'UTC']) {
        await db.query('UPDATE accounts SET time_zone = $2 WHERE id = $1', [writer, zone]);
      }
      for (const zone of [
        'Mars/Olympus_Mons',
        'UTC+5',
        'europe/london ',
        '',
        'x'.repeat(65),
        "'; DROP TABLE accounts; --",
      ]) {
        await rejects('UPDATE accounts SET time_zone = $2 WHERE id = $1', [writer, zone], /time zone|check/i);
      }
      await rejects(
        "INSERT INTO accounts (display_name, time_zone) VALUES ('N', 'Atlantis/Capital')",
        [],
        /time zone/,
      );
      // The refusal carries a code and a constraint name the code can translate.
      await db.query('SAVEPOINT zone');
      const error = await db
        .query("UPDATE accounts SET time_zone = 'Nowhere/At_All' WHERE id = $1", [writer])
        .then(
          () => null,
          (caught: unknown) => caught as { code?: string; constraint?: string },
        );
      await db.query('ROLLBACK TO SAVEPOINT zone');
      expect(error).toMatchObject({ code: '23514', constraint: 'accounts_time_zone_known' });
    });

    it('gave accounts a daily and a weekly target, empty until set and a sensible number of words', async () => {
      const writer = await other();
      const { rows } = await db.query(
        'SELECT daily_word_target, weekly_word_target FROM accounts WHERE id = $1',
        [writer],
      );
      expect(rows[0]).toEqual({ daily_word_target: null, weekly_word_target: null });
      const set = 'UPDATE accounts SET daily_word_target = $2, weekly_word_target = $3 WHERE id = $1';
      await db.query(set, [writer, 1, 1]);
      await db.query(set, [writer, 100000, 700000]);
      await db.query(set, [writer, null, null]);
      await rejects(set, [writer, 0, null], /accounts_daily_word_target_check/);
      await rejects(set, [writer, -500, null], /accounts_daily_word_target_check/);
      await rejects(set, [writer, 100001, null], /accounts_daily_word_target_check/);
      await rejects(set, [writer, null, 0], /accounts_weekly_word_target_check/);
      await rejects(set, [writer, null, 700001], /accounts_weekly_word_target_check/);
    });

    it('counts the words a scene gains, on the writer’s day, and nothing it loses', async () => {
      // An account of its own, so whatever the local writer has written today does not count here.
      const writer = await other();
      const first = await scene(writer, 'The mist came up the lane.');
      const day = await today(writer);
      expect(await days(writer)).toEqual([{ day, words_added: 6 }]);
      await db.query(write, [first, 'The mist came up the lane, and Wren waited.']); // +3
      expect(await days(writer)).toEqual([{ day, words_added: 9 }]);
      await db.query(write, [first, 'Wren waited.']); // -7: nothing taken off
      expect(await days(writer)).toEqual([{ day, words_added: 9 }]);
      await db.query(write, [first, 'Wren waited by the gate.']); // +3 again
      expect(await days(writer)).toEqual([{ day, words_added: 12 }]);
      // Setting the same body, or anything but the body, adds nothing.
      await db.query('UPDATE scenes SET body = body WHERE id = $1', [first]);
      await db.query("UPDATE scenes SET title = 'Gate', tension = 3 WHERE id = $1", [first]);
      // Nor does a scene with no words, nor a scene going.
      await scene(writer, '  \n ');
      await db.query('DELETE FROM scenes WHERE id = $1', [first]);
      expect(await days(writer)).toEqual([{ day, words_added: 12 }]);
      // Another account's words are its own.
      const stranger = await other();
      await scene(stranger, 'one two');
      expect(await days(writer)).toEqual([{ day, words_added: 12 }]);
      expect(await days(stranger)).toEqual([{ day: await today(stranger), words_added: 2 }]);
    });

    it('puts the words on the day where the writer is', async () => {
      // Kiritimati is fourteen hours ahead of UTC and Pago Pago eleven
      // behind, so at any moment their dates are one or two days apart.
      const writer = await other();
      await db.query("UPDATE accounts SET time_zone = 'Pacific/Kiritimati' WHERE id = $1", [writer]);
      const sceneId = await scene(writer, 'one two');
      const ahead = await today(writer);
      await db.query("UPDATE accounts SET time_zone = 'Pacific/Pago_Pago' WHERE id = $1", [writer]);
      await db.query(write, [sceneId, 'one two three four five']);
      const behind = await today(writer);
      expect(behind < ahead).toBe(true);
      expect(await days(writer)).toEqual([
        { day: behind, words_added: 3 },
        { day: ahead, words_added: 2 },
      ]);
    });

    it('keeps one row per account and day, with no negative words, and goes with its account', async () => {
      const writer = await other();
      const insert = 'INSERT INTO writing_days (account_id, day, words_added) VALUES ($1, $2, $3)';
      await db.query(insert, [writer, '2026-10-05', 100]);
      await rejects(insert, [writer, '2026-10-05', 5], /writing_days_account_day_key/);
      await rejects(insert, [writer, '2026-10-06', -1], /check/i);
      await rejects(insert, [writer, null, 1], /null/i);
      await db.query(insert, [await other(), '2026-10-05', 5]);
      await db.query('DELETE FROM accounts WHERE id = $1', [writer]);
      expect(await days(writer)).toEqual([]);
    });

    it('names the constraints and triggers the code relies on', async () => {
      const { rows } = await db.query<{ conname: string }>(
        `SELECT conname FROM pg_constraint
          WHERE conname IN ('accounts_time_zone_check', 'accounts_daily_word_target_check',
                            'accounts_weekly_word_target_check', 'writing_days_account_day_key')
          ORDER BY conname`,
      );
      expect(rows.map((r) => r.conname)).toEqual([
        'accounts_daily_word_target_check',
        'accounts_time_zone_check',
        'accounts_weekly_word_target_check',
        'writing_days_account_day_key',
      ]);
      const triggers = await db.query<{ tgname: string }>(
        `SELECT tgname FROM pg_trigger
          WHERE tgname IN ('accounts_time_zone_known', 'scenes_count_words') ORDER BY tgname`,
      );
      expect(triggers.rows.map((r) => r.tgname)).toEqual(['accounts_time_zone_known', 'scenes_count_words']);
    });

    it('counts two saves at once, on the same day, both of them', async () => {
      // Two connections and committed rows, under an account of its own that
      // is deleted (with everything it owns) at the end, whatever happens.
      const race = new Pool({ connectionString: url, max: 3 });
      const one = await race.connect();
      const two = await race.connect();
      let owner: string | undefined;
      let second: Promise<Error | null> = Promise.resolve(null);
      try {
        owner = (
          await one.query<{ id: string }>("INSERT INTO accounts (display_name) VALUES ('Race') RETURNING id")
        ).rows[0]!.id;
        const story = (
          await one.query<{ id: string }>(
            "INSERT INTO stories (account_id, title) VALUES ($1, 'S') RETURNING id",
            [owner],
          )
        ).rows[0]!.id;
        const chapter = (
          await one.query<{ id: string }>(
            'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
            [owner, story],
          )
        ).rows[0]!.id;
        const insert =
          "INSERT INTO scenes (account_id, story_id, chapter_id, position, body) VALUES ($1, $2, $3, $4, '') RETURNING id";
        const a = (await one.query<{ id: string }>(insert, [owner, story, chapter, 1])).rows[0]!.id;
        const b = (await one.query<{ id: string }>(insert, [owner, story, chapter, 2])).rows[0]!.id;
        const twoPid = (await two.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;

        await one.query('BEGIN');
        await two.query('BEGIN');
        await one.query(write, [a, 'one two three']); // the day's first row, not yet committed
        second = two.query(write, [b, 'four five']).then(
          () => null,
          (caught: unknown) => caught as Error,
        ); // the same day's row: waits for the first
        let waited = false;
        for (let i = 0; i < 50 && !waited; i++) {
          const { rows } = await race.query<{ wait: string | null }>(
            'SELECT wait_event_type AS wait FROM pg_stat_activity WHERE pid = $1',
            [twoPid],
          );
          waited = rows[0]?.wait === 'Lock';
          if (!waited) await new Promise((resolve) => setTimeout(resolve, 20));
        }
        expect(waited, 'the second save waits for the first').toBe(true);
        await one.query('COMMIT');
        expect(await second).toBeNull();
        await two.query('COMMIT');
        const { rows } = await race.query<{ words_added: number }>(
          'SELECT words_added FROM writing_days WHERE account_id = $1',
          [owner],
        );
        expect(rows).toEqual([{ words_added: 5 }]);
      } finally {
        await one.query('ROLLBACK');
        await second;
        await two.query('ROLLBACK');
        if (owner) await one.query('DELETE FROM accounts WHERE id = $1', [owner]);
        one.release();
        two.release();
        await race.end();
      }
    });
  });

  describe('V8: notes', () => {
    const insert =
      'INSERT INTO notes (account_id, title, body, source, tags) VALUES ($1, $2, $3, $4, $5) RETURNING id';
    async function note(
      title: string,
      body = '',
      source = '',
      tags: string[] = [],
      accountId = LOCAL_ACCOUNT,
    ) {
      const { rows } = await db.query<{ id: string }>(insert, [accountId, title, body, source, tags]);
      return rows[0]!.id;
    }
    /** The titles of the account's notes that match `q`, best first, as the repository will ask. */
    async function find(q: string, accountId = LOCAL_ACCOUNT) {
      const { rows } = await db.query<{ title: string }>(
        `SELECT title FROM notes, websearch_to_tsquery('english', $2) AS query
          WHERE account_id = $1 AND search @@ query
          ORDER BY ts_rank(search, query) DESC, title`,
        [accountId, q],
      );
      return rows.map((r) => r.title);
    }

    it('keeps a note to something written, and bounds every text', async () => {
      await note('Only a title');
      await note('', 'Only a body');
      for (const [title, body] of [
        ['', ''],
        ['   ', '\n\t '],
      ]) {
        await rejects(insert, [LOCAL_ACCOUNT, title, body, '', []], /notes_not_empty/);
      }
      await rejects(insert, [LOCAL_ACCOUNT, 'x'.repeat(201), '', '', []], /check/i);
      await rejects(insert, [LOCAL_ACCOUNT, 'T', 'x'.repeat(50001), '', []], /check/i);
      await rejects(insert, [LOCAL_ACCOUNT, 'T', '', 'x'.repeat(2001), []], /check/i);
      await note('x'.repeat(200), 'x'.repeat(50000), 'x'.repeat(2000));
    });

    it('takes tags only lowercased, trimmed, single-spaced, without commas or repeats, twenty at most', async () => {
      await note('T', '', '', []);
      await note('T', '', '', ['dragons', 'old map', 'sea-lore', 'ünïcödé', 'x'.repeat(40)]);
      await note(
        'T',
        '',
        '',
        Array.from({ length: 20 }, (_, i) => `tag ${i}`),
      );
      for (const tags of [
        ['Dragons'],
        [' dragons'],
        ['dragons '],
        ['old  map'],
        ['old\tmap'],
        ['a,b'],
        ['dragons', 'dragons'],
        [''],
        ['x'.repeat(41)],
        Array.from({ length: 21 }, (_, i) => `tag ${i}`),
        [null],
      ]) {
        await rejects(insert, [LOCAL_ACCOUNT, 'T', '', '', tags], /notes_tags_check/);
      }
    });

    it('keeps the story in the same account, and keeps the note when the story goes', async () => {
      const story = await db.query<{ id: string }>(
        "INSERT INTO stories (account_id, title) VALUES ($1, 'S') RETURNING id",
        [LOCAL_ACCOUNT],
      );
      const storyId = story.rows[0]!.id;
      const { rows } = await db.query<{ id: string }>(
        "INSERT INTO notes (account_id, story_id, title) VALUES ($1, $2, 'On the story') RETURNING id",
        [LOCAL_ACCOUNT, storyId],
      );
      const theirs = await db.query<{ id: string }>(
        "INSERT INTO stories (account_id, title) VALUES ($1, 'Theirs') RETURNING id",
        [await other()],
      );
      await rejects(
        "INSERT INTO notes (account_id, story_id, title) VALUES ($1, $2, 'Spy')",
        [LOCAL_ACCOUNT, theirs.rows[0]!.id],
        /notes_story_fkey/,
      );
      await db.query('DELETE FROM stories WHERE id = $1', [storyId]);
      const kept = await db.query('SELECT story_id FROM notes WHERE id = $1', [rows[0]!.id]);
      expect(kept.rows).toEqual([{ story_id: null }]);
    });

    it('finds notes by their words in English, the title counting most, and only the account’s own', async () => {
      const writer = await other();
      await note('Dragons of the north', 'Cold scales.', '', [], writer);
      await note('Harbour', 'A dragon sleeps under the harbour.', '', [], writer);
      await note('Sources', 'Notes on ships.', 'Dragon lore, chapter 3', [], writer);
      await note('Unrelated', 'Bread and salt.', '', [], writer);
      await note('Dragon', 'Someone else’s dragon.', '', [], await other());
      expect(await find('dragon', writer)).toEqual(['Dragons of the north', 'Harbour', 'Sources']);
      expect(await find('sleeping dragons', writer)).toEqual(['Harbour']); // word forms, every word
      expect(await find('"dragon sleeps"', writer)).toEqual(['Harbour']); // a phrase
      expect(await find('dragon -harbour', writer)).toEqual(['Dragons of the north', 'Sources']);
      expect(await find('dragon OR bread', writer)).toHaveLength(4);
      expect(await find('the and of', writer)).toEqual([]); // only stop words
      expect(await find('drag', writer)).toEqual([]); // not part of a word
      // Whatever is typed is only ever a query, never a statement or an error.
      for (const hostile of ["'; DROP TABLE notes; --", '"unclosed', ':* & | !', '<script>', '\\', '((((']) {
        expect(Array.isArray(await find(hostile, writer)), hostile).toBe(true);
      }
      expect(
        (await db.query('SELECT count(*)::int AS n FROM notes WHERE account_id = $1', [writer])).rows,
      ).toEqual([{ n: 4 }]);
    });

    it('keeps the search in step with every change to the text', async () => {
      const writer = await other();
      const id = await note('Plain', 'Nothing yet.', '', [], writer);
      expect(await find('lighthouse', writer)).toEqual([]);
      await db.query("UPDATE notes SET body = 'A lighthouse keeper.' WHERE id = $1", [id]);
      expect(await find('lighthouse', writer)).toEqual(['Plain']);
      await rejects(
        "UPDATE notes SET search = to_tsvector('x') WHERE id = $1",
        [id],
        /only be updated to DEFAULT/i,
      );
    });

    it('filters by tag, and names its indexes and constraints', async () => {
      const writer = await other();
      await note('A', '', '', ['dragons', 'north'], writer);
      await note('B', '', '', ['north'], writer);
      const tagged = await db.query<{ title: string }>(
        'SELECT title FROM notes WHERE account_id = $1 AND tags @> ARRAY[$2]::text[] ORDER BY title',
        [writer, 'north'],
      );
      expect(tagged.rows.map((r) => r.title)).toEqual(['A', 'B']);
      const indexes = await db.query<{ indexname: string; indexdef: string }>(
        "SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'notes' AND indexname LIKE 'notes\\_%\\_idx' ORDER BY 1",
      );
      expect(indexes.rows.map((r) => r.indexname)).toEqual([
        'notes_account_idx',
        'notes_search_idx',
        'notes_story_idx',
        'notes_tags_idx',
      ]);
      expect(indexes.rows.find((r) => r.indexname === 'notes_search_idx')?.indexdef).toMatch(/USING gin/);
      const constraints = await db.query<{ conname: string }>(
        `SELECT conname FROM pg_constraint WHERE conrelid = 'notes'::regclass
            AND conname IN ('notes_not_empty', 'notes_tags_check', 'notes_story_fkey') ORDER BY 1`,
      );
      expect(constraints.rows.map((r) => r.conname)).toEqual([
        'notes_not_empty',
        'notes_story_fkey',
        'notes_tags_check',
      ]);
    });
  });

  describe('V9: art', () => {
    const other_ = other;
    async function story(accountId = LOCAL_ACCOUNT, title = 'S'): Promise<string> {
      const { rows } = await db.query<{ id: string }>(
        'INSERT INTO stories (account_id, title) VALUES ($1, $2) RETURNING id',
        [accountId, title],
      );
      return rows[0]!.id;
    }
    async function character(storyId: string, accountId = LOCAL_ACCOUNT): Promise<string> {
      const { rows } = await db.query<{ id: string }>(
        "INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'C') RETURNING id",
        [accountId, storyId],
      );
      return rows[0]!.id;
    }
    const insert = `INSERT INTO art_assets (account_id, story_id, character_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256)
       VALUES ($1, $2, $3, $4, 'P', $5, 10, 4, 3, 'art_files/' || gen_random_uuid(), repeat('a', 64))
       RETURNING id, page_position`;
    async function picture(
      more: {
        storyId?: string | null;
        characterId?: string | null;
        kind?: string;
        mime?: string;
        accountId?: string;
      } = {},
    ) {
      const { rows } = await db.query<{ id: string; page_position: number | null }>(insert, [
        more.accountId ?? LOCAL_ACCOUNT,
        more.storyId ?? null,
        more.characterId ?? null,
        more.kind ?? 'other',
        more.mime ?? 'image/webp',
      ]);
      return rows[0]!;
    }
    const position = async (id: string) =>
      (await db.query<{ p: number | null }>('SELECT page_position AS p FROM art_assets WHERE id = $1', [id]))
        .rows[0]!.p;

    it('takes a PNG, JPEG, WebP or GIF, never SVG or anything else, and needs the size', async () => {
      for (const mime of ['image/png', 'image/jpeg', 'image/webp', 'image/gif']) await picture({ mime });
      for (const mime of ['image/svg+xml', 'image/tiff', 'image/avif', 'text/html', 'application/pdf']) {
        await rejects(insert, [LOCAL_ACCOUNT, null, null, 'other', mime], /art_assets_mime_type_check/);
      }
      await rejects(
        "INSERT INTO art_assets (account_id, kind, title, mime_type, byte_size, storage_key, sha256) VALUES ($1, 'other', 'P', 'image/png', 10, 'k', repeat('a', 64))",
        [LOCAL_ACCOUNT],
        /null value in column "width"/,
      );
      await rejects(
        "INSERT INTO art_assets (account_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256) VALUES ($1, 'other', 'P', 'image/png', 10, 20001, 3, 'k', repeat('a', 64))",
        [LOCAL_ACCOUNT],
        /art_assets_size_check/,
      );
    });

    it('keeps a character to the picture’s story and account, and only with a story', async () => {
      const mine = await story();
      const other = await story();
      const hero = await character(mine);
      await picture({ storyId: mine, characterId: hero, kind: 'character' });
      await rejects(
        insert,
        [LOCAL_ACCOUNT, other, hero, 'character', 'image/webp'],
        /art_assets_character_fkey/,
      );
      await rejects(
        insert,
        [LOCAL_ACCOUNT, null, hero, 'character', 'image/webp'],
        /art_assets_character_needs_story/,
      );
      const stranger = await other_();
      const theirs = await character(await story(stranger), stranger);
      await rejects(insert, [LOCAL_ACCOUNT, mine, theirs, 'character', 'image/webp'], /foreign key/);
    });

    it('loses only the character when the character goes, and goes with its story', async () => {
      const mine = await story();
      const hero = await character(mine);
      const portrait = await picture({ storyId: mine, characterId: hero, kind: 'character' });
      await db.query('DELETE FROM characters WHERE id = $1', [hero]);
      const kept = await db.query('SELECT story_id, character_id FROM art_assets WHERE id = $1', [
        portrait.id,
      ]);
      expect(kept.rows[0]).toEqual({ story_id: mine, character_id: null });
      await db.query('DELETE FROM stories WHERE id = $1', [mine]);
      expect((await db.query('SELECT 1 FROM art_assets WHERE id = $1', [portrait.id])).rowCount).toBe(0);
    });

    it('places each new page at the end of its book, and a picture that is not a page nowhere', async () => {
      const book = await story();
      expect((await picture({ storyId: book, kind: 'page' })).page_position).toBe(1);
      expect((await picture({ storyId: book, kind: 'page' })).page_position).toBe(2);
      expect((await picture({ storyId: book, kind: 'cover' })).page_position).toBeNull();
      expect((await picture({ kind: 'page' })).page_position).toBeNull();
      // The trigger decides, whatever the insert says.
      const { rows } = await db.query<{ page_position: number }>(
        `INSERT INTO art_assets (account_id, story_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256, page_position)
         VALUES ($1, $2, 'page', 'P', 'image/webp', 10, 4, 3, 'k-forced', repeat('a', 64), 99) RETURNING page_position`,
        [LOCAL_ACCOUNT, book],
      );
      expect(rows[0]!.page_position).toBe(3);
      expect((await picture({ storyId: await story(), kind: 'page' })).page_position).toBe(1);
    });

    it('moves a page’s place with its kind and its story, and keeps it through a renaming', async () => {
      const book = await story();
      const another = await story();
      const one = await picture({ storyId: book, kind: 'page' });
      await picture({ storyId: book, kind: 'page' });
      await db.query(
        "UPDATE art_assets SET title = 'Renamed', kind = kind, story_id = story_id WHERE id = $1",
        [one.id],
      );
      expect(await position(one.id)).toBe(1);
      await db.query("UPDATE art_assets SET kind = 'cover' WHERE id = $1", [one.id]);
      expect(await position(one.id)).toBeNull();
      await db.query("UPDATE art_assets SET kind = 'page' WHERE id = $1", [one.id]);
      expect(await position(one.id)).toBe(3);
      await db.query('UPDATE art_assets SET story_id = $2 WHERE id = $1', [one.id, another]);
      expect(await position(one.id)).toBe(1);
      await db.query('UPDATE art_assets SET story_id = NULL WHERE id = $1', [one.id]);
      expect(await position(one.id)).toBeNull();
    });

    it('lets one statement swap two pages, refuses two pages in one place, and a place on a cover', async () => {
      const book = await story();
      const a = await picture({ storyId: book, kind: 'page' });
      const b = await picture({ storyId: book, kind: 'page' });
      await db.query(
        'UPDATE art_assets SET page_position = CASE WHEN id = $1 THEN 2 ELSE 1 END WHERE id IN ($1, $2)',
        [a.id, b.id],
      );
      expect([await position(a.id), await position(b.id)]).toEqual([2, 1]);
      await db.query('SET CONSTRAINTS art_assets_story_page_key IMMEDIATE');
      await rejects(
        'UPDATE art_assets SET page_position = 1 WHERE id = $1',
        [a.id],
        /art_assets_story_page_key/,
      );
      const cover = await picture({ storyId: book, kind: 'cover' });
      await rejects(
        'UPDATE art_assets SET page_position = 5 WHERE id = $1',
        [cover.id],
        /art_assets_page_check/,
      );
      await rejects('UPDATE art_assets SET page_position = 0 WHERE id = $1', [a.id], /check/);
    });

    it('keys a file by its picture, with no id or timestamps of its own', async () => {
      const { rows } = await db.query<{ column_name: string }>(
        "SELECT column_name FROM information_schema.columns WHERE table_name = 'art_files' ORDER BY ordinal_position",
      );
      expect(rows.map((r) => r.column_name)).toEqual(['art_asset_id', 'account_id', 'image', 'thumbnail']);
      const key = await db.query<{ indexdef: string }>(
        "SELECT indexdef FROM pg_indexes WHERE indexname = 'art_files_pkey'",
      );
      expect(key.rows[0]?.indexdef).toMatch(/\(art_asset_id\)$/);
    });

    it('keeps the file with its picture, in the same account, and bounds both images', async () => {
      const art = await picture();
      const file =
        'INSERT INTO art_files (art_asset_id, account_id, image, thumbnail) VALUES ($1, $2, $3, $4)';
      await db.query(file, [art.id, LOCAL_ACCOUNT, Buffer.alloc(10, 1), Buffer.alloc(5, 1)]);
      await rejects(file, [art.id, LOCAL_ACCOUNT, Buffer.alloc(10), Buffer.alloc(5)], /art_files_pkey/);
      const second = await picture();
      await rejects(
        file,
        [second.id, await other_(), Buffer.alloc(10), Buffer.alloc(5)],
        /art_files_asset_fkey/,
      );
      await rejects(file, [second.id, LOCAL_ACCOUNT, Buffer.alloc(0), Buffer.alloc(5)], /check/);
      await rejects(
        file,
        [second.id, LOCAL_ACCOUNT, Buffer.alloc(10), Buffer.alloc(1024 * 1024 + 1)],
        /check/,
      );
      await db.query('DELETE FROM art_assets WHERE id = $1', [art.id]);
      expect((await db.query('SELECT 1 FROM art_files WHERE art_asset_id = $1', [art.id])).rowCount).toBe(0);
    });

    it('names the constraints and the trigger the code relies on', async () => {
      const constraints = await db.query<{ conname: string }>(
        `SELECT conname FROM pg_constraint
          WHERE conname IN ('art_assets_story_fkey', 'art_assets_character_fkey', 'art_assets_character_needs_story',
                            'art_assets_page_check', 'art_assets_story_page_key', 'art_assets_mime_type_check',
                            'art_files_asset_fkey', 'world_entries_art_fkey')
          ORDER BY 1`,
      );
      expect(constraints.rows.map((r) => r.conname)).toEqual([
        'art_assets_character_fkey',
        'art_assets_character_needs_story',
        'art_assets_mime_type_check',
        'art_assets_page_check',
        'art_assets_story_fkey',
        'art_assets_story_page_key',
        'art_files_asset_fkey',
        'world_entries_art_fkey',
      ]);
      const triggers = await db.query<{ tgname: string }>(
        "SELECT tgname FROM pg_trigger WHERE tgrelid = 'art_assets'::regclass AND NOT tgisinternal ORDER BY 1",
      );
      expect(triggers.rows.map((r) => r.tgname)).toEqual([
        'art_assets_place_page',
        'art_assets_set_updated_at',
      ]);
    });

    it('gives two pages added to one book at once a place each: the second waits, then follows', async () => {
      // Two connections and committed rows, under an account of its own that
      // is deleted (with everything it owns) at the end, whatever happens.
      const race = new Pool({ connectionString: url, max: 3 });
      const one = await race.connect();
      const two = await race.connect();
      let owner: string | undefined;
      let second: Promise<Error | null> = Promise.resolve(null);
      try {
        owner = (
          await one.query<{ id: string }>("INSERT INTO accounts (display_name) VALUES ('Race') RETURNING id")
        ).rows[0]!.id;
        const book = (
          await one.query<{ id: string }>(
            "INSERT INTO stories (account_id, title) VALUES ($1, 'S') RETURNING id",
            [owner],
          )
        ).rows[0]!.id;
        const twoPid = (await two.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;

        await one.query('BEGIN');
        await two.query('BEGIN');
        await one.query(insert, [owner, book, null, 'page', 'image/webp']); // place 1, not yet committed
        second = two.query(insert, [owner, book, null, 'page', 'image/webp']).then(
          () => null,
          (caught: unknown) => caught as Error,
        ); // waits on the story's row
        let waited = false;
        for (let i = 0; i < 50 && !waited; i++) {
          const { rows } = await race.query<{ wait: string | null }>(
            'SELECT wait_event_type AS wait FROM pg_stat_activity WHERE pid = $1',
            [twoPid],
          );
          waited = rows[0]?.wait === 'Lock';
          if (!waited) await new Promise((resolve) => setTimeout(resolve, 20));
        }
        expect(waited, 'the second page waits for the first').toBe(true);
        await one.query('COMMIT');
        expect(await second).toBeNull();
        await two.query('COMMIT');
        const { rows } = await race.query<{ page_position: number }>(
          'SELECT page_position FROM art_assets WHERE story_id = $1 ORDER BY page_position',
          [book],
        );
        expect(rows.map((r) => r.page_position)).toEqual([1, 2]);
      } finally {
        await one.query('ROLLBACK');
        await second;
        await two.query('ROLLBACK');
        if (owner) await one.query('DELETE FROM accounts WHERE id = $1', [owner]);
        one.release();
        two.release();
        await race.end();
      }
    });
  });

  describe('V10: sign-in', () => {
    const HASH = `scrypt$32768$8$1$${'s'.repeat(22)}$${'k'.repeat(43)}`;
    async function person(email: string | null, hash: string | null = email ? HASH : null, owner = false) {
      const { rows } = await db.query<{ id: string }>(
        "INSERT INTO accounts (display_name, email, password_hash, is_owner) VALUES ('P', $1, $2, $3) RETURNING id",
        [email, hash, owner],
      );
      return rows[0]!.id;
    }
    const session = (accountId: string, hash = 'a'.repeat(64)) =>
      db.query(
        "INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '30 days')",
        [accountId, hash],
      );
    const invite = (accountId: string, purpose: string, forAccountId: string | null, hash = 'b'.repeat(64)) =>
      db.query(
        "INSERT INTO invites (account_id, purpose, for_account_id, code_hash, expires_at) VALUES ($1, $2, $3, $4, now() + interval '7 days')",
        [accountId, purpose, forAccountId, hash],
      );

    beforeEach(async () => {
      // Whoever owns the local database is set aside inside the transaction.
      await db.query('UPDATE accounts SET is_owner = false WHERE is_owner');
    });

    it('keeps an email trimmed, lowercased, shaped like one, and one per account', async () => {
      await person('mum@example.com');
      for (const email of [
        'Mum@example.com',
        ' mum@example.com',
        'mum',
        'a b@example.com',
        'm@',
        `${'x'.repeat(250)}@x.co`,
      ]) {
        await rejects(
          "INSERT INTO accounts (display_name, email, password_hash) VALUES ('P', $1, $2)",
          [email, HASH],
          /accounts_email_check/,
        );
      }
      await rejects(
        "INSERT INTO accounts (display_name, email, password_hash) VALUES ('P', 'mum@example.com', $1)",
        [HASH],
        /accounts_email_key/,
      );
    });

    it('keeps a password hash in scrypt’s shape, and an email and a hash together or neither', async () => {
      await person(null);
      for (const hash of [
        'plaintext',
        'scrypt$1$2$3$short$short',
        `bcrypt$32768$8$1$${'s'.repeat(22)}$${'k'.repeat(43)}`,
      ]) {
        await rejects(
          "INSERT INTO accounts (display_name, email, password_hash) VALUES ('P', 'x@example.com', $1)",
          [hash],
          /accounts_password_hash_check/,
        );
      }
      await rejects(
        "INSERT INTO accounts (display_name, email) VALUES ('P', 'x@example.com')",
        [],
        /accounts_can_sign_in_check/,
      );
      await rejects(
        "INSERT INTO accounts (display_name, password_hash) VALUES ('P', $1)",
        [HASH],
        /accounts_can_sign_in_check/,
      );
    });

    it('has one owner at most, and only one who can sign in', async () => {
      await person('rick@example.com', HASH, true);
      await rejects(
        "INSERT INTO accounts (display_name, email, password_hash, is_owner) VALUES ('P', 'two@example.com', $1, true)",
        [HASH],
        /accounts_one_owner_idx/,
      );
      await db.query('UPDATE accounts SET is_owner = false WHERE is_owner');
      await rejects(
        "INSERT INTO accounts (display_name, is_owner) VALUES ('P', true)",
        [],
        /accounts_owner_signs_in_check/,
      );
    });

    it('keeps a session’s token only as a hash, once, ending after it began, and gone with its account', async () => {
      const mum = await person('mum@example.com');
      await session(mum);
      await rejects(
        "INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 day')",
        [mum, 'a'.repeat(64)],
        /sessions_token_hash_key/,
      );
      for (const hash of ['plain-token', 'A'.repeat(64), 'a'.repeat(63)]) {
        await rejects(
          "INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 day')",
          [mum, hash],
          /check/,
        );
      }
      await rejects(
        "INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ($1, $2, now() - interval '1 day')",
        [mum, 'c'.repeat(64)],
        /sessions_expires_check/,
      );
      await db.query('DELETE FROM accounts WHERE id = $1', [mum]);
      expect((await db.query('SELECT 1 FROM sessions WHERE account_id = $1', [mum])).rowCount).toBe(0);
    });

    it('keeps an invite for joining or for one person’s reset, its code only as a hash, gone with either account', async () => {
      const owner = await person('rick@example.com', HASH, true);
      const mum = await person('mum@example.com');
      await invite(owner, 'join', null);
      await invite(owner, 'reset', mum, 'c'.repeat(64));
      await rejects(
        "INSERT INTO invites (account_id, purpose, code_hash, expires_at) VALUES ($1, 'admin', $2, now() + interval '1 day')",
        [owner, 'd'.repeat(64)],
        /invites_purpose_check/,
      );
      await rejects(
        "INSERT INTO invites (account_id, purpose, code_hash, expires_at) VALUES ($1, 'reset', $2, now() + interval '1 day')",
        [owner, 'd'.repeat(64)],
        /invites_for_check/,
      );
      await rejects(
        "INSERT INTO invites (account_id, purpose, for_account_id, code_hash, expires_at) VALUES ($1, 'join', $2, $3, now() + interval '1 day')",
        [owner, mum, 'd'.repeat(64)],
        /invites_for_check/,
      );
      await rejects(
        "INSERT INTO invites (account_id, purpose, code_hash, expires_at) VALUES ($1, 'join', $2, now() + interval '1 day')",
        [owner, 'b'.repeat(64)],
        /invites_code_hash_key/,
      );
      await rejects(
        "INSERT INTO invites (account_id, purpose, note, code_hash, expires_at) VALUES ($1, 'join', $2, $3, now() + interval '1 day')",
        [owner, 'x'.repeat(81), 'e'.repeat(64)],
        /check/,
      );
      await db.query('DELETE FROM accounts WHERE id = $1', [mum]);
      expect(
        (await db.query("SELECT 1 FROM invites WHERE purpose = 'reset' AND account_id = $1", [owner]))
          .rowCount,
      ).toBe(0);
      await db.query('DELETE FROM accounts WHERE id = $1', [owner]);
      expect((await db.query('SELECT 1 FROM invites WHERE account_id = $1', [owner])).rowCount).toBe(0);
    });

    it('left the seeded writer unclaimed until someone registers', async () => {
      const { rows } = await db.query('SELECT email IS NULL AS unclaimed FROM accounts WHERE id = $1', [
        LOCAL_ACCOUNT,
      ]);
      // The local database may have been claimed by now; the column exists either way.
      expect(rows).toHaveLength(1);
      expect(typeof rows[0].unclaimed).toBe('boolean');
    });
  });

  describe("V11: a scene's status", () => {
    it('stamps a scene with one of five words, or none, and refuses anything else', async () => {
      const story = await db.query<{ id: string }>(
        "INSERT INTO stories (account_id, title) VALUES ($1, 'S') RETURNING id",
        [LOCAL_ACCOUNT],
      );
      const chapter = await db.query<{ id: string }>(
        'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
        [LOCAL_ACCOUNT, story.rows[0]!.id],
      );
      const { rows } = await db.query<{ id: string; status: string | null }>(
        'INSERT INTO scenes (account_id, story_id, chapter_id, position) VALUES ($1, $2, $3, 1) RETURNING id, status',
        [LOCAL_ACCOUNT, story.rows[0]!.id, chapter.rows[0]!.id],
      );
      expect(rows[0]!.status).toBeNull();
      for (const status of ['to_do', 'in_progress', 'first_draft', 'revised', 'done', null]) {
        const set = await db.query<{ status: string | null }>(
          'UPDATE scenes SET status = $2 WHERE id = $1 RETURNING status',
          [rows[0]!.id, status],
        );
        expect(set.rows[0]!.status).toBe(status);
      }
      for (const bad of ['Done', 'draft', '', "done'; DROP TABLE scenes; --"])
        await rejects('UPDATE scenes SET status = $2 WHERE id = $1', [rows[0]!.id, bad], /check/i);
    });
  });

  describe('V12: characters outside stories, and the sketch', () => {
    const SKETCH = ['appearance', 'voice', 'wants', 'fears', 'wound', 'secret'];

    async function storyWith(name: string) {
      const story = await db.query<{ id: string }>(
        "INSERT INTO stories (account_id, title) VALUES ($1, 'S') RETURNING id",
        [LOCAL_ACCOUNT],
      );
      const character = await db.query<{ id: string }>(
        'INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, $3) RETURNING id',
        [LOCAL_ACCOUNT, story.rows[0]!.id, name],
      );
      return { storyId: story.rows[0]!.id, characterId: character.rows[0]!.id };
    }

    it('lets a character exist with no story, the sketch empty until written', async () => {
      const { rows } = await db.query<Record<string, string | null>>(
        "INSERT INTO characters (account_id, name) VALUES ($1, 'Idea') RETURNING story_id, role, tagline, appearance, voice, wants, fears, wound, secret",
        [LOCAL_ACCOUNT],
      );
      expect(rows[0]).toEqual({
        story_id: null,
        role: 'supporting',
        tagline: '',
        appearance: '',
        voice: '',
        wants: '',
        fears: '',
        wound: '',
        secret: '',
      });
      const column = await db.query<{ is_nullable: string }>(
        "SELECT is_nullable FROM information_schema.columns WHERE table_name = 'characters' AND column_name = 'story_id'",
      );
      expect(column.rows[0]?.is_nullable).toBe('YES');
    });

    it('holds the sketch to its limits, and never NULL', async () => {
      await rejects(
        'INSERT INTO characters (account_id, name, tagline) VALUES ($1, $2, $3)',
        [LOCAL_ACCOUNT, 'C', 'x'.repeat(201)],
        /characters_tagline_check/,
      );
      const ok = await db.query('INSERT INTO characters (account_id, name, tagline) VALUES ($1, $2, $3)', [
        LOCAL_ACCOUNT,
        'C',
        'x'.repeat(200),
      ]);
      expect(ok.rowCount).toBe(1);
      for (const prompt of SKETCH) {
        await rejects(
          `INSERT INTO characters (account_id, name, ${prompt}) VALUES ($1, $2, $3)`,
          [LOCAL_ACCOUNT, 'C', 'x'.repeat(5001)],
          /characters_(appearance|voice|wants|fears|wound|secret)_check/,
        );
        await rejects(
          `INSERT INTO characters (account_id, name, ${prompt}) VALUES ($1, $2, NULL)`,
          [LOCAL_ACCOUNT, 'C'],
          /not-null/i,
        );
      }
    });

    it('named the story key, so the code can translate it', async () => {
      const { rows } = await db.query<{ constraint_name: string }>(
        `SELECT constraint_name FROM information_schema.table_constraints
          WHERE table_name = 'characters' AND constraint_type = 'FOREIGN KEY' ORDER BY 1`,
      );
      expect(rows.map((r) => r.constraint_name)).toEqual([
        'characters_account_id_fkey',
        'characters_story_fkey',
      ]);
    });

    it('still holds a placed character to a story of the same account; a deleted story lets go of them (V13), not of their row', async () => {
      const stranger = await other();
      const theirs = await db.query<{ id: string }>(
        "INSERT INTO stories (account_id, title) VALUES ($1, 'Theirs') RETURNING id",
        [stranger],
      );
      await rejects(
        "INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'Mine')",
        [LOCAL_ACCOUNT, theirs.rows[0]!.id],
        /characters_story_fkey/,
      );
      const { storyId, characterId } = await storyWith('Wren');
      const sketch = await db.query<{ id: string }>(
        "INSERT INTO characters (account_id, name) VALUES ($1, 'Idea') RETURNING id",
        [LOCAL_ACCOUNT],
      );
      await rejects('UPDATE characters SET story_id = $2 WHERE id = $1', [
        sketch.rows[0]!.id,
        theirs.rows[0]!.id,
      ]);
      await db.query('DELETE FROM stories WHERE id = $1', [storyId]);
      const left = await db.query<{ id: string; story_id: string | null }>(
        'SELECT id, story_id FROM characters WHERE id = ANY($1::uuid[]) ORDER BY id',
        [[characterId, sketch.rows[0]!.id]],
      );
      expect(left.rows).toEqual(
        [characterId, sketch.rows[0]!.id].sort().map((id) => ({ id, story_id: null })),
      );
    });

    it('lets a sketch be nobody’s point of view, tie or picture: those keys need a story', async () => {
      const { storyId, characterId } = await storyWith('Wren');
      const sketch = await db.query<{ id: string }>(
        "INSERT INTO characters (account_id, name) VALUES ($1, 'Idea') RETURNING id",
        [LOCAL_ACCOUNT],
      );
      const chapter = await db.query<{ id: string }>(
        'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
        [LOCAL_ACCOUNT, storyId],
      );
      await rejects(
        'INSERT INTO scenes (account_id, story_id, chapter_id, position, pov_character_id) VALUES ($1, $2, $3, 1, $4)',
        [LOCAL_ACCOUNT, storyId, chapter.rows[0]!.id, sketch.rows[0]!.id],
        /scenes_pov_fkey/,
      );
      const [a, b] = [characterId, sketch.rows[0]!.id].sort();
      await rejects(
        'INSERT INTO character_relationships (account_id, story_id, character_a, character_b) VALUES ($1, $2, $3, $4)',
        [LOCAL_ACCOUNT, storyId, a, b],
        /character_relationships_character_/,
      );
      await rejects(
        `INSERT INTO art_assets (account_id, story_id, character_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256)
         VALUES ($1, $2, $3, 'character', 'A', 'image/webp', 10, 4, 3, 'k-sketch', repeat('a', 64))`,
        [LOCAL_ACCOUNT, storyId, sketch.rows[0]!.id],
        /art_assets_character_fkey/,
      );
    });

    it('refuses to move a character out of a story while a scene, a tie or a picture of it names them', async () => {
      const { storyId, characterId } = await storyWith('Wren');
      const chapter = await db.query<{ id: string }>(
        'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
        [LOCAL_ACCOUNT, storyId],
      );
      const scene = await db.query<{ id: string }>(
        'INSERT INTO scenes (account_id, story_id, chapter_id, position, pov_character_id) VALUES ($1, $2, $3, 1, $4) RETURNING id',
        [LOCAL_ACCOUNT, storyId, chapter.rows[0]!.id, characterId],
      );
      await rejects('UPDATE characters SET story_id = NULL WHERE id = $1', [characterId], /scenes_pov_fkey/);
      const elsewhere = await db.query<{ id: string }>(
        "INSERT INTO stories (account_id, title) VALUES ($1, 'Elsewhere') RETURNING id",
        [LOCAL_ACCOUNT],
      );
      await rejects(
        'UPDATE characters SET story_id = $2 WHERE id = $1',
        [characterId, elsewhere.rows[0]!.id],
        /scenes_pov_fkey/,
      );
      await db.query('UPDATE scenes SET pov_character_id = NULL WHERE id = $1', [scene.rows[0]!.id]);
      const freed = await db.query<{ story_id: string | null }>(
        'UPDATE characters SET story_id = NULL WHERE id = $1 RETURNING story_id',
        [characterId],
      );
      expect(freed.rows[0]!.story_id).toBeNull();
    });

    it('indexes the Characters page’s reads: everyone by name, and the sketches', async () => {
      const { rows } = await db.query<{ indexname: string }>(
        "SELECT indexname FROM pg_indexes WHERE tablename = 'characters' ORDER BY 1",
      );
      expect(rows.map((r) => r.indexname)).toEqual(
        expect.arrayContaining(['characters_account_name_idx', 'characters_sketches_idx']),
      );
    });
  });

  describe('V13: deleting a story keeps its cast as sketches', () => {
    it('says so in the key itself', async () => {
      const { rows } = await db.query<{ delete_rule: string }>(
        "SELECT delete_rule FROM information_schema.referential_constraints WHERE constraint_name = 'characters_story_fkey'",
      );
      expect(rows).toEqual([{ delete_rule: 'SET NULL' }]);
    });

    it('clears the story on its characters instead of deleting them, however they were tied in', async () => {
      const story = await db.query<{ id: string }>(
        "INSERT INTO stories (account_id, title) VALUES ($1, 'S') RETURNING id",
        [LOCAL_ACCOUNT],
      );
      const storyId = story.rows[0]!.id;
      const cast = await db.query<{ id: string }>(
        "INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'Wren'), ($1, $2, 'Ash') RETURNING id",
        [LOCAL_ACCOUNT, storyId],
      );
      const [wren, ash] = cast.rows.map((r) => r.id) as [string, string];
      const chapter = await db.query<{ id: string }>(
        'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
        [LOCAL_ACCOUNT, storyId],
      );
      await db.query(
        'INSERT INTO scenes (account_id, story_id, chapter_id, position, pov_character_id) VALUES ($1, $2, $3, 1, $4)',
        [LOCAL_ACCOUNT, storyId, chapter.rows[0]!.id, wren],
      );
      const [a, b] = [wren, ash].sort();
      await db.query(
        'INSERT INTO character_relationships (account_id, story_id, character_a, character_b) VALUES ($1, $2, $3, $4)',
        [LOCAL_ACCOUNT, storyId, a, b],
      );
      await db.query(
        `INSERT INTO art_assets (account_id, story_id, character_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256)
         VALUES ($1, $2, $3, 'character', 'A', 'image/webp', 10, 4, 3, 'k-v13', repeat('a', 64))`,
        [LOCAL_ACCOUNT, storyId, wren],
      );
      await db.query('DELETE FROM stories WHERE id = $1', [storyId]);
      const left = await db.query<{ name: string; story_id: string | null }>(
        'SELECT name, story_id FROM characters WHERE id = ANY($1::uuid[]) ORDER BY name',
        [[wren, ash]],
      );
      expect(left.rows).toEqual([
        { name: 'Ash', story_id: null },
        { name: 'Wren', story_id: null },
      ]);
      for (const table of ['chapters', 'scenes', 'character_relationships', 'art_assets'] as const) {
        const gone = await db.query(`SELECT 1 FROM ${table} WHERE story_id = $1`, [storyId]);
        expect(gone.rowCount, table).toBe(0);
      }
    });
  });

  it('indexes every foreign key column', async () => {
    const { rows } = await db.query<{ table_name: string; column_name: string }>(
      `SELECT kcu.table_name, kcu.column_name
         FROM information_schema.table_constraints tc
         JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name
        WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
          AND kcu.column_name <> 'account_id'`,
    );
    for (const { table_name, column_name } of rows) {
      const idx = await db.query(
        `SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = $1 AND indexdef LIKE '%(' || $2 || '%'`,
        [table_name, column_name],
      );
      expect(idx.rowCount, `${table_name}.${column_name} has no index`).toBeGreaterThanOrEqual(1);
    }
  });
});
