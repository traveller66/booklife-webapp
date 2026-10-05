import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addDays } from './goals.days';
import { createGoalsRepository, type GoalsRepository } from './goals.repository';

/**
 * The goals SQL against a real Postgres (the Docker database locally, a
 * service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, and works under an
 * account of its own, so whatever the local writer has written stays as it
 * was and does not change what these tests count.
 */
const url = process.env.TEST_DATABASE_URL;
const NOBODY = '11111111-1111-4111-8111-111111111111';

describe.skipIf(!url)('the goals repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: GoalsRepository;
  let writer: string;
  let today: string;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createGoalsRepository(db);
  });

  afterAll(async () => {
    db.release();
    await pool.end();
  });

  beforeEach(async () => {
    await db.query('BEGIN');
    writer = (
      await db.query<{ id: string }>("INSERT INTO accounts (display_name) VALUES ('Goals test') RETURNING id")
    ).rows[0]!.id;
    today = (await repo.settings(writer))!.today;
  });

  afterEach(async () => {
    await db.query('ROLLBACK');
  });

  /** Puts `words` on the day `offset` days from today, as if they had been written then. */
  async function wrote(offset: number, words: number, accountId = writer) {
    await db.query('INSERT INTO writing_days (account_id, day, words_added) VALUES ($1, $2, $3)', [
      accountId,
      addDays(today, offset),
      words,
    ]);
  }

  it('reads the zone, the targets and today in the writer’s zone, as the trigger counts it', async () => {
    expect(await repo.settings(writer)).toEqual({
      today,
      timeZone: 'UTC',
      dailyTarget: null,
      weeklyTarget: null,
    });
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await db.query("UPDATE accounts SET time_zone = 'Pacific/Kiritimati' WHERE id = $1", [writer]);
    const ahead = (await repo.settings(writer))!.today;
    const { rows } = await db.query<{ day: string }>(
      "SELECT (now() AT TIME ZONE 'Pacific/Kiritimati')::date::text AS day",
    );
    expect(ahead).toBe(rows[0]!.day);
    expect(await repo.settings(NOBODY)).toBeNull();
  });

  it('reads the days between two dates, both included, oldest first, as text', async () => {
    await wrote(-40, 99);
    await wrote(-29, 300);
    await wrote(-3, 1200);
    await wrote(0, 250);
    await wrote(1, 5); // tomorrow: cannot happen, and is not asked for
    const days = await repo.days(writer, addDays(today, -29), today);
    expect(days).toEqual([
      { day: addDays(today, -29), words: 300 },
      { day: addDays(today, -3), words: 1200 },
      { day: today, words: 250 },
    ]);
  });

  it('never reads another account’s days', async () => {
    const stranger = (
      await db.query<{ id: string }>(
        "INSERT INTO accounts (display_name) VALUES ('Someone else') RETURNING id",
      )
    ).rows[0]!.id;
    await wrote(0, 5000, stranger);
    await wrote(-1, 5000, stranger);
    expect(await repo.days(writer, addDays(today, -29), today)).toEqual([]);
    expect(await repo.streak(writer, today, 1)).toBe(0);
    expect(await repo.streak(stranger, today, 1)).toBe(2);
  });

  it('counts the run of days that ends today, or yesterday while today is under way', async () => {
    expect(await repo.streak(writer, today, 1)).toBe(0);
    await wrote(-1, 600);
    await wrote(-2, 700);
    await wrote(-3, 500);
    await wrote(-5, 900); // a gap at -4 ends the run
    expect(await repo.streak(writer, today, 500)).toBe(3); // today not yet: the run is still alive
    await wrote(0, 450);
    expect(await repo.streak(writer, today, 500)).toBe(3); // today short of the target: still alive, not longer
    await db.query('UPDATE writing_days SET words_added = 520 WHERE account_id = $1 AND day = $2', [
      writer,
      today,
    ]);
    expect(await repo.streak(writer, today, 500)).toBe(4);
    // A higher target breaks it where a day fell short; one word keeps every written day.
    expect(await repo.streak(writer, today, 650)).toBe(0);
    expect(await repo.streak(writer, today, 1)).toBe(4);
  });

  it('lets a run die once a whole day has passed without it', async () => {
    await wrote(-2, 800);
    await wrote(-3, 800);
    expect(await repo.streak(writer, today, 500)).toBe(0);
    // Asked about an earlier day, the same run was alive.
    expect(await repo.streak(writer, addDays(today, -1), 500)).toBe(2);
  });

  it('counts a long run without a limit', async () => {
    for (let offset = 0; offset > -400; offset--) await wrote(offset, 10);
    expect(await repo.streak(writer, today, 10)).toBe(400);
  });

  it('sets either target, both, or takes one away, leaving the other as it was', async () => {
    const targets = async () =>
      (await db.query('SELECT daily_word_target, weekly_word_target FROM accounts WHERE id = $1', [writer]))
        .rows[0];
    expect(await repo.updateTargets(writer, { dailyTarget: 500 })).toBe(true);
    expect(await targets()).toEqual({ daily_word_target: 500, weekly_word_target: null });
    expect(await repo.updateTargets(writer, { weeklyTarget: 3000 })).toBe(true);
    expect(await targets()).toEqual({ daily_word_target: 500, weekly_word_target: 3000 });
    expect(await repo.updateTargets(writer, { dailyTarget: null })).toBe(true);
    expect(await targets()).toEqual({ daily_word_target: null, weekly_word_target: 3000 });
    expect(await repo.updateTargets(writer, { dailyTarget: 1667, weeklyTarget: null })).toBe(true);
    expect(await targets()).toEqual({ daily_word_target: 1667, weekly_word_target: null });
    expect(await repo.updateTargets(NOBODY, { dailyTarget: 1 })).toBe(false);
  });

  it('is held to the targets’ bounds by the table itself', async () => {
    await db.query('SAVEPOINT expected');
    await expect(repo.updateTargets(writer, { dailyTarget: 0 })).rejects.toThrow(
      /accounts_daily_word_target_check/,
    );
    await db.query('ROLLBACK TO SAVEPOINT expected');
    await db.query('SAVEPOINT expected2');
    await expect(repo.updateTargets(writer, { weeklyTarget: 700001 })).rejects.toThrow(
      /accounts_weekly_word_target_check/,
    );
    await db.query('ROLLBACK TO SAVEPOINT expected2');
  });

  it('takes hostile text where a day belongs only as a parameter, which Postgres then refuses', async () => {
    for (const day of ["2026-10-05'; DROP TABLE writing_days; --", "' OR 1=1 --", '$1']) {
      await db.query('SAVEPOINT hostile');
      await expect(repo.days(writer, day, today)).rejects.toThrow(/invalid input syntax for type date/);
      await db.query('ROLLBACK TO SAVEPOINT hostile');
      await db.query('SAVEPOINT hostile2');
      await expect(repo.streak(writer, day, 1)).rejects.toThrow(/invalid input syntax for type date/);
      await db.query('ROLLBACK TO SAVEPOINT hostile2');
    }
    const { rows } = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM writing_days WHERE account_id = $1',
      [writer],
    );
    expect(rows[0]!.n).toBe(0);
    expect(await repo.settings("' OR 1=1 --").catch((error: Error) => error.message)).toMatch(
      /invalid input syntax for type uuid/,
    );
  });
});
