import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createWorldsRepository, type WorldsRepository } from './worlds.repository';

/**
 * The worlds SQL against a real Postgres (the Docker database locally, a
 * service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, so the database is left
 * as it was found. Injection strings are stored and read back unchanged: the
 * proof that parameter binding holds.
 */
const url = process.env.TEST_DATABASE_URL;
const LOCAL_ACCOUNT = '00000000-0000-4000-8000-000000000001';

const HOSTILE = [
  "'; DROP TABLE worlds; --",
  "Robert'); DELETE FROM worlds WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '\\x27 \\u0027',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

describe.skipIf(!url)('the worlds repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: WorldsRepository;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createWorldsRepository(db);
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

  /** A story of the local account's; the age is set on the way in, since an update would restamp it. */
  async function story(
    worldId: string | null,
    title: string,
    archived = false,
    hoursAgo = 0,
  ): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO stories (account_id, title, world_id, archived_at, updated_at)
       VALUES ($1, $2, $3, CASE WHEN $4::boolean THEN now() END, now() - make_interval(hours => $5::int)) RETURNING id`,
      [LOCAL_ACCOUNT, title, worldId, archived, hoursAgo],
    );
    return rows[0]!.id;
  }

  const fresh = (name = 'Earthsea') => repo.create(LOCAL_ACCOUNT, { name, description: '', rules: '' });

  it('creates a world with nothing in it and reads it back', async () => {
    const world = await fresh();
    expect(world).toMatchObject({
      name: 'Earthsea',
      description: '',
      rules: '',
      entryCount: 0,
      storyCount: 0,
    });
    expect(world.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(world.createdAt).toBe(world.updatedAt);
    expect(await repo.get(LOCAL_ACCOUNT, world.id)).toEqual(world);
  });

  it('keeps hostile strings as the exact text they were, and the table survives', async () => {
    for (const text of HOSTILE) {
      const world = await repo.create(LOCAL_ACCOUNT, { name: text, description: text, rules: text });
      expect(world.name).toBe(text);
      expect((await repo.get(LOCAL_ACCOUNT, world.id))?.rules).toBe(text);
    }
    const names = (await repo.list(LOCAL_ACCOUNT)).map((w) => w.name);
    for (const text of HOSTILE) expect(names).toContain(text);
  });

  it('counts the entries and the stories, on every read', async () => {
    const world = await fresh();
    await db.query(
      "INSERT INTO world_entries (account_id, world_id, kind, name) VALUES ($1, $2, 'location', 'Roke'), ($1, $2, 'culture', 'Kargs')",
      [LOCAL_ACCOUNT, world.id],
    );
    await story(world.id, 'A Wizard');
    await story(null, 'Elsewhere');
    expect(await repo.get(LOCAL_ACCOUNT, world.id)).toMatchObject({ entryCount: 2, storyCount: 1 });
    expect((await repo.list(LOCAL_ACCOUNT)).find((w) => w.id === world.id)).toMatchObject({
      entryCount: 2,
      storyCount: 1,
    });
    expect(await repo.update(LOCAL_ACCOUNT, world.id, { name: 'The Archipelago' })).toMatchObject({
      name: 'The Archipelago',
      entryCount: 2,
      storyCount: 1,
    });
  });

  it('lists the stories set in a world: on the shelf first, then put away, newest edit first', async () => {
    const world = await fresh();
    const older = await story(world.id, 'Older', false, 24);
    const away = await story(world.id, 'Put Away', true, 0);
    const newer = await story(world.id, 'Newer', false, 1);
    await story(null, 'Elsewhere');
    expect(await repo.stories(LOCAL_ACCOUNT, world.id)).toEqual([
      { id: newer, title: 'Newer', status: 'idea', archived: false },
      { id: older, title: 'Older', status: 'idea', archived: false },
      { id: away, title: 'Put Away', status: 'idea', archived: true },
    ]);
  });

  it('updates only what it is given', async () => {
    const world = await repo.create(LOCAL_ACCOUNT, {
      name: 'Earthsea',
      description: 'Islands.',
      rules: 'Names.',
    });
    const changed = await repo.update(LOCAL_ACCOUNT, world.id, { rules: '' });
    expect(changed).toMatchObject({ name: 'Earthsea', description: 'Islands.', rules: '' });
    expect(
      await repo.update(LOCAL_ACCOUNT, '00000000-0000-4000-8000-0000000000ff', { name: 'X' }),
    ).toBeNull();
  });

  it('deletes a world with everything inside it, and leaves its stories on the shelf with no world', async () => {
    const world = await fresh();
    await db.query(
      "INSERT INTO world_entries (account_id, world_id, kind, name) VALUES ($1, $2, 'map', 'Atlas')",
      [LOCAL_ACCOUNT, world.id],
    );
    const kept = await story(world.id, 'A Wizard');
    expect(await repo.remove(LOCAL_ACCOUNT, world.id)).toBe(true);
    expect(await repo.get(LOCAL_ACCOUNT, world.id)).toBeNull();
    expect((await db.query('SELECT 1 FROM world_entries WHERE world_id = $1', [world.id])).rowCount).toBe(0);
    const left = await db.query('SELECT world_id FROM stories WHERE id = $1', [kept]);
    expect(left.rows).toEqual([{ world_id: null }]);
    expect(await repo.remove(LOCAL_ACCOUNT, world.id)).toBe(false);
  });

  it('never shows, changes or deletes another account’s world', async () => {
    const other = await stranger();
    const theirs = await repo.create(other, { name: 'Theirs', description: '', rules: '' });
    expect((await repo.list(LOCAL_ACCOUNT)).map((w) => w.id)).not.toContain(theirs.id);
    expect(await repo.get(LOCAL_ACCOUNT, theirs.id)).toBeNull();
    expect(await repo.stories(LOCAL_ACCOUNT, theirs.id)).toEqual([]);
    expect(await repo.update(LOCAL_ACCOUNT, theirs.id, { name: 'Mine now' })).toBeNull();
    expect(await repo.remove(LOCAL_ACCOUNT, theirs.id)).toBe(false);
    expect(await repo.get(other, theirs.id)).toMatchObject({ name: 'Theirs' });
  });
});
