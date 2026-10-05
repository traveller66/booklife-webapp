import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ArtError } from './art.errors';
import type { PreparedPicture } from './art.images';
import { createArtRepository, type ArtRepository, type NewArt } from './art.repository';

/**
 * The Art Grab SQL against a real Postgres (the Docker database locally, a
 * service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, under an account of
 * its own, so the local writer's pictures are neither touched nor counted.
 * Injection strings are stored and read back unchanged: the proof that
 * parameter binding holds. The bytes need not be a real picture here; that
 * is art.images.ts's business.
 */
const url = process.env.TEST_DATABASE_URL;

const HOSTILE = [
  "'; DROP TABLE art_assets; --",
  "Robert'); DELETE FROM art_files WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '\\x27 \\u0027',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

describe.skipIf(!url)('the art repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: ArtRepository;
  let writer: string;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createArtRepository(db);
  });

  afterAll(async () => {
    db.release();
    await pool.end();
  });

  beforeEach(async () => {
    await db.query('BEGIN');
    writer = await account('Art test');
  });

  afterEach(async () => {
    await db.query('ROLLBACK');
  });

  async function account(name: string): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO accounts (display_name) VALUES ($1) RETURNING id',
      [name],
    );
    return rows[0]!.id;
  }

  async function story(accountId: string, title: string): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO stories (account_id, title) VALUES ($1, $2) RETURNING id',
      [accountId, title],
    );
    return rows[0]!.id;
  }

  async function character(accountId: string, storyId: string, name: string): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO characters (account_id, story_id, name) VALUES ($1, $2, $3) RETURNING id',
      [accountId, storyId, name],
    );
    return rows[0]!.id;
  }

  const picture = (seed = 1): PreparedPicture => ({
    image: Buffer.alloc(64, seed),
    thumbnail: Buffer.alloc(16, seed),
    mimeType: 'image/webp',
    width: 640,
    height: 480,
    byteSize: 64,
    sha256: String(seed % 10).repeat(64),
  });
  const blank: Omit<NewArt, 'picture'> = {
    title: 'P',
    altText: '',
    kind: 'other',
    storyId: null,
    characterId: null,
  };
  const add = (more: Partial<NewArt> = {}, accountId = writer) =>
    repo.create(accountId, { ...blank, picture: picture(), ...more });

  /** Runs `attempt` inside a savepoint, so a refusal does not end the test's transaction. */
  async function refused(attempt: () => Promise<unknown>): Promise<ArtError> {
    await db.query('SAVEPOINT refused');
    const caught = await attempt().then(
      () => null,
      (error: unknown) => error,
    );
    await db.query('ROLLBACK TO SAVEPOINT refused');
    expect(caught).toBeInstanceOf(ArtError);
    return caught as ArtError;
  }

  it('saves a picture with its file and reads both back', async () => {
    const lighthouse = await story(writer, 'The Lighthouse');
    const mira = await character(writer, lighthouse, 'Mira');
    const art = await add({
      title: 'Mira at the lamp',
      altText: 'A girl holding a lamp.',
      kind: 'character',
      storyId: lighthouse,
      characterId: mira,
      picture: picture(7),
    });
    expect(art).toMatchObject({
      title: 'Mira at the lamp',
      altText: 'A girl holding a lamp.',
      kind: 'character',
      storyId: lighthouse,
      storyTitle: 'The Lighthouse',
      characterId: mira,
      characterName: 'Mira',
      mimeType: 'image/webp',
      width: 640,
      height: 480,
      byteSize: 64,
      pagePosition: null,
      worldEntries: [],
    });
    expect(await repo.get(writer, art.id)).toEqual(art);
    expect(await repo.file(writer, art.id, false)).toEqual({
      bytes: Buffer.alloc(64, 7),
      mimeType: 'image/webp',
      sha256: '7'.repeat(64),
    });
    expect((await repo.file(writer, art.id, true))?.bytes).toEqual(Buffer.alloc(16, 7));
    const { rows } = await db.query('SELECT storage_key FROM art_assets WHERE id = $1', [art.id]);
    expect(rows[0]).toEqual({ storage_key: `art_files/${art.id}` });
  });

  it('keeps hostile strings as the exact text they were, and the tables survive', async () => {
    for (const text of HOSTILE) {
      const art = await add({ title: text, altText: text });
      expect(await repo.get(writer, art.id)).toMatchObject({ title: text, altText: text });
    }
    const { rows } = await db.query<{ n: number }>(
      'SELECT count(*)::integer AS n FROM art_files WHERE account_id = $1',
      [writer],
    );
    expect(rows[0]!.n).toBe(HOSTILE.length);
  });

  it('lists newest first, filtered by story, character and kind, a story’s pages first in book order', async () => {
    const lighthouse = await story(writer, 'The Lighthouse');
    const mira = await character(writer, lighthouse, 'Mira');
    const loose = await add({ title: 'Loose' });
    // now() is frozen inside the transaction; an older picture is made older by hand.
    await db.query("UPDATE art_assets SET created_at = now() - interval '1 day' WHERE id = $1", [loose.id]);
    const cover = await add({ title: 'Cover', kind: 'cover', storyId: lighthouse });
    const one = await add({ title: 'One', kind: 'page', storyId: lighthouse });
    const two = await add({ title: 'Two', kind: 'page', storyId: lighthouse });
    const portrait = await add({ title: 'Mira', kind: 'character', storyId: lighthouse, characterId: mira });
    await db.query("UPDATE art_assets SET created_at = now() + interval '1 hour' WHERE id = $1", [one.id]);

    const all = await repo.list(writer, {});
    const titles = all.art.map((a) => a.title);
    expect(titles[0]).toBe('One');
    expect(titles.at(-1)).toBe('Loose');
    // Made in the same instant: any order between them, by id.
    expect(titles.slice(1, -1).sort()).toEqual([cover, two, portrait].map((a) => a.title).sort());
    expect(all.more).toBe(false);

    const ofStory = await repo.list(writer, { storyId: lighthouse });
    expect(ofStory.art.slice(0, 2).map((a) => a.title)).toEqual(['One', 'Two']);
    expect(ofStory.art).toHaveLength(4);
    expect((await repo.list(writer, { characterId: mira })).art.map((a) => a.id)).toEqual([portrait.id]);
    expect((await repo.list(writer, { kind: 'cover' })).art.map((a) => a.id)).toEqual([cover.id]);
    expect(
      (await repo.list(writer, { storyId: lighthouse, kind: 'page' })).art.map((a) => a.pagePosition),
    ).toEqual([1, 2]);
  });

  it('places pages at the end of their book, takes the place away when they stop being pages, and renumbers', async () => {
    const lighthouse = await story(writer, 'The Lighthouse');
    const harbour = await story(writer, 'The Harbour');
    const [a, b, c] = [
      await add({ title: 'A', kind: 'page', storyId: lighthouse }),
      await add({ title: 'B', kind: 'page', storyId: lighthouse }),
      await add({ title: 'C', kind: 'page', storyId: lighthouse }),
    ];
    expect([a.pagePosition, b.pagePosition, c.pagePosition]).toEqual([1, 2, 3]);
    expect((await add({ title: 'Loose page', kind: 'page' })).pagePosition).toBeNull();

    expect(await repo.reorderPages(writer, lighthouse, [c.id, a.id, b.id])).toBe(3);
    const pages = async () =>
      (await repo.list(writer, { storyId: lighthouse, kind: 'page' })).art.map((p) => [
        p.title,
        p.pagePosition,
      ]);
    expect(await pages()).toEqual([
      ['C', 1],
      ['A', 2],
      ['B', 3],
    ]);
    // A renaming leaves the place alone.
    expect((await repo.update(writer, a.id, { title: 'A again' }))?.pagePosition).toBe(2);
    // A page that becomes a cover leaves a gap, which is harmless.
    expect((await repo.update(writer, a.id, { kind: 'cover' }))?.pagePosition).toBeNull();
    expect(await pages()).toEqual([
      ['C', 1],
      ['B', 3],
    ]);
    // Back to being a page, and moved to another book: the end of each.
    expect((await repo.update(writer, a.id, { kind: 'page' }))?.pagePosition).toBe(4);
    expect((await repo.update(writer, a.id, { storyId: harbour }))?.pagePosition).toBe(1);
  });

  it('changes no page unless the order names every page of the book exactly once', async () => {
    const lighthouse = await story(writer, 'The Lighthouse');
    const a = await add({ kind: 'page', storyId: lighthouse });
    const b = await add({ kind: 'page', storyId: lighthouse });
    const cover = await add({ kind: 'cover', storyId: lighthouse });
    const elsewhere = await add({ kind: 'page', storyId: await story(writer, 'Other') });
    for (const order of [
      [a.id],
      [a.id, a.id],
      [a.id, b.id, cover.id],
      [a.id, elsewhere.id],
      [b.id, cover.id],
    ]) {
      expect(await repo.reorderPages(writer, lighthouse, order)).toBe(0);
    }
    expect(await repo.reorderPages(writer, lighthouse, [b.id, a.id])).toBe(2);
    const stranger = await account('Stranger');
    expect(await repo.reorderPages(stranger, lighthouse, [a.id, b.id])).toBe(0);
    expect(await repo.storyExists(writer, lighthouse)).toBe(true);
    expect(await repo.storyExists(stranger, lighthouse)).toBe(false);
  });

  it('refuses another account’s story, a character from another story, and a character with no story', async () => {
    const lighthouse = await story(writer, 'The Lighthouse');
    const harbour = await story(writer, 'The Harbour');
    const sailor = await character(writer, harbour, 'Sailor');
    const stranger = await account('Stranger');
    const theirs = await story(stranger, 'Theirs');

    expect((await refused(() => add({ storyId: theirs }))).code).toBe('story_not_found');
    expect((await refused(() => add({ storyId: lighthouse, characterId: sailor }))).code).toBe(
      'character_not_found',
    );
    expect((await refused(() => add({ characterId: sailor }))).code).toBe('invalid');

    const art = await add({ storyId: lighthouse });
    expect((await refused(() => repo.update(writer, art.id, { storyId: theirs }))).code).toBe(
      'story_not_found',
    );
    expect((await refused(() => repo.update(writer, art.id, { characterId: sailor }))).code).toBe(
      'character_not_found',
    );
  });

  it('lets go of the character when the picture moves to another story, unless told whom it shows', async () => {
    const lighthouse = await story(writer, 'The Lighthouse');
    const harbour = await story(writer, 'The Harbour');
    const mira = await character(writer, lighthouse, 'Mira');
    const sailor = await character(writer, harbour, 'Sailor');
    const art = await add({ kind: 'character', storyId: lighthouse, characterId: mira });
    expect(await repo.update(writer, art.id, { storyId: lighthouse })).toMatchObject({ characterId: mira });
    expect(await repo.update(writer, art.id, { storyId: harbour })).toMatchObject({
      storyId: harbour,
      characterId: null,
    });
    expect(await repo.update(writer, art.id, { characterId: sailor })).toMatchObject({
      characterName: 'Sailor',
    });
    expect(await repo.update(writer, art.id, { storyId: lighthouse, characterId: mira })).toMatchObject({
      storyTitle: 'The Lighthouse',
      characterName: 'Mira',
    });
    expect(await repo.update(writer, art.id, { storyId: null })).toMatchObject({
      storyId: null,
      characterId: null,
    });
  });

  it('keeps the picture when its character goes, and lets it go with its story, file and all', async () => {
    const lighthouse = await story(writer, 'The Lighthouse');
    const mira = await character(writer, lighthouse, 'Mira');
    const portrait = await add({ kind: 'character', storyId: lighthouse, characterId: mira });
    const loose = await add({ title: 'Loose' });
    await db.query('DELETE FROM characters WHERE id = $1', [mira]);
    expect(await repo.get(writer, portrait.id)).toMatchObject({ characterId: null, characterName: null });
    await db.query('DELETE FROM stories WHERE id = $1', [lighthouse]);
    expect(await repo.get(writer, portrait.id)).toBeNull();
    expect(await repo.file(writer, portrait.id, false)).toBeNull();
    expect(await repo.get(writer, loose.id)).not.toBeNull();
  });

  it('names the world entries that show the picture', async () => {
    const art = await add({ kind: 'map' });
    const { rows } = await db.query<{ id: string }>(
      "INSERT INTO worlds (account_id, name) VALUES ($1, 'Earthsea') RETURNING id",
      [writer],
    );
    const world = rows[0]!.id;
    const entry = await db.query<{ id: string }>(
      "INSERT INTO world_entries (account_id, world_id, kind, name, art_asset_id) VALUES ($1, $2, 'map', 'Atlas', $3) RETURNING id",
      [writer, world, art.id],
    );
    expect((await repo.get(writer, art.id))?.worldEntries).toEqual([
      { id: entry.rows[0]!.id, name: 'Atlas', worldId: world, worldName: 'Earthsea' },
    ]);
  });

  it('never shows, changes, serves or deletes another account’s picture', async () => {
    const stranger = await account('Stranger');
    const theirs = await add({ title: 'Theirs' }, stranger);
    expect(await repo.get(writer, theirs.id)).toBeNull();
    expect(await repo.file(writer, theirs.id, false)).toBeNull();
    expect(await repo.file(writer, theirs.id, true)).toBeNull();
    expect(await repo.update(writer, theirs.id, { title: 'Mine now' })).toBeNull();
    expect(await repo.remove(writer, theirs.id)).toBe(false);
    expect((await repo.list(writer, {})).art).toEqual([]);
    expect(await repo.get(stranger, theirs.id)).toMatchObject({ title: 'Theirs' });
  });

  it('deletes a picture and its file together', async () => {
    const art = await add();
    expect(await repo.remove(writer, art.id)).toBe(true);
    expect(await repo.remove(writer, art.id)).toBe(false);
    const { rows } = await db.query('SELECT 1 FROM art_files WHERE art_asset_id = $1', [art.id]);
    expect(rows).toEqual([]);
  });
});
