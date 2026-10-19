import { Pool } from 'pg';
import { getEnv } from '@/server/config/env';

/**
 * One shared Postgres connection pool for the whole backend.
 *
 * Stored on globalThis so Next.js hot-reloading in development reuses it
 * instead of opening a new pool on every code change.
 *
 * The schema itself is owned by Flyway (backend/db/migration). Never create or
 * alter tables from application code; add a migration file instead.
 *
 * Every query goes through pg's parameter binding ($1, $2, ...). Repositories
 * never build SQL from strings; a test in src/server/db/sql-hygiene.test.ts
 * fails the build if one does.
 */

const globalForDb = globalThis as typeof globalThis & { booklifePool?: Pool };

export function getPool(): Pool {
  if (!globalForDb.booklifePool) {
    const { DATABASE_URL } = getEnv();
    globalForDb.booklifePool = new Pool({
      connectionString: DATABASE_URL,
      max: 5, // plenty for one writer; hosted free tiers limit connections
      idleTimeoutMillis: 30_000,
      // Long enough for Neon to wake a suspended compute (a few seconds) rather than fail the first request after a quiet spell (step 33).
      connectionTimeoutMillis: 15_000,
      // A query that runs this long is a bug, not a wait.
      statement_timeout: 10_000,
    });
  }
  return globalForDb.booklifePool;
}

/** Closes the pool and forgets it. For tests and graceful shutdown. */
export async function closePool(): Promise<void> {
  const pool = globalForDb.booklifePool;
  globalForDb.booklifePool = undefined;
  await pool?.end();
}
