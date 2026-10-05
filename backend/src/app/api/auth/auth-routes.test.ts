import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Account } from '@/server/features/accounts/accounts.repository';
import type { AccountsService } from '@/server/features/accounts/accounts.service';
import { AuthError } from '@/server/features/auth/auth.errors';
import type { AuthService } from '@/server/features/auth/auth.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const auth = {
  register: vi.fn<AuthService['register']>(),
  signIn: vi.fn<AuthService['signIn']>(),
  signOut: vi.fn<AuthService['signOut']>(),
  reset: vi.fn<AuthService['reset']>(),
  invite: vi.fn<AuthService['invite']>(),
  accountForSession: vi.fn<AuthService['accountForSession']>(),
  ownerExists: vi.fn<AuthService['ownerExists']>(),
};
const accounts = { get: vi.fn<AccountsService['get']>() };
vi.mock('@/server/features/auth/auth.service', () => ({ authService: () => auth }));
vi.mock('@/server/features/accounts/accounts.service', () => ({ accountsService: () => accounts }));

import * as invite from './invite/route';
import * as login from './login/route';
import * as logout from './logout/route';
import * as register from './register/route';
import * as reset from './reset/route';
import * as session from './session/route';

const TOKEN = 't'.repeat(43);
const account: Account = {
  id: '00000000-0000-4000-8000-000000000001',
  displayName: 'Rick',
  timeZone: 'UTC',
  email: 'rick@example.com',
  isOwner: true,
  createdAt: '2026-10-05T09:00:00.000Z',
  updatedAt: '2026-10-05T09:00:00.000Z',
};

const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const post = (path: string, body: unknown, headers: Record<string, string> = fromSite) =>
  new NextRequest(`http://localhost:8457/api/auth/${path}`, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('sign-in routes', () => {
  beforeEach(() => {
    for (const fn of [...Object.values(auth), accounts.get]) fn.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('never cache and run on Node', () => {
    for (const route of [invite, login, logout, register, reset, session]) {
      expect(route.dynamic).toBe('force-dynamic');
      expect(route.runtime).toBe('nodejs');
    }
  });

  describe('GET /api/auth/session', () => {
    it('says who is signed in, and whether the workshop has an owner', async () => {
      auth.accountForSession.mockResolvedValue(account.id);
      auth.ownerExists.mockResolvedValue(true);
      accounts.get.mockResolvedValue(account);
      const response = await session.GET(
        new NextRequest('http://localhost:8457/api/auth/session', {
          headers: { cookie: `booklife_session=${TOKEN}` },
        }),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ account, ownerExists: true });
      expect(auth.accountForSession).toHaveBeenCalledWith(TOKEN);
    });

    it('says no one, without reading an account, when there is no session', async () => {
      auth.accountForSession.mockResolvedValue(null);
      auth.ownerExists.mockResolvedValue(false);
      const response = await session.GET(new NextRequest('http://localhost:8457/api/auth/session'));
      expect(await response.json()).toEqual({ account: null, ownerExists: false });
      expect(accounts.get).not.toHaveBeenCalled();
    });

    it('answers 500 without the inside when the database fails', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.spyOn(console, 'error').mockImplementation(() => {});
      auth.accountForSession.mockRejectedValue(new Error('relation "sessions" does not exist'));
      const response = await session.GET(new NextRequest('http://localhost:8457/api/auth/session'));
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'Could not check who is signed in.' });
    });
  });

  describe('register, login and reset', () => {
    const cases = [
      ['register', register.POST, auth.register, 201],
      ['login', login.POST, auth.signIn, 200],
      ['reset', reset.POST, auth.reset, 200],
    ] as const;

    for (const [name, handler, service, status] of cases) {
      it(`${name}: answers the account and sets the session cookie, never putting the token in the body`, async () => {
        service.mockResolvedValue({ token: TOKEN, account });
        const response = await handler(post(name, { email: 'rick@example.com' }));
        expect(response.status).toBe(status);
        const body = await response.text();
        expect(JSON.parse(body)).toEqual({ account });
        expect(body).not.toContain(TOKEN);
        const cookie = response.headers.get('set-cookie')!;
        expect(cookie).toContain(`booklife_session=${TOKEN}`);
        expect(cookie).toMatch(/HttpOnly/i);
        expect(cookie).toMatch(/SameSite=lax/i);
        expect(cookie).toContain('Path=/api');
        expect(service).toHaveBeenCalledWith({ email: 'rick@example.com' });
      });

      it(`${name}: runs the write guards first, and sets no cookie when refused`, async () => {
        expect((await handler(post(name, {}, { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
        expect((await handler(post(name, {}, { 'sec-fetch-site': 'same-origin' }))).status).toBe(415);
        expect((await handler(post(name, '{'))).status).toBe(400);
        expect(service).not.toHaveBeenCalled();
        service.mockRejectedValueOnce(
          new AuthError('invalid', 'That email and password do not match.', [
            { path: 'password', message: 'x' },
          ]),
        );
        const refused = await handler(post(name, {}));
        expect(refused.status).toBe(400);
        expect(refused.headers.get('set-cookie')).toBeNull();
        for (const [header, value] of Object.entries(SECURITY_HEADERS))
          expect(refused.headers.get(header)).toBe(value);
      });
    }

    it('register: a used or made-up link is 404, an owner already there is 400', async () => {
      auth.register.mockRejectedValueOnce(new AuthError('not_found', 'That link has been used.'));
      expect((await register.POST(post('register', {}))).status).toBe(404);
      auth.register.mockRejectedValueOnce(
        new AuthError('invite_needed', 'This workshop already has an owner.'),
      );
      expect((await register.POST(post('register', {}))).status).toBe(400);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('ends the session the cookie names, forgets the cookie, and answers 204 signed in or not', async () => {
      auth.signOut.mockResolvedValue();
      const response = await logout.POST(
        new NextRequest('http://localhost:8457/api/auth/logout', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin', cookie: `booklife_session=${TOKEN}` },
        }),
      );
      expect(response.status).toBe(204);
      expect(response.headers.get('set-cookie')).toMatch(/^booklife_session=; .*Max-Age=0/);
      expect(auth.signOut).toHaveBeenCalledWith(TOKEN);
      const anonymous = await logout.POST(
        new NextRequest('http://localhost:8457/api/auth/logout', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin' },
        }),
      );
      expect(anonymous.status).toBe(204);
      expect(auth.signOut).toHaveBeenLastCalledWith(undefined);
    });

    it('refuses another site, so a stranger cannot sign anyone out', async () => {
      const response = await logout.POST(
        new NextRequest('http://localhost:8457/api/auth/logout', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
        }),
      );
      expect(response.status).toBe(403);
      expect(auth.signOut).not.toHaveBeenCalled();
    });

    it('answers 500 when the session cannot be ended', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      auth.signOut.mockRejectedValue(new Error('gone'));
      const response = await logout.POST(
        new NextRequest('http://localhost:8457/api/auth/logout', {
          method: 'POST',
          headers: { 'sec-fetch-site': 'same-origin' },
        }),
      );
      expect(response.status).toBe(500);
    });
  });

  describe('POST /api/auth/invite', () => {
    it('says what a link is for, or 404 when it will not do', async () => {
      const info = {
        purpose: 'join' as const,
        fromName: 'Rick',
        forName: null,
        expiresAt: '2026-10-12T00:00:00.000Z',
      };
      auth.invite.mockResolvedValueOnce(info);
      const response = await invite.POST(post('invite', { code: TOKEN }));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ invite: info });
      auth.invite.mockRejectedValueOnce(new AuthError('not_found', 'That link has been used.'));
      expect((await invite.POST(post('invite', { code: TOKEN }))).status).toBe(404);
      expect((await invite.POST(post('invite', {}, { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
    });
  });
});
