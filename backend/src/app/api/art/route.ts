import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { artService } from '@/server/features/art/art.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardUpload } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/art?storyId=&characterId=&kind=   the writer's pictures, each filter optional.
 * Newest first; with a story, its picture-book pages first, in order.
 * 200 { pictures, more } (at most 500; `more` when there were others); 400 when a filter is malformed.
 */
export async function GET(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const { art, more } = await artService().list(signedIn.accountId, query);
    return ok({ pictures: art, more });
  } catch (error) {
    return respondToError(error, 'Could not read Art Grab.');
  }
}

/**
 * POST /api/art   multipart/form-data: file, and optionally title, altText, kind, storyId, characterId
 * 201 { picture } with Location; 400 with issues when a field is wrong or the file is not a picture
 * it can keep; 411, 413, 415 for a form that is not one, too large, or says nothing of its size.
 */
export async function POST(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardUpload(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const picture = await artService().create(signedIn.accountId, guarded.upload);
    return ok({ picture }, { status: 201, headers: { Location: `/api/art/${picture.id}` } });
  } catch (error) {
    return respondToError(error, 'Could not save the picture.');
  }
}
