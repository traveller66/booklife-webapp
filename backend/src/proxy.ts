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

  const decision = getLimiter().hit(clientKey(request.headers));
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
  return finish(response);
}

function setAll(headers: Headers, values: Record<string, string>): void {
  for (const [name, value] of Object.entries(values)) headers.set(name, value);
}

function finish(response: NextResponse): NextResponse {
  applySecurityHeaders(response.headers);
  return response;
}

export const config = {
  matcher: '/api/:path*',
};
