import { checkDatabase } from '@/server/db/health';
import { ok } from '@/server/http/responses';

// Always run fresh: a cached health check would be meaningless.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/health
 * 200 when the API and database are both up, 503 when the database is not.
 * Hosts can poll this to know the service is healthy. `schemaVersion` is the
 * latest Flyway migration applied, so a deploy can be checked against the
 * database it expects.
 */
export async function GET() {
  const database = await checkDatabase();
  const healthy = database.status === 'up';

  return ok(
    {
      status: healthy ? 'ok' : 'degraded',
      service: 'booklife-backend',
      version: process.env.npm_package_version ?? 'unknown',
      time: new Date().toISOString(),
      checks: { database },
    },
    { status: healthy ? 200 : 503 },
  );
}
