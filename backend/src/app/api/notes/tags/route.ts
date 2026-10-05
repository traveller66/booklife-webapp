import { currentAccountId } from '@/server/auth/current-account';
import { notesService } from '@/server/features/notes/notes.service';
import { respondToError } from '@/server/http/feature-errors';
import { ok } from '@/server/http/responses';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/notes/tags → 200 { tags: [{ tag, count }] }, the most used first. */
export async function GET() {
  try {
    const tags = await notesService().tags(currentAccountId());
    return ok({ tags });
  } catch (error) {
    return respondToError(error, 'Could not read the tags.');
  }
}
