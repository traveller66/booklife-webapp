import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { goalsService } from '@/server/features/goals/goals.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/goals → 200 { goals }: today's words against the daily target,
 * the week's against the weekly one, the streak, and the last thirty days.
 */
export async function GET(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const goals = await goalsService().get(signedIn.accountId);
    return ok({ goals });
  } catch (error) {
    return respondToError(error, 'Could not read the goals.');
  }
}

/**
 * PATCH /api/goals   { dailyTarget?, weeklyTarget? }   a whole number of
 * words, or null to take the target away. 200 { goals }; 400 with issues.
 */
export async function PATCH(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const goals = await goalsService().update(signedIn.accountId, guarded.body);
    return ok({ goals });
  } catch (error) {
    return respondToError(error, 'Could not save the targets.');
  }
}
