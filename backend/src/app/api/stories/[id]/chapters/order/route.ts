import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { chaptersService } from '@/server/features/chapters/chapters.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. `id` is the story's. */
export type Context = { params: Promise<{ id: string }> };

/**
 * PUT /api/stories/:id/chapters/order   { order: [chapterId, ...] }   every chapter, in the new order
 * 200 { chapters } (the manuscript, renumbered); 400 with issues when the list is not exactly the
 * story's chapters; 404 for no such story.
 */
export async function PUT(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const chapters = await chaptersService().reorder(signedIn.accountId, id, guarded.body);
    return ok({ chapters });
  } catch (error) {
    return respondToError(error, 'Could not reorder the chapters.');
  }
}
