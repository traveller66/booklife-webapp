import type { Pool } from 'pg';
import { getPool } from '@/server/db/pool';
import type { GoalSettings, WordsOnDay } from './goals.days';
import type { UpdateGoalsInput } from './goals.schemas';

/**
 * The SQL for goals, and nothing else. Postgres keeps the record (V7): a
 * trigger on scenes adds each save's new words to the writer's day, so this
 * file only reads the days back and sets the two targets on the account.
 * Every query is static text with numbered parameters and names the
 * account. Days travel as 'YYYY-MM-DD' text, never as a JavaScript Date,
 * which would move them into the server's own time zone.
 */

/** The subset of a pg Pool (or a client inside a transaction) a repository needs. */
export type Queryable = Pick<Pool, 'query'>;

interface SettingsRow {
  today: string;
  time_zone: string;
  daily_word_target: number | null;
  weekly_word_target: number | null;
}

export interface GoalsRepository {
  /** The targets, the zone, and today's date in it. Null when there is no such account. */
  settings(accountId: string): Promise<GoalSettings | null>;
  /** The days from `from` to `to`, both included, that have a row, oldest first. */
  days(accountId: string, from: string, to: string): Promise<WordsOnDay[]>;
  /** Days in a row with at least `threshold` words, ending `today`, or the day before it. */
  streak(accountId: string, today: string, threshold: number): Promise<number>;
  /** Sets the targets present in the patch (null takes one away). False when there is no such account. */
  updateTargets(accountId: string, patch: UpdateGoalsInput): Promise<boolean>;
}

export function createGoalsRepository(given?: Queryable): GoalsRepository {
  // The pool is looked up at the first query, not here, so building the
  // repository (and the service, and the route module) needs no settings.
  const db: Queryable = {
    query: (...args: Parameters<Pool['query']>) => (given ?? getPool()).query(...args),
  } as Queryable;
  return {
    async settings(accountId) {
      // The same rule as the trigger in V7, so "today" here is the day words go to.
      const { rows } = await db.query<SettingsRow>(
        `SELECT (now() AT TIME ZONE time_zone)::date::text AS today,
                time_zone, daily_word_target, weekly_word_target
           FROM accounts
          WHERE id = $1`,
        [accountId],
      );
      return rows[0] ? toSettings(rows[0]) : null;
    },

    async days(accountId, from, to) {
      const { rows } = await db.query<WordsOnDay>(
        `SELECT day::text AS day, words_added AS words
           FROM writing_days
          WHERE account_id = $1 AND day BETWEEN $2::date AND $3::date
          ORDER BY day`,
        [accountId, from, to],
      );
      return rows;
    },

    async streak(accountId, today, threshold) {
      // Each met day plus its rank from the newest is the same date along an
      // unbroken run, so the run the newest day is in is one group. It only
      // counts while that newest day is today or yesterday.
      const { rows } = await db.query<{ streak: number }>(
        `WITH met AS (
           SELECT day, day + (row_number() OVER (ORDER BY day DESC))::integer AS run
             FROM writing_days
            WHERE account_id = $1 AND day <= $2::date AND words_added >= $3
         )
         SELECT count(*)::integer AS streak
           FROM met
          WHERE run = (SELECT run FROM met ORDER BY day DESC LIMIT 1)
            AND (SELECT max(day) FROM met) >= $2::date - 1`,
        [accountId, today, threshold],
      );
      return rows[0]?.streak ?? 0;
    },

    async updateTargets(accountId, patch) {
      const result = await db.query(
        `UPDATE accounts
            SET daily_word_target  = CASE WHEN $2::boolean THEN $3::integer ELSE daily_word_target END,
                weekly_word_target = CASE WHEN $4::boolean THEN $5::integer ELSE weekly_word_target END
          WHERE id = $1`,
        [
          accountId,
          patch.dailyTarget !== undefined,
          patch.dailyTarget ?? null,
          patch.weeklyTarget !== undefined,
          patch.weeklyTarget ?? null,
        ],
      );
      return (result.rowCount ?? 0) > 0;
    },
  };
}

export function toSettings(row: SettingsRow): GoalSettings {
  return {
    today: row.today,
    timeZone: row.time_zone,
    dailyTarget: row.daily_word_target,
    weeklyTarget: row.weekly_word_target,
  };
}
