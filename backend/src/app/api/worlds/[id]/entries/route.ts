import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { entriesService } from '@/server/features/world-entries/world-entries.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. `id` is the world's. */
export type Context = { params: Promise<{ id: string }> };

/**
 * GET /api/worlds/:id/entries   everything in one world, by name, without the write-ups
 * 200 { entries: EntrySummary[] }; 404 when the world is not this account's.
 */
export async function GET(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const { id } = await params;
    const entries = await entriesService().list(signedIn.accountId, id);
    return ok({ entries });
  } catch (error) {
    return respondToError(error, 'Could not read the world’s entries.');
  }
}

/**
 * POST /api/worlds/:id/entries   { name, kind?, summary?, body?, parentId? }
 * 201 { entry } with Location; 400 with issues when the body or the parent is
 * wrong; 404 for no such world.
 */
export async function POST(request: NextRequest, { params }: Context) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const entry = await entriesService().create(signedIn.accountId, id, guarded.body);
    return ok({ entry }, { status: 201, headers: { Location: `/api/entries/${entry.id}` } });
  } catch (error) {
    return respondToError(error, 'Could not save the entry.');
  }
}
