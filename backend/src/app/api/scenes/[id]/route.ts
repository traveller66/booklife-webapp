import type { NextRequest } from 'next/server';
import { currentAccountId } from '@/server/auth/current-account';
import { scenesService } from '@/server/features/scenes/scenes.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent, ok } from '@/server/http/responses';
import { guardWrite, refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. */
export type Context = { params: Promise<{ id: string }> };

/** GET /api/scenes/:id → 200 { scene } (prose included) or 404. */
export async function GET(_request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const scene = await scenesService().get(currentAccountId(), id);
    return ok({ scene });
  } catch (error) {
    return respondToError(error, 'Could not read the scene.');
  }
}

/**
 * PATCH /api/scenes/:id   any of { title, summary, goal, location, povCharacterId, tension, body, chapterId }
 * 200 { scene }; 400 with issues (a chapter or character not in this story among them); 404.
 * `chapterId` moves the scene to the end of that chapter.
 */
export async function PATCH(request: NextRequest, { params }: Context) {
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const scene = await scenesService().update(currentAccountId(), id, guarded.body);
    return ok({ scene });
  } catch (error) {
    return respondToError(error, 'Could not save the change.');
  }
}

/** DELETE /api/scenes/:id → 204, or 404. Real deletion; a scene has no put-away. */
export async function DELETE(request: NextRequest, { params }: Context) {
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    const { id } = await params;
    await scenesService().remove(currentAccountId(), id);
    return noContent();
  } catch (error) {
    return respondToError(error, 'Could not delete the scene.');
  }
}
