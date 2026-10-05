import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { familyService } from '@/server/features/family/family.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/family → 200 { members, invites, storage } for the owner;
 * 401 signed out; 403 for anyone else.
 */
export async function GET(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    return ok(await familyService().get(signedIn.accountId));
  } catch (error) {
    return respondToError(error, 'Could not read the family.');
  }
}
