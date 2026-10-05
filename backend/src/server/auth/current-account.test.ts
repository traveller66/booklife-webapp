import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import type { AuthService } from '@/server/features/auth/auth.service';
import { SECURITY_HEADERS } from '@/server/http/security-headers';
import { SESSION_COOKIE } from '@/server/http/session-cookie';

// The test setup signs every route test in; this file tests the real thing.
vi.unmock('@/server/auth/current-account');
const { authenticate, LOCAL_ACCOUNT_ID, SIGNED_OUT } = await import('./current-account');

const TOKEN = 'a'.repeat(43);
const ACCOUNT = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';

function request(cookie?: string) {
  return new NextRequest('http://localhost:8457/api/stories', {
    headers: cookie === undefined ? {} : { cookie },
  });
}

function service(accountForSession: AuthService['accountForSession']): AuthService {
  return { accountForSession } as AuthService;
}

describe('authenticate', () => {
  it('names the account a live session belongs to, from the session cookie', async () => {
    const lookup = vi.fn<AuthService['accountForSession']>().mockResolvedValue(ACCOUNT);
    expect(await authenticate(request(`${SESSION_COOKIE}=${TOKEN}`), service(lookup))).toEqual({
      accountId: ACCOUNT,
    });
    expect(lookup).toHaveBeenCalledWith(TOKEN);
  });

  it('answers 401 with every security header when there is no cookie, and leaves cookies alone', async () => {
    const lookup = vi.fn<AuthService['accountForSession']>().mockResolvedValue(null);
    const result = await authenticate(request(), service(lookup));
    if (!('refused' in result)) throw new Error('expected a refusal');
    expect(result.refused.status).toBe(401);
    expect(await result.refused.json()).toEqual({ error: SIGNED_OUT });
    expect(result.refused.headers.get('set-cookie')).toBeNull();
    for (const [name, value] of Object.entries(SECURITY_HEADERS))
      expect(result.refused.headers.get(name)).toBe(value);
  });

  it('answers 401 and tells the browser to forget a cookie that names no live session', async () => {
    for (const cookie of [`${SESSION_COOKIE}=${TOKEN}`, `${SESSION_COOKIE}=forged`, `${SESSION_COOKIE}=`]) {
      const result = await authenticate(
        request(cookie),
        service(async () => null),
      );
      if (!('refused' in result)) throw new Error('expected a refusal');
      expect(result.refused.status, cookie).toBe(401);
      expect(result.refused.headers.get('set-cookie'), cookie).toMatch(/^booklife_session=; .*Max-Age=0/);
    }
  });

  it('answers 500 without the inside when the lookup fails', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await authenticate(
      request(`${SESSION_COOKIE}=${TOKEN}`),
      service(async () => {
        throw new Error('connect ECONNREFUSED 10.0.0.1:5432');
      }),
    );
    if (!('refused' in result)) throw new Error('expected a refusal');
    expect(result.refused.status).toBe(500);
    expect(await result.refused.json()).toEqual({ error: 'Could not check who is signed in.' });
    expect(log).toHaveBeenCalled();
    vi.unstubAllEnvs();
    log.mockRestore();
  });

  it('uses the real sign-in service when not given one: no cookie, no lookup, 401', async () => {
    const result = await authenticate(request());
    expect('refused' in result && result.refused.status).toBe(401);
  });
});

describe('LOCAL_ACCOUNT_ID', () => {
  it('is a well-formed UUID', () => {
    expect(LOCAL_ACCOUNT_ID).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('is the very id V1 seeded, so the two can never drift apart', () => {
    const v1 = readFileSync(join(__dirname, '../../../db/migration/V1__init.sql'), 'utf8');
    expect(v1.replace(/\s+/g, ' ')).toContain(
      `INSERT INTO accounts (id, display_name) VALUES ('${LOCAL_ACCOUNT_ID}', 'Local writer')`,
    );
  });
});
