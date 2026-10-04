import type { NextRequest } from 'next/server';
import { currentAccountId } from '@/server/auth/current-account';
import { beatsService } from '@/server/features/beats/beats.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. `id` is the story's. */
export type Context = { params: Promise<{ id: string }> };

/**
 * GET /api/stories/:id/beats   every beat the writer has touched, by key
 * 200 { beats: StoryBeat[] }; 404 when the story is not this account's.
 * Beats with no row yet are simply absent; the sheet shows all fifteen regardless.
 */
export async function GET(_request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const beats = await beatsService().list(currentAccountId(), id);
    return ok({ beats });
  } catch (error) {
    return respondToError(error, 'Could not read the beat sheet.');
  }
}
