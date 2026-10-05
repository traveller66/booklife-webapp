import type { NextRequest, NextResponse } from 'next/server';
import { authService, type AuthService } from '@/server/features/auth/auth.service';
import { respondToError } from '@/server/http/feature-errors';
import { problem } from '@/server/http/responses';
import { clearSessionCookie, sessionToken } from '@/server/http/session-cookie';

/**
 * Whose data a request is about: the account its session cookie belongs to.
 *
 * Until step 23 every request was the seeded writer's; this was always the
 * one seam that would change. Every route that reads or writes a person's
 * work calls `authenticate()` first, before it reads a body, so a request
 * without a live session is answered 401 having cost one indexed lookup at
 * most, and a stranger's 10 MB upload is never read. Services and SQL are
 * unchanged: they always took the account first.
 */
export { LOCAL_ACCOUNT_ID } from './local-account';

export const SIGNED_OUT = 'Sign in to use the workshop.';

export type SignedIn = { accountId: string } | { refused: NextResponse };

export async function authenticate(
  request: Pick<NextRequest, 'cookies'>,
  service: AuthService = authService(),
): Promise<SignedIn> {
  const token = sessionToken(request);
  let accountId: string | null;
  try {
    accountId = await service.accountForSession(token);
  } catch (error) {
    return { refused: respondToError(error, 'Could not check who is signed in.') };
  }
  if (accountId) return { accountId };
  const refused = problem(401, SIGNED_OUT);
  // A cookie that names no live session is told to go.
  return { refused: token === undefined ? refused : clearSessionCookie(refused) };
}
