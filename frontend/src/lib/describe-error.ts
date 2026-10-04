import { stories as copy } from '../content/site';
import { ApiError } from './api';

/** The words to show for a failed request: the server's issues first, then its message, then a plain fallback. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.kind === 'unreachable') return `${copy.unreachable.heading}. ${copy.unreachable.text}`;
    if (error.issues.length > 0) return error.issues.map((issue) => issue.message).join(' ');
    return error.message;
  }
  return error instanceof Error && error.message ? error.message : 'Something went wrong.';
}
