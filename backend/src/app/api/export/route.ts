import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { exportService } from '@/server/features/export/export.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/export?target=story&id=…       one story with everything it holds
 * GET /api/export?target=stories           every story, put-away ones included
 * GET /api/export?target=character&id=…   one character, their ties and pictures
 * GET /api/export?target=characters        everyone, sketches included
 * GET /api/export?target=everything        the whole workshop
 * 200 { bundle: ExportBundle }; 400 with issues for a query that is not one
 * of those; 404 when the story or character named is not this account's.
 * The website turns the bundle into files the writer keeps; nothing is
 * written.
 */
export async function GET(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const bundle = await exportService().bundle(signedIn.accountId, query);
    return ok({ bundle });
  } catch (error) {
    return respondToError(error, 'Could not gather the export.');
  }
}
