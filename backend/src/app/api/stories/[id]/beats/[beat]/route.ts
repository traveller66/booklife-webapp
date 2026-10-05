import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { beatsService } from '@/server/features/beats/beats.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent, ok } from '@/server/http/responses';
import { guardWrite, refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. `id` is the story's, `beat` one of the fifteen keys. */
export type Context = { params: Promise<{ id: string; beat: string }> };

/**
 * PUT /api/stories/:id/beats/:beat   { note?, sceneId? }   makes the beat's row, or changes the fields given
 * 200 { beat }; 400 with issues (an empty body, a scene not in this story); 404 for no such story or beat.
 */
export async function PUT(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id, beat } = await params;
    const saved = await beatsService().save(signedIn.accountId, id, beat, guarded.body);
    return ok({ beat: saved });
  } catch (error) {
    return respondToError(error, 'Could not save the beat.');
  }
}

/** DELETE /api/stories/:id/beats/:beat → 204, or 404. Clears the note and the scene; the beat itself stays on the sheet. */
export async function DELETE(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    const { id, beat } = await params;
    await beatsService().remove(signedIn.accountId, id, beat);
    return noContent();
  } catch (error) {
    return respondToError(error, 'Could not clear the beat.');
  }
}
