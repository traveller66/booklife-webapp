import { Pool } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { checkDatabase } from './health';

/**
 * Runs against a real Postgres when TEST_DATABASE_URL is set (the Docker
 * database locally: postgresql://booklife:booklife_local@localhost:5434/booklife;
 * a service container in CI). Skipped otherwise, so `npm run check` never
 * needs a database to pass.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('checkDatabase against a real Postgres', () => {
  const pool = new Pool({ connectionString: url, max: 1 });

  afterAll(async () => {
    await pool.end();
  });

  it('is up, answers quickly, and knows the schema version Flyway applied', async () => {
    const health = await checkDatabase(pool);
    expect(health.status).toBe('up');
    if (health.status !== 'up') return;
    expect(health.latencyMs).toBeLessThan(2000);
    // Flyway has run (the compose file runs it on db:up) → a version string; or null on an empty database.
    expect(health.schemaVersion === null || /^\d+$/.test(health.schemaVersion)).toBe(true);
  });
});
