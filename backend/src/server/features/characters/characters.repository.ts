import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { CharacterError } from './characters.errors';
import type { CharacterRole, CreateCharacterInput, UpdateCharacterInput } from './characters.schemas';

/**
 * The SQL for characters, and nothing else. Every query is static text with
 * numbered parameters; a partial update uses COALESCE so the statement never
 * changes shape. Every query names the account, so one account's rows are
 * invisible to another whatever the service passes. A character's story is
 * checked by Postgres itself: the foreign key on (story_id, account_id).
 */

/** What the rest of the app sees: camelCase, dates as ISO strings, no account id. */
export interface Character {
  id: string;
  storyId: string;
  name: string;
  role: CharacterRole;
  traits: string;
  backstory: string;
  arc: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface CharacterRow {
  id: string;
  story_id: string;
  name: string;
  role: CharacterRole;
  traits: string;
  backstory: string;
  arc: string;
  notes: string;
  created_at: Date;
  updated_at: Date;
}

export interface CharactersRepository {
  /** The cast of one story, by name. Empty for a story with no characters, and for no story at all. */
  list(accountId: string, storyId: string): Promise<Character[]>;
  /** True when the story belongs to the account; the service asks when a list came back empty. */
  storyExists(accountId: string, storyId: string): Promise<boolean>;
  get(accountId: string, id: string): Promise<Character | null>;
  /** Throws CharacterError 'not_found' when the story is not this account's. */
  create(accountId: string, storyId: string, input: CreateCharacterInput): Promise<Character>;
  /** Returns null when no such character belongs to the account. */
  update(accountId: string, id: string, patch: UpdateCharacterInput): Promise<Character | null>;
  /** True when a row was deleted. */
  remove(accountId: string, id: string): Promise<boolean>;
}

/** Postgres error code for a foreign-key violation (the story is not this account's). */
const FOREIGN_KEY_VIOLATION = '23503';

export function createCharactersRepository(given?: Queryable): CharactersRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async list(accountId, storyId) {
      const { rows } = await db.query<CharacterRow>(
        `SELECT id, story_id, name, role, traits, backstory, arc, notes, created_at, updated_at
           FROM characters
          WHERE story_id = $1 AND account_id = $2
          ORDER BY name, id`,
        [storyId, accountId],
      );
      return rows.map(toCharacter);
    },

    async storyExists(accountId, storyId) {
      const { rows } = await db.query('SELECT 1 FROM stories WHERE id = $1 AND account_id = $2', [
        storyId,
        accountId,
      ]);
      return rows.length > 0;
    },

    async get(accountId, id) {
      const { rows } = await db.query<CharacterRow>(
        `SELECT id, story_id, name, role, traits, backstory, arc, notes, created_at, updated_at
           FROM characters
          WHERE id = $1 AND account_id = $2`,
        [id, accountId],
      );
      return rows[0] ? toCharacter(rows[0]) : null;
    },

    async create(accountId, storyId, input) {
      const { rows } = await storyChecked(() =>
        db.query<CharacterRow>(
          `INSERT INTO characters (account_id, story_id, name, role, traits, backstory, arc, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id, story_id, name, role, traits, backstory, arc, notes, created_at, updated_at`,
          [accountId, storyId, input.name, input.role, input.traits, input.backstory, input.arc, input.notes],
        ),
      );
      return toCharacter(rows[0]!);
    },

    async update(accountId, id, patch) {
      const { rows } = await db.query<CharacterRow>(
        `UPDATE characters
            SET name      = COALESCE($3, name),
                role      = COALESCE($4, role),
                traits    = COALESCE($5, traits),
                backstory = COALESCE($6, backstory),
                arc       = COALESCE($7, arc),
                notes     = COALESCE($8, notes)
          WHERE id = $1 AND account_id = $2
          RETURNING id, story_id, name, role, traits, backstory, arc, notes, created_at, updated_at`,
        [
          id,
          accountId,
          patch.name ?? null,
          patch.role ?? null,
          patch.traits ?? null,
          patch.backstory ?? null,
          patch.arc ?? null,
          patch.notes ?? null,
        ],
      );
      return rows[0] ? toCharacter(rows[0]) : null;
    },

    async remove(accountId, id) {
      const result = await db.query('DELETE FROM characters WHERE id = $1 AND account_id = $2', [
        id,
        accountId,
      ]);
      return (result.rowCount ?? 0) > 0;
    },
  };
}

/** Turns Postgres refusing the story link into the feature's own "no such story". */
async function storyChecked<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isPgError(error) && error.code === FOREIGN_KEY_VIOLATION) {
      throw new CharacterError('not_found', 'No such story.');
    }
    throw error;
  }
}

function isPgError(error: unknown): error is Error & { code?: string } {
  return error instanceof Error && 'code' in error;
}

export function toCharacter(row: CharacterRow): Character {
  return {
    id: row.id,
    storyId: row.story_id,
    name: row.name,
    role: row.role,
    traits: row.traits,
    backstory: row.backstory,
    arc: row.arc,
    notes: row.notes,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
