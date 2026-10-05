import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import { BeatError } from './beats.errors';
import type { BeatKey, SaveBeatInput } from './beats.schemas';

/**
 * The SQL for story beats, and nothing else. Every query is static text
 * with numbered parameters. A save is one upsert: the row is made for a
 * beat that has none yet, and only the fields given change for one that
 * has (V5: one row per story and beat). Every query names the account, so
 * one account's rows are invisible to another whatever the service passes.
 * Postgres holds the rule that a beat's scene is in its story; this file
 * only translates the refusal.
 */

/** What the rest of the app sees: camelCase, dates as ISO strings, no account id. */
export interface StoryBeat {
  id: string;
  storyId: string;
  beat: BeatKey;
  note: string;
  sceneId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface BeatRow {
  id: string;
  story_id: string;
  beat: BeatKey;
  note: string;
  scene_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface BeatsRepository {
  /** Every beat the writer has touched in one story. Empty for an untouched story, and for no story at all. */
  list(accountId: string, storyId: string): Promise<StoryBeat[]>;
  /** True when the story belongs to the account; the service asks when a list came back empty. */
  storyExists(accountId: string, storyId: string): Promise<boolean>;
  /** Makes or changes the beat's row. Returns null when the story is not this account's; throws `scene_not_found`. */
  save(accountId: string, storyId: string, beat: BeatKey, input: SaveBeatInput): Promise<StoryBeat | null>;
  /** True when a row was deleted. */
  remove(accountId: string, storyId: string, beat: BeatKey): Promise<boolean>;
}

const FOREIGN_KEY_VIOLATION = '23503';

export function createBeatsRepository(given?: Queryable): BeatsRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async list(accountId, storyId) {
      const { rows } = await db.query<BeatRow>(
        `SELECT id, story_id, beat, note, scene_id, created_at, updated_at
           FROM story_beats
          WHERE story_id = $1 AND account_id = $2
          ORDER BY beat, id`,
        [storyId, accountId],
      );
      return rows.map(toStoryBeat);
    },

    async storyExists(accountId, storyId) {
      const { rows } = await db.query('SELECT 1 FROM stories WHERE id = $1 AND account_id = $2', [
        storyId,
        accountId,
      ]);
      return rows.length > 0;
    },

    async save(accountId, storyId, beat, input) {
      // The story row gates the insert (no row means no such story for this
      // account); the unique key on (story_id, beat) turns a second save
      // into an update of only the fields given.
      const { rows } = await translated(() =>
        db.query<BeatRow>(
          `INSERT INTO story_beats (account_id, story_id, beat, note, scene_id)
           SELECT $1, s.id, $3::text, COALESCE($4::text, ''), $6::uuid
             FROM stories s
            WHERE s.id = $2 AND s.account_id = $1
           ON CONFLICT (story_id, beat) DO UPDATE
             SET note     = COALESCE($4::text, story_beats.note),
                 scene_id = CASE WHEN $5::boolean THEN $6::uuid ELSE story_beats.scene_id END
           RETURNING id, story_id, beat, note, scene_id, created_at, updated_at`,
          [accountId, storyId, beat, input.note ?? null, input.sceneId !== undefined, input.sceneId ?? null],
        ),
      );
      return rows[0] ? toStoryBeat(rows[0]) : null;
    },

    async remove(accountId, storyId, beat) {
      const result = await db.query(
        'DELETE FROM story_beats WHERE story_id = $1 AND beat = $2 AND account_id = $3',
        [storyId, beat, accountId],
      );
      return (result.rowCount ?? 0) > 0;
    },
  };
}

/** Turns Postgres refusing the scene link into the feature's own error. */
async function translated<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (
      isPgError(error) &&
      error.code === FOREIGN_KEY_VIOLATION &&
      error.constraint === 'story_beats_scene_fkey'
    ) {
      throw new BeatError('scene_not_found', 'That scene is not in this story.', [
        { path: 'sceneId', message: 'That scene is not in this story.' },
      ]);
    }
    throw error;
  }
}

function isPgError(error: unknown): error is Error & { code?: string; constraint?: string } {
  return error instanceof Error && 'code' in error;
}

export function toStoryBeat(row: BeatRow): StoryBeat {
  return {
    id: row.id,
    storyId: row.story_id,
    beat: row.beat,
    note: row.note,
    sceneId: row.scene_id,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
