import { describe, expect, it, vi } from 'vitest';
import { checkDatabase, describeError, readSchemaVersion, type Queryable } from './health';

function fakePool(handler: (sql: string) => unknown): Queryable {
  return { query: vi.fn(async (sql: string) => handler(sql)) } as unknown as Queryable;
}

describe('checkDatabase', () => {
  it('reports up, the round-trip time and the latest Flyway version', async () => {
    const pool = fakePool((sql) =>
      sql.includes('flyway_schema_history') ? { rows: [{ version: '3' }] } : { rows: [] },
    );
    const health = await checkDatabase(pool);
    expect(health).toMatchObject({ status: 'up', schemaVersion: '3' });
    expect(health.status === 'up' && health.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('reports up with no schema version when Flyway has never run', async () => {
    const pool = fakePool((sql) => {
      if (sql.includes('flyway_schema_history'))
        throw new Error('relation "flyway_schema_history" does not exist');
      return { rows: [] };
    });
    expect(await checkDatabase(pool)).toMatchObject({ status: 'up', schemaVersion: null });
  });

  it('reports down with the reason when the database cannot be reached', async () => {
    const pool = fakePool(() => {
      throw new Error('connect ECONNREFUSED 127.0.0.1:5434');
    });
    expect(await checkDatabase(pool)).toEqual({
      status: 'down',
      error: 'connect ECONNREFUSED 127.0.0.1:5434',
    });
  });

  it('asks Flyway for the latest successful version only', async () => {
    const pool = fakePool(() => ({ rows: [{ version: '2' }] }));
    expect(await readSchemaVersion(pool)).toBe('2');
    const sql = (pool.query as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string;
    expect(sql).toMatch(/WHERE success AND version IS NOT NULL/);
    expect(sql).toMatch(/ORDER BY installed_rank DESC/);
    expect(sql).toMatch(/LIMIT 1/);
  });

  it('returns null when the history table is empty', async () => {
    expect(await readSchemaVersion(fakePool(() => ({ rows: [] })))).toBeNull();
  });
});

describe('describeError', () => {
  it('says only "unavailable" in production, whatever happened', () => {
    expect(describeError(new Error('password authentication failed for user "booklife"'), 'production')).toBe(
      'unavailable',
    );
    expect(describeError('anything', 'production')).toBe('unavailable');
  });

  it('gives the message in development', () => {
    expect(describeError(new Error('boom'), 'development')).toBe('boom');
  });

  it('digs into an AggregateError whose own message is empty', () => {
    const aggregate = new AggregateError([new Error('IPv4 refused'), new Error('IPv6 refused')], '');
    expect(describeError(aggregate, 'development')).toBe('Error: IPv4 refused; Error: IPv6 refused');
  });

  it('falls back to the error name, then to String()', () => {
    expect(describeError(new TypeError(''), 'development')).toBe('TypeError');
    expect(describeError(42, 'development')).toBe('42');
  });

  it('reads NODE_ENV when not told', () => {
    expect(describeError(new Error('x'))).toBe('x'); // tests run with NODE_ENV=test
  });
});
