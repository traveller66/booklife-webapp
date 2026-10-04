import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { fromOwnSite, isJsonRequest, readJson } from './guards';
import { problem } from './responses';

/**
 * The checks every write route runs, in order, before it reads anything:
 * the request came from the website (403), it declares a JSON body of a sane
 * size (415), and the body really is JSON within the limit (400). Returns the
 * parsed body, or the refusal to send back as it is.
 */
export type GuardedBody = { body: unknown } | { refused: NextResponse };

export const REFUSALS = {
  origin: 'Requests that change things must come from the BookLife website.',
  type: 'Send JSON: Content-Type: application/json.',
  body: 'The body is not valid JSON, or is larger than allowed.',
} as const;

export async function guardWrite(request: NextRequest): Promise<GuardedBody> {
  const refusal = refuseStranger(request);
  if (refusal) return { refused: refusal };
  if (!isJsonRequest(request)) return { refused: problem(415, REFUSALS.type) };
  const body = await readJson(request);
  if (body === undefined) return { refused: problem(400, REFUSALS.body) };
  return { body };
}

/** The origin check alone, for writes with no body (DELETE). */
export function refuseStranger(request: Pick<NextRequest, 'headers'>): NextResponse | undefined {
  return fromOwnSite(request) ? undefined : problem(403, REFUSALS.origin);
}
