import { describe, expect, it, vi } from 'vitest';
import { AuthError } from './auth.errors';
import { createAuthRepository, type Queryable } from './auth.repository';

/**
 * The repository's own logic, with a fake database: what each statement is
 * given, what an empty answer becomes, and the translation of Postgres's
 * refusals. The SQL itself is proven in auth.repository.integration.test.ts.
 */
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const HASH = 'h'.repeat(64);

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(...results: unknown[]) {
  const query = vi.fn();
  for (const result of results) query.mockResolvedValueOnce(result);
  query.mockResolvedValue({ rows: [], rowCount: 0 });
  return { db: { query } as unknown as Queryable, query };
}

function refusal(code: string, constraint?: string) {
  return Object.assign(new Error(`refused by ${constraint ?? code}`), { code, constraint });
}

describe('the auth repository with a fake database', () => {
  it('answers no owner, no account and no session when the database has none', async () => {
    const { db } = fakeDb();
    const repo = createAuthRepository(db);
    expect(await repo.ownerExists()).toBe(false);
    expect(await repo.claim(ID, 'R', 'r@example.com', 'x')).toBeNull();
    expect(await repo.join(HASH, 'M', 'm@example.com', 'x')).toBeNull();
    expect(await repo.findSignIn('r@example.com')).toBeNull();
    expect(await repo.accountForSession(HASH)).toBeNull();
    expect(await repo.inviteInfo(HASH)).toBeNull();
    expect(await repo.reset(HASH, 'x')).toBeNull();
    expect(await repo.deleteExpiredSessions()).toBe(0);
  });

  it('maps rows to what the service sees, and counts swept sessions even without a row count', async () => {
    const expires = new Date('2026-10-12T09:00:00Z');
    const { db } = fakeDb(
      { rows: [{ exists: true }] },
      { rows: [{ id: ID, password_hash: 'scrypt$x' }] },
      { rows: [{ purpose: 'reset', from_name: 'Rick', for_name: 'Mum', expires_at: expires }] },
      { rowCount: 3 },
      { rowCount: null },
    );
    const repo = createAuthRepository(db);
    expect(await repo.ownerExists()).toBe(true);
    expect(await repo.findSignIn('m@example.com')).toEqual({ id: ID, passwordHash: 'scrypt$x' });
    expect(await repo.inviteInfo(HASH)).toEqual({
      purpose: 'reset',
      fromName: 'Rick',
      forName: 'Mum',
      expiresAt: '2026-10-12T09:00:00.000Z',
    });
    expect(await repo.deleteExpiredSessions()).toBe(3);
    expect(await repo.deleteExpiredSessions()).toBe(0);
  });

  it('gives each statement its values as parameters, the session thirty days', async () => {
    const { db, query } = fakeDb();
    const repo = createAuthRepository(db);
    await repo.createSession(ID, HASH);
    expect(query.mock.calls[0]![1]).toEqual([ID, HASH, 30]);
    await repo.markSignedIn(ID);
    await repo.deleteSession(HASH);
    expect(query.mock.calls.slice(1).map((call) => call[1])).toEqual([[ID], [HASH]]);
  });

  it('turns a second account for an email, or a second owner, into their own errors', async () => {
    const cases = [
      [refusal('23505', 'accounts_email_key'), 'email_taken'],
      [refusal('23505', 'accounts_one_owner_idx'), 'invite_needed'],
    ] as const;
    for (const [error, code] of cases) {
      const { db, query } = fakeDb();
      query.mockRejectedValue(error);
      const repo = createAuthRepository(db);
      for (const attempt of [
        repo.claim(ID, 'R', 'r@example.com', 'x'),
        repo.join(HASH, 'M', 'm@example.com', 'x'),
      ]) {
        const caught = await attempt.catch((thrown: unknown) => thrown);
        expect(caught).toBeInstanceOf(AuthError);
        expect((caught as AuthError).code).toBe(code);
      }
    }
  });

  it('lets every other database error through untouched', async () => {
    const { db, query } = fakeDb();
    const repo = createAuthRepository(db);
    for (const other of [
      refusal('23505', 'sessions_token_hash_key'),
      refusal('23514', 'accounts_email_check'),
      new Error('gone'),
    ]) {
      query.mockRejectedValueOnce(other);
      await expect(repo.join(HASH, 'M', 'm@example.com', 'x')).rejects.toBe(other);
    }
    query.mockRejectedValueOnce('not even an Error');
    await expect(repo.claim(ID, 'R', 'r@example.com', 'x')).rejects.toBe('not even an Error');
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createAuthRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.accountForSession(HASH)).toBeNull();
    expect(sharedPool.query.mock.calls[0]![1]).toEqual([HASH]);
  });
});
