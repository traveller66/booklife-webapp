import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { entriesService } from '@/server/features/world-entries/world-entries.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent, ok } from '@/server/http/responses';
import { guardWrite, refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. */
export type Context = { params: Promise<{ id: string }> };

/** GET /api/entries/:id → 200 { entry } (with its write-up), or 404. */
export async function GET(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const { id } = await params;
    const entry = await entriesService().get(signedIn.accountId, id);
    return ok({ entry });
  } catch (error) {
    return respondToError(error, 'Could not read the entry.');
  }
}

/**
 * PATCH /api/entries/:id   any of { kind, name, summary, body, parentId }
 * 200 { entry }; 400 with issues (a parent in another world, a move inside
 * itself); 404.
 */
export async function PATCH(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const entry = await entriesService().update(signedIn.accountId, id, guarded.body);
    return ok({ entry });
  } catch (error) {
    return respondToError(error, 'Could not save the change.');
  }
}

/**
 * DELETE /api/entries/:id → 204, or 404. Real deletion; what was inside the
 * entry moves up to the top of the world.
 */
export async function DELETE(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    const { id } = await params;
    await entriesService().remove(signedIn.accountId, id);
    return noContent();
  } catch (error) {
    return respondToError(error, 'Could not delete the entry.');
  }
}
