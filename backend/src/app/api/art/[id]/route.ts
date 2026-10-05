import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { artService } from '@/server/features/art/art.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent, ok } from '@/server/http/responses';
import { guardWrite, refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. */
export type Context = { params: Promise<{ id: string }> };

/** GET /api/art/:id → 200 { picture } (with the world entries that show it), or 404. */
export async function GET(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const { id } = await params;
    const picture = await artService().get(signedIn.accountId, id);
    return ok({ picture });
  } catch (error) {
    return respondToError(error, 'Could not read the picture.');
  }
}

/**
 * PATCH /api/art/:id   any of { title, altText, kind, storyId, characterId }
 * 200 { picture }; 400 with issues; 404.
 */
export async function PATCH(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const picture = await artService().update(signedIn.accountId, id, guarded.body);
    return ok({ picture });
  } catch (error) {
    return respondToError(error, 'Could not save the change.');
  }
}

/** DELETE /api/art/:id → 204, or 404. Real deletion: the file goes too. */
export async function DELETE(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    const { id } = await params;
    await artService().remove(signedIn.accountId, id);
    return noContent();
  } catch (error) {
    return respondToError(error, 'Could not delete the picture.');
  }
}
