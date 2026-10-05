import { NextResponse, type NextRequest } from 'next/server';
import { getAllowedOrigins, getRateLimitPerMinute } from '@/server/config/env';
import { corsHeaders, isOriginAllowed, preflightHeaders } from '@/server/http/cors';
import { clientKey, RateLimiter } from '@/server/http/rate-limit';
import { applySecurityHeaders } from '@/server/http/security-headers';
import { SESSION_COOKIE } from '@/server/http/session-cookie';

/**
 * Runs before every /api request (Next.js "proxy", formerly "middleware").
 * Three jobs, in order:
 *   1. Rate limiting: too many requests get 429 (see `limits()` below).
 *   2. CORS: answer browser preflight checks, and allow-list the website.
 *   3. Security headers on every response, including the refusals above.
 */

/** Signing in, joining, a reset or reading a link: guesses, so few a minute from one address. */
export const AUTH_PER_MINUTE = 10;
/** A home's connection may carry a few family members at once. */
export const HOUSEHOLD_FACTOR = 5;

interface Limiters {
  /** One bucket per person (a session, or an address with none) and lane. */
  person: RateLimiter;
  /** One bucket per address and lane, roomier: the whole household together. */
  household: RateLimiter;
  /** Sign-in's own attempts, per address. */
  auth: RateLimiter;
}

const globalForProxy = globalThis as typeof globalThis & { booklifeLimiters?: Limiters };

/** One set of limiters per server process, surviving hot reloads in development. */
export function getLimiters(): Limiters {
  if (!globalForProxy.booklifeLimiters) {
    const perMinute = getRateLimitPerMinute();
    globalForProxy.booklifeLimiters = {
      person: new RateLimiter({ perMinute }),
      household: new RateLimiter({ perMinute: perMinute * HOUSEHOLD_FACTOR }),
      auth: new RateLimiter({ perMinute: AUTH_PER_MINUTE }),
    };
  }
  return globalForProxy.booklifeLimiters;
}

/** The per-person limiter, as it was before households. */
export function getLimiter(): RateLimiter {
  return getLimiters().person;
}

/** Forgets the limiters. For tests. */
export function resetLimiter(): void {
  globalForProxy.booklifeLimiters = undefined;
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

  const decision = limits(request);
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
/** An attempt that guesses at a secret: a password, an invite, a reset link. */
const AUTH_ATTEMPT = /^\/api\/auth\/(login|register|reset|invite)$/;
/** What a session cookie can be; anything else counts as no session. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function isPictureRead(request: Pick<NextRequest, 'method' | 'nextUrl'>): boolean {
  return request.method === 'GET' && PICTURE_READ.test(request.nextUrl.pathname);
}

export function isAuthAttempt(request: Pick<NextRequest, 'method' | 'nextUrl'>): boolean {
  return request.method === 'POST' && AUTH_ATTEMPT.test(request.nextUrl.pathname);
}

/** The security headers a picture's route sets for itself (see `picture()` in http/responses.ts). */
export const PICTURE_OWN_HEADERS = ['Cache-Control', 'Content-Security-Policy'] as const;

/**
 * Whose bucket a request spends from. Pictures are a lane of their own, so
 * a gallery's thumbnails cannot use up what the rest of the site needs. A
 * signed-in person has buckets of their own, so a family on one home
 * connection does not share one allowance; a made-up cookie buys nothing,
 * because the address's household bucket still holds.
 */
export function limitKey(request: Pick<NextRequest, 'method' | 'nextUrl' | 'headers' | 'cookies'>): string {
  const client = clientKey(request.headers);
  const lane = isPictureRead(request) ? ' pictures' : '';
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  return `${client}${lane}${token && TOKEN.test(token) ? ` ${token}` : ''}`;
}

/** The address's own key in a lane, for the household and sign-in limits. */
function householdKey(request: Pick<NextRequest, 'method' | 'nextUrl' | 'headers'>): string {
  return `${clientKey(request.headers)}${isPictureRead(request) ? ' pictures' : ''}`;
}

/**
 * Sign-in attempts spend from their own tight bucket per address. Every
 * other request spends from its person's bucket and its household's, and is
 * refused when either is empty.
 */
function limits(request: NextRequest) {
  const limiters = getLimiters();
  if (isAuthAttempt(request)) return limiters.auth.hit(householdKey(request));
  const household = limiters.household.hit(householdKey(request));
  if (!household.allowed) return household;
  return limiters.person.hit(limitKey(request));
}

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
