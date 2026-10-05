import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { ArtError } from './art.errors';
import type { PreparedPicture } from './art.images';
import { ART_LIMIT, type ArtKind, type UpdateArtInput } from './art.schemas';

/**
 * The SQL for Art Grab, and nothing else. Every query is static text with
 * numbered parameters and names the account; optional filters are
 * `($n IS NULL OR …)` so the statement never changes shape, and a partial
 * update uses COALESCE (or a flag, where null is a value) for the same
 * reason. Postgres holds the rules (V9): a story and a character of the
 * same account, a character only with its story, a page's place in its
 * book, the file going with its picture. This file only translates the
 * refusals.
 */

/** A picture as a gallery shows it. The bytes are fetched on their own. */
export interface ArtSummary {
  id: string;
  /** The story it is kept with, and that story's title; null for neither. */
  storyId: string | null;
  storyTitle: string | null;
  /** The character it shows, and their name; null for neither. */
  characterId: string | null;
  characterName: string | null;
  kind: ArtKind;
  title: string;
  altText: string;
  mimeType: string;
  width: number;
  height: number;
  byteSize: number;
  /** Its place in the story's picture book; null unless it is a page of a story. */
  pagePosition: number | null;
  createdAt: string;
  updatedAt: string;
}

/** A world entry that shows the picture (a map, a place, a creature). */
export interface ArtEntryLink {
  id: string;
  name: string;
  worldId: string;
  worldName: string;
}

/** The whole picture, as its own page opens it: where else it is used. */
export interface Art extends ArtSummary {
  worldEntries: ArtEntryLink[];
}

/** The bytes of a picture or its thumbnail. */
export interface ArtFile {
  bytes: Buffer;
  mimeType: string;
  sha256: string;
}

export interface ArtFilter {
  storyId?: string;
  characterId?: string;
  kind?: ArtKind;
}

/** What an upload saves: the fields, checked, and the picture, prepared. */
export interface NewArt {
  title: string;
  altText: string;
  kind: ArtKind;
  storyId: string | null;
  characterId: string | null;
  picture: PreparedPicture;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface SummaryRow {
  id: string;
  story_id: string | null;
  story_title: string | null;
  character_id: string | null;
  character_name: string | null;
  kind: ArtKind;
  title: string;
  alt_text: string;
  mime_type: string;
  width: number;
  height: number;
  byte_size: number;
  page_position: number | null;
  created_at: Date;
  updated_at: Date;
}

interface ArtRow extends SummaryRow {
  world_entries: ArtEntryLink[];
}

export interface ArtRepository {
  /**
   * The account's pictures, newest first; with a story, that story's book
   * pages come first in their order. At most ART_LIMIT; `more` says whether
   * there were others.
   */
  list(accountId: string, filter: ArtFilter): Promise<{ art: ArtSummary[]; more: boolean }>;
  get(accountId: string, id: string): Promise<Art | null>;
  /** Saves the picture and its file together. Throws `story_not_found`, `character_not_found` or `invalid`. */
  create(accountId: string, input: NewArt): Promise<Art>;
  /** Returns null when no such picture belongs to the account; throws as `create` does. */
  update(accountId: string, id: string, patch: UpdateArtInput): Promise<Art | null>;
  /** True when a row was deleted. Its file goes with it. */
  remove(accountId: string, id: string): Promise<boolean>;
  /** The picture's bytes, or its thumbnail's; null when no such picture belongs to the account. */
  file(accountId: string, id: string, thumbnail: boolean): Promise<ArtFile | null>;
  /** Renumbers the story's pages; changes nothing unless `order` names every page exactly once. Returns the rows changed. */
  reorderPages(accountId: string, storyId: string, order: string[]): Promise<number>;
  storyExists(accountId: string, storyId: string): Promise<boolean>;
}

const FOREIGN_KEY_VIOLATION = '23503';
const CHECK_VIOLATION = '23514';

export function createArtRepository(given?: Queryable): ArtRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;

  async function get(accountId: string, id: string): Promise<Art | null> {
    const { rows } = await db.query<ArtRow>(
      `SELECT a.id, a.story_id, s.title AS story_title, a.character_id, c.name AS character_name,
              a.kind, a.title, a.alt_text, a.mime_type, a.width, a.height, a.byte_size, a.page_position,
              a.created_at, a.updated_at,
              COALESCE((
                SELECT json_agg(json_build_object('id', e.id, 'name', e.name, 'worldId', e.world_id, 'worldName', w.name)
                                ORDER BY w.name, e.name, e.id)
                  FROM world_entries e
                  JOIN worlds w ON w.id = e.world_id AND w.account_id = e.account_id
                 WHERE e.art_asset_id = a.id AND e.account_id = a.account_id
              ), '[]'::json) AS world_entries
         FROM art_assets a
         LEFT JOIN stories s ON s.id = a.story_id AND s.account_id = a.account_id
         LEFT JOIN characters c ON c.id = a.character_id AND c.account_id = a.account_id
        WHERE a.id = $1 AND a.account_id = $2`,
      [id, accountId],
    );
    return rows[0] ? toArt(rows[0]) : null;
  }

  return {
    async list(accountId, filter) {
      const { rows } = await db.query<SummaryRow>(
        `SELECT a.id, a.story_id, s.title AS story_title, a.character_id, c.name AS character_name,
              a.kind, a.title, a.alt_text, a.mime_type, a.width, a.height, a.byte_size, a.page_position,
              a.created_at, a.updated_at
           FROM art_assets a
           LEFT JOIN stories s ON s.id = a.story_id AND s.account_id = a.account_id
           LEFT JOIN characters c ON c.id = a.character_id AND c.account_id = a.account_id
          WHERE a.account_id = $1
            AND ($2::uuid IS NULL OR a.story_id = $2::uuid)
            AND ($3::uuid IS NULL OR a.character_id = $3::uuid)
            AND ($4::text IS NULL OR a.kind = $4::text)
          ORDER BY CASE WHEN $2::uuid IS NULL THEN NULL ELSE a.page_position END NULLS LAST,
                   a.created_at DESC, a.id
          LIMIT $5`,
        [accountId, filter.storyId ?? null, filter.characterId ?? null, filter.kind ?? null, ART_LIMIT + 1],
      );
      return { art: rows.slice(0, ART_LIMIT).map(toSummary), more: rows.length > ART_LIMIT };
    },

    get,

    async create(accountId, input) {
      const { picture } = input;
      // One statement writes both rows, so a picture never exists without its file.
      const { rows } = await translated(() =>
        db.query<{ id: string }>(
          `WITH a AS (
             INSERT INTO art_assets (id, account_id, story_id, character_id, kind, title, alt_text,
                                     mime_type, byte_size, width, height, storage_key, sha256)
             SELECT g.id, $1, $2::uuid, $3::uuid, $4::text, $5::text, $6::text,
                    $7::text, $8::integer, $9::integer, $10::integer, 'art_files/' || g.id, $11::text
               FROM (SELECT gen_random_uuid() AS id) g
             RETURNING id, account_id
           ), f AS (
             INSERT INTO art_files (art_asset_id, account_id, image, thumbnail)
             SELECT a.id, a.account_id, $12::bytea, $13::bytea FROM a
           )
           SELECT id FROM a`,
          [
            accountId,
            input.storyId,
            input.characterId,
            input.kind,
            input.title,
            input.altText,
            picture.mimeType,
            picture.byteSize,
            picture.width,
            picture.height,
            picture.sha256,
            picture.image,
            picture.thumbnail,
          ],
        ),
      );
      return (await get(accountId, rows[0]!.id))!;
    },

    async update(accountId, id, patch) {
      // Moving a picture to another story lets go of its character, unless
      // the patch names one; the database checks whichever it ends up with.
      const { rows } = await translated(() =>
        db.query<{ id: string }>(
          `UPDATE art_assets
              SET title        = COALESCE($3, title),
                  alt_text     = COALESCE($4, alt_text),
                  kind         = COALESCE($5, kind),
                  story_id     = CASE WHEN $6::boolean THEN $7::uuid ELSE story_id END,
                  character_id = CASE WHEN $8::boolean THEN $9::uuid
                                      WHEN $6::boolean AND $7::uuid IS DISTINCT FROM story_id THEN NULL
                                      ELSE character_id END
            WHERE id = $1 AND account_id = $2
            RETURNING id`,
          [
            id,
            accountId,
            patch.title ?? null,
            patch.altText ?? null,
            patch.kind ?? null,
            patch.storyId !== undefined,
            patch.storyId ?? null,
            patch.characterId !== undefined,
            patch.characterId ?? null,
          ],
        ),
      );
      return rows[0] ? get(accountId, rows[0].id) : null;
    },

    async remove(accountId, id) {
      const result = await db.query('DELETE FROM art_assets WHERE id = $1 AND account_id = $2', [
        id,
        accountId,
      ]);
      return (result.rowCount ?? 0) > 0;
    },

    async file(accountId, id, thumbnail) {
      const { rows } = await db.query<{ bytes: Buffer; mime_type: string; sha256: string }>(
        `SELECT CASE WHEN $3::boolean THEN f.thumbnail ELSE f.image END AS bytes, a.mime_type, a.sha256
           FROM art_files f
           JOIN art_assets a ON a.id = f.art_asset_id AND a.account_id = f.account_id
          WHERE f.art_asset_id = $1 AND f.account_id = $2`,
        [id, accountId, thumbnail],
      );
      const row = rows[0];
      return row ? { bytes: row.bytes, mimeType: row.mime_type, sha256: row.sha256 } : null;
    },

    async reorderPages(accountId, storyId, order) {
      // `valid` is true only when the list names every page of the story
      // exactly once; otherwise no row changes. The deferred unique key on
      // (story_id, page_position) lets the renumbering pass through duplicates.
      const result = await db.query(
        `WITH wanted AS (
           SELECT id, ordinality::integer AS position
             FROM unnest($3::uuid[]) WITH ORDINALITY AS o(id, ordinality)
         ),
         pages AS (
           SELECT id FROM art_assets WHERE story_id = $1 AND account_id = $2 AND kind = 'page'
         ),
         valid AS (
           SELECT (SELECT count(*) FROM pages) = (SELECT count(*) FROM wanted)
              AND (SELECT count(DISTINCT id) FROM wanted) = (SELECT count(*) FROM wanted)
              AND NOT EXISTS (SELECT 1 FROM wanted w WHERE w.id NOT IN (SELECT id FROM pages)) AS ok
         )
         UPDATE art_assets a
            SET page_position = w.position
           FROM wanted w, valid v
          WHERE a.id = w.id AND a.story_id = $1 AND a.account_id = $2 AND a.kind = 'page' AND v.ok`,
        [storyId, accountId, order],
      );
      return result.rowCount ?? 0;
    },

    async storyExists(accountId, storyId) {
      const { rows } = await db.query('SELECT 1 FROM stories WHERE id = $1 AND account_id = $2', [
        storyId,
        accountId,
      ]);
      return rows.length > 0;
    },
  };
}

/** Turns Postgres refusing a story or a character into the feature's own errors. */
async function translated<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isPgError(error)) {
      if (error.code === FOREIGN_KEY_VIOLATION && error.constraint === 'art_assets_story_fkey') {
        throw new ArtError('story_not_found', 'That story is not on your shelf.', [
          { path: 'storyId', message: 'That story is not on your shelf.' },
        ]);
      }
      if (error.code === FOREIGN_KEY_VIOLATION && error.constraint === 'art_assets_character_fkey') {
        throw new ArtError('character_not_found', 'That character is not in this picture’s story.', [
          { path: 'characterId', message: 'That character is not in this picture’s story.' },
        ]);
      }
      if (error.code === CHECK_VIOLATION && error.constraint === 'art_assets_character_needs_story') {
        throw new ArtError('invalid', 'A picture of a character belongs to that character’s story.', [
          { path: 'characterId', message: 'A picture of a character belongs to that character’s story.' },
        ]);
      }
    }
    throw error;
  }
}

function isPgError(error: unknown): error is Error & { code?: string; constraint?: string } {
  return error instanceof Error && 'code' in error;
}

export function toSummary(row: SummaryRow): ArtSummary {
  return {
    id: row.id,
    storyId: row.story_id,
    storyTitle: row.story_title,
    characterId: row.character_id,
    characterName: row.character_name,
    kind: row.kind,
    title: row.title,
    altText: row.alt_text,
    mimeType: row.mime_type,
    width: row.width,
    height: row.height,
    byteSize: row.byte_size,
    pagePosition: row.page_position,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function toArt(row: ArtRow): Art {
  return { ...toSummary(row), worldEntries: row.world_entries };
}
