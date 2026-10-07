import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { SceneError } from './scenes.errors';
import type { CreateSceneInput, SceneStatus, UpdateSceneInput } from './scenes.schemas';

/**
 * The SQL for scenes, and nothing else. Every query is static text with
 * numbered parameters; a partial update uses COALESCE so the statement never
 * changes shape. Every query names the account, so one account's rows are
 * invisible to another whatever the service passes.
 *
 * Postgres holds the rules (V4): a scene's chapter is in its story, its
 * point-of-view character is in its story, positions are unique per chapter,
 * and word_count is kept from the body. This file only translates the
 * refusals. A new scene goes to the end of its chapter; a move goes to the
 * end of the new chapter; the order inside a chapter is set in one statement.
 */

/** A scene as the manuscript tree and the outline see it: everything but the prose. */
export interface SceneSummary {
  id: string;
  storyId: string;
  chapterId: string;
  position: number;
  title: string;
  summary: string;
  goal: string;
  location: string;
  povCharacterId: string | null;
  /** 1 (calm) to 5 (crisis), or null until the writer says. */
  tension: number | null;
  /** Where the scene has got to (V11), or null until the writer says. */
  status: SceneStatus | null;
  /** Kept by Postgres from the body. */
  wordCount: number;
  createdAt: string;
  updatedAt: string;
}

/** The whole scene, prose included: what the writing page opens. */
export interface Scene extends SceneSummary {
  body: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

export interface SceneSummaryRow {
  id: string;
  story_id: string;
  chapter_id: string;
  position: number;
  title: string;
  summary: string;
  goal: string;
  location: string;
  pov_character_id: string | null;
  tension: number | null;
  status: SceneStatus | null;
  word_count: number;
  created_at: Date;
  updated_at: Date;
}

interface SceneRow extends SceneSummaryRow {
  body: string;
}

export interface ScenesRepository {
  /** The scenes of one chapter in order, without their prose. Empty for a chapter that is not this account's. */
  list(accountId: string, chapterId: string): Promise<SceneSummary[]>;
  /** True when the chapter belongs to the account; the service asks when a list came back empty. */
  chapterExists(accountId: string, chapterId: string): Promise<boolean>;
  get(accountId: string, id: string): Promise<Scene | null>;
  /** Appends to the chapter. Returns null when the chapter is not this account's; throws `character_not_found`. */
  create(accountId: string, chapterId: string, input: CreateSceneInput): Promise<Scene | null>;
  /** Returns null when no such scene belongs to the account; throws `chapter_not_found` or `character_not_found`. */
  update(accountId: string, id: string, patch: UpdateSceneInput): Promise<Scene | null>;
  /** True when a row was deleted. */
  remove(accountId: string, id: string): Promise<boolean>;
  /**
   * Renumbers the chapter's scenes 1..n in the order given, in one statement
   * that does nothing unless the list names every scene of the chapter
   * exactly once. Returns how many rows were renumbered.
   */
  reorder(accountId: string, chapterId: string, order: string[]): Promise<number>;
}

const FOREIGN_KEY_VIOLATION = '23503';

export function createScenesRepository(given?: Queryable): ScenesRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async list(accountId, chapterId) {
      const { rows } = await db.query<SceneSummaryRow>(
        `SELECT id, story_id, chapter_id, position, title, summary, goal, location, pov_character_id, tension,
                status, word_count, created_at, updated_at
           FROM scenes
          WHERE chapter_id = $1 AND account_id = $2
          ORDER BY position, id`,
        [chapterId, accountId],
      );
      return rows.map(toSceneSummary);
    },

    async chapterExists(accountId, chapterId) {
      const { rows } = await db.query('SELECT 1 FROM chapters WHERE id = $1 AND account_id = $2', [
        chapterId,
        accountId,
      ]);
      return rows.length > 0;
    },

    async get(accountId, id) {
      const { rows } = await db.query<SceneRow>(
        `SELECT id, story_id, chapter_id, position, title, summary, goal, location, pov_character_id, tension,
                status, word_count, body, created_at, updated_at
           FROM scenes
          WHERE id = $1 AND account_id = $2`,
        [id, accountId],
      );
      return rows[0] ? toScene(rows[0]) : null;
    },

    async create(accountId, chapterId, input) {
      // The chapter row supplies the story and the next position; no row
      // means no such chapter for this account.
      const { rows } = await translated(() =>
        db.query<SceneRow>(
          `INSERT INTO scenes (account_id, story_id, chapter_id, position, title, summary, goal, location,
                               pov_character_id, tension, status, body)
           SELECT $1, c.story_id, c.id,
                  COALESCE((SELECT max(position) FROM scenes WHERE chapter_id = c.id), 0) + 1,
                  $3::text, $4::text, $5::text, $6::text, $7::uuid, $8::smallint, $10::text, $9::text
             FROM chapters c
            WHERE c.id = $2 AND c.account_id = $1
           RETURNING id, story_id, chapter_id, position, title, summary, goal, location, pov_character_id, tension,
                     status, word_count, body, created_at, updated_at`,
          [
            accountId,
            chapterId,
            input.title,
            input.summary,
            input.goal,
            input.location,
            input.povCharacterId,
            input.tension,
            input.body,
            input.status,
          ],
        ),
      );
      return rows[0] ? toScene(rows[0]) : null;
    },

    async update(accountId, id, patch) {
      // `target` is the chapter a move names (empty when there is no move, or
      // no such chapter for this account). A move goes to the end of that
      // chapter; naming a chapter that is not there, or not in this story,
      // sets chapter_id to it anyway so that the foreign key refuses it.
      const { rows } = await translated(() =>
        db.query<SceneRow>(
          `WITH target AS (
             SELECT c.id, COALESCE((SELECT max(position) FROM scenes WHERE chapter_id = c.id), 0) + 1 AS position
               FROM chapters c
              WHERE c.id = $12::uuid AND c.account_id = $2
           )
           UPDATE scenes s
              SET title            = COALESCE($3, s.title),
                  summary          = COALESCE($4, s.summary),
                  goal             = COALESCE($5, s.goal),
                  location         = COALESCE($6, s.location),
                  pov_character_id = CASE WHEN $7::boolean THEN $8::uuid ELSE s.pov_character_id END,
                  tension          = CASE WHEN $9::boolean THEN $10::smallint ELSE s.tension END,
                  status           = CASE WHEN $13::boolean THEN $14::text ELSE s.status END,
                  body             = COALESCE($11, s.body),
                  chapter_id       = CASE WHEN $12::uuid IS NULL THEN s.chapter_id ELSE COALESCE(t.id, $12::uuid) END,
                  position         = CASE WHEN t.id IS NOT NULL AND t.id <> s.chapter_id THEN t.position ELSE s.position END
             FROM (SELECT 1) AS one LEFT JOIN target t ON true
            WHERE s.id = $1 AND s.account_id = $2
            RETURNING s.id, s.story_id, s.chapter_id, s.position, s.title, s.summary, s.goal, s.location,
                      s.pov_character_id, s.tension, s.status, s.word_count, s.body, s.created_at, s.updated_at`,
          [
            id,
            accountId,
            patch.title ?? null,
            patch.summary ?? null,
            patch.goal ?? null,
            patch.location ?? null,
            patch.povCharacterId !== undefined,
            patch.povCharacterId ?? null,
            patch.tension !== undefined,
            patch.tension ?? null,
            patch.body ?? null,
            patch.chapterId ?? null,
            patch.status !== undefined,
            patch.status ?? null,
          ],
        ),
      );
      return rows[0] ? toScene(rows[0]) : null;
    },

    async remove(accountId, id) {
      const result = await db.query('DELETE FROM scenes WHERE id = $1 AND account_id = $2', [id, accountId]);
      return (result.rowCount ?? 0) > 0;
    },

    async reorder(accountId, chapterId, order) {
      // `valid` is true only when the list names every scene of the chapter
      // exactly once; otherwise no row changes. The deferred unique key on
      // (chapter_id, position) lets the renumbering pass through duplicates.
      const result = await db.query(
        `WITH wanted AS (
           SELECT id, ordinality::integer AS position
             FROM unnest($3::uuid[]) WITH ORDINALITY AS o(id, ordinality)
         ),
         valid AS (
           SELECT (SELECT count(*) FROM scenes WHERE chapter_id = $1 AND account_id = $2)
                  = (SELECT count(*) FROM wanted)
              AND (SELECT count(DISTINCT id) FROM wanted) = (SELECT count(*) FROM wanted)
              AND NOT EXISTS (
                    SELECT 1 FROM wanted w
                     WHERE NOT EXISTS (SELECT 1 FROM scenes s WHERE s.id = w.id AND s.chapter_id = $1 AND s.account_id = $2)
                  ) AS ok
         )
         UPDATE scenes s
            SET position = w.position
           FROM wanted w, valid v
          WHERE s.id = w.id AND s.chapter_id = $1 AND s.account_id = $2 AND v.ok`,
        [chapterId, accountId, order],
      );
      return result.rowCount ?? 0;
    },
  };
}

/** Turns Postgres refusing a link into the feature's own errors. */
async function translated<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isPgError(error) && error.code === FOREIGN_KEY_VIOLATION) {
      if (error.constraint === 'scenes_chapter_fkey') {
        throw new SceneError('chapter_not_found', 'That chapter is not in this story.', [
          { path: 'chapterId', message: 'That chapter is not in this story.' },
        ]);
      }
      if (error.constraint === 'scenes_pov_fkey') {
        throw new SceneError('character_not_found', 'That character is not in this story.', [
          { path: 'povCharacterId', message: 'That character is not in this story.' },
        ]);
      }
    }
    throw error;
  }
}

function isPgError(error: unknown): error is Error & { code?: string; constraint?: string } {
  return error instanceof Error && 'code' in error;
}

export function toSceneSummary(row: SceneSummaryRow): SceneSummary {
  return {
    id: row.id,
    storyId: row.story_id,
    chapterId: row.chapter_id,
    position: row.position,
    title: row.title,
    summary: row.summary,
    goal: row.goal,
    location: row.location,
    povCharacterId: row.pov_character_id,
    tension: row.tension,
    status: row.status,
    wordCount: row.word_count,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function toScene(row: SceneRow): Scene {
  return { ...toSceneSummary(row), body: row.body };
}
