import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { artService } from '@/server/features/art/art.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. `id` is the story's. */
export type Context = { params: Promise<{ id: string }> };

/**
 * PUT /api/stories/:id/pages/order   { order: [pictureId, ...] }   every picture-book page, in the new order
 * 200 { pages } (renumbered); 400 with issues when the list is not exactly the story's pages;
 * 404 for no such story.
 */
export async function PUT(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const pages = await artService().reorderPages(signedIn.accountId, id, guarded.body);
    return ok({ pages });
  } catch (error) {
    return respondToError(error, 'Could not reorder the pages.');
  }
}
