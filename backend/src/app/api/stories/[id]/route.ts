import type { NextRequest } from 'next/server';
import { currentAccountId } from '@/server/auth/current-account';
import { storiesService } from '@/server/features/stories/stories.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent, ok } from '@/server/http/responses';
import { guardWrite, refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. */
export type Context = { params: Promise<{ id: string }> };

/** GET /api/stories/:id → 200 { story } or 404. */
export async function GET(_request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const story = await storiesService().get(currentAccountId(), id);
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
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const story = await storiesService().update(currentAccountId(), id, guarded.body);
    return ok({ story });
  } catch (error) {
    return respondToError(error, 'Could not save the change.');
  }
}

/** DELETE /api/stories/:id → 204, or 404. Real deletion; archive is the gentle option. */
export async function DELETE(request: NextRequest, { params }: Context) {
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    const { id } = await params;
    await storiesService().remove(currentAccountId(), id);
    return noContent();
  } catch (error) {
    return respondToError(error, 'Could not delete the story.');
  }
}
