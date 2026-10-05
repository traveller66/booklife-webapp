import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { artService } from '@/server/features/art/art.service';
import { respondToError } from '@/server/http/feature-errors';
import { picture } from '@/server/http/responses';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. */
export type Context = { params: Promise<{ id: string }> };

/** GET /api/art/:id/image → 200 the picture as kept (WebP, kept by the browser a year), or 404. */
export async function GET(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const { id } = await params;
    const file = await artService().file(signedIn.accountId, id, false);
    return picture(file.bytes, file.mimeType);
  } catch (error) {
    return respondToError(error, 'Could not read the picture.');
  }
}
