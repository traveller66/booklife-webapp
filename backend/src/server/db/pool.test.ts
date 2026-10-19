import { afterEach, describe, expect, it, vi } from 'vitest';

const { PoolMock } = vi.hoisted(() => ({
  PoolMock: vi.fn(function Pool(this: { end: () => Promise<void> }) {
    this.end = vi.fn(async () => {});
  }),
}));
vi.mock('pg', () => ({ Pool: PoolMock }));

import { closePool, getPool } from './pool';

describe('getPool', () => {
  afterEach(async () => {
    await closePool();
    PoolMock.mockClear();
  });

  it('opens one pool from DATABASE_URL and reuses it', () => {
    process.env.DATABASE_URL = 'postgresql://u:p@localhost:5434/booklife';
    const first = getPool();
    const second = getPool();
    expect(second).toBe(first);
    expect(PoolMock).toHaveBeenCalledTimes(1);
  });

  it('bounds the pool and times out slow connections and queries', () => {
    process.env.DATABASE_URL = 'postgresql://u:p@localhost:5434/booklife';
    getPool();
    expect(PoolMock).toHaveBeenCalledWith({
      connectionString: 'postgresql://u:p@localhost:5434/booklife',
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
      statement_timeout: 10_000,
    });
  });

  it('refuses to start without a connection string', () => {
    expect(() => getPool()).toThrow(/DATABASE_URL/);
    expect(PoolMock).not.toHaveBeenCalled();
  });

  it('closes and forgets the pool, so the next call opens a fresh one', async () => {
    process.env.DATABASE_URL = 'postgresql://u:p@localhost:5434/booklife';
    const first = getPool();
    await closePool();
    expect((first as unknown as { end: ReturnType<typeof vi.fn> }).end).toHaveBeenCalled();
    expect(getPool()).not.toBe(first);
    await expect(closePool()).resolves.toBeUndefined();
    await expect(closePool()).resolves.toBeUndefined(); // nothing open: still fine
  });
});
