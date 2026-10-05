import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import type { StoryStatus } from '../stories/stories.schemas';
import type { CreateWorldInput, UpdateWorldInput } from './worlds.schemas';

/**
 * The SQL for worlds, and nothing else. Every query is static text with
 * numbered parameters; a partial update uses COALESCE so the statement never
 * changes shape. Every query names the account, so one account's rows are
 * invisible to another whatever the service passes. Every read also counts
 * the world's entries and the stories set in it (two scalar subqueries), so
 * the list can show them without a second request.
 *
 * A world belongs to the writer, not to a story (V1): one world can hold a
 * series. Deleting a world removes its entries (V1 cascade) and leaves its
 * stories on the shelf with no world set.
 */

/** What the rest of the app sees: camelCase, dates as ISO strings, no account id. */
export interface World {
  id: string;
  name: string;
  description: string;
  /** The laws of the place: magic, technology, physics, politics. */
  rules: string;
  entryCount: number;
  storyCount: number;
  createdAt: string;
  updatedAt: string;
}

/** A story set in a world, as the world's page lists it. */
export interface StoryInWorld {
  id: string;
  title: string;
  status: StoryStatus;
  archived: boolean;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface WorldRow {
  id: string;
  name: string;
  description: string;
  rules: string;
  entry_count: number;
  story_count: number;
  created_at: Date;
  updated_at: Date;
}

interface StoryInWorldRow {
  id: string;
  title: string;
  status: StoryStatus;
  archived: boolean;
}

export interface WorldsRepository {
  /** Every world of the account, newest edit first. */
  list(accountId: string): Promise<World[]>;
  get(accountId: string, id: string): Promise<World | null>;
  /** The stories set in the world: those on the shelf first, then those put away; newest edit first. */
  stories(accountId: string, worldId: string): Promise<StoryInWorld[]>;
  create(accountId: string, input: CreateWorldInput): Promise<World>;
  /** Returns null when no such world belongs to the account. */
  update(accountId: string, id: string, patch: UpdateWorldInput): Promise<World | null>;
  /** True when a row was deleted. */
  remove(accountId: string, id: string): Promise<boolean>;
}

// The counts are written out in each query rather than shared through a
// template, so that every query stays one literal (sql-hygiene.test.ts).

export function createWorldsRepository(given?: Queryable): WorldsRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async list(accountId) {
      const { rows } = await db.query<WorldRow>(
        `SELECT w.id, w.name, w.description, w.rules,
                (SELECT count(*)::int FROM world_entries e WHERE e.world_id = w.id) AS entry_count,
                (SELECT count(*)::int FROM stories s WHERE s.world_id = w.id) AS story_count,
                w.created_at, w.updated_at
           FROM worlds w
          WHERE w.account_id = $1
          ORDER BY w.updated_at DESC, w.id`,
        [accountId],
      );
      return rows.map(toWorld);
    },

    async get(accountId, id) {
      const { rows } = await db.query<WorldRow>(
        `SELECT w.id, w.name, w.description, w.rules,
                (SELECT count(*)::int FROM world_entries e WHERE e.world_id = w.id) AS entry_count,
                (SELECT count(*)::int FROM stories s WHERE s.world_id = w.id) AS story_count,
                w.created_at, w.updated_at
           FROM worlds w
          WHERE w.id = $1 AND w.account_id = $2`,
        [id, accountId],
      );
      return rows[0] ? toWorld(rows[0]) : null;
    },

    async stories(accountId, worldId) {
      const { rows } = await db.query<StoryInWorldRow>(
        `SELECT id, title, status, archived_at IS NOT NULL AS archived
           FROM stories
          WHERE world_id = $1 AND account_id = $2
          ORDER BY archived_at IS NOT NULL, updated_at DESC, id`,
        [worldId, accountId],
      );
      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        status: row.status,
        archived: row.archived,
      }));
    },

    async create(accountId, input) {
      // A new world holds nothing yet, so the counts are simply zero.
      const { rows } = await db.query<WorldRow>(
        `INSERT INTO worlds (account_id, name, description, rules)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, description, rules, 0 AS entry_count, 0 AS story_count, created_at, updated_at`,
        [accountId, input.name, input.description, input.rules],
      );
      return toWorld(rows[0]!);
    },

    async update(accountId, id, patch) {
      const { rows } = await db.query<WorldRow>(
        `UPDATE worlds w
            SET name        = COALESCE($3, name),
                description = COALESCE($4, description),
                rules       = COALESCE($5, rules)
          WHERE w.id = $1 AND w.account_id = $2
          RETURNING w.id, w.name, w.description, w.rules,
                    (SELECT count(*)::int FROM world_entries e WHERE e.world_id = w.id) AS entry_count,
                    (SELECT count(*)::int FROM stories s WHERE s.world_id = w.id) AS story_count,
                    w.created_at, w.updated_at`,
        [id, accountId, patch.name ?? null, patch.description ?? null, patch.rules ?? null],
      );
      return rows[0] ? toWorld(rows[0]) : null;
    },

    async remove(accountId, id) {
      const result = await db.query('DELETE FROM worlds WHERE id = $1 AND account_id = $2', [id, accountId]);
      return (result.rowCount ?? 0) > 0;
    },
  };
}

export function toWorld(row: WorldRow): World {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    rules: row.rules,
    entryCount: row.entry_count,
    storyCount: row.story_count,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
