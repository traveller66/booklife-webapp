import type { Pool } from 'pg';
import { getPool } from './pool';

export type DatabaseHealth =
  { status: 'up'; latencyMs: number; schemaVersion: string | null } | { status: 'down'; error: string };

/** The subset of a pg Pool the health check needs; tests pass a fake. */
export type Queryable = Pick<Pool, 'query'>;

/** Pings Postgres and reports the latest Flyway migration version applied. */
export async function checkDatabase(pool: Queryable = getPool()): Promise<DatabaseHealth> {
  const started = performance.now();
  try {
    await pool.query('SELECT 1');
    const latencyMs = Math.round(performance.now() - started);
    return { status: 'up', latencyMs, schemaVersion: await readSchemaVersion(pool) };
  } catch (error) {
    return { status: 'down', error: describeError(error) };
  }
}

/** Latest successful Flyway version, or null if migrations have never run. */
export async function readSchemaVersion(pool: Queryable): Promise<string | null> {
  try {
    const result = await pool.query<{ version: string }>(
      `SELECT version
         FROM flyway_schema_history
        WHERE success AND version IS NOT NULL
        ORDER BY installed_rank DESC
        LIMIT 1`,
    );
    return result.rows[0]?.version ?? null;
  } catch {
    return null; // table doesn't exist yet: Flyway hasn't run against this database
  }
}

/** Detailed errors help locally; in production the health check stays vague on purpose. */
export function describeError(error: unknown, nodeEnv: string | undefined = process.env.NODE_ENV): string {
  if (nodeEnv === 'production') return 'unavailable';
  if (error instanceof Error) {
    // AggregateError (e.g. IPv4 + IPv6 both refused) has an empty message but useful children.
    const inner = error instanceof AggregateError ? error.errors.map(String).join('; ') : '';
    return error.message || inner || error.name;
  }
  return String(error);
}
