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
 * POST /api/stories/:id/chapters   { title?, summary? }   appends a chapter
 * 201 { chapter } with Location; 400 with issues when the body is wrong; 404 for no such story.
 * The list itself is read through /api/stories/:id/manuscript.
 */
export async function POST(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const chapter = await chaptersService().create(signedIn.accountId, id, guarded.body);
    return ok({ chapter }, { status: 201, headers: { Location: `/api/chapters/${chapter.id}` } });
  } catch (error) {
    return respondToError(error, 'Could not save the chapter.');
  }
}
