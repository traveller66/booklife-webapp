import type { NextRequest } from 'next/server';
import { authService } from '@/server/features/auth/auth.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent } from '@/server/http/responses';
import { clearSessionCookie, sessionToken } from '@/server/http/session-cookie';
import { refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** POST /api/auth/logout → 204: the session ends and the cookie goes, signed in or not. */
export async function POST(request: NextRequest) {
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    await authService().signOut(sessionToken(request));
    return clearSessionCookie(noContent());
  } catch (error) {
    return respondToError(error, 'Could not sign out.');
  }
}
