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
 * POST /api/chapters/:id/scenes   { title?, summary?, goal?, location?, povCharacterId?, tension?, body? }
 * 201 { scene } with Location; 400 with issues when the body is wrong (a point-of-view character
 * not in this story among them); 404 for no such chapter.
 * The list itself is read through /api/stories/:id/manuscript.
 */
export async function POST(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const scene = await scenesService().create(signedIn.accountId, id, guarded.body);
    return ok({ scene }, { status: 201, headers: { Location: `/api/scenes/${scene.id}` } });
  } catch (error) {
    return respondToError(error, 'Could not save the scene.');
  }
}
