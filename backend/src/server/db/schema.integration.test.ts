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

  it('is at Flyway version 3', async () => {
    const { rows } = await db.query<{ version: string }>(
      'SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank DESC LIMIT 1',
    );
    expect(rows[0]?.version).toBe('3');
  });

  it('has the eight tables and nothing else', async () => {
    const { rows } = await db.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1",
    );
    expect(rows.map((r) => r.table_name)).toEqual([...TABLES, 'flyway_schema_history'].sort());
  });

  it('gives every table a UUID id, timestamps, and an updated_at trigger', async () => {
    for (const table of TABLES) {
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

      const trigger = await db.query(
        `SELECT 1 FROM information_schema.triggers
          WHERE event_object_table = $1 AND event_manipulation = 'UPDATE' AND action_timing = 'BEFORE'`,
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

  it('seeded the one local account', async () => {
    const { rows } = await db.query('SELECT display_name FROM accounts WHERE id = $1', [LOCAL_ACCOUNT]);
    expect(rows).toEqual([{ display_name: 'Local writer' }]);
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
      "INSERT INTO art_assets (account_id, kind, title, mime_type, byte_size, storage_key, sha256) VALUES ($1, 'map', 'M', 'image/png', 10, 'map-1', repeat('a', 64)) RETURNING id",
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
      "INSERT INTO art_assets (account_id, kind, title, mime_type, byte_size, storage_key, sha256) VALUES ($1, 'cover', 'A', 'text/html', 10, 'k', repeat('a', 64))",
      [LOCAL_ACCOUNT],
    );
    await rejects(
      "INSERT INTO art_assets (account_id, kind, title, mime_type, byte_size, storage_key, sha256) VALUES ($1, 'cover', 'A', 'image/png', 10, 'k', 'not-a-hash')",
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
      "INSERT INTO art_assets (account_id, story_id, kind, title, mime_type, byte_size, storage_key, sha256) VALUES ($1, $2, 'cover', 'A', 'image/png', 10, 'k2', repeat('a', 64))",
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
