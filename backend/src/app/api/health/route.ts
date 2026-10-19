import type { NextRequest } from 'next/server';
import { checkDatabase } from '@/server/db/health';
import { ok } from '@/server/http/responses';

// Always run fresh: a cached health check would be meaningless.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/health
 * 200 `ok` when the API is up. By itself it never touches the database:
 * Render probes this path every few seconds while the service is awake,
 * and a probe that queried Postgres kept Neon from ever going to sleep
 * (step 33). The database is checked only when asked:
 *
 * GET /api/health?database=true
 * 200 when the API and database are both up, 503 `degraded` when the
 * database is not. `schemaVersion` is the latest Flyway migration applied,
 * so a deploy can be checked against the database it expects.
 */
export async function GET(request: NextRequest) {
  const deep = new URL(request.url).searchParams.get('database') === 'true';
  const database = deep ? await checkDatabase() : { status: 'not asked' as const };
  const healthy = database.status !== 'down';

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
