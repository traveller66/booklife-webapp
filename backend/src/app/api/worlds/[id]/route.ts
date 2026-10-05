import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { worldsService } from '@/server/features/worlds/worlds.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent, ok } from '@/server/http/responses';
import { guardWrite, refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. */
export type Context = { params: Promise<{ id: string }> };

/** GET /api/worlds/:id → 200 { world, stories } (the stories set in it), or 404. */
export async function GET(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const { id } = await params;
    const { world, stories } = await worldsService().get(signedIn.accountId, id);
    return ok({ world, stories });
  } catch (error) {
    return respondToError(error, 'Could not read the world.');
  }
}

/**
 * PATCH /api/worlds/:id   any of { name, description, rules }
 * 200 { world }; 400 with issues; 404.
 */
export async function PATCH(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const world = await worldsService().update(signedIn.accountId, id, guarded.body);
    return ok({ world });
  } catch (error) {
    return respondToError(error, 'Could not save the change.');
  }
}

/**
 * DELETE /api/worlds/:id → 204, or 404. Real deletion: everything inside the
 * world goes with it; its stories stay on the shelf with no world set.
 */
export async function DELETE(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    const { id } = await params;
    await worldsService().remove(signedIn.accountId, id);
    return noContent();
  } catch (error) {
    return respondToError(error, 'Could not delete the world.');
  }
}
