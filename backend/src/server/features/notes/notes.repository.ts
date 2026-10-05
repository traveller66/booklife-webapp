import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { NoteError } from './notes.errors';
import { NOTES_LIMIT, type CreateNoteInput, type UpdateNoteInput } from './notes.schemas';

/**
 * The SQL for the Notebook, and nothing else. Every query is static text
 * with numbered parameters and names the account; optional filters are
 * `($n IS NULL OR …)` so the statement never changes shape, and a partial
 * update uses COALESCE (or a flag, where null is a value) for the same
 * reason. Postgres holds the rules (V8): something written, clean tags, a
 * story of the same account, and the search index kept from the text. This
 * file only translates the refusals.
 */

/** A note as a list shows it: the first lines of the body rather than all of it. */
export interface NoteSummary {
  id: string;
  /** The story it is tied to, and that story's title; null for neither. */
  storyId: string | null;
  storyTitle: string | null;
  title: string;
  /** The body's first EXCERPT_LENGTH characters. */
  excerpt: string;
  source: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

/** The whole note, as its own page opens it. */
export interface Note extends Omit<NoteSummary, 'excerpt'> {
  body: string;
}

/** A tag and how many notes carry it. */
export interface TagCount {
  tag: string;
  count: number;
}

export interface NoteFilter {
  /** Words to search for, in Postgres's web-search syntax ("a phrase", -not, or). */
  q?: string;
  tag?: string;
  storyId?: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

export const EXCERPT_LENGTH = 280;

interface NoteRow {
  id: string;
  story_id: string | null;
  story_title: string | null;
  title: string;
  body: string;
  source: string;
  tags: string[];
  created_at: Date;
  updated_at: Date;
}

interface SummaryRow extends Omit<NoteRow, 'body'> {
  excerpt: string;
}

export interface NotesRepository {
  /**
   * The account's notes, best match first when searching and newest edit
   * first otherwise, at most NOTES_LIMIT; `more` says whether there were others.
   */
  list(accountId: string, filter: NoteFilter): Promise<{ notes: NoteSummary[]; more: boolean }>;
  get(accountId: string, id: string): Promise<Note | null>;
  /** Throws `story_not_found` or `invalid`. */
  create(accountId: string, input: CreateNoteInput): Promise<Note>;
  /** Returns null when no such note belongs to the account; throws `story_not_found` or `invalid`. */
  update(accountId: string, id: string, patch: UpdateNoteInput): Promise<Note | null>;
  /** True when a row was deleted. */
  remove(accountId: string, id: string): Promise<boolean>;
  /** Every tag the account uses, the most used first. */
  tags(accountId: string): Promise<TagCount[]>;
}

const FOREIGN_KEY_VIOLATION = '23503';
const CHECK_VIOLATION = '23514';

export function createNotesRepository(given?: Queryable): NotesRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;

  return {
    async list(accountId, filter) {
      const { rows } = await db.query<SummaryRow>(
        `SELECT n.id, n.story_id, s.title AS story_title, n.title, left(n.body, $6::integer) AS excerpt,
                n.source, n.tags, n.created_at, n.updated_at
           FROM notes n
           LEFT JOIN stories s ON s.id = n.story_id AND s.account_id = n.account_id
           CROSS JOIN LATERAL (
             SELECT CASE WHEN $2::text IS NULL THEN NULL ELSE websearch_to_tsquery('english', $2::text) END AS query
           ) q
          WHERE n.account_id = $1
            AND ($2::text IS NULL OR n.search @@ q.query)
            AND ($3::text IS NULL OR n.tags @> ARRAY[$3::text])
            AND ($4::uuid IS NULL OR n.story_id = $4::uuid)
          ORDER BY CASE WHEN $2::text IS NULL THEN 0 ELSE ts_rank(n.search, q.query) END DESC,
                   n.updated_at DESC, n.id
          LIMIT $5`,
        [
          accountId,
          filter.q ?? null,
          filter.tag ?? null,
          filter.storyId ?? null,
          NOTES_LIMIT + 1,
          EXCERPT_LENGTH,
        ],
      );
      return { notes: rows.slice(0, NOTES_LIMIT).map(toSummary), more: rows.length > NOTES_LIMIT };
    },

    async get(accountId, id) {
      const { rows } = await db.query<NoteRow>(
        `SELECT n.id, n.story_id, s.title AS story_title, n.title, n.body, n.source, n.tags,
                  n.created_at, n.updated_at
           FROM notes n
           LEFT JOIN stories s ON s.id = n.story_id AND s.account_id = n.account_id
          WHERE n.id = $1 AND n.account_id = $2`,
        [id, accountId],
      );
      return rows[0] ? toNote(rows[0]) : null;
    },

    async create(accountId, input) {
      const { rows } = await translated(() =>
        db.query<NoteRow>(
          `WITH n AS (
             INSERT INTO notes (account_id, story_id, title, body, source, tags)
             VALUES ($1, $2, $3, $4, $5, $6::text[])
             RETURNING *
           )
           SELECT n.id, n.story_id, s.title AS story_title, n.title, n.body, n.source, n.tags,
                  n.created_at, n.updated_at
             FROM n
             LEFT JOIN stories s ON s.id = n.story_id AND s.account_id = n.account_id`,
          [accountId, input.storyId, input.title, input.body, input.source, input.tags],
        ),
      );
      return toNote(rows[0]!);
    },

    async update(accountId, id, patch) {
      const { rows } = await translated(() =>
        db.query<NoteRow>(
          `WITH n AS (
             UPDATE notes
                SET title    = COALESCE($3, title),
                    body     = COALESCE($4, body),
                    source   = COALESCE($5, source),
                    tags     = COALESCE($6::text[], tags),
                    story_id = CASE WHEN $7::boolean THEN $8::uuid ELSE story_id END
              WHERE id = $1 AND account_id = $2
              RETURNING *
           )
           SELECT n.id, n.story_id, s.title AS story_title, n.title, n.body, n.source, n.tags,
                  n.created_at, n.updated_at
             FROM n
             LEFT JOIN stories s ON s.id = n.story_id AND s.account_id = n.account_id`,
          [
            id,
            accountId,
            patch.title ?? null,
            patch.body ?? null,
            patch.source ?? null,
            patch.tags ?? null,
            patch.storyId !== undefined,
            patch.storyId ?? null,
          ],
        ),
      );
      return rows[0] ? toNote(rows[0]) : null;
    },

    async remove(accountId, id) {
      const result = await db.query('DELETE FROM notes WHERE id = $1 AND account_id = $2', [id, accountId]);
      return (result.rowCount ?? 0) > 0;
    },

    async tags(accountId) {
      const { rows } = await db.query<TagCount>(
        `SELECT tag, count(*)::integer AS count
           FROM notes, unnest(tags) AS tag
          WHERE account_id = $1
          GROUP BY tag
          ORDER BY count DESC, tag`,
        [accountId],
      );
      return rows;
    },
  };
}

/** Turns Postgres refusing a story, an empty note or a tag into the feature's own errors. */
async function translated<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isPgError(error)) {
      if (error.code === FOREIGN_KEY_VIOLATION && error.constraint === 'notes_story_fkey') {
        throw new NoteError('story_not_found', 'That story is not on your shelf.', [
          { path: 'storyId', message: 'That story is not on your shelf.' },
        ]);
      }
      if (error.code === CHECK_VIOLATION && error.constraint === 'notes_not_empty') {
        throw new NoteError('invalid', 'A note needs a few words.', [
          { path: 'body', message: 'A note needs a few words.' },
        ]);
      }
      if (error.code === CHECK_VIOLATION && error.constraint === 'notes_tags_check') {
        throw new NoteError('invalid', 'Those tags cannot be saved as they are.', [
          { path: 'tags', message: 'Tags are short words or phrases, without commas, twenty at most.' },
        ]);
      }
    }
    throw error;
  }
}

function isPgError(error: unknown): error is Error & { code?: string; constraint?: string } {
  return error instanceof Error && 'code' in error;
}

export function toNote(row: NoteRow): Note {
  return {
    id: row.id,
    storyId: row.story_id,
    storyTitle: row.story_title,
    title: row.title,
    body: row.body,
    source: row.source,
    tags: row.tags,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function toSummary(row: SummaryRow): NoteSummary {
  return {
    id: row.id,
    storyId: row.story_id,
    storyTitle: row.story_title,
    title: row.title,
    excerpt: row.excerpt,
    source: row.source,
    tags: row.tags,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
