import type { NextRequest } from 'next/server';
import { currentAccountId } from '@/server/auth/current-account';
import { charactersService } from '@/server/features/characters/characters.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. `id` is the story's. */
export type Context = { params: Promise<{ id: string }> };

/**
 * GET /api/stories/:id/characters   the cast of one story, by name
 * 200 { characters: Character[] }; 404 when the story is not this account's.
 */
export async function GET(_request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const characters = await charactersService().list(currentAccountId(), id);
    return ok({ characters });
  } catch (error) {
    return respondToError(error, 'Could not read the cast.');
  }
}

/**
 * POST /api/stories/:id/characters   { name, role?, traits?, backstory?, arc?, notes? }
 * 201 { character } with Location; 400 with issues when the body is wrong; 404 for no such story.
 */
export async function POST(request: NextRequest, { params }: Context) {
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const character = await charactersService().create(currentAccountId(), id, guarded.body);
    return ok({ character }, { status: 201, headers: { Location: `/api/characters/${character.id}` } });
  } catch (error) {
    return respondToError(error, 'Could not save the character.');
  }
}
