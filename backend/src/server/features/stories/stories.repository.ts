import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { StoryError } from './stories.errors';
import type { CreateStoryInput, StoryKind, StoryStatus, UpdateStoryInput } from './stories.schemas';

/**
 * The SQL for stories, and nothing else. Every query is static text with
 * numbered parameters; a partial update uses COALESCE so the statement never
 * changes shape. Every query names the account, so one account's rows are
 * invisible to another whatever the service passes.
 */

/** What the rest of the app sees: camelCase, dates as ISO strings, no account id. */
export interface Story {
  id: string;
  worldId: string | null;
  title: string;
  kind: StoryKind;
  status: StoryStatus;
  synopsis: string;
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
  remove(accountId: string, id: string): Promise<boolean>;
}

/** Postgres error code for a foreign-key violation (the world is not this account's). */
const FOREIGN_KEY_VIOLATION = '23503';

export function createStoriesRepository(given?: Queryable): StoriesRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async list(accountId, archived) {
      const { rows } = await db.query<StoryRow>(
        `SELECT id, world_id, title, kind, status, synopsis, archived_at, created_at, updated_at
           FROM stories
          WHERE account_id = $1 AND (archived_at IS NOT NULL) = $2::boolean
          ORDER BY updated_at DESC, id`,
        [accountId, archived],
      );
      return rows.map(toStory);
    },

    async get(accountId, id) {
      const { rows } = await db.query<StoryRow>(
        `SELECT id, world_id, title, kind, status, synopsis, archived_at, created_at, updated_at
           FROM stories
          WHERE id = $1 AND account_id = $2`,
        [id, accountId],
      );
      return rows[0] ? toStory(rows[0]) : null;
    },

    async create(accountId, input) {
      const { rows } = await worldChecked(() =>
        db.query<StoryRow>(
          `INSERT INTO stories (account_id, title, kind, status, synopsis, world_id)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, world_id, title, kind, status, synopsis, archived_at, created_at, updated_at`,
          [accountId, input.title, input.kind, input.status, input.synopsis, input.worldId],
        ),
      );
      return toStory(rows[0]!);
    },

    async update(accountId, id, patch) {
      const { rows } = await worldChecked(() =>
        db.query<StoryRow>(
          `UPDATE stories
              SET title       = COALESCE($3, title),
                  kind        = COALESCE($4, kind),
                  status      = COALESCE($5, status),
                  synopsis    = COALESCE($6, synopsis),
                  world_id    = CASE WHEN $7::boolean THEN $8::uuid ELSE world_id END,
                  archived_at = CASE
                                  WHEN NOT $9::boolean THEN archived_at
                                  WHEN $10::boolean THEN COALESCE(archived_at, now())
                                  ELSE NULL
                                END
            WHERE id = $1 AND account_id = $2
            RETURNING id, world_id, title, kind, status, synopsis, archived_at, created_at, updated_at`,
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
          ],
        ),
      );
      return rows[0] ? toStory(rows[0]) : null;
    },

    async remove(accountId, id) {
      const result = await db.query('DELETE FROM stories WHERE id = $1 AND account_id = $2', [id, accountId]);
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
    archivedAt: row.archived_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
