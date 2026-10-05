import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { notesService } from '@/server/features/notes/notes.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/notes?q=&tag=&storyId=   the writer's notes, each filter optional:
 * words to search for, one tag, one story. Best match first when searching,
 * newest edit first otherwise. 200 { notes, more } (at most 200 notes;
 * `more` when there were others); 400 when a filter is malformed.
 */
export async function GET(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const { notes, more } = await notesService().list(signedIn.accountId, query);
    return ok({ notes, more });
  } catch (error) {
    return respondToError(error, 'Could not read the notebook.');
  }
}

/**
 * POST /api/notes   { title?, body?, source?, tags?, storyId? } with a title or a body
 * 201 { note } with Location; 400 with issues when the body is wrong or the story is not the writer's.
 */
export async function POST(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const note = await notesService().create(signedIn.accountId, guarded.body);
    return ok({ note }, { status: 201, headers: { Location: `/api/notes/${note.id}` } });
  } catch (error) {
    return respondToError(error, 'Could not save the note.');
  }
}
