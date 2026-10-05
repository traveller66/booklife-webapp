import { NextResponse } from 'next/server';
import { applySecurityHeaders, SECURITY_HEADERS } from './security-headers';

/**
 * The only shapes the API answers with: JSON, an empty 204, or a problem.
 * Every route builds its response here, so every response carries the
 * security headers and no error ever leaks an internal message in production.
 */

export function ok<T>(
  body: T,
  init: { status?: number; headers?: Record<string, string> } = {},
): NextResponse {
  const response = NextResponse.json(body, { status: init.status ?? 200 });
  applySecurityHeaders(response.headers);
  for (const [name, value] of Object.entries(init.headers ?? {})) response.headers.set(name, value);
  return response;
}

/** An empty 204, for a delete that worked. Still carries every security header. */
export function noContent(): NextResponse {
  const response = new NextResponse(null, { status: 204 });
  applySecurityHeaders(response.headers);
  return response;
}

/**
 * How long a browser may keep a picture: a year, since the bytes at a
 * picture's address never change (a new picture gets a new address).
 * `private` keeps shared caches, Vercel's CDN among them, from holding a copy.
 */
export const PICTURE_CACHE = 'private, max-age=31536000, immutable';

/**
 * A picture's bytes. Every security header still applies, and the policy
 * adds `sandbox`, so a picture opened on its own can run nothing; only the
 * caching differs from JSON.
 */
export function picture(bytes: Buffer, mimeType: string): NextResponse {
  const response = new NextResponse(new Uint8Array(bytes), { status: 200 });
  applySecurityHeaders(response.headers);
  response.headers.set('Content-Type', mimeType);
  response.headers.set('Content-Length', String(bytes.length));
  response.headers.set('Content-Disposition', 'inline');
  response.headers.set('Content-Security-Policy', `${SECURITY_HEADERS['Content-Security-Policy']}; sandbox`);
  response.headers.set('Cache-Control', PICTURE_CACHE);
  return response;
}

/** `{ error }` with the given status. The message is for people, not programs. */
export function problem(status: number, message: string, extra: Record<string, unknown> = {}): NextResponse {
  return ok({ error: message, ...extra }, { status });
}

/**
 * What to tell the caller about an unexpected error. In development the real
 * message helps; in production it could reveal file paths, SQL or hostnames,
 * so the fallback is used instead. The full error is always logged.
 */
export function publicMessage(
  error: unknown,
  fallback: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): string {
  if (nodeEnv === 'production') return fallback;
  return error instanceof Error && error.message ? error.message : fallback;
}
