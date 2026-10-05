import { describe, expect, it, vi } from 'vitest';
import { createGoalsRepository, toSettings, type Queryable } from './goals.repository';

/**
 * The repository's own logic, with a fake database: row mapping, the
 * parameters sent, and the default pool. The SQL itself is proven in
 * goals.repository.integration.test.ts against a real Postgres.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000001';

const sharedPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
vi.mock('@/server/db/pool', () => ({ getPool: () => sharedPool }));

function fakeDb(result: unknown) {
  const query = vi.fn().mockResolvedValue(result);
  return { db: { query } as unknown as Queryable, query };
}

describe('toSettings', () => {
  it('turns a row into camelCase', () => {
    expect(
      toSettings({ today: '2026-10-05', time_zone: 'UTC', daily_word_target: 500, weekly_word_target: null }),
    ).toEqual({ today: '2026-10-05', timeZone: 'UTC', dailyTarget: 500, weeklyTarget: null });
  });
});

describe('the repository with a fake database', () => {
  it('returns null settings, no days and no streak when there are no rows', async () => {
    const { db } = fakeDb({ rows: [] });
    const repo = createGoalsRepository(db);
    expect(await repo.settings(ACCOUNT)).toBeNull();
    expect(await repo.days(ACCOUNT, '2026-09-06', '2026-10-05')).toEqual([]);
    expect(await repo.streak(ACCOUNT, '2026-10-05', 1)).toBe(0);
  });

  it('passes the days and the streak through as Postgres counted them', async () => {
    const days = [{ day: '2026-10-05', words: 12 }];
    expect(await createGoalsRepository(fakeDb({ rows: days }).db).days(ACCOUNT, 'a', 'b')).toEqual(days);
    expect(await createGoalsRepository(fakeDb({ rows: [{ streak: 4 }] }).db).streak(ACCOUNT, 'a', 1)).toBe(4);
  });

  it('sends every value as a parameter, and says which targets to set', async () => {
    const { db, query } = fakeDb({ rows: [], rowCount: 1 });
    const repo = createGoalsRepository(db);
    await repo.settings(ACCOUNT);
    expect(query.mock.calls[0]![1]).toEqual([ACCOUNT]);
    await repo.days(ACCOUNT, '2026-09-06', '2026-10-05');
    expect(query.mock.calls[1]![1]).toEqual([ACCOUNT, '2026-09-06', '2026-10-05']);
    await repo.streak(ACCOUNT, '2026-10-05', 500);
    expect(query.mock.calls[2]![1]).toEqual([ACCOUNT, '2026-10-05', 500]);
    expect(await repo.updateTargets(ACCOUNT, { dailyTarget: 500 })).toBe(true);
    expect(query.mock.calls[3]![1]).toEqual([ACCOUNT, true, 500, false, null]);
    await repo.updateTargets(ACCOUNT, { weeklyTarget: null });
    expect(query.mock.calls[4]![1]).toEqual([ACCOUNT, false, null, true, null]);
    await repo.updateTargets(ACCOUNT, { dailyTarget: null, weeklyTarget: 3000 });
    expect(query.mock.calls[5]![1]).toEqual([ACCOUNT, true, null, true, 3000]);
  });

  it('says false when no account was updated, whether or not the driver gave a count', async () => {
    expect(
      await createGoalsRepository(fakeDb({ rows: [], rowCount: 0 }).db).updateTargets(ACCOUNT, {
        dailyTarget: 1,
      }),
    ).toBe(false);
    expect(
      await createGoalsRepository(fakeDb({ rows: [], rowCount: null }).db).updateTargets(ACCOUNT, {
        dailyTarget: 1,
      }),
    ).toBe(false);
  });

  it('uses the shared pool when not given a database, and only at the first query', async () => {
    const repo = createGoalsRepository();
    expect(sharedPool.query).not.toHaveBeenCalled();
    expect(await repo.settings(ACCOUNT)).toBeNull();
    expect(sharedPool.query).toHaveBeenCalledTimes(1);
  });
});
