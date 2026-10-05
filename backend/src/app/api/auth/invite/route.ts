import type { NextRequest } from 'next/server';
import { authService } from '@/server/features/auth/auth.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/auth/invite   { code }   what a link is for, before its form is shown
 * 200 { invite: { purpose, fromName, forName, expiresAt } }; 404 for a link
 * that is used, out of date or never sent. A POST, so the code stays out of
 * addresses and the logs that keep them.
 */
export async function POST(request: NextRequest) {
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const invite = await authService().invite(guarded.body);
    return ok({ invite });
  } catch (error) {
    return respondToError(error, 'Could not read the link.');
  }
}
