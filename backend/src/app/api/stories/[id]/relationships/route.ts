import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { relationshipsService } from '@/server/features/relationships/relationships.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. `id` is the story's. */
export type Context = { params: Promise<{ id: string }> };

/**
 * GET /api/stories/:id/relationships   every tie in one story, with both names
 * 200 { relationships: Relationship[] }; 404 when the story is not this account's.
 */
export async function GET(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const { id } = await params;
    const relationships = await relationshipsService().list(signedIn.accountId, id);
    return ok({ relationships });
  } catch (error) {
    return respondToError(error, 'Could not read the relationships.');
  }
}

/**
 * POST /api/stories/:id/relationships   { characterA, characterB, kind?, note? }
 * 201 { relationship } with Location; 400 with issues (bad body, a character not in
 * this story, the pair already linked); 404 for no such story.
 */
export async function POST(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const relationship = await relationshipsService().create(signedIn.accountId, id, guarded.body);
    return ok(
      { relationship },
      { status: 201, headers: { Location: `/api/relationships/${relationship.id}` } },
    );
  } catch (error) {
    return respondToError(error, 'Could not save the relationship.');
  }
}
