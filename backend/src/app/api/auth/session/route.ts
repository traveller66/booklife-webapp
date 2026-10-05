import type { NextRequest } from 'next/server';
import { accountsService } from '@/server/features/accounts/accounts.service';
import { authService } from '@/server/features/auth/auth.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { sessionToken } from '@/server/http/session-cookie';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/auth/session → 200 { account, ownerExists }: the account signed
 * in (null when no one is), and whether the workshop has been claimed, so
 * the sign-in page knows to offer setting it up. Open to anyone.
 */
export async function GET(request: NextRequest) {
  try {
    const accountId = await authService().accountForSession(sessionToken(request));
    const [account, ownerExists] = await Promise.all([
      accountId ? accountsService().get(accountId) : Promise.resolve(null),
      authService().ownerExists(),
    ]);
    return ok({ account, ownerExists });
  } catch (error) {
    return respondToError(error, 'Could not check who is signed in.');
  }
}
