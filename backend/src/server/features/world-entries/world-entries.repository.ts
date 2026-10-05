import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { EntryError } from './world-entries.errors';
import type { CreateEntryInput, EntryKind, UpdateEntryInput } from './world-entries.schemas';

/**
 * The SQL for the entries inside a world, and nothing else. Every query is
 * static text with numbered parameters; a partial update uses COALESCE so the
 * statement never changes shape. Every query names the account, so one
 * account's rows are invisible to another whatever the service passes.
 *
 * Postgres holds the rules (V6): a parent is in the same world, nothing sits
 * inside itself however far down, and deleting an entry lifts what was
 * inside it to the top. This file only translates the refusals.
 */

/** An entry as the world's tree sees it: everything but the write-up. */
export interface EntrySummary {
  id: string;
  worldId: string;
  /** The entry it sits inside; null at the top of the world. */
  parentId: string | null;
  /** The picture it shows, from Art Grab; null for none. */
  artAssetId: string | null;
  kind: EntryKind;
  name: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
}

/** The whole entry, write-up included: what its own page opens. */
export interface Entry extends EntrySummary {
  body: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface EntrySummaryRow {
  id: string;
  world_id: string;
  parent_id: string | null;
  art_asset_id: string | null;
  kind: EntryKind;
  name: string;
  summary: string;
  created_at: Date;
  updated_at: Date;
}

interface EntryRow extends EntrySummaryRow {
  body: string;
}

export interface EntriesRepository {
  /** Everything in one world, by name, without the write-ups. Empty for a world that is not this account's. */
  list(accountId: string, worldId: string): Promise<EntrySummary[]>;
  /** True when the world belongs to the account; the service asks when a list came back empty. */
  worldExists(accountId: string, worldId: string): Promise<boolean>;
  get(accountId: string, id: string): Promise<Entry | null>;
  /** Returns null when the world is not this account's; throws `parent_not_found`. */
  create(accountId: string, worldId: string, input: CreateEntryInput): Promise<Entry | null>;
  /** Returns null when no such entry belongs to the account; throws `parent_not_found` or `loop`. */
  update(accountId: string, id: string, patch: UpdateEntryInput): Promise<Entry | null>;
  /** True when a row was deleted. */
  remove(accountId: string, id: string): Promise<boolean>;
}

const FOREIGN_KEY_VIOLATION = '23503';
const CHECK_VIOLATION = '23514';

export function createEntriesRepository(given?: Queryable): EntriesRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async list(accountId, worldId) {
      const { rows } = await db.query<EntrySummaryRow>(
        `SELECT id, world_id, parent_id, art_asset_id, kind, name, summary, created_at, updated_at
           FROM world_entries
          WHERE world_id = $1 AND account_id = $2
          ORDER BY name, id`,
        [worldId, accountId],
      );
      return rows.map(toEntrySummary);
    },

    async worldExists(accountId, worldId) {
      const { rows } = await db.query('SELECT 1 FROM worlds WHERE id = $1 AND account_id = $2', [
        worldId,
        accountId,
      ]);
      return rows.length > 0;
    },

    async get(accountId, id) {
      const { rows } = await db.query<EntryRow>(
        `SELECT id, world_id, parent_id, art_asset_id, kind, name, summary, body, created_at, updated_at
           FROM world_entries
          WHERE id = $1 AND account_id = $2`,
        [id, accountId],
      );
      return rows[0] ? toEntry(rows[0]) : null;
    },

    async create(accountId, worldId, input) {
      // The world row is the source of the insert, so no row means no such
      // world for this account; only then does the parent key get a say.
      const { rows } = await translated(() =>
        db.query<EntryRow>(
          `INSERT INTO world_entries (account_id, world_id, parent_id, kind, name, summary, body, art_asset_id)
           SELECT $1, w.id, $3::uuid, $4::text, $5::text, $6::text, $7::text, $8::uuid
             FROM worlds w
            WHERE w.id = $2 AND w.account_id = $1
           RETURNING id, world_id, parent_id, art_asset_id, kind, name, summary, body, created_at, updated_at`,
          [
            accountId,
            worldId,
            input.parentId,
            input.kind,
            input.name,
            input.summary,
            input.body,
            input.artAssetId,
          ],
        ),
      );
      return rows[0] ? toEntry(rows[0]) : null;
    },

    async update(accountId, id, patch) {
      const { rows } = await translated(() =>
        db.query<EntryRow>(
          `UPDATE world_entries
              SET kind      = COALESCE($3, kind),
                  name      = COALESCE($4, name),
                  summary   = COALESCE($5, summary),
                  body      = COALESCE($6, body),
                  parent_id = CASE WHEN $7::boolean THEN $8::uuid ELSE parent_id END,
                  art_asset_id = CASE WHEN $9::boolean THEN $10::uuid ELSE art_asset_id END
            WHERE id = $1 AND account_id = $2
            RETURNING id, world_id, parent_id, art_asset_id, kind, name, summary, body, created_at, updated_at`,
          [
            id,
            accountId,
            patch.kind ?? null,
            patch.name ?? null,
            patch.summary ?? null,
            patch.body ?? null,
            patch.parentId !== undefined,
            patch.parentId ?? null,
            patch.artAssetId !== undefined,
            patch.artAssetId ?? null,
          ],
        ),
      );
      return rows[0] ? toEntry(rows[0]) : null;
    },

    async remove(accountId, id) {
      const result = await db.query('DELETE FROM world_entries WHERE id = $1 AND account_id = $2', [
        id,
        accountId,
      ]);
      return (result.rowCount ?? 0) > 0;
    },
  };
}

/** Turns Postgres refusing a parent or a picture into the feature's own errors. */
async function translated<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isPgError(error)) {
      if (error.code === FOREIGN_KEY_VIOLATION && error.constraint === 'world_entries_parent_fkey') {
        throw new EntryError('parent_not_found', 'That entry is not in this world.', [
          { path: 'parentId', message: 'That entry is not in this world.' },
        ]);
      }
      if (error.code === FOREIGN_KEY_VIOLATION && error.constraint === 'world_entries_art_fkey') {
        throw new EntryError('art_not_found', 'That picture is not in Art Grab.', [
          { path: 'artAssetId', message: 'That picture is not in Art Grab.' },
        ]);
      }
      if (
        error.code === CHECK_VIOLATION &&
        (error.constraint === 'world_entries_no_loops' || error.constraint === 'world_entries_not_own_parent')
      ) {
        throw new EntryError('loop', 'An entry cannot sit inside itself, or inside anything it holds.', [
          { path: 'parentId', message: 'An entry cannot sit inside itself, or inside anything it holds.' },
        ]);
      }
    }
    throw error;
  }
}

function isPgError(error: unknown): error is Error & { code?: string; constraint?: string } {
  return error instanceof Error && 'code' in error;
}

export function toEntrySummary(row: EntrySummaryRow): EntrySummary {
  return {
    id: row.id,
    worldId: row.world_id,
    parentId: row.parent_id,
    artAssetId: row.art_asset_id,
    kind: row.kind,
    name: row.name,
    summary: row.summary,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function toEntry(row: EntryRow): Entry {
  return { ...toEntrySummary(row), body: row.body };
}
