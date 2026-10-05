import type { NextRequest } from 'next/server';
import { authService } from '@/server/features/auth/auth.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { setSessionCookie } from '@/server/http/session-cookie';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/auth/register   { displayName, email, password, code? }
 * With an invite's code: a new account. Without: the first person claims
 * the workshop (and the work already in it) as its owner.
 * 201 { account } and the session cookie; 400 with issues (a bad field, an
 * email already used, a workshop that already has an owner); 404 for a
 * link that is used, out of date or never sent.
 */
export async function POST(request: NextRequest) {
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { token, account } = await authService().register(guarded.body);
    return setSessionCookie(ok({ account }, { status: 201 }), token);
  } catch (error) {
    return respondToError(error, 'Could not make the account.');
  }
}
