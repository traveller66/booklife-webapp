import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { scenesService } from '@/server/features/scenes/scenes.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. `id` is the chapter's. */
export type Context = { params: Promise<{ id: string }> };

/**
 * PUT /api/chapters/:id/scenes/order   { order: [sceneId, ...] }   every scene of the chapter, in the new order
 * 200 { scenes } (the chapter's scenes, renumbered, no prose); 400 with issues when the list is not
 * exactly the chapter's scenes; 404 for no such chapter.
 */
export async function PUT(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const scenes = await scenesService().reorder(signedIn.accountId, id, guarded.body);
    return ok({ scenes });
  } catch (error) {
    return respondToError(error, 'Could not reorder the scenes.');
  }
}
