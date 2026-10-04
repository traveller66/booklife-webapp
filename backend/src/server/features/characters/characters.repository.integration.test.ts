import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CharacterError } from './characters.errors';
import { createCharactersRepository, type CharactersRepository } from './characters.repository';

/**
 * The characters SQL against a real Postgres (the Docker database locally, a
 * service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, so the database is left
 * as it was found. Injection strings are stored and read back unchanged: the
 * proof that parameter binding holds.
 */
const url = process.env.TEST_DATABASE_URL;
const LOCAL_ACCOUNT = '00000000-0000-4000-8000-000000000001';
const NOBODY = '11111111-1111-4111-8111-111111111111';

const HOSTILE = [
  "'; DROP TABLE characters; --",
  "Robert'); DELETE FROM characters WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '\\x27 \\u0027',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

describe.skipIf(!url)('the characters repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: CharactersRepository;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createCharactersRepository(db);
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

  const fresh = (storyId: string, name = 'Wren') =>
    repo.create(LOCAL_ACCOUNT, storyId, {
      name,
      role: 'supporting',
      traits: '',
      backstory: '',
      arc: '',
      notes: '',
    });

  it('creates a character with the defaults and reads it back', async () => {
    const storyId = await story();
    const character = await fresh(storyId);
    expect(character).toMatchObject({
      storyId,
      name: 'Wren',
      role: 'supporting',
      traits: '',
      backstory: '',
      arc: '',
      notes: '',
    });
    expect(character.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(character.createdAt).toBe(character.updatedAt);
    expect(await repo.get(LOCAL_ACCOUNT, character.id)).toEqual(character);
  });

  it('stores every field', async () => {
    const storyId = await story();
    const character = await repo.create(LOCAL_ACCOUNT, storyId, {
      name: 'Old Thorn',
      role: 'antagonist',
      traits: 'Patient. Never forgets.',
      backstory: 'Once the glade’s keeper.',
      arc: 'From bitterness to a kind of peace.',
      notes: 'Speaks in short sentences.',
    });
    expect(character).toMatchObject({
      name: 'Old Thorn',
      role: 'antagonist',
      traits: 'Patient. Never forgets.',
      backstory: 'Once the glade’s keeper.',
      arc: 'From bitterness to a kind of peace.',
      notes: 'Speaks in short sentences.',
    });
  });

  it('keeps hostile strings as the exact text they were, and the table survives', async () => {
    const storyId = await story();
    for (const text of HOSTILE) {
      const character = await repo.create(LOCAL_ACCOUNT, storyId, {
        name: text,
        role: 'minor',
        traits: text,
        backstory: text,
        arc: text,
        notes: text,
      });
      expect(character.name).toBe(text);
      expect(character.notes).toBe(text);
      expect((await repo.get(LOCAL_ACCOUNT, character.id))?.backstory).toBe(text);
    }
    const count = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM characters WHERE story_id = $1',
      [storyId],
    );
    expect(count.rows[0]!.n).toBe(HOSTILE.length);
  });

  it('lists the cast of one story by name, and only that story’s', async () => {
    const first = await story(LOCAL_ACCOUNT, 'First');
    const second = await story(LOCAL_ACCOUNT, 'Second');
    const wren = await fresh(first, 'Wren');
    const ash = await fresh(first, 'Ash');
    const thorn = await fresh(first, 'Old Thorn');
    await fresh(second, 'Elsewhere');

    expect((await repo.list(LOCAL_ACCOUNT, first)).map((c) => c.id)).toEqual([ash.id, thorn.id, wren.id]);
    expect((await repo.list(LOCAL_ACCOUNT, second)).map((c) => c.name)).toEqual(['Elsewhere']);
    expect(await repo.list(LOCAL_ACCOUNT, NOBODY)).toEqual([]);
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
    const character = await repo.create(LOCAL_ACCOUNT, storyId, {
      name: 'Wren',
      role: 'supporting',
      traits: 'Quick.',
      backstory: 'Born in the mist.',
      arc: '',
      notes: '',
    });
    const promoted = await repo.update(LOCAL_ACCOUNT, character.id, { role: 'protagonist' });
    expect(promoted).toMatchObject({
      name: 'Wren',
      role: 'protagonist',
      traits: 'Quick.',
      backstory: 'Born in the mist.',
    });
    const renamed = await repo.update(LOCAL_ACCOUNT, character.id, { name: 'Wren of the Glade', arc: 'Up.' });
    expect(renamed).toMatchObject({
      name: 'Wren of the Glade',
      role: 'protagonist',
      traits: 'Quick.',
      arc: 'Up.',
    });
    const emptied = await repo.update(LOCAL_ACCOUNT, character.id, { traits: '' });
    expect(emptied?.traits).toBe('');
    expect(emptied?.storyId).toBe(storyId);
  });

  it('refuses a story that is not this account’s, as not_found', async () => {
    const theirs = await story(await stranger(), 'Theirs');
    await db.query('SAVEPOINT expected');
    await expect(fresh(theirs)).rejects.toMatchObject({ code: 'not_found', message: 'No such story.' });
    await db.query('ROLLBACK TO SAVEPOINT expected');
    await db.query('SAVEPOINT expected2');
    await expect(fresh(NOBODY)).rejects.toBeInstanceOf(CharacterError);
    await db.query('ROLLBACK TO SAVEPOINT expected2');
    const count = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM characters WHERE story_id = $1',
      [theirs],
    );
    expect(count.rows[0]!.n).toBe(0);
  });

  it('never shows, changes or deletes another account’s character', async () => {
    const other = await stranger();
    const theirStory = await story(other, 'Theirs');
    const theirs = await db.query<{ id: string }>(
      "INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'Theirs') RETURNING id",
      [other, theirStory],
    );
    const mine = await fresh(await story(), 'Mine');

    expect(await repo.get(LOCAL_ACCOUNT, theirs.rows[0]!.id)).toBeNull();
    expect(await repo.list(LOCAL_ACCOUNT, theirStory)).toEqual([]);
    expect(await repo.update(LOCAL_ACCOUNT, theirs.rows[0]!.id, { name: 'Hijacked' })).toBeNull();
    expect(await repo.remove(LOCAL_ACCOUNT, theirs.rows[0]!.id)).toBe(false);
    const still = await db.query<{ name: string }>('SELECT name FROM characters WHERE id = $1', [
      theirs.rows[0]!.id,
    ]);
    expect(still.rows[0]).toEqual({ name: 'Theirs' });

    expect(await repo.get(NOBODY, mine.id)).toBeNull();
    expect(await repo.remove(NOBODY, mine.id)).toBe(false);
  });

  it('deletes, and says so only once', async () => {
    const character = await fresh(await story());
    expect(await repo.remove(LOCAL_ACCOUNT, character.id)).toBe(true);
    expect(await repo.remove(LOCAL_ACCOUNT, character.id)).toBe(false);
    expect(await repo.get(LOCAL_ACCOUNT, character.id)).toBeNull();
  });

  it('goes with its story when the story is deleted', async () => {
    const storyId = await story();
    const character = await fresh(storyId);
    await db.query('DELETE FROM stories WHERE id = $1', [storyId]);
    expect(await repo.get(LOCAL_ACCOUNT, character.id)).toBeNull();
  });

  it('returns null for an id no character has', async () => {
    expect(await repo.get(LOCAL_ACCOUNT, NOBODY)).toBeNull();
    expect(await repo.update(LOCAL_ACCOUNT, NOBODY, { name: 'W' })).toBeNull();
  });
});
