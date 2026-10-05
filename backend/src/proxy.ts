import { NextResponse, type NextRequest } from 'next/server';
import { getAllowedOrigins, getRateLimitPerMinute } from '@/server/config/env';
import { corsHeaders, isOriginAllowed, preflightHeaders } from '@/server/http/cors';
import { clientKey, RateLimiter } from '@/server/http/rate-limit';
import { applySecurityHeaders } from '@/server/http/security-headers';

/**
 * Runs before every /api request (Next.js "proxy", formerly "middleware").
 * Three jobs, in order:
 *   1. Rate limiting: too many requests from one address get 429.
 *   2. CORS: answer browser preflight checks, and allow-list the website.
 *   3. Security headers on every response, including the refusals above.
 */

const globalForProxy = globalThis as typeof globalThis & { booklifeLimiter?: RateLimiter };

/** One limiter per server process, surviving hot reloads in development. */
export function getLimiter(): RateLimiter {
  if (!globalForProxy.booklifeLimiter) {
    globalForProxy.booklifeLimiter = new RateLimiter({ perMinute: getRateLimitPerMinute() });
  }
  return globalForProxy.booklifeLimiter;
}

/** Forgets the limiter. For tests. */
export function resetLimiter(): void {
  globalForProxy.booklifeLimiter = undefined;
}

export function proxy(request: NextRequest): NextResponse {
  const origin = request.headers.get('origin');
  const allowed = isOriginAllowed(origin, getAllowedOrigins());

  if (request.method === 'OPTIONS') {
    const response = new NextResponse(null, {
      status: 204,
      headers: allowed ? preflightHeaders(origin) : { Vary: 'Origin' },
    });
    return finish(response);
  }

  const decision = getLimiter().hit(limitKey(request));
  if (!decision.allowed) {
    const response = NextResponse.json(
      { error: 'Too many requests. Please wait a moment and try again.' },
      { status: 429, headers: { 'Retry-After': String(decision.retryAfterSeconds) } },
    );
    if (allowed) setAll(response.headers, corsHeaders(origin));
    return finish(response);
  }

  const response = NextResponse.next();
  if (allowed) setAll(response.headers, corsHeaders(origin));
  response.headers.set('X-RateLimit-Remaining', String(decision.remaining));
  // Headers set here win over the route's, so a picture's own caching and
  // policy are left to its route, which sets them (and no-store on an error).
  return finish(response, isPictureRead(request) ? PICTURE_OWN_HEADERS : []);
}

/** A picture or a thumbnail being read: GET /api/art/:id/image or /thumbnail. */
const PICTURE_READ = /^\/api\/art\/[^/]+\/(image|thumbnail)$/;

/**
 * Whose bucket a request spends from. Pictures have a bucket of their own
 * per client, so a gallery's thumbnails arriving at once cannot use up what
 * the rest of the site needs, and the other way round.
 */
export function limitKey(request: Pick<NextRequest, 'method' | 'nextUrl' | 'headers'>): string {
  const client = clientKey(request.headers);
  return isPictureRead(request) ? `${client} pictures` : client;
}

export function isPictureRead(request: Pick<NextRequest, 'method' | 'nextUrl'>): boolean {
  return request.method === 'GET' && PICTURE_READ.test(request.nextUrl.pathname);
}

/** The security headers a picture's route sets for itself (see `picture()` in http/responses.ts). */
export const PICTURE_OWN_HEADERS = ['Cache-Control', 'Content-Security-Policy'] as const;

function setAll(headers: Headers, values: Record<string, string>): void {
  for (const [name, value] of Object.entries(values)) headers.set(name, value);
}

function finish(response: NextResponse, leave: readonly string[] = []): NextResponse {
  applySecurityHeaders(response.headers, leave);
  return response;
}

export const config = {
  matcher: '/api/:path*',
};
