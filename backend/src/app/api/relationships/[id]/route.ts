import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { relationshipsService } from '@/server/features/relationships/relationships.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent, ok } from '@/server/http/responses';
import { guardWrite, refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. */
export type Context = { params: Promise<{ id: string }> };

/** GET /api/relationships/:id → 200 { relationship } or 404. */
export async function GET(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const { id } = await params;
    const relationship = await relationshipsService().get(signedIn.accountId, id);
    return ok({ relationship });
  } catch (error) {
    return respondToError(error, 'Could not read the relationship.');
  }
}

/**
 * PATCH /api/relationships/:id   any of { kind, note }; the pair itself never changes
 * 200 { relationship }; 400 with issues; 404.
 */
export async function PATCH(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const relationship = await relationshipsService().update(signedIn.accountId, id, guarded.body);
    return ok({ relationship });
  } catch (error) {
    return respondToError(error, 'Could not save the change.');
  }
}

/** DELETE /api/relationships/:id → 204, or 404. */
export async function DELETE(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    const { id } = await params;
    await relationshipsService().remove(signedIn.accountId, id);
    return noContent();
  } catch (error) {
    return respondToError(error, 'Could not delete the relationship.');
  }
}
