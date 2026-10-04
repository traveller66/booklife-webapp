import type { NextResponse } from 'next/server';
import { StoryError } from '@/server/features/stories/stories.errors';
import { problem, publicMessage } from './responses';

/**
 * Turns what a service threw into a response. Typed errors become the
 * status their code means; anything else is a bug, logged in full and
 * answered with a message that says nothing about the inside of the server.
 */
export function respondToError(error: unknown, fallback: string): NextResponse {
  if (error instanceof StoryError) {
    if (error.code === 'not_found') return problem(404, error.message);
    return problem(400, error.message, { issues: error.issues });
  }
  console.error(fallback, error);
  return problem(500, publicMessage(error, fallback));
}
