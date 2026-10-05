import type { NextRequest } from 'next/server';
import { authService } from '@/server/features/auth/auth.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { setSessionCookie } from '@/server/http/session-cookie';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/auth/reset   { code, password }   from a reset link the owner made
 * 200 { account } and a new session cookie (every older session has ended);
 * 400 with issues for a password too short; 404 for a link that is used,
 * out of date or never sent.
 */
export async function POST(request: NextRequest) {
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { token, account } = await authService().reset(guarded.body);
    return setSessionCookie(ok({ account }), token);
  } catch (error) {
    return respondToError(error, 'Could not set the password.');
  }
}
