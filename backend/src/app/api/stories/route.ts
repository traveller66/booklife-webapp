import type { NextRequest } from 'next/server';
import { authenticate } from '@/server/auth/current-account';
import { storiesService } from '@/server/features/stories/stories.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';
import { guardWrite } from '@/server/http/write-guards';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/stories            the shelf, newest edit first
 * GET /api/stories?archived=true   what has been put away
 * 200 { stories: Story[] }
 */
export async function GET(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  try {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const stories = await storiesService().list(signedIn.accountId, query);
    return ok({ stories });
  } catch (error) {
    return respondToError(error, 'Could not read the shelf.');
  }
}

/**
 * POST /api/stories   { title, kind?, status?, synopsis?, worldId? }
 * 201 { story } with Location; 400 with issues when the body is wrong.
 */
export async function POST(request: NextRequest) {
  const signedIn = await authenticate(request);
  if ('refused' in signedIn) return signedIn.refused;
  const guarded = await guardWrite(request);
  if ('refused' in guarded) return guarded.refused;
  try {
    const story = await storiesService().create(signedIn.accountId, guarded.body);
    return ok({ story }, { status: 201, headers: { Location: `/api/stories/${story.id}` } });
  } catch (error) {
    return respondToError(error, 'Could not save the story.');
  }
}
