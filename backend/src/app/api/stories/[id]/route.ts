import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { storiesService } from '@/server/features/stories/stories.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent, ok } from '@/server/http/responses';
import { guardWrite, refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. */
export type Context = { params: Promise<{ id: string }> };

/** GET /api/stories/:id → 200 { story } or 404. */
export async function GET(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const { id } = await params;
    const story = await storiesService().get(signedIn.accountId, id);
    return ok({ story });
  } catch (error) {
    return respondToError(error, 'Could not read the story.');
  }
}

/**
 * PATCH /api/stories/:id   any of { title, kind, status, synopsis, worldId, archived }
 * 200 { story }; 400 with issues; 404.
 */
export async function PATCH(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const story = await storiesService().update(signedIn.accountId, id, guarded.body);
    return ok({ story });
  } catch (error) {
    return respondToError(error, 'Could not save the change.');
  }
}

/**
 * DELETE /api/stories/:id[?characters=keep|delete] → 204, or 404; 400 for a
 * choice that is not one. Real deletion; archive is the gentle option. The
 * cast is kept, as sketches, unless the query says to delete them too (V13).
 */
export async function DELETE(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    const { id } = await params;
    const query = Object.fromEntries(new URL(request.url).searchParams);
    await storiesService().remove(signedIn.accountId, id, query);
    return noContent();
  } catch (error) {
    return respondToError(error, 'Could not delete the story.');
  }
}
