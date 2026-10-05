import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cancelInvite,
  codeFromHash,
  getFamily,
  getSession,
  inviteLink,
  inviteToJoin,
  lookupInvite,
  makeResetLink,
  megabytes,
  nextPath,
  passwordProblem,
  register,
  resetPassword,
  signIn,
  signOut,
} from './auth';

const CODE = 'Ab3_-'.repeat(8) + 'xyz';

describe('the sign-in and family API', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const answer = (body: unknown, status = 200) =>
    new Response(status === 204 ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const sent = () => fetchMock.mock.calls.map(([url, init]) => [url, init?.method, init?.body]);

  it('asks who is signed in, and signs in, joins, resets and signs out by POST', async () => {
    const account = { id: 'a', displayName: 'Rick' };
    fetchMock.mockImplementation(async (url) =>
      String(url) === '/api/auth/session'
        ? answer({ account: null, ownerExists: true })
        : String(url) === '/api/auth/logout'
          ? answer(null, 204)
          : String(url) === '/api/auth/invite'
            ? answer({ invite: { purpose: 'join' } })
            : answer({ account }),
    );
    expect(await getSession()).toEqual({ account: null, ownerExists: true });
    expect(await signIn('rick@example.com', 'secret words')).toEqual(account);
    expect(
      await register({ displayName: 'Mum', email: 'm@e.co', password: 'long enough!', code: CODE }),
    ).toEqual(account);
    expect(await resetPassword(CODE, 'a new long one')).toEqual(account);
    expect(await lookupInvite(CODE)).toEqual({ purpose: 'join' });
    expect(await signOut()).toBeUndefined();
    expect(sent()).toEqual([
      ['/api/auth/session', 'GET', undefined],
      ['/api/auth/login', 'POST', JSON.stringify({ email: 'rick@example.com', password: 'secret words' })],
      [
        '/api/auth/register',
        'POST',
        JSON.stringify({ displayName: 'Mum', email: 'm@e.co', password: 'long enough!', code: CODE }),
      ],
      ['/api/auth/reset', 'POST', JSON.stringify({ code: CODE, password: 'a new long one' })],
      ['/api/auth/invite', 'POST', JSON.stringify({ code: CODE })],
      ['/api/auth/logout', 'POST', undefined],
    ]);
  });

  it('reads the family, makes join and reset links, and cancels one at its own escaped address', async () => {
    fetchMock.mockImplementation(async (_url, init) =>
      init?.method === 'DELETE' ? answer(null, 204) : answer({ members: [], invites: [], storage: {} }),
    );
    await getFamily();
    await inviteToJoin('for Mum');
    await makeResetLink('m-1');
    await cancelInvite('a/b');
    expect(sent()).toEqual([
      ['/api/family', 'GET', undefined],
      ['/api/family/invites', 'POST', JSON.stringify({ purpose: 'join', note: 'for Mum' })],
      ['/api/family/invites', 'POST', JSON.stringify({ purpose: 'reset', accountId: 'm-1' })],
      ['/api/family/invites/a%2Fb', 'DELETE', undefined],
    ]);
  });
});

describe('inviteLink and codeFromHash', () => {
  it('put the code after a #, on the right page, and read it back', () => {
    expect(inviteLink('https://booklife-webapp.vercel.app', 'join', CODE)).toBe(
      `https://booklife-webapp.vercel.app/join#${CODE}`,
    );
    expect(inviteLink('http://localhost:5174', 'reset', CODE)).toBe(`http://localhost:5174/reset#${CODE}`);
    expect(codeFromHash(`#${CODE}`)).toBe(CODE);
    expect(codeFromHash(` ${CODE} `)).toBe(CODE);
  });

  it('read nothing from a hash that cannot be a code', () => {
    for (const hash of [
      '',
      '#',
      '#short',
      `#${CODE}x`,
      `#${CODE.slice(0, 42)}!`,
      '#<script>alert(1)</script>',
      '#../../etc',
    ])
      expect(codeFromHash(hash), hash).toBeNull();
  });
});

describe('passwordProblem', () => {
  it('asks for ten characters at least and two hundred at most, and nothing else', () => {
    expect(passwordProblem('x'.repeat(9))).toBe('A password needs at least 10 characters.');
    expect(passwordProblem('x'.repeat(10))).toBeNull();
    expect(passwordProblem('all lowercase words')).toBeNull();
    expect(passwordProblem('x'.repeat(201))).toBe('A password is at most 200 characters.');
  });
});

describe('nextPath', () => {
  it('goes back to a page of this site, and to the shelf for anything else', () => {
    expect(nextPath('/art?story=1#add-picture')).toBe('/art?story=1#add-picture');
    expect(nextPath('/notebook')).toBe('/notebook');
    for (const next of [
      null,
      '',
      'stories',
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
    ])
      expect(nextPath(next), String(next)).toBe('/stories');
  });

  it('never goes back to a sign-in page, which would only send the writer on again', () => {
    for (const next of ['/sign-in', '/sign-in?next=/x', '/join#abc', '/reset'])
      expect(nextPath(next), next).toBe('/stories');
    expect(nextPath('/joined-up')).toBe('/joined-up');
  });
});

describe('megabytes', () => {
  it('says a size in megabytes to one place', () => {
    expect(megabytes(9_437_184)).toBe('9.0 MB');
    expect(megabytes(512 * 1024 * 1024)).toBe('512.0 MB');
    expect(megabytes(0)).toBe('0.0 MB');
  });
});
