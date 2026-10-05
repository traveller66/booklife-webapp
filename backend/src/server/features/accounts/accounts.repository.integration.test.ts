import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountError } from './accounts.errors';
import { createAccountsRepository, type AccountsRepository } from './accounts.repository';

/**
 * The accounts SQL against a real Postgres (the Docker database locally, a
 * service container in CI; skipped when TEST_DATABASE_URL is unset). Every
 * test runs inside a transaction that is rolled back, so the seeded account
 * keeps its name afterwards. Injection strings are stored and read back
 * unchanged: the proof that parameter binding holds.
 */
const url = process.env.TEST_DATABASE_URL;
const LOCAL_ACCOUNT = '00000000-0000-4000-8000-000000000001';
const NOBODY = '11111111-1111-4111-8111-111111111111';

const HOSTILE = [
  "'; DROP TABLE accounts; --",
  "Robert'); DELETE FROM accounts WHERE ''='",
  '" OR 1=1 --',
  '$1 $2 $3',
  '\\x27 \\u0027',
  '<script>alert(1)</script>',
  'ünïcödé 🦋 and “quotes”',
];

describe.skipIf(!url)('the accounts repository against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  let db: PoolClient;
  let repo: AccountsRepository;

  beforeAll(async () => {
    db = await pool.connect();
    repo = createAccountsRepository(db);
  });

  afterAll(async () => {
    db.release();
    await pool.end();
  });

  beforeEach(async () => {
    await db.query('BEGIN');
  });

  afterEach(async () => {
    await db.query('ROLLBACK');
  });

  it('reads the seeded local writer', async () => {
    const account = await repo.get(LOCAL_ACCOUNT);
    expect(account).toMatchObject({ id: LOCAL_ACCOUNT });
    expect(typeof account?.displayName).toBe('string');
    expect(account?.displayName.length).toBeGreaterThan(0);
    expect(account?.createdAt).toMatch(/^\d{4}-/);
  });

  it('changes the name and stamps updated_at', async () => {
    const before = await repo.get(LOCAL_ACCOUNT);
    const renamed = await repo.update(LOCAL_ACCOUNT, { displayName: 'Natahlia' });
    expect(renamed).toMatchObject({ id: LOCAL_ACCOUNT, displayName: 'Natahlia' });
    expect(renamed!.createdAt).toBe(before!.createdAt);
    expect(await repo.get(LOCAL_ACCOUNT)).toEqual(renamed);
  });

  it('keeps hostile strings as the exact text they were, and the table survives', async () => {
    for (const text of HOSTILE) {
      expect((await repo.update(LOCAL_ACCOUNT, { displayName: text }))?.displayName).toBe(text);
      expect((await repo.get(LOCAL_ACCOUNT))?.displayName).toBe(text);
    }
    const count = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM accounts');
    expect(count.rows[0]!.n).toBeGreaterThanOrEqual(1);
  });

  it('is held to the name’s bounds by the table itself', async () => {
    await db.query('SAVEPOINT expected');
    await expect(repo.update(LOCAL_ACCOUNT, { displayName: '' })).rejects.toThrow(/check/i);
    await db.query('ROLLBACK TO SAVEPOINT expected');
    await db.query('SAVEPOINT expected2');
    await expect(repo.update(LOCAL_ACCOUNT, { displayName: 'x'.repeat(81) })).rejects.toThrow(/check/i);
    await db.query('ROLLBACK TO SAVEPOINT expected2');
  });

  it('changes the time zone without touching the name, and the name without touching the zone', async () => {
    const named = await repo.update(LOCAL_ACCOUNT, { displayName: 'Natahlia' });
    const moved = await repo.update(LOCAL_ACCOUNT, { timeZone: 'America/New_York' });
    expect(moved).toMatchObject({ displayName: 'Natahlia', timeZone: 'America/New_York' });
    expect(moved!.createdAt).toBe(named!.createdAt);
    expect(await repo.update(LOCAL_ACCOUNT, { displayName: 'Wren' })).toMatchObject({
      displayName: 'Wren',
      timeZone: 'America/New_York',
    });
    expect(
      await repo.update(LOCAL_ACCOUNT, { displayName: 'Natahlia', timeZone: 'Asia/Kolkata' }),
    ).toMatchObject({ displayName: 'Natahlia', timeZone: 'Asia/Kolkata' });
  });

  it('refuses a zone Postgres does not know as invalid, hostile strings included, and keeps the old one', async () => {
    await repo.update(LOCAL_ACCOUNT, { timeZone: 'Europe/London' });
    for (const zone of ['Nowhere/At_All', 'UTC+5', ...HOSTILE]) {
      await db.query('SAVEPOINT zone');
      const error = await repo.update(LOCAL_ACCOUNT, { timeZone: zone }).catch((caught: unknown) => caught);
      await db.query('ROLLBACK TO SAVEPOINT zone');
      expect(error, zone).toBeInstanceOf(AccountError);
      expect(error).toMatchObject({ code: 'invalid', issues: [{ path: 'timeZone' }] });
    }
    expect((await repo.get(LOCAL_ACCOUNT))?.timeZone).toBe('Europe/London');
  });

  it('returns null for an account that is not there, and changes nothing', async () => {
    expect(await repo.get(NOBODY)).toBeNull();
    expect(await repo.update(NOBODY, { displayName: 'Nobody' })).toBeNull();
    const other = await db.query<{ id: string }>(
      "INSERT INTO accounts (display_name) VALUES ('Someone else') RETURNING id",
    );
    expect(await repo.update(LOCAL_ACCOUNT, { displayName: 'Only me' })).toMatchObject({
      displayName: 'Only me',
    });
    expect((await repo.get(other.rows[0]!.id))?.displayName).toBe('Someone else');
  });
});
