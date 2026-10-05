import { describe, expect, it, vi } from 'vitest';
import { ArtError } from './art.errors';
import type { PreparedPicture } from './art.images';
import { createArtRepository, toArt, toSummary, type NewArt, type Queryable } from './art.repository';

/**
 * The repository's own logic, with a fake database: row mapping, the
 * parameters each statement gets, the translation of Postgres's refusals,
 * and the default pool. The SQL itself is proven in
 * art.repository.integration.test.ts against a real Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const STORY = '8b5e4d2f-3a4c-4d6e-9f0a-1b2c3d4e5f6a';
const CHARACTER = '9c6f5e3a-4b5d-4e7f-8a1b-2c3d4e5f6a7b';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(...results: unknown[]) {
  const query = vi.fn();
  for (const result of results) query.mockResolvedValueOnce(result);
  query.mockResolvedValue({ rows: [] });
  return { db: { query } as unknown as Queryable, query };
}

function refusal(code: string, constraint?: string) {
  return Object.assign(new Error(`refused by ${constraint ?? code}`), { code, constraint });
}

const created = new Date('2026-10-05T09:00:00Z');
const row = {
  id: ID,
  story_id: STORY,
  story_title: 'The Lighthouse',
  character_id: CHARACTER,
  character_name: 'Mira',
  kind: 'character' as const,
  title: 'Mira at the lamp',
  alt_text: 'A girl holding a lamp.',
  mime_type: 'image/webp',
  width: 800,
  height: 1200,
  byte_size: 54321,
  page_position: null,
  created_at: created,
  updated_at: created,
};

const picture: PreparedPicture = {
  image: Buffer.from('image'),
  thumbnail: Buffer.from('thumb'),
  mimeType: 'image/webp',
  width: 800,
  height: 1200,
  byteSize: 5,
  sha256: 'a'.repeat(64),
};
const input: NewArt = {
  title: 'Mira at the lamp',
  altText: '',
  kind: 'character',
  storyId: STORY,
  characterId: CHARACTER,
  picture,
};

describe('row mapping', () => {
  it('turns a row into camelCase with ISO dates, no account and no storage key', () => {
    const summary = toSummary(row);
    expect(summary).toEqual({
      id: ID,
      storyId: STORY,
      storyTitle: 'The Lighthouse',
      characterId: CHARACTER,
      characterName: 'Mira',
      kind: 'character',
      title: 'Mira at the lamp',
      altText: 'A girl holding a lamp.',
      mimeType: 'image/webp',
      width: 800,
      height: 1200,
      byteSize: 54321,
      pagePosition: null,
      createdAt: '2026-10-05T09:00:00.000Z',
      updatedAt: '2026-10-05T09:00:00.000Z',
    });
    const link = { id: STORY, name: 'Atlas', worldId: CHARACTER, worldName: 'Earthsea' };
    expect(toArt({ ...row, world_entries: [link] })).toEqual({ ...summary, worldEntries: [link] });
  });
});

describe('the repository with a fake database', () => {
  it('lists with every filter as a parameter, null when unset, and says when there are more', async () => {
    const { db, query } = fakeDb({ rows: [row] });
    const repo = createArtRepository(db);
    expect(await repo.list(ACCOUNT, {})).toEqual({ art: [toSummary(row)], more: false });
    expect(query.mock.calls[0]![1]).toEqual([ACCOUNT, null, null, null, 501]);
    await repo.list(ACCOUNT, { storyId: STORY, characterId: CHARACTER, kind: 'page' });
    expect(query.mock.calls[1]![1]).toEqual([ACCOUNT, STORY, CHARACTER, 'page', 501]);
    query.mockResolvedValueOnce({ rows: Array(501).fill(row) });
    const many = await repo.list(ACCOUNT, {});
    expect(many.art).toHaveLength(500);
    expect(many.more).toBe(true);
  });

  it('saves the picture and its file in one statement, then reads the picture back', async () => {
    const { db, query } = fakeDb({ rows: [{ id: ID }] }, { rows: [{ ...row, world_entries: [] }] });
    const art = await createArtRepository(db).create(ACCOUNT, input);
    expect(art.id).toBe(ID);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]![1]).toEqual([
      ACCOUNT,
      STORY,
      CHARACTER,
      'character',
      'Mira at the lamp',
      '',
      'image/webp',
      5,
      800,
      1200,
      'a'.repeat(64),
      picture.image,
      picture.thumbnail,
    ]);
    expect(query.mock.calls[1]![1]).toEqual([ID, ACCOUNT]);
  });

  it('sends an unset field as null, and says whether the story or the character is being changed', async () => {
    const { db, query } = fakeDb();
    const repo = createArtRepository(db);
    expect(await repo.update(ACCOUNT, ID, { title: 'T' })).toBeNull();
    expect(query.mock.calls[0]![1]).toEqual([ID, ACCOUNT, 'T', null, null, false, null, false, null]);
    await repo.update(ACCOUNT, ID, { storyId: null });
    expect(query.mock.calls[1]![1]).toEqual([ID, ACCOUNT, null, null, null, true, null, false, null]);
    await repo.update(ACCOUNT, ID, { characterId: CHARACTER, kind: 'page' });
    expect(query.mock.calls[2]![1]).toEqual([ID, ACCOUNT, null, null, 'page', false, null, true, CHARACTER]);
  });

  it('reads the picture back after a change', async () => {
    const { db, query } = fakeDb({ rows: [{ id: ID }] }, { rows: [{ ...row, world_entries: [] }] });
    expect(await createArtRepository(db).update(ACCOUNT, ID, { altText: 'A' })).toMatchObject({ id: ID });
    expect(query.mock.calls[1]![1]).toEqual([ID, ACCOUNT]);
  });

  it('turns a story or a character that is not the account’s into their own errors, on create and on a change', async () => {
    const cases = [
      [refusal('23503', 'art_assets_story_fkey'), 'story_not_found', 'storyId'],
      [refusal('23503', 'art_assets_character_fkey'), 'character_not_found', 'characterId'],
      [refusal('23514', 'art_assets_character_needs_story'), 'invalid', 'characterId'],
    ] as const;
    for (const [error, code, path] of cases) {
      const { db, query } = fakeDb();
      query.mockRejectedValue(error);
      const repo = createArtRepository(db);
      for (const attempt of [repo.create(ACCOUNT, input), repo.update(ACCOUNT, ID, { storyId: STORY })]) {
        const caught = await attempt.catch((thrown: unknown) => thrown);
        expect(caught).toBeInstanceOf(ArtError);
        expect(caught).toMatchObject({ code, issues: [{ path }] });
      }
    }
  });

  it('lets every other database error through untouched', async () => {
    const { db, query } = fakeDb();
    const repo = createArtRepository(db);
    for (const other of [
      refusal('23503', 'art_files_asset_fkey'),
      refusal('23514', 'art_assets_mime_type_check'),
      refusal('23505', 'art_assets_story_page_key'),
      new Error('connection lost'),
    ]) {
      query.mockRejectedValueOnce(other);
      await expect(repo.create(ACCOUNT, input)).rejects.toBe(other);
    }
    query.mockRejectedValueOnce('not even an Error');
    await expect(repo.update(ACCOUNT, ID, { title: 'T' })).rejects.toBe('not even an Error');
  });

  it('hands back a file’s bytes, the image or the thumbnail, and null for none', async () => {
    const bytes = Buffer.from([1, 2, 3]);
    const { db, query } = fakeDb({ rows: [{ bytes, mime_type: 'image/webp', sha256: 'b'.repeat(64) }] });
    const repo = createArtRepository(db);
    expect(await repo.file(ACCOUNT, ID, true)).toEqual({
      bytes,
      mimeType: 'image/webp',
      sha256: 'b'.repeat(64),
    });
    expect(query.mock.calls[0]![1]).toEqual([ID, ACCOUNT, true]);
    expect(await repo.file(ACCOUNT, ID, false)).toBeNull();
    expect(query.mock.calls[1]![1]).toEqual([ID, ACCOUNT, false]);
  });

  it('reports what a delete and a reorder changed, even when pg gives no row count', async () => {
    const { db, query } = fakeDb({ rowCount: 1 }, { rowCount: null }, { rowCount: 3 }, { rowCount: null });
    const repo = createArtRepository(db);
    expect(await repo.remove(ACCOUNT, ID)).toBe(true);
    expect(await repo.remove(ACCOUNT, ID)).toBe(false);
    expect(await repo.reorderPages(ACCOUNT, STORY, [ID])).toBe(3);
    expect(query.mock.calls[2]![1]).toEqual([STORY, ACCOUNT, [ID]]);
    expect(await repo.reorderPages(ACCOUNT, STORY, [ID])).toBe(0);
  });

  it('says whether a story is the account’s, and finds no picture where there is none', async () => {
    const { db } = fakeDb({ rows: [{ '?column?': 1 }] });
    const repo = createArtRepository(db);
    expect(await repo.storyExists(ACCOUNT, STORY)).toBe(true);
    expect(await repo.storyExists(ACCOUNT, STORY)).toBe(false);
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createArtRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT, ID)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([ID, ACCOUNT]);
  });
});
