import type { NextRequest } from 'next/server';
import { currentAccountId } from '@/server/auth/current-account';
import { worldsService } from '@/server/features/worlds/worlds.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/worlds   every world of the writer, newest edit first
 * 200 { worlds: World[] }
 */
export async function GET() {
  try {
    const worlds = await worldsService().list(currentAccountId());
    return ok({ worlds });
  } catch (error) {
    return respondToError(error, 'Could not read the worlds.');
  }
}

/**
 * POST /api/worlds   { name, description?, rules? }
 * 201 { world } with Location; 400 with issues when the body is wrong.
 */
export async function POST(request: NextRequest) {
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const world = await worldsService().create(currentAccountId(), guarded.body);
    return ok({ world }, { status: 201, headers: { Location: `/api/worlds/${world.id}` } });
  } catch (error) {
    return respondToError(error, 'Could not save the world.');
  }
}
