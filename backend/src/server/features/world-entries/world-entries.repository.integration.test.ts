import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EntryError } from './world-entries.errors';
import { createEntriesRepository, type EntriesRepository } from './world-entries.repository';
import type { CreateEntryInput } from './world-entries.schemas';

/**
 * The world-entries SQL against a real Postgres (the Docker database locally,
 * a service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, so the database is left
 * as it was found. Injection strings are stored and read back unchanged: the
 * proof that parameter binding holds. The refusals come from V6 itself.
 */
const url = process.env.TEST_DATABASE_URL;
const LOCAL_ACCOUNT = '00000000-0000-4000-8000-000000000001';
const NOWHERE = '00000000-0000-4000-8000-0000000000ff';

const HOSTILE = [
  "'; DROP TABLE world_entries; --",
  "Robert'); DELETE FROM world_entries WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '\\x27 \\u0027',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

describe.skipIf(!url)('the world-entries repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: EntriesRepository;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createEntriesRepository(db);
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

  async function world(accountId = LOCAL_ACCOUNT): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      "INSERT INTO worlds (account_id, name) VALUES ($1, 'Earthsea') RETURNING id",
      [accountId],
    );
    return rows[0]!.id;
  }

  async function stranger(): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      "INSERT INTO accounts (display_name) VALUES ('Someone else') RETURNING id",
    );
    return rows[0]!.id;
  }

  async function add(worldId: string, name: string, more: Partial<CreateEntryInput> = {}) {
    const entry = await repo.create(LOCAL_ACCOUNT, worldId, {
      kind: 'location',
      name,
      summary: '',
      body: '',
      parentId: null,
      artAssetId: null,
      ...more,
    });
    if (!entry) throw new Error('expected the world to be there');
    return entry;
  }

  /** Runs a call Postgres should refuse, inside a savepoint so the test's transaction survives it. */
  async function refusal(run: () => Promise<unknown>): Promise<EntryError> {
    await db.query('SAVEPOINT expected');
    const error = await run().then(
      () => null,
      (caught: unknown) => caught,
    );
    await db.query('ROLLBACK TO SAVEPOINT expected');
    expect(error).toBeInstanceOf(EntryError);
    return error as EntryError;
  }

  it('creates an entry at the top of a world and reads it back, write-up and all', async () => {
    const w = await world();
    const roke = await add(w, 'Roke', { kind: 'location', summary: 'The isle of the wise.', body: 'Long.' });
    expect(roke).toMatchObject({
      worldId: w,
      parentId: null,
      kind: 'location',
      name: 'Roke',
      summary: 'The isle of the wise.',
      body: 'Long.',
    });
    expect(roke.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await repo.get(LOCAL_ACCOUNT, roke.id)).toEqual(roke);
  });

  it('keeps hostile strings as the exact text they were, and the table survives', async () => {
    const w = await world();
    for (const text of HOSTILE) {
      const entry = await add(w, text, { summary: text, body: text });
      expect(entry.name).toBe(text);
      expect((await repo.get(LOCAL_ACCOUNT, entry.id))?.body).toBe(text);
    }
    expect(await repo.list(LOCAL_ACCOUNT, w)).toHaveLength(HOSTILE.length);
  });

  it('lists one world’s entries by name, without the write-ups, and only that world’s', async () => {
    const w = await world();
    const other = await world();
    const roke = await add(w, 'Roke', { body: 'Long.' });
    const gont = await add(w, 'Gont');
    const kargs = await add(w, 'Kargs', { kind: 'culture', parentId: gont.id });
    await add(other, 'Elsewhere');
    const listed = await repo.list(LOCAL_ACCOUNT, w);
    expect(listed.map((e) => e.name)).toEqual(['Gont', 'Kargs', 'Roke']);
    expect(listed[1]).toMatchObject({ id: kargs.id, parentId: gont.id, kind: 'culture' });
    expect(listed.find((e) => e.id === roke.id)).not.toHaveProperty('body');
    expect(await repo.worldExists(LOCAL_ACCOUNT, w)).toBe(true);
  });

  it('nests an entry inside another of the same world, and moves it', async () => {
    const w = await world();
    const archipelago = await add(w, 'The Archipelago');
    const gont = await add(w, 'Gont', { parentId: archipelago.id });
    const re = await add(w, 'Re Albi', { parentId: gont.id });
    expect(re.parentId).toBe(gont.id);
    const moved = await repo.update(LOCAL_ACCOUNT, re.id, { parentId: archipelago.id });
    expect(moved?.parentId).toBe(archipelago.id);
    const top = await repo.update(LOCAL_ACCOUNT, re.id, { parentId: null });
    expect(top?.parentId).toBeNull();
    // A change that does not name the parent leaves it where it is.
    expect(await repo.update(LOCAL_ACCOUNT, gont.id, { name: 'Gont Island' })).toMatchObject({
      name: 'Gont Island',
      parentId: archipelago.id,
    });
  });

  it('refuses a parent from another world, on the way in and on a move', async () => {
    const here = await world();
    const there = await world();
    const elsewhere = await add(there, 'Elsewhere');
    const roke = await add(here, 'Roke');
    expect((await refusal(() => add(here, 'Stray', { parentId: elsewhere.id }))).code).toBe(
      'parent_not_found',
    );
    expect((await refusal(() => repo.update(LOCAL_ACCOUNT, roke.id, { parentId: elsewhere.id }))).code).toBe(
      'parent_not_found',
    );
    expect((await refusal(() => repo.update(LOCAL_ACCOUNT, roke.id, { parentId: NOWHERE }))).code).toBe(
      'parent_not_found',
    );
  });

  it('refuses a move inside itself, near or far', async () => {
    const w = await world();
    const region = await add(w, 'Region');
    const city = await add(w, 'City', { parentId: region.id });
    const street = await add(w, 'Street', { parentId: city.id });
    for (const target of [region.id, city.id, street.id]) {
      const error = await refusal(() => repo.update(LOCAL_ACCOUNT, region.id, { parentId: target }));
      expect(error.code, target).toBe('loop');
    }
    expect((await repo.get(LOCAL_ACCOUNT, region.id))?.parentId).toBeNull();
  });

  it('shows a picture, changes it, lets it go, and refuses another account’s', async () => {
    const picture = async (accountId: string) =>
      (
        await db.query<{ id: string }>(
          `INSERT INTO art_assets (account_id, kind, title, mime_type, byte_size, width, height, storage_key, sha256)
           VALUES ($1, 'map', 'Map', 'image/webp', 10, 4, 3, 'art_files/' || gen_random_uuid(), repeat('a', 64))
           RETURNING id`,
          [accountId],
        )
      ).rows[0]!.id;
    const earthsea = await world();
    const mine = await picture(LOCAL_ACCOUNT);
    const atlas = await add(earthsea, 'Atlas', { kind: 'map', artAssetId: mine });
    expect(atlas.artAssetId).toBe(mine);
    expect((await repo.list(LOCAL_ACCOUNT, earthsea))[0]?.artAssetId).toBe(mine);
    expect((await repo.update(LOCAL_ACCOUNT, atlas.id, { name: 'The Atlas' }))?.artAssetId).toBe(mine);
    expect((await repo.update(LOCAL_ACCOUNT, atlas.id, { artAssetId: null }))?.artAssetId).toBeNull();

    const theirs = await picture(await stranger());
    for (const attempt of [
      () => repo.update(LOCAL_ACCOUNT, atlas.id, { artAssetId: theirs }),
      () => repo.create(LOCAL_ACCOUNT, earthsea, { ...atlas, name: 'Spy', artAssetId: theirs }),
    ]) {
      await db.query('SAVEPOINT refused');
      const error = await attempt().catch((caught: unknown) => caught);
      await db.query('ROLLBACK TO SAVEPOINT refused');
      expect(error).toBeInstanceOf(EntryError);
      expect((error as EntryError).code).toBe('art_not_found');
    }
  });

  it('answers null when the world is not this account’s, or not there at all', async () => {
    const theirs = await world(await stranger());
    expect(
      await repo.create(LOCAL_ACCOUNT, theirs, {
        kind: 'map',
        name: 'Spy',
        summary: '',
        body: '',
        parentId: null,
        artAssetId: null,
      }),
    ).toBeNull();
    expect(
      await repo.create(LOCAL_ACCOUNT, NOWHERE, {
        kind: 'map',
        name: 'N',
        summary: '',
        body: '',
        parentId: null,
        artAssetId: null,
      }),
    ).toBeNull();
    expect(await repo.list(LOCAL_ACCOUNT, theirs)).toEqual([]);
    expect(await repo.worldExists(LOCAL_ACCOUNT, theirs)).toBe(false);
  });

  it('never shows, changes or deletes another account’s entry', async () => {
    const other = await stranger();
    const theirWorld = await world(other);
    const theirs = await repo.create(other, theirWorld, {
      kind: 'creature',
      name: 'Dragon',
      summary: '',
      body: '',
      parentId: null,
      artAssetId: null,
    });
    expect(await repo.get(LOCAL_ACCOUNT, theirs!.id)).toBeNull();
    expect(await repo.update(LOCAL_ACCOUNT, theirs!.id, { name: 'Mine now' })).toBeNull();
    expect(await repo.remove(LOCAL_ACCOUNT, theirs!.id)).toBe(false);
    expect(await repo.get(other, theirs!.id)).toMatchObject({ name: 'Dragon' });
  });

  it('deletes an entry and lifts what was inside it to the top', async () => {
    const w = await world();
    const region = await add(w, 'Region');
    const city = await add(w, 'City', { parentId: region.id });
    const street = await add(w, 'Street', { parentId: city.id });
    expect(await repo.remove(LOCAL_ACCOUNT, region.id)).toBe(true);
    expect(await repo.get(LOCAL_ACCOUNT, region.id)).toBeNull();
    expect((await repo.get(LOCAL_ACCOUNT, city.id))?.parentId).toBeNull();
    expect((await repo.get(LOCAL_ACCOUNT, street.id))?.parentId).toBe(city.id);
    expect(await repo.remove(LOCAL_ACCOUNT, region.id)).toBe(false);
  });
});
