import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { RelationshipError } from './relationships.errors';
import type { RelationshipKind, UpdateRelationshipInput } from './relationships.schemas';

/**
 * The SQL for character relationships, and nothing else. Every query is
 * static text with numbered parameters. A row is one pair, in canonical
 * order (V3: character_a < character_b); both characters' names come back
 * with the row so a page needs no second request. Every query names the
 * account, so one account's rows are invisible to another whatever the
 * service passes. Postgres holds the rules (same story, one row per pair,
 * no self-relation); this file only translates its refusals.
 */

export interface RelatedCharacter {
  id: string;
  name: string;
}

/** What the rest of the app sees: camelCase, dates as ISO strings, no account id. */
export interface Relationship {
  id: string;
  storyId: string;
  characterA: RelatedCharacter;
  characterB: RelatedCharacter;
  kind: RelationshipKind;
  note: string;
  createdAt: string;
  updatedAt: string;
}

/** What the repository stores: the pair already in canonical order. */
export interface NewRelationship {
  characterA: string;
  characterB: string;
  kind: RelationshipKind;
  note: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface RelationshipRow {
  id: string;
  story_id: string;
  character_a: string;
  name_a: string;
  character_b: string;
  name_b: string;
  kind: RelationshipKind;
  note: string;
  created_at: Date;
  updated_at: Date;
}

export interface RelationshipsRepository {
  /** Every relationship in one story, by the first character's name then the second's. */
  list(accountId: string, storyId: string): Promise<Relationship[]>;
  /** True when the story belongs to the account; the service asks when a list came back empty. */
  storyExists(accountId: string, storyId: string): Promise<boolean>;
  get(accountId: string, id: string): Promise<Relationship | null>;
  /**
   * Throws RelationshipError: `not_found` when the story is not this account's,
   * `character_not_found` when a character is not in that story,
   * `already_linked` when the pair has a row already.
   */
  create(accountId: string, storyId: string, input: NewRelationship): Promise<Relationship>;
  /** Returns null when no such relationship belongs to the account. */
  update(accountId: string, id: string, patch: UpdateRelationshipInput): Promise<Relationship | null>;
  /** True when a row was deleted. */
  remove(accountId: string, id: string): Promise<boolean>;
}

const FOREIGN_KEY_VIOLATION = '23503';
const UNIQUE_VIOLATION = '23505';

// Every read returns the row with both characters' names: `r` is the
// relationship, `ca` / `cb` the two characters. The text is repeated rather
// than shared through a template, so that every query stays one literal
// (src/server/db/sql-hygiene.test.ts refuses ${...} inside SQL).

export function createRelationshipsRepository(given?: Queryable): RelationshipsRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async list(accountId, storyId) {
      const { rows } = await db.query<RelationshipRow>(
        `SELECT r.id, r.story_id, r.character_a, ca.name AS name_a, r.character_b, cb.name AS name_b,
                r.kind, r.note, r.created_at, r.updated_at
           FROM character_relationships r
           JOIN characters ca ON ca.id = r.character_a
           JOIN characters cb ON cb.id = r.character_b
          WHERE r.story_id = $1 AND r.account_id = $2
          ORDER BY ca.name, cb.name, r.id`,
        [storyId, accountId],
      );
      return rows.map(toRelationship);
    },

    async storyExists(accountId, storyId) {
      const { rows } = await db.query('SELECT 1 FROM stories WHERE id = $1 AND account_id = $2', [
        storyId,
        accountId,
      ]);
      return rows.length > 0;
    },

    async get(accountId, id) {
      const { rows } = await db.query<RelationshipRow>(
        `SELECT r.id, r.story_id, r.character_a, ca.name AS name_a, r.character_b, cb.name AS name_b,
                r.kind, r.note, r.created_at, r.updated_at
           FROM character_relationships r
           JOIN characters ca ON ca.id = r.character_a
           JOIN characters cb ON cb.id = r.character_b
          WHERE r.id = $1 AND r.account_id = $2`,
        [id, accountId],
      );
      return rows[0] ? toRelationship(rows[0]) : null;
    },

    async create(accountId, storyId, input) {
      const inserted = await translated(() =>
        db.query<{ id: string }>(
          `INSERT INTO character_relationships (account_id, story_id, character_a, character_b, kind, note)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [accountId, storyId, input.characterA, input.characterB, input.kind, input.note],
        ),
      );
      const { rows } = await db.query<RelationshipRow>(
        `SELECT r.id, r.story_id, r.character_a, ca.name AS name_a, r.character_b, cb.name AS name_b,
                r.kind, r.note, r.created_at, r.updated_at
           FROM character_relationships r
           JOIN characters ca ON ca.id = r.character_a
           JOIN characters cb ON cb.id = r.character_b
          WHERE r.id = $1 AND r.account_id = $2`,
        [inserted.rows[0]!.id, accountId],
      );
      return toRelationship(rows[0]!);
    },

    async update(accountId, id, patch) {
      const updated = await db.query<{ id: string }>(
        `UPDATE character_relationships
            SET kind = COALESCE($3, kind),
                note = COALESCE($4, note)
          WHERE id = $1 AND account_id = $2
          RETURNING id`,
        [id, accountId, patch.kind ?? null, patch.note ?? null],
      );
      if (!updated.rows[0]) return null;
      const { rows } = await db.query<RelationshipRow>(
        `SELECT r.id, r.story_id, r.character_a, ca.name AS name_a, r.character_b, cb.name AS name_b,
                r.kind, r.note, r.created_at, r.updated_at
           FROM character_relationships r
           JOIN characters ca ON ca.id = r.character_a
           JOIN characters cb ON cb.id = r.character_b
          WHERE r.id = $1 AND r.account_id = $2`,
        [id, accountId],
      );
      return rows[0] ? toRelationship(rows[0]) : null;
    },

    async remove(accountId, id) {
      const result = await db.query('DELETE FROM character_relationships WHERE id = $1 AND account_id = $2', [
        id,
        accountId,
      ]);
      return (result.rowCount ?? 0) > 0;
    },
  };
}

/** Turns Postgres refusing the row into the feature's own errors. */
async function translated<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isPgError(error)) {
      if (error.code === UNIQUE_VIOLATION) {
        throw new RelationshipError('already_linked', 'Those two are already linked.', [
          { path: 'characterB', message: 'Those two are already linked.' },
        ]);
      }
      if (error.code === FOREIGN_KEY_VIOLATION) {
        const which = /character_(a|b)/.exec(error.constraint ?? '')?.[1];
        if (which) {
          const path = which === 'a' ? 'characterA' : 'characterB';
          throw new RelationshipError('character_not_found', 'Both characters must be in this story.', [
            { path, message: 'That character is not in this story.' },
          ]);
        }
        throw new RelationshipError('not_found', 'No such story.');
      }
    }
    throw error;
  }
}

function isPgError(error: unknown): error is Error & { code?: string; constraint?: string } {
  return error instanceof Error && 'code' in error;
}

export function toRelationship(row: RelationshipRow): Relationship {
  return {
    id: row.id,
    storyId: row.story_id,
    characterA: { id: row.character_a, name: row.name_a },
    characterB: { id: row.character_b, name: row.name_b },
    kind: row.kind,
    note: row.note,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
