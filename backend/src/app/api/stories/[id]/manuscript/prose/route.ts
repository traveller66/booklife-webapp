import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { chaptersService } from '@/server/features/chapters/chapters.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. `id` is the story's. */
export type Context = { params: Promise<{ id: string }> };

/**
 * GET /api/stories/:id/manuscript/prose   every chapter in order, each with its scenes' prose in order
 * 200 { chapters: ProseChapter[] }; 404 when the story is not this account's.
 * The website turns it into a file the writer keeps; nothing is written.
 */
export async function GET(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const { id } = await params;
    const chapters = await chaptersService().prose(signedIn.accountId, id);
    return ok({ chapters });
  } catch (error) {
    return respondToError(error, 'Could not read the manuscript.');
  }
}
