import { describe, expect, it, vi } from 'vitest';
import { createFamilyRepository, type Queryable } from './family.repository';

/** The family repository's mapping and defaults, with a fake database; the SQL is proven against Postgres. */
const OWNER = '00000000-0000-4000-8000-000000000001';
const MUM = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(...results: unknown[]) {
  const query = vi.fn();
  for (const result of results) query.mockResolvedValueOnce(result);
  query.mockResolvedValue({ rows: [], rowCount: 0 });
  return { db: { query } as unknown as Queryable, query };
}

describe('the family repository with a fake database', () => {
  it('maps members and invites to camelCase with ISO dates', async () => {
    const when = new Date('2026-10-05T09:00:00Z');
    const { db } = fakeDb(
      {
        rows: [
          {
            id: OWNER,
            display_name: 'Rick',
            email: 'r@example.com',
            is_owner: true,
            created_at: when,
            last_signed_in_at: when,
          },
          {
            id: MUM,
            display_name: 'Mum',
            email: 'm@example.com',
            is_owner: false,
            created_at: when,
            last_signed_in_at: null,
          },
        ],
      },
      {
        rows: [
          {
            id: 'i1',
            purpose: 'reset',
            note: '',
            for_account_id: MUM,
            for_name: 'Mum',
            expires_at: when,
            created_at: when,
          },
        ],
      },
    );
    const repo = createFamilyRepository(db);
    expect(await repo.members()).toEqual([
      {
        id: OWNER,
        displayName: 'Rick',
        email: 'r@example.com',
        isOwner: true,
        joinedAt: when.toISOString(),
        lastSignedInAt: when.toISOString(),
      },
      {
        id: MUM,
        displayName: 'Mum',
        email: 'm@example.com',
        isOwner: false,
        joinedAt: when.toISOString(),
        lastSignedInAt: null,
      },
    ]);
    expect(await repo.pendingInvites(OWNER)).toEqual([
      {
        id: 'i1',
        purpose: 'reset',
        note: '',
        forAccountId: MUM,
        forName: 'Mum',
        expiresAt: when.toISOString(),
        createdAt: when.toISOString(),
      },
    ]);
  });

  it('answers no owner, no invite made, nothing cancelled and no size when the database says nothing', async () => {
    const { db, query } = fakeDb({ rows: [] }, { rows: [] }, { rowCount: null }, { rows: [] });
    const repo = createFamilyRepository(db);
    expect(await repo.isOwner(OWNER)).toBe(false);
    expect(
      await repo.createInvite(OWNER, { purpose: 'reset', note: '', forAccountId: MUM }, 'h'.repeat(64)),
    ).toBeNull();
    expect(query.mock.calls[1]![1]).toEqual([OWNER, 'reset', MUM, '', 'h'.repeat(64), 7]);
    expect(await repo.cancelInvite(OWNER, 'i1')).toBe(false);
    expect(await repo.storageBytes()).toBe(0);
  });

  it('reads the database’s size from the text Postgres gives a bigint as', async () => {
    const { db } = fakeDb({ rows: [{ bytes: '8388608' }] }, { rows: [{ is_owner: true }] }, { rowCount: 1 });
    const repo = createFamilyRepository(db);
    expect(await repo.storageBytes()).toBe(8_388_608);
    expect(await repo.isOwner(OWNER)).toBe(true);
    expect(await repo.cancelInvite(OWNER, 'i1')).toBe(true);
  });

  it('uses the shared pool when not given a database', async () => {
    expect(await createFamilyRepository().members()).toEqual([]);
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
  });
});
