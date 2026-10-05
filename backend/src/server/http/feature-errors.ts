import type { NextResponse } from 'next/server';
import { FeatureError } from '@/server/features/feature-error';
import { problem, publicMessage } from './responses';

/**
 * Turns what a service threw into a response. Typed errors become the
 * status their code means (`not_found` → 404, `unauthenticated` → 401,
 * `forbidden` → 403, every other refusal → 400 with
 * its issues); anything else is a bug, logged in full and answered with a
 * message that says nothing about the inside of the server.
 */
export function respondToError(error: unknown, fallback: string): NextResponse {
  if (error instanceof FeatureError) {
    if (error.code === 'not_found') return problem(404, error.message);
    if (error.code === 'unauthenticated') return problem(401, error.message);
    if (error.code === 'forbidden') return problem(403, error.message);
    return problem(400, error.message, { issues: error.issues });
  }
  console.error(fallback, error);
  return problem(500, publicMessage(error, fallback));
}
