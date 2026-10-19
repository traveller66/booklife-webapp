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

const BLANK = {
  traits: '',
  backstory: '',
  arc: '',
  notes: '',
  tagline: '',
  appearance: '',
  voice: '',
  wants: '',
  fears: '',
  wound: '',
  secret: '',
};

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

  /** Runs a call expected to fail without losing the transaction. */
  async function refused<T>(call: () => Promise<T>): Promise<unknown> {
    await db.query('SAVEPOINT expected_failure');
    try {
      await call();
      return undefined;
    } catch (error) {
      return error;
    } finally {
      await db.query('ROLLBACK TO SAVEPOINT expected_failure');
    }
  }

  const fresh = (storyId: string | null, name = 'Wren') =>
    repo.create(LOCAL_ACCOUNT, storyId, { name, role: 'supporting', ...BLANK });

  it('creates a character with the defaults and reads it back, the story’s title with them', async () => {
    const storyId = await story();
    const character = await fresh(storyId);
    expect(character).toMatchObject({
      storyId,
      storyTitle: 'Mist',
      name: 'Wren',
      role: 'supporting',
      ...BLANK,
    });
    expect(character.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(character.createdAt).toBe(character.updatedAt);
    expect(await repo.get(LOCAL_ACCOUNT, character.id)).toEqual(character);
  });

  it('creates a sketch: a character with no story', async () => {
    const sketch = await fresh(null, 'Someone');
    expect(sketch).toMatchObject({ storyId: null, storyTitle: null, name: 'Someone', ...BLANK });
    expect(await repo.get(LOCAL_ACCOUNT, sketch.id)).toEqual(sketch);
  });

  it('stores every field, the sketch included', async () => {
    const storyId = await story();
    const full = {
      name: 'Old Thorn',
      role: 'antagonist' as const,
      traits: 'Patient. Never forgets.',
      backstory: 'Once the glade’s keeper.',
      arc: 'From bitterness to a kind of peace.',
      notes: 'Speaks in short sentences.',
      tagline: 'The keeper who would not leave.',
      appearance: 'Bent like an old oak; moss in his beard.',
      voice: 'Slow, formal, never a contraction.',
      wants: 'The glade as it was.',
      fears: 'Being forgotten.',
      wound: 'The fire he did not stop.',
      secret: 'He set it.',
    };
    const character = await repo.create(LOCAL_ACCOUNT, storyId, full);
    expect(character).toMatchObject(full);
    expect(await repo.get(LOCAL_ACCOUNT, character.id)).toMatchObject(full);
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
        tagline: text,
        appearance: text,
        voice: text,
        wants: text,
        fears: text,
        wound: text,
        secret: text,
      });
      expect(character.name).toBe(text);
      expect(character.notes).toBe(text);
      expect(character.secret).toBe(text);
      expect((await repo.get(LOCAL_ACCOUNT, character.id))?.backstory).toBe(text);
    }
    const count = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM characters WHERE story_id = $1',
      [storyId],
    );
    expect(count.rows[0]!.n).toBe(HOSTILE.length);
  });

  it('lists the cast of one story by name, and only that story’s: never a sketch', async () => {
    const first = await story(LOCAL_ACCOUNT, 'First');
    const second = await story(LOCAL_ACCOUNT, 'Second');
    const wren = await fresh(first, 'Wren');
    const ash = await fresh(first, 'Ash');
    const thorn = await fresh(first, 'Old Thorn');
    await fresh(second, 'Elsewhere');
    await fresh(null, 'An idea');

    expect((await repo.list(LOCAL_ACCOUNT, first)).map((c) => c.id)).toEqual([ash.id, thorn.id, wren.id]);
    expect((await repo.list(LOCAL_ACCOUNT, second)).map((c) => c.name)).toEqual(['Elsewhere']);
    expect(await repo.list(LOCAL_ACCOUNT, NOBODY)).toEqual([]);
  });

  it('lists everyone the account has by name, each with their story, put away or not, or none', async () => {
    const shelf = await story(LOCAL_ACCOUNT, 'On the Shelf');
    const away = await story(LOCAL_ACCOUNT, 'Put Away');
    await db.query('UPDATE stories SET archived_at = now() WHERE id = $1', [away]);
    const theirs = await story(await stranger(), 'Theirs');
    await db.query("INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'Theirs')", [
      (await db.query<{ account_id: string }>('SELECT account_id FROM stories WHERE id = $1', [theirs]))
        .rows[0]!.account_id,
      theirs,
    ]);
    await repo.create(LOCAL_ACCOUNT, null, { name: 'Zed', role: 'minor', ...BLANK, tagline: 'A line.' });
    await fresh(shelf, 'Ash');
    await fresh(away, 'Moss');

    const everyone = (await repo.listAll(LOCAL_ACCOUNT)).filter((c) =>
      ['Zed', 'Ash', 'Moss', 'Theirs'].includes(c.name),
    );
    expect(everyone.map((c) => c.name)).toEqual(['Ash', 'Moss', 'Zed']);
    expect(everyone[0]).toMatchObject({ storyId: shelf, storyTitle: 'On the Shelf', storyArchived: false });
    expect(everyone[1]).toMatchObject({ storyId: away, storyTitle: 'Put Away', storyArchived: true });
    expect(everyone[2]).toMatchObject({
      storyId: null,
      storyTitle: null,
      storyArchived: false,
      tagline: 'A line.',
      role: 'minor',
    });
    expect(Object.keys(everyone[0]!).sort()).toEqual(
      [
        'id',
        'storyId',
        'storyTitle',
        'storyArchived',
        'name',
        'role',
        'tagline',
        'createdAt',
        'updatedAt',
      ].sort(),
    );
    expect(await repo.listAll(NOBODY)).toEqual([]);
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
      ...BLANK,
      traits: 'Quick.',
      backstory: 'Born in the mist.',
      voice: 'Clipped.',
    });
    const promoted = await repo.update(LOCAL_ACCOUNT, character.id, { role: 'protagonist' });
    expect(promoted).toMatchObject({
      name: 'Wren',
      role: 'protagonist',
      traits: 'Quick.',
      backstory: 'Born in the mist.',
      voice: 'Clipped.',
    });
    const renamed = await repo.update(LOCAL_ACCOUNT, character.id, {
      name: 'Wren of the Glade',
      arc: 'Up.',
      fears: 'Heights.',
    });
    expect(renamed).toMatchObject({
      name: 'Wren of the Glade',
      role: 'protagonist',
      traits: 'Quick.',
      arc: 'Up.',
      voice: 'Clipped.',
      fears: 'Heights.',
    });
    const emptied = await repo.update(LOCAL_ACCOUNT, character.id, { traits: '', voice: '' });
    expect(emptied?.traits).toBe('');
    expect(emptied?.voice).toBe('');
    expect(emptied?.storyId).toBe(storyId);
    expect(emptied?.storyTitle).toBe('Mist');
  });

  it('places a sketch in a story, moves a character between stories, and takes them out again', async () => {
    const first = await story(LOCAL_ACCOUNT, 'First');
    const second = await story(LOCAL_ACCOUNT, 'Second');
    const sketch = await fresh(null, 'Idea');

    const placed = await repo.update(LOCAL_ACCOUNT, sketch.id, { storyId: first });
    expect(placed).toMatchObject({ storyId: first, storyTitle: 'First' });
    expect((await repo.list(LOCAL_ACCOUNT, first)).map((c) => c.id)).toEqual([sketch.id]);

    const moved = await repo.update(LOCAL_ACCOUNT, sketch.id, { storyId: second, name: 'Idea, grown' });
    expect(moved).toMatchObject({ storyId: second, storyTitle: 'Second', name: 'Idea, grown' });
    expect(await repo.list(LOCAL_ACCOUNT, first)).toEqual([]);

    const out = await repo.update(LOCAL_ACCOUNT, sketch.id, { storyId: null });
    expect(out).toMatchObject({ storyId: null, storyTitle: null, name: 'Idea, grown' });
    expect(await repo.list(LOCAL_ACCOUNT, second)).toEqual([]);

    // A change that does not mention the story leaves it as it was.
    await repo.update(LOCAL_ACCOUNT, sketch.id, { storyId: first });
    expect((await repo.update(LOCAL_ACCOUNT, sketch.id, { notes: 'Kept.' }))?.storyId).toBe(first);
  });

  it('refuses a story that is not this account’s, on create and on a move, as story_not_found', async () => {
    const theirs = await story(await stranger(), 'Theirs');
    const create = await refused(() => fresh(theirs));
    expect(create).toBeInstanceOf(CharacterError);
    expect(create).toMatchObject({
      code: 'story_not_found',
      issues: [{ path: 'storyId', message: 'That story is not on your shelf.' }],
    });
    expect(await refused(() => fresh(NOBODY))).toMatchObject({ code: 'story_not_found' });

    const mine = await fresh(await story(), 'Mine');
    expect(await refused(() => repo.update(LOCAL_ACCOUNT, mine.id, { storyId: theirs }))).toMatchObject({
      code: 'story_not_found',
    });
    expect(await refused(() => repo.update(LOCAL_ACCOUNT, mine.id, { storyId: NOBODY }))).toMatchObject({
      code: 'story_not_found',
    });
    const count = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM characters WHERE story_id = $1',
      [theirs],
    );
    expect(count.rows[0]!.n).toBe(0);
  });

  describe('a character still part of their story cannot leave it', () => {
    const inStory = async () => {
      const storyId = await story();
      const wren = await fresh(storyId, 'Wren');
      const ash = await fresh(storyId, 'Ash');
      return { storyId, wren, ash };
    };

    it('while a scene is told from their point of view', async () => {
      const { storyId, wren } = await inStory();
      const chapter = await db.query<{ id: string }>(
        'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
        [LOCAL_ACCOUNT, storyId],
      );
      await db.query(
        'INSERT INTO scenes (account_id, story_id, chapter_id, position, pov_character_id) VALUES ($1, $2, $3, 1, $4)',
        [LOCAL_ACCOUNT, storyId, chapter.rows[0]!.id, wren.id],
      );
      for (const storyTo of [null, await story(LOCAL_ACCOUNT, 'Another')]) {
        const error = await refused(() => repo.update(LOCAL_ACCOUNT, wren.id, { storyId: storyTo }));
        expect(error).toBeInstanceOf(CharacterError);
        expect(error).toMatchObject({
          code: 'in_story',
          issues: [
            {
              path: 'storyId',
              message: 'A scene is told from their point of view. Change that scene first.',
            },
          ],
        });
      }
      expect((await repo.get(LOCAL_ACCOUNT, wren.id))?.storyId).toBe(storyId);
      // The rest of a change still lands when the story is left alone.
      expect((await repo.update(LOCAL_ACCOUNT, wren.id, { wants: 'Out.' }))?.wants).toBe('Out.');
    });

    it('while they are tied to someone in the cast', async () => {
      const { wren, ash } = await inStory();
      const [a, b] = [wren.id, ash.id].sort();
      await db.query(
        'INSERT INTO character_relationships (account_id, story_id, character_a, character_b) VALUES ($1, $2, $3, $4)',
        [LOCAL_ACCOUNT, wren.storyId, a, b],
      );
      for (const id of [wren.id, ash.id]) {
        expect(await refused(() => repo.update(LOCAL_ACCOUNT, id, { storyId: null }))).toMatchObject({
          code: 'in_story',
          issues: [
            { path: 'storyId', message: 'They are tied to someone in the cast. Remove the tie first.' },
          ],
        });
      }
    });

    it('while a picture shows them', async () => {
      const { storyId, wren } = await inStory();
      await db.query(
        `INSERT INTO art_assets (account_id, story_id, character_id, kind, title, mime_type, byte_size,
                                 width, height, storage_key, sha256)
         VALUES ($1, $2, $3, 'character', 'Wren', 'image/webp', 1234, 10, 10, $4, repeat('a', 64))`,
        [LOCAL_ACCOUNT, storyId, wren.id, `test/${wren.id}`],
      );
      expect(await refused(() => repo.update(LOCAL_ACCOUNT, wren.id, { storyId: null }))).toMatchObject({
        code: 'in_story',
        issues: [
          {
            path: 'storyId',
            message: 'A picture shows them. Move the picture, or untie it from them, first.',
          },
        ],
      });
    });

    it('and leaves freely once untied', async () => {
      const { storyId, wren } = await inStory();
      const chapter = await db.query<{ id: string }>(
        'INSERT INTO chapters (account_id, story_id, position) VALUES ($1, $2, 1) RETURNING id',
        [LOCAL_ACCOUNT, storyId],
      );
      const scene = await db.query<{ id: string }>(
        'INSERT INTO scenes (account_id, story_id, chapter_id, position, pov_character_id) VALUES ($1, $2, $3, 1, $4) RETURNING id',
        [LOCAL_ACCOUNT, storyId, chapter.rows[0]!.id, wren.id],
      );
      await db.query('UPDATE scenes SET pov_character_id = NULL WHERE id = $1', [scene.rows[0]!.id]);
      expect((await repo.update(LOCAL_ACCOUNT, wren.id, { storyId: null }))?.storyId).toBeNull();
    });
  });

  it('never shows, changes or deletes another account’s character', async () => {
    const other = await stranger();
    const theirStory = await story(other, 'Theirs');
    const theirs = await db.query<{ id: string }>(
      "INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, 'Theirs') RETURNING id",
      [other, theirStory],
    );
    const theirSketch = await db.query<{ id: string }>(
      "INSERT INTO characters (account_id, name) VALUES ($1, 'Their idea') RETURNING id",
      [other],
    );
    const mine = await fresh(await story(), 'Mine');

    expect(await repo.get(LOCAL_ACCOUNT, theirs.rows[0]!.id)).toBeNull();
    expect(await repo.get(LOCAL_ACCOUNT, theirSketch.rows[0]!.id)).toBeNull();
    expect(await repo.list(LOCAL_ACCOUNT, theirStory)).toEqual([]);
    expect((await repo.listAll(LOCAL_ACCOUNT)).map((c) => c.id)).not.toContain(theirSketch.rows[0]!.id);
    expect(await repo.update(LOCAL_ACCOUNT, theirs.rows[0]!.id, { name: 'Hijacked' })).toBeNull();
    expect(await repo.update(LOCAL_ACCOUNT, theirSketch.rows[0]!.id, { storyId: mine.storyId })).toBeNull();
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
    const sketch = await fresh(null);
    expect(await repo.remove(LOCAL_ACCOUNT, sketch.id)).toBe(true);
  });

  it('becomes a sketch when its story is deleted (V13); a sketch is untouched', async () => {
    const storyId = await story();
    const character = await fresh(storyId);
    const sketch = await fresh(null, 'Idea');
    await db.query('DELETE FROM stories WHERE id = $1', [storyId]);
    expect(await repo.get(LOCAL_ACCOUNT, character.id)).toMatchObject({
      name: 'Wren',
      storyId: null,
      storyTitle: null,
    });
    expect((await repo.get(LOCAL_ACCOUNT, sketch.id))?.name).toBe('Idea');
    expect((await repo.listAll(LOCAL_ACCOUNT)).filter((c) => c.storyId === storyId)).toEqual([]);
  });

  it('returns null for an id no character has', async () => {
    expect(await repo.get(LOCAL_ACCOUNT, NOBODY)).toBeNull();
    expect(await repo.update(LOCAL_ACCOUNT, NOBODY, { name: 'W' })).toBeNull();
  });
});
