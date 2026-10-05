import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { familyService } from '@/server/features/family/family.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent } from '@/server/http/responses';
import { refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. */
export type Context = { params: Promise<{ id: string }> };

/** DELETE /api/family/invites/:id → 204 when a waiting link is cancelled; 401, 403, 404. */
export async function DELETE(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    const { id } = await params;
    await familyService().cancel(signedIn.accountId, id);
    return noContent();
  } catch (error) {
    return respondToError(error, 'Could not cancel the link.');
  }
}
