import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RelationshipError } from './relationships.errors';
import { createRelationshipsRepository, type RelationshipsRepository } from './relationships.repository';

/**
 * The relationships SQL against a real Postgres (the Docker database locally,
 * a service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back. The rules themselves
 * (canonical order, one row per pair, same story) are V3's and are proven in
 * schema.integration.test.ts; here the question is whether the repository
 * reads, writes and translates them faithfully.
 */
const url = process.env.TEST_DATABASE_URL;
const LOCAL_ACCOUNT = '00000000-0000-4000-8000-000000000001';
const NOBODY = '11111111-1111-4111-8111-111111111111';

const HOSTILE = [
  "'; DROP TABLE character_relationships; --",
  "Robert'); DELETE FROM characters WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

describe.skipIf(!url)('the relationships repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: RelationshipsRepository;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createRelationshipsRepository(db);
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

  /** A story with named characters; returns the story id and the character ids by name. */
  async function cast(names: string[], accountId = LOCAL_ACCOUNT) {
    const story = await db.query<{ id: string }>(
      "INSERT INTO stories (account_id, title) VALUES ($1, 'S') RETURNING id",
      [accountId],
    );
    const storyId = story.rows[0]!.id;
    const entries: Array<[string, string]> = [];
    for (const name of names) {
      const { rows } = await db.query<{ id: string }>(
        'INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, $3) RETURNING id',
        [accountId, storyId, name],
      );
      entries.push([name, rows[0]!.id]);
    }
    return { storyId, ids: Object.fromEntries(entries) as Record<string, string> };
  }

  /** The two ids in the order V3 wants. */
  const pair = (x: string, y: string) => {
    const [characterA, characterB] = [x, y].sort() as [string, string];
    return { characterA, characterB };
  };

  async function stranger(): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      "INSERT INTO accounts (display_name) VALUES ('Someone else') RETURNING id",
    );
    return rows[0]!.id;
  }

  it('links a pair and reads it back with both names', async () => {
    const { storyId, ids } = await cast(['Wren', 'Ash']);
    const made = await repo.create(LOCAL_ACCOUNT, storyId, {
      ...pair(ids.Wren!, ids.Ash!),
      kind: 'rival',
      note: 'Since the orchard.',
    });
    expect(made).toMatchObject({ storyId, kind: 'rival', note: 'Since the orchard.' });
    expect([made.characterA.name, made.characterB.name].sort()).toEqual(['Ash', 'Wren']);
    expect(made.characterA.id < made.characterB.id).toBe(true);
    expect(made.createdAt).toBe(made.updatedAt);
    expect(await repo.get(LOCAL_ACCOUNT, made.id)).toEqual(made);
  });

  it('keeps hostile notes as the exact text they were', async () => {
    const { storyId, ids } = await cast(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    const partners = [ids.B!, ids.C!, ids.D!, ids.E!, ids.F!, ids.G!];
    for (const [i, partner] of partners.entries()) {
      const text = HOSTILE.at(i)!;
      const made = await repo.create(LOCAL_ACCOUNT, storyId, {
        ...pair(ids.A!, partner),
        kind: 'other',
        note: text,
      });
      expect(made.note).toBe(text);
      expect((await repo.get(LOCAL_ACCOUNT, made.id))?.note).toBe(text);
    }
  });

  it('lists one story’s relationships by the first name, and only that story’s', async () => {
    const one = await cast(['Wren', 'Ash', 'Moss']);
    const two = await cast(['Elsewhere', 'Far']);
    await repo.create(LOCAL_ACCOUNT, one.storyId, {
      ...pair(one.ids.Wren!, one.ids.Moss!),
      kind: 'ally',
      note: '',
    });
    await repo.create(LOCAL_ACCOUNT, one.storyId, {
      ...pair(one.ids.Ash!, one.ids.Wren!),
      kind: 'rival',
      note: '',
    });
    await repo.create(LOCAL_ACCOUNT, two.storyId, {
      ...pair(two.ids.Elsewhere!, two.ids.Far!),
      kind: 'friend',
      note: '',
    });
    const listed = await repo.list(LOCAL_ACCOUNT, one.storyId);
    expect(listed).toHaveLength(2);
    const firstNames = listed.map((r) => r.characterA.name);
    expect(firstNames).toEqual([...firstNames].sort());
    expect(listed.map((r) => r.kind).sort()).toEqual(['ally', 'rival']);
    expect((await repo.list(LOCAL_ACCOUNT, two.storyId)).map((r) => r.kind)).toEqual(['friend']);
    expect(await repo.list(LOCAL_ACCOUNT, NOBODY)).toEqual([]);
  });

  it('knows whether a story exists for this account', async () => {
    const mine = await cast([]);
    const theirs = await cast([], await stranger());
    expect(await repo.storyExists(LOCAL_ACCOUNT, mine.storyId)).toBe(true);
    expect(await repo.storyExists(LOCAL_ACCOUNT, theirs.storyId)).toBe(false);
    expect(await repo.storyExists(NOBODY, mine.storyId)).toBe(false);
  });

  it('updates the kind, the note, or both, and leaves the pair alone', async () => {
    const { storyId, ids } = await cast(['Wren', 'Ash']);
    const made = await repo.create(LOCAL_ACCOUNT, storyId, {
      ...pair(ids.Wren!, ids.Ash!),
      kind: 'rival',
      note: 'x',
    });
    const kinder = await repo.update(LOCAL_ACCOUNT, made.id, { kind: 'friend' });
    expect(kinder).toMatchObject({
      kind: 'friend',
      note: 'x',
      characterA: made.characterA,
      characterB: made.characterB,
    });
    const quieter = await repo.update(LOCAL_ACCOUNT, made.id, { note: '' });
    expect(quieter).toMatchObject({ kind: 'friend', note: '' });
  });

  it('refuses the same pair twice, whichever way round, as already_linked', async () => {
    const { storyId, ids } = await cast(['Wren', 'Ash']);
    await repo.create(LOCAL_ACCOUNT, storyId, { ...pair(ids.Wren!, ids.Ash!), kind: 'rival', note: '' });
    await db.query('SAVEPOINT expected');
    await expect(
      repo.create(LOCAL_ACCOUNT, storyId, { ...pair(ids.Ash!, ids.Wren!), kind: 'friend', note: '' }),
    ).rejects.toMatchObject({ code: 'already_linked' });
    await db.query('ROLLBACK TO SAVEPOINT expected');
  });

  it('refuses a character from another story or another account, naming the side', async () => {
    const mine = await cast(['Wren', 'Ash']);
    const elsewhere = await cast(['Far']);
    const theirs = await cast(['Spy'], await stranger());
    for (const [storyId, other] of [
      [mine.storyId, elsewhere.ids.Far!],
      [mine.storyId, theirs.ids.Spy!],
      [mine.storyId, NOBODY],
    ] as const) {
      await db.query('SAVEPOINT expected');
      const attempt = repo.create(LOCAL_ACCOUNT, storyId, {
        ...pair(mine.ids.Wren!, other),
        kind: 'ally',
        note: '',
      });
      await expect(attempt).rejects.toMatchObject({ code: 'character_not_found' });
      const error = (await attempt.catch((e: unknown) => e)) as RelationshipError;
      expect(['characterA', 'characterB']).toContain(error.issues[0]?.path);
      await db.query('ROLLBACK TO SAVEPOINT expected');
    }
    // Both characters real, but under a story that is not this account's: the story key fails first.
    await db.query('SAVEPOINT expected2');
    await expect(
      repo.create(LOCAL_ACCOUNT, theirs.storyId, {
        ...pair(mine.ids.Wren!, mine.ids.Ash!),
        kind: 'ally',
        note: '',
      }),
    ).rejects.toBeInstanceOf(RelationshipError);
    await db.query('ROLLBACK TO SAVEPOINT expected2');
  });

  it('never shows, changes or deletes another account’s relationship', async () => {
    const other = await stranger();
    const theirs = await cast(['A', 'B'], other);
    const row = await db.query<{ id: string }>(
      'INSERT INTO character_relationships (account_id, story_id, character_a, character_b) VALUES ($1, $2, $3, $4) RETURNING id',
      [other, theirs.storyId, ...Object.values(theirs.ids).sort()],
    );
    const id = row.rows[0]!.id;
    expect(await repo.get(LOCAL_ACCOUNT, id)).toBeNull();
    expect(await repo.list(LOCAL_ACCOUNT, theirs.storyId)).toEqual([]);
    expect(await repo.update(LOCAL_ACCOUNT, id, { kind: 'enemy' })).toBeNull();
    expect(await repo.remove(LOCAL_ACCOUNT, id)).toBe(false);
    const still = await db.query<{ kind: string }>('SELECT kind FROM character_relationships WHERE id = $1', [
      id,
    ]);
    expect(still.rows[0]).toEqual({ kind: 'other' });
  });

  it('deletes, and says so only once; and goes with its characters', async () => {
    const { storyId, ids } = await cast(['Wren', 'Ash', 'Moss']);
    const made = await repo.create(LOCAL_ACCOUNT, storyId, {
      ...pair(ids.Wren!, ids.Ash!),
      kind: 'rival',
      note: '',
    });
    expect(await repo.remove(LOCAL_ACCOUNT, made.id)).toBe(true);
    expect(await repo.remove(LOCAL_ACCOUNT, made.id)).toBe(false);
    const other = await repo.create(LOCAL_ACCOUNT, storyId, {
      ...pair(ids.Wren!, ids.Moss!),
      kind: 'ally',
      note: '',
    });
    await db.query('DELETE FROM characters WHERE id = $1', [ids.Moss]);
    expect(await repo.get(LOCAL_ACCOUNT, other.id)).toBeNull();
  });

  it('returns null for an id no relationship has', async () => {
    expect(await repo.get(LOCAL_ACCOUNT, NOBODY)).toBeNull();
    expect(await repo.update(LOCAL_ACCOUNT, NOBODY, { kind: 'ally' })).toBeNull();
  });
});
