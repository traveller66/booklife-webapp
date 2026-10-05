import type { NextRequest, NextResponse } from 'next/server';
import { SESSION_DAYS } from '@/server/auth/session-rules';

/**
 * The cookie a session rides in. `HttpOnly`, so no script on the page can
 * read it; `SameSite=Lax`, so another site cannot make the browser send it
 * with a write; `Path=/api`, so it goes only to the API (pictures included);
 * `Secure` wherever the site is served over HTTPS (in production; a browser
 * on http://localhost would otherwise drop it). Through Vercel's rewrite it
 * is the site's own, first-party cookie.
 */
export const SESSION_COOKIE = 'booklife_session';
export const SESSION_MAX_AGE = SESSION_DAYS * 24 * 60 * 60;

function attributes(nodeEnv: string | undefined) {
  return { httpOnly: true, secure: nodeEnv === 'production', sameSite: 'lax' as const, path: '/api' };
}

/** The token the request's cookie carries, if any. */
export function sessionToken(request: Pick<NextRequest, 'cookies'>): string | undefined {
  return request.cookies.get(SESSION_COOKIE)?.value;
}

export function setSessionCookie(
  response: NextResponse,
  token: string,
  nodeEnv = process.env.NODE_ENV,
): NextResponse {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: token,
    maxAge: SESSION_MAX_AGE,
    ...attributes(nodeEnv),
  });
  return response;
}

/** Tells the browser to forget the cookie. */
export function clearSessionCookie(response: NextResponse, nodeEnv = process.env.NODE_ENV): NextResponse {
  response.cookies.set({ name: SESSION_COOKIE, value: '', maxAge: 0, ...attributes(nodeEnv) });
  return response;
}
