import type { NextRequest } from 'next/server';
import { currentAccountId } from '@/server/auth/current-account';
import { charactersService } from '@/server/features/characters/characters.service';
import { respondToError } from '@/server/http/feature-errors';
import { noContent, ok } from '@/server/http/responses';
import { guardWrite, refuseStranger } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Next 16 hands route params as a promise. */
export type Context = { params: Promise<{ id: string }> };

/** GET /api/characters/:id → 200 { character } or 404. */
export async function GET(_request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const character = await charactersService().get(currentAccountId(), id);
    return ok({ character });
  } catch (error) {
    return respondToError(error, 'Could not read the character.');
  }
}

/**
 * PATCH /api/characters/:id   any of { name, role, traits, backstory, arc, notes }
 * 200 { character }; 400 with issues; 404.
 */
export async function PATCH(request: NextRequest, { params }: Context) {
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const { id } = await params;
    const character = await charactersService().update(currentAccountId(), id, guarded.body);
    return ok({ character });
  } catch (error) {
    return respondToError(error, 'Could not save the change.');
  }
}

/** DELETE /api/characters/:id → 204, or 404. Real deletion; a character has no put-away. */
export async function DELETE(request: NextRequest, { params }: Context) {
  const refused = refuseStranger(request);
  if (refused) return refused;
  try {
    const { id } = await params;
    await charactersService().remove(currentAccountId(), id);
    return noContent();
  } catch (error) {
    return respondToError(error, 'Could not delete the character.');
  }
}
