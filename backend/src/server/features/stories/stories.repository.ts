import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { StoryError } from './stories.errors';
import type { CastFate, CreateStoryInput, StoryKind, StoryStatus, UpdateStoryInput } from './stories.schemas';

/**
 * The SQL for stories, and nothing else. Every query is static text with
 * numbered parameters; a partial update uses COALESCE so the statement never
 * changes shape. Every query names the account, so one account's rows are
 * invisible to another whatever the service passes. Since V4 every read
 * also counts the story's chapters and words (two scalar subqueries), so the
 * shelf can show them without a second request.
 */

/** What the rest of the app sees: camelCase, dates as ISO strings, no account id. */
export interface Story {
  id: string;
  worldId: string | null;
  title: string;
  kind: StoryKind;
  status: StoryStatus;
  synopsis: string;
  /** The length the writer is aiming for, in words; null when they have not said. */
  targetWords: number | null;
  /** Counted from the manuscript (V4). */
  chapterCount: number;
  wordCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface StoryRow {
  id: string;
  world_id: string | null;
  title: string;
  kind: StoryKind;
  status: StoryStatus;
  synopsis: string;
  target_words: number | null;
  chapter_count: number;
  word_count: number;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface StoriesRepository {
  list(accountId: string, archived: boolean): Promise<Story[]>;
  get(accountId: string, id: string): Promise<Story | null>;
  create(accountId: string, input: CreateStoryInput): Promise<Story>;
  /** Returns null when no such story belongs to the account. */
  update(accountId: string, id: string, patch: UpdateStoryInput): Promise<Story | null>;
  /** True when a row was deleted. */
  /**
   * True when a row was deleted. The cast is kept as sketches (V13's key
   * clears their story) unless `cast` is 'delete', when they go first, in
   * the same statement.
   */
  remove(accountId: string, id: string, cast: CastFate): Promise<boolean>;
}

/** Postgres error code for a foreign-key violation (the world is not this account's). */
const FOREIGN_KEY_VIOLATION = '23503';

// The counts are written out in each query rather than shared through a
// template, so that every query stays one literal (sql-hygiene.test.ts).

export function createStoriesRepository(given?: Queryable): StoriesRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async list(accountId, archived) {
      const { rows } = await db.query<StoryRow>(
        `SELECT s.id, s.world_id, s.title, s.kind, s.status, s.synopsis, s.target_words,
                (SELECT count(*)::int FROM chapters c WHERE c.story_id = s.id) AS chapter_count,
                (SELECT COALESCE(sum(word_count), 0)::int FROM scenes sc WHERE sc.story_id = s.id) AS word_count,
                s.archived_at, s.created_at, s.updated_at
           FROM stories s
          WHERE s.account_id = $1 AND (s.archived_at IS NOT NULL) = $2::boolean
          ORDER BY s.updated_at DESC, s.id`,
        [accountId, archived],
      );
      return rows.map(toStory);
    },

    async get(accountId, id) {
      const { rows } = await db.query<StoryRow>(
        `SELECT s.id, s.world_id, s.title, s.kind, s.status, s.synopsis, s.target_words,
                (SELECT count(*)::int FROM chapters c WHERE c.story_id = s.id) AS chapter_count,
                (SELECT COALESCE(sum(word_count), 0)::int FROM scenes sc WHERE sc.story_id = s.id) AS word_count,
                s.archived_at, s.created_at, s.updated_at
           FROM stories s
          WHERE s.id = $1 AND s.account_id = $2`,
        [id, accountId],
      );
      return rows[0] ? toStory(rows[0]) : null;
    },

    async create(accountId, input) {
      // A new story has no chapters yet, so the counts are simply zero.
      const { rows } = await worldChecked(() =>
        db.query<StoryRow>(
          `INSERT INTO stories (account_id, title, kind, status, synopsis, world_id, target_words)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, world_id, title, kind, status, synopsis, target_words,
                     0 AS chapter_count, 0 AS word_count, archived_at, created_at, updated_at`,
          [
            accountId,
            input.title,
            input.kind,
            input.status,
            input.synopsis,
            input.worldId,
            input.targetWords,
          ],
        ),
      );
      return toStory(rows[0]!);
    },

    async update(accountId, id, patch) {
      const { rows } = await worldChecked(() =>
        db.query<StoryRow>(
          `UPDATE stories s
              SET title        = COALESCE($3, title),
                  kind         = COALESCE($4, kind),
                  status       = COALESCE($5, status),
                  synopsis     = COALESCE($6, synopsis),
                  world_id     = CASE WHEN $7::boolean THEN $8::uuid ELSE world_id END,
                  archived_at  = CASE
                                   WHEN NOT $9::boolean THEN archived_at
                                   WHEN $10::boolean THEN COALESCE(archived_at, now())
                                   ELSE NULL
                                 END,
                  target_words = CASE WHEN $11::boolean THEN $12::integer ELSE target_words END
            WHERE s.id = $1 AND s.account_id = $2
            RETURNING s.id, s.world_id, s.title, s.kind, s.status, s.synopsis, s.target_words,
                      (SELECT count(*)::int FROM chapters c WHERE c.story_id = s.id) AS chapter_count,
                      (SELECT COALESCE(sum(word_count), 0)::int FROM scenes sc WHERE sc.story_id = s.id) AS word_count,
                      s.archived_at, s.created_at, s.updated_at`,
          [
            id,
            accountId,
            patch.title ?? null,
            patch.kind ?? null,
            patch.status ?? null,
            patch.synopsis ?? null,
            patch.worldId !== undefined,
            patch.worldId ?? null,
            patch.archived !== undefined,
            patch.archived ?? false,
            patch.targetWords !== undefined,
            patch.targetWords ?? null,
          ],
        ),
      );
      return rows[0] ? toStory(rows[0]) : null;
    },

    async remove(accountId, id, cast) {
      // One statement. When the writer chose to delete the cast too, the
      // characters go first (their ties, points of view and pictures let go
      // of them), then the story; otherwise the story's key (V13) clears
      // their story and they stay, as sketches. The row count is the story's.
      const result = await db.query(
        `WITH cast_gone AS (
           DELETE FROM characters WHERE story_id = $1 AND account_id = $2 AND $3::boolean
         )
         DELETE FROM stories WHERE id = $1 AND account_id = $2`,
        [id, accountId, cast === 'delete'],
      );
      return (result.rowCount ?? 0) > 0;
    },
  };
}

/** Turns Postgres refusing the world link into the feature's own error. */
async function worldChecked<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isPgError(error) && error.code === FOREIGN_KEY_VIOLATION) {
      throw new StoryError('world_not_found', 'That world does not exist.', [
        { path: 'worldId', message: 'That world does not exist.' },
      ]);
    }
    throw error;
  }
}

function isPgError(error: unknown): error is Error & { code?: string } {
  return error instanceof Error && 'code' in error;
}

export function toStory(row: StoryRow): Story {
  return {
    id: row.id,
    worldId: row.world_id,
    title: row.title,
    kind: row.kind,
    status: row.status,
    synopsis: row.synopsis,
    targetWords: row.target_words,
    chapterCount: row.chapter_count,
    wordCount: row.word_count,
    archivedAt: row.archived_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
