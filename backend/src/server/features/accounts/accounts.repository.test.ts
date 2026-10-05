import { describe, expect, it, vi } from 'vitest';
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
    expect(toAccount({ id: ACCOUNT, display_name: 'Natahlia', created_at: when, updated_at: when })).toEqual({
      id: ACCOUNT,
      displayName: 'Natahlia',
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
    expect(await repo.update(ACCOUNT, 'Natahlia')).toBeNull();
  });

  it('sends the account id and the name as parameters', async () => {
    const { db, query } = fakeDb({ rows: [] });
    const repo = createAccountsRepository(db);
    await repo.get(ACCOUNT);
    expect(query.mock.calls[0]![1]).toEqual([ACCOUNT]);
    await repo.update(ACCOUNT, 'Natahlia');
    expect(query.mock.calls[1]![1]).toEqual([ACCOUNT, 'Natahlia']);
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createAccountsRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.get(ACCOUNT)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([ACCOUNT]);
  });
});
