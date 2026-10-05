import { NextRequest, NextResponse } from 'next/server';
import { describe, expect, it } from 'vitest';
import {
  clearSessionCookie,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  sessionToken,
  setSessionCookie,
} from './session-cookie';

const TOKEN = 'a'.repeat(43);

describe('the session cookie', () => {
  it('is HttpOnly, SameSite=Lax, for /api only, thirty days, and Secure in production', () => {
    const cookie = setSessionCookie(NextResponse.json({}), TOKEN, 'production').headers.get('set-cookie')!;
    expect(cookie).toContain(`${SESSION_COOKIE}=${TOKEN}`);
    expect(cookie).toContain('Path=/api');
    expect(cookie).toContain(`Max-Age=${SESSION_MAX_AGE}`);
    expect(SESSION_MAX_AGE).toBe(30 * 24 * 60 * 60);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).not.toMatch(/Domain=/i);
  });

  it('is not Secure on http://localhost, where a browser would drop it', () => {
    const cookie = setSessionCookie(NextResponse.json({}), TOKEN, 'development').headers.get('set-cookie')!;
    expect(cookie).not.toMatch(/Secure/i);
    expect(cookie).toMatch(/HttpOnly/i);
  });

  it('is forgotten with the same attributes and no value', () => {
    const cookie = clearSessionCookie(NextResponse.json({}), 'production').headers.get('set-cookie')!;
    expect(cookie.startsWith(`${SESSION_COOKIE}=;`)).toBe(true);
    expect(cookie).toContain('Max-Age=0');
    expect(cookie).toContain('Path=/api');
    expect(cookie).toMatch(/HttpOnly/i);
  });

  it('is read from the request, and is nothing when absent', () => {
    expect(
      sessionToken(
        new NextRequest('http://x/api', { headers: { cookie: `${SESSION_COOKIE}=${TOKEN}; other=1` } }),
      ),
    ).toBe(TOKEN);
    expect(sessionToken(new NextRequest('http://x/api', { headers: { cookie: 'other=1' } }))).toBeUndefined();
    expect(sessionToken(new NextRequest('http://x/api'))).toBeUndefined();
  });

  it('takes the environment’s NODE_ENV when not told', () => {
    expect(setSessionCookie(NextResponse.json({}), TOKEN).headers.get('set-cookie')).not.toMatch(/Secure/i);
    expect(clearSessionCookie(NextResponse.json({})).headers.get('set-cookie')).toContain('Max-Age=0');
  });
});
