import type { NextRequest } from 'next/server';
import { currentAccountId } from '@/server/auth/current-account';
import { chaptersService } from '@/server/features/chapters/chapters.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. `id` is the story's. */
export type Context = { params: Promise<{ id: string }> };

/**
 * GET /api/stories/:id/manuscript   every chapter in order, each with its scenes in order (no prose)
 * 200 { chapters: ManuscriptChapter[] }; 404 when the story is not this account's.
 */
export async function GET(_request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const chapters = await chaptersService().manuscript(currentAccountId(), id);
    return ok({ chapters });
  } catch (error) {
    return respondToError(error, 'Could not read the manuscript.');
  }
}
