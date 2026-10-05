import type { NextRequest } from 'next/server';
import { currentAccountId } from '@/server/auth/current-account';
import { accountsService } from '@/server/features/accounts/accounts.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/account → 200 { account } for the current account. */
export async function GET() {
  try {
    const account = await accountsService().get(currentAccountId());
    return ok({ account });
  } catch (error) {
    return respondToError(error, 'Could not read the account.');
  }
}

/**
 * PATCH /api/account   { displayName?, timeZone? }   the name the shelf is
 * called by; the zone the writer's days are counted in (the website sends
 * the browser's). 200 { account }; 400 with issues when the name is empty
 * or too long, or the zone is not one Postgres knows.
 */
export async function PATCH(request: NextRequest) {
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const account = await accountsService().update(currentAccountId(), guarded.body);
    return ok({ account });
  } catch (error) {
    return respondToError(error, 'Could not save the name.');
  }
}
