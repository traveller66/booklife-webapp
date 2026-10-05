import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { familyService } from '@/server/features/family/family.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/family/invites   { purpose: 'join', note? } or { purpose: 'reset', accountId }
 * 201 { invite, code } for the owner (the code is never shown again);
 * 400 with issues; 401 signed out; 403 for anyone else; 404 for no such person.
 */
export async function POST(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const made = await familyService().invite(signedIn.accountId, guarded.body);
    return ok(made, { status: 201 });
  } catch (error) {
    return respondToError(error, 'Could not make the link.');
  }
}
