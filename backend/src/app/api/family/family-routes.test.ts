import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticate, LOCAL_ACCOUNT_ID } from '@/server/auth/current-account';
import { AuthError } from '@/server/features/auth/auth.errors';
import type { FamilyService } from '@/server/features/family/family.service';
import { problem } from '@/server/http/responses';
import { SECURITY_HEADERS } from '@/server/http/security-headers';

const family = {
  get: vi.fn<FamilyService['get']>(),
  invite: vi.fn<FamilyService['invite']>(),
  cancel: vi.fn<FamilyService['cancel']>(),
};
vi.mock('@/server/features/family/family.service', () => ({ familyService: () => family }));

import * as one from './invites/[id]/route';
import * as invites from './invites/route';
import * as list from './route';

const INVITE = '8b5e4d2f-3a4c-4d6e-9f0a-1b2c3d4e5f6a';
const pending = {
  id: INVITE,
  purpose: 'join' as const,
  note: 'for Mum',
  forAccountId: null,
  forName: null,
  expiresAt: '2026-10-12T09:00:00.000Z',
  createdAt: '2026-10-05T09:00:00.000Z',
};
const fromSite = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const context = (id = INVITE) => ({ params: Promise.resolve({ id }) });

describe('family routes', () => {
  beforeEach(() => {
    for (const fn of Object.values(family)) fn.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never cache and run on Node', () => {
    for (const route of [list, invites, one]) {
      expect(route.dynamic).toBe('force-dynamic');
      expect(route.runtime).toBe('nodejs');
    }
  });

  it('GET shows the owner the family', async () => {
    const shown = { members: [], invites: [pending], storage: { usedBytes: 1, limitBytes: 2 } };
    family.get.mockResolvedValue(shown);
    const response = await list.GET(new NextRequest('http://localhost:8457/api/family'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(shown);
    expect(family.get).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID);
  });

  it('POST makes a link and answers its code once, 201', async () => {
    family.invite.mockResolvedValue({ invite: pending, code: 'c'.repeat(43) });
    const response = await invites.POST(
      new NextRequest('http://localhost:8457/api/family/invites', {
        method: 'POST',
        headers: fromSite,
        body: JSON.stringify({ purpose: 'join', note: 'for Mum' }),
      }),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ invite: pending, code: 'c'.repeat(43) });
    expect(family.invite).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, { purpose: 'join', note: 'for Mum' });
    expect(
      (
        await invites.POST(
          new NextRequest('http://localhost:8457/api/family/invites', {
            method: 'POST',
            headers: { 'sec-fetch-site': 'cross-site' },
            body: '{}',
          }),
        )
      ).status,
    ).toBe(403);
  });

  it('DELETE cancels a waiting link, 204, and refuses another site', async () => {
    family.cancel.mockResolvedValue();
    const del = (headers: Record<string, string>) =>
      one.DELETE(
        new NextRequest(`http://localhost:8457/api/family/invites/${INVITE}`, { method: 'DELETE', headers }),
        context(),
      );
    expect((await del({ 'sec-fetch-site': 'same-origin' })).status).toBe(204);
    expect(family.cancel).toHaveBeenCalledWith(LOCAL_ACCOUNT_ID, INVITE);
    expect((await del({ 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' })).status).toBe(403);
    expect(family.cancel).toHaveBeenCalledTimes(1);
  });

  it('answers 403 to someone signed in who is not the owner, 404 for no such link, 500 without the inside', async () => {
    const notOwner = new AuthError('forbidden', 'Only the workshop’s owner looks after the family.');
    family.get.mockRejectedValueOnce(notOwner);
    const forbidden = await list.GET(new NextRequest('http://localhost:8457/api/family'));
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toEqual({ error: notOwner.message });
    family.cancel.mockRejectedValueOnce(new AuthError('not_found', 'No such link is waiting.'));
    expect(
      (
        await one.DELETE(
          new NextRequest(`http://localhost:8457/api/family/invites/${INVITE}`, {
            method: 'DELETE',
            headers: { 'sec-fetch-site': 'same-origin' },
          }),
          context(),
        )
      ).status,
    ).toBe(404);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    family.invite.mockRejectedValueOnce(new Error('boom'));
    const failed = await invites.POST(
      new NextRequest('http://localhost:8457/api/family/invites', {
        method: 'POST',
        headers: fromSite,
        body: '{}',
      }),
    );
    expect(failed.status).toBe(500);
    for (const [name, value] of Object.entries(SECURITY_HEADERS))
      expect(failed.headers.get(name)).toBe(value);
  });

  it('answers what authenticate answers when no one is signed in, and asks nothing of the service', async () => {
    vi.mocked(authenticate).mockResolvedValue({ refused: problem(401, 'Sign in to use the workshop.') });
    expect((await list.GET(new NextRequest('http://localhost:8457/api/family'))).status).toBe(401);
    expect(
      (
        await invites.POST(
          new NextRequest('http://localhost:8457/api/family/invites', {
            method: 'POST',
            headers: fromSite,
            body: '{}',
          }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await one.DELETE(
          new NextRequest(`http://localhost:8457/api/family/invites/${INVITE}`, { method: 'DELETE' }),
          context(),
        )
      ).status,
    ).toBe(401);
    expect(family.get).not.toHaveBeenCalled();
    expect(family.invite).not.toHaveBeenCalled();
    expect(family.cancel).not.toHaveBeenCalled();
    vi.mocked(authenticate).mockReset();
    vi.mocked(authenticate).mockResolvedValue({ accountId: LOCAL_ACCOUNT_ID });
  });
});
