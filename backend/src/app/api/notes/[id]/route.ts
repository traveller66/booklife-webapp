import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { notesService } from '@/server/features/notes/notes.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent, ok } from '@/server/http/responses';
import { guardWrite, refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. */
export type Context = { params: Promise<{ id: string }> };

/** GET /api/notes/:id → 200 { note }, or 404. */
export async function GET(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const { id } = await params;
    const note = await notesService().get(signedIn.accountId, id);
    return ok({ note });
  } catch (error) {
    return respondToError(error, 'Could not read the note.');
  }
}

/**
 * PATCH /api/notes/:id   any of { title, body, source, tags, storyId }
 * 200 { note }; 400 with issues; 404.
 */
export async function PATCH(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const note = await notesService().update(signedIn.accountId, id, guarded.body);
    return ok({ note });
  } catch (error) {
    return respondToError(error, 'Could not save the change.');
  }
}

/** DELETE /api/notes/:id → 204, or 404. Real deletion. */
export async function DELETE(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    const { id } = await params;
    await notesService().remove(signedIn.accountId, id);
    return noContent();
  } catch (error) {
    return respondToError(error, 'Could not delete the note.');
  }
}
