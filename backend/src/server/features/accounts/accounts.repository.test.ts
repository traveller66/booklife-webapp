import { describe, expect, it, vi } from 'vitest';
import { AccountError } from './accounts.errors';
import { createAccountsRepository, toAccount, type Queryable } from './accounts.repository';

/**
 * The repository's own logic, with a fake database: row mapping, the
 * parameters sent, and the default pool. The SQL itself is proven in
 * accounts.repository.integration.test.ts against a real Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(result: unknown) {
  const query = vi.fn().mockResolvedValue(result);
  return { db: { query } as unknown as Queryable, query };
}

describe('toAccount', () => {
  it('turns a row into camelCase with ISO dates', () => {
    const when = new Date('2026-10-04T09:00:00Z');
    expect(
      toAccount({
        id: ACCOUNT,
        display_name: 'Natahlia',
        time_zone: 'Europe/London',
        email: 'natahlia@example.com',
        is_owner: false,
        created_at: when,
        updated_at: when,
      }),
    ).toEqual({
      id: ACCOUNT,
      displayName: 'Natahlia',
      timeZone: 'Europe/London',
      email: 'natahlia@example.com',
      isOwner: false,
      createdAt: '2026-10-04T09:00:00.000Z',
      updatedAt: '2026-10-04T09:00:00.000Z',
    });
  });
});

describe('the repository with a fake database', () => {
  it('returns null from get and update when there is no row', async () => {
    const { db } = fakeDb({ rows: [] });
    const repo = createAccountsRepository(db);
    expect(await repo.get(ACCOUNT)).toBeNull();
    expect(await repo.update(ACCOUNT, { displayName: 'Natahlia' })).toBeNull();
  });

  it('sends the account id and the name as parameters', async () => {
    const { db, query } = fakeDb({ rows: [] });
    const repo = createAccountsRepository(db);
    await repo.get(ACCOUNT);
    expect(query.mock.calls[0]![1]).toEqual([ACCOUNT]);
    await repo.update(ACCOUNT, { displayName: 'Natahlia' });
    expect(query.mock.calls[1]![1]).toEqual([ACCOUNT, 'Natahlia', null]);
    await repo.update(ACCOUNT, { timeZone: 'Europe/London' });
    expect(query.mock.calls[2]![1]).toEqual([ACCOUNT, null, 'Europe/London']);
  });

  it('turns Postgres refusing the time zone into an invalid time zone, and passes anything else on', async () => {
    const refusal = Object.assign(new Error('That is not the name of a time zone.'), {
      code: '23514',
      constraint: 'accounts_time_zone_known',
    });
    const repo = createAccountsRepository({
      query: vi.fn().mockRejectedValue(refusal),
    } as unknown as Queryable);
    const error = await repo
      .update(ACCOUNT, { timeZone: 'Nowhere/At_All' })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AccountError);
    expect(error).toMatchObject({
      code: 'invalid',
      message: 'That time zone cannot be saved as it is.',
      issues: [{ path: 'timeZone', message: 'That is not a time zone this workshop knows.' }],
    });

    const otherCheck = Object.assign(new Error('check'), {
      code: '23514',
      constraint: 'accounts_display_name_check',
    });
    const boom = new Error('boom');
    for (const surprise of [otherCheck, boom, 'not even an error']) {
      const failing = createAccountsRepository({
        query: vi.fn().mockRejectedValue(surprise),
      } as unknown as Queryable);
      await expect(failing.update(ACCOUNT, { displayName: 'N' })).rejects.toBe(surprise);
    }
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createAccountsRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([ACCOUNT]);
  });
});
