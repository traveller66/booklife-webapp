import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { CharacterError } from './characters.errors';
import type { CharacterRole, CreateCharacterInput, UpdateCharacterInput } from './characters.schemas';

/**
 * The SQL for characters, and nothing else. Every query is static text with
 * numbered parameters; a partial update uses COALESCE so the statement never
 * changes shape. Every query names the account, so one account's rows are
 * invisible to another whatever the service passes. A character's story,
 * when they have one, is checked by Postgres itself: the foreign key on
 * (story_id, account_id). Since V12 the story may be none: a sketch. Every
 * read brings the story's title along (a LEFT JOIN), so no page needs a
 * second request to say where someone belongs.
 */

/** What the rest of the app sees: camelCase, dates as ISO strings, no account id. */
export interface Character {
  id: string;
  /** The story they are in, or null for a sketch. */
  storyId: string | null;
  storyTitle: string | null;
  name: string;
  role: CharacterRole;
  traits: string;
  backstory: string;
  arc: string;
  notes: string;
  /** The sketch (V12): one line, then six prompts. */
  tagline: string;
  appearance: string;
  voice: string;
  wants: string;
  fears: string;
  wound: string;
  secret: string;
  createdAt: string;
  updatedAt: string;
}

/** One character on the Characters page: who, where, and the line about them; none of the long texts. */
export interface CharacterSummary {
  id: string;
  storyId: string | null;
  storyTitle: string | null;
  /** True when their story is put away; false for a sketch. */
  storyArchived: boolean;
  name: string;
  role: CharacterRole;
  tagline: string;
  createdAt: string;
  updatedAt: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface CharacterRow {
  id: string;
  story_id: string | null;
  story_title: string | null;
  name: string;
  role: CharacterRole;
  traits: string;
  backstory: string;
  arc: string;
  notes: string;
  tagline: string;
  appearance: string;
  voice: string;
  wants: string;
  fears: string;
  wound: string;
  secret: string;
  created_at: Date;
  updated_at: Date;
}

interface SummaryRow {
  id: string;
  story_id: string | null;
  story_title: string | null;
  story_archived: boolean;
  name: string;
  role: CharacterRole;
  tagline: string;
  created_at: Date;
  updated_at: Date;
}

export interface CharactersRepository {
  /** The cast of one story, by name. Empty for a story with no characters, and for no story at all. */
  list(accountId: string, storyId: string): Promise<Character[]>;
  /** Everyone the account has, sketches included, by name. */
  listAll(accountId: string): Promise<CharacterSummary[]>;
  /** True when the story belongs to the account; the service asks when a list came back empty. */
  storyExists(accountId: string, storyId: string): Promise<boolean>;
  get(accountId: string, id: string): Promise<Character | null>;
  /** In a story, or (null) a sketch. Throws CharacterError 'story_not_found' when the story is not this account's. */
  create(accountId: string, storyId: string | null, input: CreateCharacterInput): Promise<Character>;
  /**
   * Returns null when no such character belongs to the account. Throws
   * `story_not_found` for a story that is not this account's, and `in_story`
   * when a move is refused because a scene, a tie or a picture of their
   * story still names them.
   */
  update(accountId: string, id: string, patch: UpdateCharacterInput): Promise<Character | null>;
  /** True when a row was deleted. */
  remove(accountId: string, id: string): Promise<boolean>;
}

/** Postgres error code for a foreign-key violation. */
const FOREIGN_KEY_VIOLATION = '23503';
/** The key from characters to stories (named in V12). Any other key refusing a change points back at the character. */
const STORY_FKEY = 'characters_story_fkey';

export function createCharactersRepository(given?: Queryable): CharactersRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async list(accountId, storyId) {
      const { rows } = await db.query<CharacterRow>(
        `SELECT c.id, c.story_id, s.title AS story_title, c.name, c.role, c.traits, c.backstory, c.arc, c.notes,
                c.tagline, c.appearance, c.voice, c.wants, c.fears, c.wound, c.secret, c.created_at, c.updated_at
           FROM characters c
           LEFT JOIN stories s ON s.id = c.story_id AND s.account_id = c.account_id
          WHERE c.story_id = $1 AND c.account_id = $2
          ORDER BY c.name, c.id`,
        [storyId, accountId],
      );
      return rows.map(toCharacter);
    },

    async listAll(accountId) {
      const { rows } = await db.query<SummaryRow>(
        `SELECT c.id, c.story_id, s.title AS story_title, s.archived_at IS NOT NULL AS story_archived,
                c.name, c.role, c.tagline, c.created_at, c.updated_at
           FROM characters c
           LEFT JOIN stories s ON s.id = c.story_id AND s.account_id = c.account_id
          WHERE c.account_id = $1
          ORDER BY c.name, c.id`,
        [accountId],
      );
      return rows.map(toSummary);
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
        `SELECT c.id, c.story_id, s.title AS story_title, c.name, c.role, c.traits, c.backstory, c.arc, c.notes,
                c.tagline, c.appearance, c.voice, c.wants, c.fears, c.wound, c.secret, c.created_at, c.updated_at
           FROM characters c
           LEFT JOIN stories s ON s.id = c.story_id AND s.account_id = c.account_id
          WHERE c.id = $1 AND c.account_id = $2`,
        [id, accountId],
      );
      return rows[0] ? toCharacter(rows[0]) : null;
    },

    async create(accountId, storyId, input) {
      const { rows } = await translated(() =>
        db.query<CharacterRow>(
          `WITH c AS (
             INSERT INTO characters (account_id, story_id, name, role, traits, backstory, arc, notes,
                                     tagline, appearance, voice, wants, fears, wound, secret)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
             RETURNING *
           )
           SELECT c.id, c.story_id, s.title AS story_title, c.name, c.role, c.traits, c.backstory, c.arc, c.notes,
                  c.tagline, c.appearance, c.voice, c.wants, c.fears, c.wound, c.secret, c.created_at, c.updated_at
             FROM c
             LEFT JOIN stories s ON s.id = c.story_id AND s.account_id = c.account_id`,
          [
            accountId,
            storyId,
            input.name,
            input.role,
            input.traits,
            input.backstory,
            input.arc,
            input.notes,
            input.tagline,
            input.appearance,
            input.voice,
            input.wants,
            input.fears,
            input.wound,
            input.secret,
          ],
        ),
      );
      return toCharacter(rows[0]!);
    },

    async update(accountId, id, patch) {
      const { rows } = await translated(() =>
        db.query<CharacterRow>(
          `WITH c AS (
             UPDATE characters
                SET name       = COALESCE($3, name),
                    role       = COALESCE($4, role),
                    traits     = COALESCE($5, traits),
                    backstory  = COALESCE($6, backstory),
                    arc        = COALESCE($7, arc),
                    notes      = COALESCE($8, notes),
                    tagline    = COALESCE($9, tagline),
                    appearance = COALESCE($10, appearance),
                    voice      = COALESCE($11, voice),
                    wants      = COALESCE($12, wants),
                    fears      = COALESCE($13, fears),
                    wound      = COALESCE($14, wound),
                    secret     = COALESCE($15, secret),
                    story_id   = CASE WHEN $16::boolean THEN $17::uuid ELSE story_id END
              WHERE id = $1 AND account_id = $2
              RETURNING *
           )
           SELECT c.id, c.story_id, s.title AS story_title, c.name, c.role, c.traits, c.backstory, c.arc, c.notes,
                  c.tagline, c.appearance, c.voice, c.wants, c.fears, c.wound, c.secret, c.created_at, c.updated_at
             FROM c
             LEFT JOIN stories s ON s.id = c.story_id AND s.account_id = c.account_id`,
          [
            id,
            accountId,
            patch.name ?? null,
            patch.role ?? null,
            patch.traits ?? null,
            patch.backstory ?? null,
            patch.arc ?? null,
            patch.notes ?? null,
            patch.tagline ?? null,
            patch.appearance ?? null,
            patch.voice ?? null,
            patch.wants ?? null,
            patch.fears ?? null,
            patch.wound ?? null,
            patch.secret ?? null,
            patch.storyId !== undefined,
            patch.storyId ?? null,
          ],
        ),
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

/** What still holds a character in their story, by the table that refused the move. */
const HELD_BY: Readonly<Record<string, string>> = {
  scenes: 'A scene is told from their point of view. Change that scene first.',
  character_relationships: 'They are tied to someone in the cast. Remove the tie first.',
  art_assets: 'A picture shows them. Move the picture, or untie it from them, first.',
};
const HELD = 'They are still part of their story. Untie them from it first.';

/**
 * Turns Postgres refusing a key into the feature's own errors: the story
 * key means no such story on this account's shelf; any other key is a
 * scene, a tie or a picture of their story still naming them.
 */
async function translated<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isPgError(error) && error.code === FOREIGN_KEY_VIOLATION) {
      if (error.constraint === STORY_FKEY) {
        throw new CharacterError('story_not_found', 'That story is not on your shelf.', [
          { path: 'storyId', message: 'That story is not on your shelf.' },
        ]);
      }
      const why = (error.table && HELD_BY[error.table]) || HELD;
      throw new CharacterError('in_story', 'They are still part of their story.', [
        { path: 'storyId', message: why },
      ]);
    }
    throw error;
  }
}

function isPgError(error: unknown): error is Error & { code?: string; constraint?: string; table?: string } {
  return error instanceof Error && 'code' in error;
}

export function toCharacter(row: CharacterRow): Character {
  return {
    id: row.id,
    storyId: row.story_id,
    storyTitle: row.story_title,
    name: row.name,
    role: row.role,
    traits: row.traits,
    backstory: row.backstory,
    arc: row.arc,
    notes: row.notes,
    tagline: row.tagline,
    appearance: row.appearance,
    voice: row.voice,
    wants: row.wants,
    fears: row.fears,
    wound: row.wound,
    secret: row.secret,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function toSummary(row: SummaryRow): CharacterSummary {
  return {
    id: row.id,
    storyId: row.story_id,
    storyTitle: row.story_title,
    storyArchived: row.story_archived,
    name: row.name,
    role: row.role,
    tagline: row.tagline,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
