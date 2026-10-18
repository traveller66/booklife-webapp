import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { charactersService } from '@/server/features/characters/characters.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/characters   everyone the writer has, by name: each with their
 * story's title (null for a sketch) and the line about them, none of the
 * long texts. 200 { characters: CharacterSummary[] }.
 */
export async function GET(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const characters = await charactersService().listAll(signedIn.accountId);
    return ok({ characters });
  } catch (error) {
    return respondToError(error, 'Could not read the characters.');
  }
}

/**
 * POST /api/characters   { name, role?, storyId?, traits?, …, tagline?, appearance?, … }
 * A character in the story named, or a sketch when storyId is null or left out.
 * 201 { character } with Location; 400 with issues when the body is wrong, or
 * when the story is not on this account's shelf.
 */
export async function POST(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const character = await charactersService().createAnywhere(signedIn.accountId, guarded.body);
    return ok({ character }, { status: 201, headers: { Location: `/api/characters/${character.id}` } });
  } catch (error) {
    return respondToError(error, 'Could not save the character.');
  }
}
